// PaymentProvider seam — one interface for Stripe and Paystack (issue #147).
// Owns the provider-specific request shapes, signature verification, amount
// scaling and event handling. The Worker routes cross this seam and never
// branch on the tenant's payment_provider.
//
// Interface (both adapters):
//   name                                      provider name ("stripe" | "paystack")
//   createCharge(env, tenant, { amount, note, email, paymentId, customerId })
//                                             -> { url, linkId }
//   list(env, tenant, { tenantId, userAuth })  -> flat items (throws ProviderListError)
//   status(tenant)                             -> status payload (never includes the key)
//   parseWebhookMeta(event)                    -> parsed metadata object | null
//   verifyWebhook(env, tenant, rawBody, header) -> boolean
//   ackPaidEvent(env, event)                   -> marks the payments row paid
//
// Tenant row and customer/payment rows stay in the caller; only the provider
// interaction crosses the seam. The secret-key bypass (webhooks) stays explicit
// in the routes.

import { hmacSha256Hex, hmacSha512Hex } from "./util.js";
import { supabaseFetch, insertSupabase, patchSupabase } from "./supabase.js";
import { decryptPaystackKey } from "./crypto.js";

const STRIPE_API = "https://api.stripe.com/v1";
const PAYSTACK_API = "https://api.paystack.co";

// The list query can fail (provider API or Supabase) — the route renders it
// as a 502. panelError is the exact error code the admin panel sees.
export class ProviderListError extends Error {
  constructor(panelError, message) {
    super(message ?? panelError);
    this.name = "ProviderListError";
    this.panelError = panelError;
  }
}

function flatItem({ id, link_id, url, amount, currency, status, created_at, paid_at, customer }) {
  return {
    id: id ?? null,
    link_id: link_id ?? null,
    url: url ?? null,
    amount: amount ?? null,
    currency: currency ?? "KES",
    status: status ?? "pending",
    created_at: created_at ?? null,
    paid_at: paid_at ?? null,
    customer: customer ?? null,
  };
}

// One acknowledgment-write path for both providers: with a payment_id, patch
// the existing row paid; otherwise record an out-of-panel acknowledgment.
// Secret-key bypass (no user session), contained to this call (docs/worker-deploy.md).
async function recordPaidEvent(env, { paymentId, tenantId, customerId, amount, currency }) {
  const secretAuth = { secretKey: true }; // secret key, apikey only
  if (paymentId) {
    await patchSupabase(env, "payments", paymentId, { status: "paid", paid_at: new Date().toISOString() }, secretAuth).catch(() => {});
  } else if (tenantId && customerId) {
    await insertSupabase(env, "payments", {
      tenant_id: tenantId,
      customer_id: customerId,
      amount,
      currency,
      status: "paid",
      paid_at: new Date().toISOString(),
    }, secretAuth).catch(() => {});
  }
}

// ── Stripe adapter ─────────────────────────────────────────────────────────
// Stripe is the source of truth for the link; the payments table records the
// acknowledgment (who, amount, when, status).

function stripeParams({ amount, note, tenant, paymentId, customerId }) {
  const params = new URLSearchParams();
  // KES has no minor units — the whole amount is the unit.
  params.set("line_items[0][price_data][currency]", "kes");
  params.set("line_items[0][price_data][unit_amount]", String(Math.round(amount)));
  params.set("line_items[0][price_data][product_data][name]", note || "Tour package");
  params.set("line_items[0][quantity]", "1");
  params.set("metadata[tenant_id]", tenant.id);
  params.set("metadata[payment_id]", paymentId);
  if (customerId) params.set("metadata[customer_id]", customerId);
  if (tenant.stripe_account) {
    // Destination charge: money transfers to the tenant's connected account,
    // the platform keeps the application fee on every payment (no manual moves).
    params.set("transfer_data[destination]", tenant.stripe_account);
    if (tenant.application_fee_percent !== null && tenant.application_fee_percent > 0) {
      params.set("application_fee_percent", String(tenant.application_fee_percent));
    }
  }
  return params;
}

async function stripeCreateCharge(env, tenant, { amount, note, paymentId, customerId }) {
  const params = stripeParams({ amount, note, tenant, paymentId, customerId });
  const res = await fetch(`${STRIPE_API}/payment_links`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`stripe payment link creation failed: ${res.status} ${text.slice(0, 300)}`);
  }
  const link = await res.json();
  return { url: link.url, linkId: link.id };
}

async function stripeList(env, tenant, { tenantId, userAuth }) {
  const res = await fetch(`${STRIPE_API}/payment_links?limit=100`, {
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  if (!res.ok) throw new ProviderListError("stripe_unavailable", `stripe list failed: ${res.status}`);
  const body = await res.json();
  const links = Array.isArray(body?.data) ? body.data : [];

  // Tenant isolation comes from the metadata threaded at link creation.
  const filtered = links.filter((l) => l?.metadata?.tenant_id === tenantId);

  const rowsRes = await supabaseFetch(
    env,
    `/rest/v1/payments?tenant_id=eq.${encodeURIComponent(tenantId)}&select=*,customers(name,email,phone,note)&order=created_at.desc`,
    {},
    userAuth
  );
  if (!rowsRes.ok) throw new ProviderListError("payments_unavailable", `payments list failed: ${rowsRes.status}`);
  const rows = await rowsRes.json();

  const byPaymentId = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (r?.id) byPaymentId.set(r.id, r);
  }

  return filtered.map((l) => {
    const p = byPaymentId.get(l?.metadata?.payment_id ?? "") ?? null;
    return flatItem({
      id: l?.id ?? null,
      link_id: l?.id ?? null,
      url: l?.url ?? null,
      amount: p?.amount ?? null,
      currency: p?.currency ?? "KES",
      status: p?.status ?? "pending",
      created_at: p?.created_at ?? null,
      paid_at: p?.paid_at ?? null,
      customer: p?.customers ?? null,
    });
  });
}

function stripeStatus(tenant) {
  return {
    provider: "stripe",
    connected: Boolean(tenant.stripe_account),
    stripe_account: tenant.stripe_account,
    application_fee_percent: tenant.application_fee_percent,
  };
}

function stripeWebhookMeta(event) {
  return event?.data?.object?.metadata ?? null;
}

async function stripeVerifyWebhook(env, rawBody, header) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => kv.split("=")).filter((p) => p.length === 2),
  );
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1) return false;
  const ts = Number(t);
  if (!Number.isFinite(ts)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) return false; // 5-minute window
  const expected = await hmacSha256Hex(env.STRIPE_WEBHOOK_SECRET, `${t}.${rawBody}`);
  // Constant-time comparison via length-agnostic hex diff.
  if (expected.length !== v1.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}

async function stripeAckPaidEvent(env, event) {
  if (event?.type !== "checkout.session.completed") return;
  const obj = event?.data?.object ?? {};
  const meta = obj?.metadata ?? {};
  const amount = typeof obj.amount_total === "number" ? obj.amount_total : null;
  const currency = typeof obj.currency === "string" ? obj.currency.toUpperCase() : "KES";
  await recordPaidEvent(env, {
    paymentId: meta.payment_id,
    tenantId: meta.tenant_id,
    customerId: meta.customer_id,
    amount,
    currency,
  });
}

const stripeAdapter = {
  name: "stripe",
  createCharge(env, tenant, input) { return stripeCreateCharge(env, tenant, input); },
  list(env, tenant, { tenantId, userAuth }) { return stripeList(env, tenant, { tenantId, userAuth }); },
  status: stripeStatus,
  parseWebhookMeta: stripeWebhookMeta,
  async verifyWebhook(env, _tenant, rawBody, header) { return stripeVerifyWebhook(env, rawBody, header); },
  ackPaidEvent(env, event) { return stripeAckPaidEvent(env, event); },
};

// ── Paystack adapter ────────────────────────────────────────────────────────
// Per-tenant provider — charges go through transaction/initialize with the
// tenant's own stored key (encrypted at rest, decrypted in-Worker; the plaintext
// never leaves the Worker). Paystack has no list-links API — the payments table
// is the source of truth and stores the checkout URL in link_id.

async function paystackCreateCharge(env, tenant, { email, amount, paymentId, customerId }) {
  const secretKey = await decryptPaystackKey(env.PAYSTACK_KEY_MASTER_KEY, tenant.paystack_secret_key);
  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secretKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      email,
      // KES has a cent subunit — Paystack multiplies by 100.
      amount: String(Math.round(amount * 100)),
      currency: "KES",
      metadata: JSON.stringify({
        tenant_id: tenant.id,
        payment_id: paymentId,
        customer_id: customerId,
      }),
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`paystack transaction creation failed: ${res.status} ${text.slice(0, 300)}`);
  }
  const body = await res.json();
  if (!body?.data?.authorization_url) {
    throw new Error("paystack transaction creation returned no authorization_url");
  }
  // The payments row stores the checkout URL in link_id (the list reads it back).
  return { url: body.data.authorization_url, linkId: body.data.authorization_url };
}

async function paystackList(env, tenant, { tenantId, userAuth }) {
  const rowsRes = await supabaseFetch(
    env,
    `/rest/v1/payments?tenant_id=eq.${encodeURIComponent(tenantId)}&select=*,customers(name,email,phone,note)&order=created_at.desc`,
    {},
    userAuth
  );
  if (!rowsRes.ok) throw new ProviderListError("payments_unavailable", `payments list failed: ${rowsRes.status}`);
  const rows = await rowsRes.json();
  return (Array.isArray(rows) ? rows : []).map((r) => flatItem({
    id: r?.id ?? null,
    link_id: r?.link_id ?? null,
    url: typeof r?.link_id === "string" && r.link_id.startsWith("https://") ? r.link_id : null,
    amount: r?.amount ?? null,
    currency: r?.currency ?? "KES",
    status: r?.status ?? "pending",
    created_at: r?.created_at ?? null,
    paid_at: r?.paid_at ?? null,
    customer: r?.customers ?? null,
  }));
}

function paystackStatus(tenant) {
  return {
    provider: "paystack",
    connected: true,
    // Key-configured state only — the key itself must never leave the Worker.
    paystack_key_configured: Boolean(tenant.paystack_secret_key),
    stripe_account: null,
    application_fee_percent: null,
    currency: "KES",
  };
}

function paystackWebhookMeta(event) {
  let meta = event?.data?.metadata;
  if (typeof meta === "string") {
    try { meta = JSON.parse(meta); } catch { meta = null; }
  }
  return meta && typeof meta === "object" ? meta : null;
}

async function paystackVerifyWebhook(env, tenant, rawBody, header) {
  if (!header || !tenant?.paystack_secret_key) return false;
  const secretKey = await decryptPaystackKey(env.PAYSTACK_KEY_MASTER_KEY, tenant.paystack_secret_key);
  const expected = await hmacSha512Hex(secretKey, rawBody);
  if (expected.length !== header.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ header.charCodeAt(i);
  return diff === 0;
}

async function paystackAckPaidEvent(env, event) {
  if (event?.event !== "charge.success") return;
  const data = event?.data ?? {};
  const meta = paystackWebhookMeta(event) ?? {};
  // Amounts are in cent subunits (KES 500 -> 50000).
  const amount = typeof data.amount === "number" ? data.amount / 100 : null;
  const currency = typeof data.currency === "string" ? data.currency.toUpperCase() : "KES";
  await recordPaidEvent(env, {
    paymentId: meta?.payment_id,
    tenantId: meta?.tenant_id,
    customerId: meta?.customer_id,
    amount,
    currency,
  });
}

const paystackAdapter = {
  name: "paystack",
  createCharge(env, tenant, input) { return paystackCreateCharge(env, tenant, input); },
  list(env, tenant, { tenantId, userAuth }) { return paystackList(env, tenant, { tenantId, userAuth }); },
  status: paystackStatus,
  parseWebhookMeta: paystackWebhookMeta,
  async verifyWebhook(env, tenant, rawBody, header) { return paystackVerifyWebhook(env, tenant, rawBody, header); },
  ackPaidEvent(env, event) { return paystackAckPaidEvent(env, event); },
};

const PROVIDERS = { stripe: stripeAdapter, paystack: paystackAdapter };

// Tenant-keyed dispatch: the tenant row's payment_provider selects the adapter;
// an unsupported/missing provider falls back to Stripe (as today).
export function getProvider(providerName) {
  return PROVIDERS[providerName] ?? stripeAdapter;
}
