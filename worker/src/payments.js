// ── Payment Links (issue #56, Connect migration #73) ────────────────────
// Stripe is the source of truth for the link; the payments table records the
// acknowledgment (who, amount, when, status). When the tenant has a connected
// account (tenants.stripe_account), the link is created as a destination
// charge on that account with the platform application fee; otherwise the
// plain single-account fallback from #56 applies.

import { hmacSha256Hex, hmacSha512Hex } from "./util.js";
import { jsonResponse } from "./http.js";
import { panelContext, panelExtraHeaders } from "./panel-context.js";
import { supabaseFetch, insertSupabase, patchSupabase, loadTenantRow } from "./supabase.js";
import { decryptPaystackKey } from "./crypto.js";

const STRIPE_API = "https://api.stripe.com/v1";
const PAYSTACK_API = "https://api.paystack.co";

function paymentLinkParams({ amount, note, tenant, paymentId, customerId }) {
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

async function createStripePaymentLink(env, params) {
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
  return res.json();
}

// Paystack is the per-tenant provider for Stripe-unsupported countries (Kenya
// first). Charges go through transaction/initialize — the Paystack equivalent
// of a payment link — with metadata threaded through to the webhook so the
// payments row can be marked paid. KES has a cent subunit (Paystack multiplies
// by 100), and Paystack requires an email on the transaction.
async function createPaystackTransaction(env, { email, amount, tenant, paymentId, customerId }) {
  // The charge runs through the tenant's own Paystack account: decrypt the
  // tenant's stored key in-Worker. A missing/undecryptable key throws
  // PaystackKeyError — the caller fails the charge visibly (never falls back
  // to a shared key).
  const secretKey = await decryptPaystackKey(env.PAYSTACK_KEY_MASTER_KEY, tenant.paystack_secret_key);
  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secretKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      email,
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
  return { authorization_url: body.data.authorization_url, reference: body.data.reference ?? null };
}

export async function createPaymentLink(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(request, 400, { error: "invalid_body" });
  }
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  const amount = Number(body?.amount);
  if (!name || name.length > 200) return jsonResponse(request, 400, { error: "invalid_name" });
  if (!email && !phone) return jsonResponse(request, 400, { error: "contact_required" });
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    return jsonResponse(request, 400, { error: "invalid_amount" });
  }
  if (note.length > 500) return jsonResponse(request, 400, { error: "invalid_note" });

  const ctx = await panelContext(request, env);
  if (!ctx) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = ctx.tenant.tenant_id;
  const userAuth = ctx.userAuth;
  const extra = panelExtraHeaders(ctx);

  const tenant = await loadTenantRow(env, tenantId, userAuth);
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" }, extra);

  const provider = tenant.payment_provider || "stripe";
  // Paystack transactions require an email; refuse before anything is written.
  if (provider === "paystack" && !email) {
    return jsonResponse(request, 400, { error: "paystack_email_required" }, extra);
  }

  let customer, payment;
  try {
    customer = await insertSupabase(env, "customers", {
      tenant_id: tenantId,
      name,
      email: email || null,
      phone: phone || null,
      note: note || null,
    }, userAuth);
    payment = await insertSupabase(env, "payments", {
      tenant_id: tenantId,
      customer_id: customer.id,
      amount,
      currency: "KES",
      status: "pending",
    }, userAuth);
  } catch (err) {
    return jsonResponse(request, 502, { error: "storage_unavailable", detail: String(err.message || err).slice(0, 200) }, extra);
  }

  try {
    if (provider === "paystack") {
      const charge = await createPaystackTransaction(env, { email, amount, tenant, paymentId: payment.id, customerId: customer.id });
      const updated = await patchSupabase(env, "payments", payment.id, { link_id: charge.authorization_url }, userAuth);
      return jsonResponse(
        request,
        201,
        { id: payment.id, url: charge.authorization_url, status: updated?.status ?? "pending" },
        extra
      );
    }
    const params = paymentLinkParams({ amount, note, tenant, paymentId: payment.id, customerId: customer.id });
    const link = await createStripePaymentLink(env, params);
    const updated = await patchSupabase(env, "payments", payment.id, { link_id: link.id }, userAuth);
    return jsonResponse(
      request,
      201,
      { id: payment.id, url: link.url, status: updated?.status ?? "pending" },
      extra
    );
  } catch (err) {
    // The provider could not create the link — mark the payment failed so the
    // panel does not pretend it is pending, and surface the failure to the owner.
    await patchSupabase(env, "payments", payment.id, { status: "failed" }, userAuth).catch(() => {});
    const isKeyError = err?.name === "PaystackKeyError";
    return jsonResponse(request, 502, {
      error: isKeyError ? "paystack_key_missing" : provider === "paystack" ? "paystack_failed" : "stripe_failed",
      detail: String(err.message || err).slice(0, 200),
    }, extra);
  }
}

// Stripe is the source of truth for the link list; the payments table records
// the acknowledgment (who, amount, when, status).
async function listStripePaymentLinks(env) {
  const res = await fetch(`${STRIPE_API}/payment_links?limit=100`, {
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  if (!res.ok) {
    return { ok: false, status: res.status };
  }
  const body = await res.json();
  return { ok: true, links: Array.isArray(body?.data) ? body.data : [] };
}

export async function listPaymentLinks(request, env) {
  const ctx = await panelContext(request, env);
  if (!ctx) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = ctx.tenant.tenant_id;
  const userAuth = ctx.userAuth;
  const extra = panelExtraHeaders(ctx);

  const tenant = await loadTenantRow(env, tenantId, userAuth);
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" }, extra);
  const provider = tenant.payment_provider || "stripe";

  // Paystack: no list-links API exists — the payments table is the source of
  // truth, storing the checkout URL in link_id at creation time.
  if (provider === "paystack") {
    const rowsRes = await supabaseFetch(
      env,
      `/rest/v1/payments?tenant_id=eq.${encodeURIComponent(tenantId)}&select=*,customers(name,email,phone,note)&order=created_at.desc`,
      {},
      userAuth
    );
    if (!rowsRes.ok) return jsonResponse(request, 502, { error: "payments_unavailable" }, extra);
    const rows = await rowsRes.json();
    return jsonResponse(request, 200, (Array.isArray(rows) ? rows : []).map((r) => ({
      id: r?.id ?? null,
      link_id: r?.link_id ?? null,
      url: typeof r?.link_id === "string" && r.link_id.startsWith("https://") ? r.link_id : null,
      amount: r?.amount ?? null,
      currency: r?.currency ?? "KES",
      status: r?.status ?? "pending",
      created_at: r?.created_at ?? null,
      paid_at: r?.paid_at ?? null,
      customer: r?.customers ?? null,
    })), extra);
  }

  const stripe = await listStripePaymentLinks(env);
  if (!stripe.ok) return jsonResponse(request, 502, { error: "stripe_unavailable" }, extra);

  // Tenant isolation comes from the metadata the panel threaded at link creation.
  const links = stripe.links.filter((l) => l?.metadata?.tenant_id === tenantId);

  const rowsRes = await supabaseFetch(
    env,
    `/rest/v1/payments?tenant_id=eq.${encodeURIComponent(tenantId)}&select=*,customers(name,email,phone,note)&order=created_at.desc`,
    {},
    userAuth
  );
  if (!rowsRes.ok) return jsonResponse(request, 502, { error: "payments_unavailable" }, extra);
  const rows = await rowsRes.json();

  const byPaymentId = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (r?.id) byPaymentId.set(r.id, r);
  }

  const flat = links.map((l) => {
    const p = byPaymentId.get(l?.metadata?.payment_id ?? "") ?? null;
    return {
      id: l?.id ?? null,
      link_id: l?.id ?? null,
      url: l?.url ?? null,
      amount: p?.amount ?? null,
      currency: p?.currency ?? "KES",
      status: p?.status ?? "pending",
      created_at: p?.created_at ?? null,
      paid_at: p?.paid_at ?? null,
      customer: p?.customers ?? null,
    };
  });
  return jsonResponse(request, 200, flat, extra);
}

// Connect status for the panel (issue #73) — the tenant's Stripe connected
// account presence and the platform application fee, so the owner knows
// whether money settles in the tenant's own account or on the platform fallback.
export async function getStripeStatus(request, env) {
  const ctx = await panelContext(request, env);
  if (!ctx) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = ctx.tenant.tenant_id;
  const extra = panelExtraHeaders(ctx);
  const tenant = await loadTenantRow(env, tenantId, ctx.userAuth);
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" }, extra);
  const provider = tenant.payment_provider || "stripe";
  if (provider === "paystack") {
    // Paystack has no per-tenant "connected account" — the provider is the
    // tenant's configured provider (payment_provider on the tenant row), and
    // settles in KES (see docs/worker-deploy.md).
    return jsonResponse(request, 200, {
      provider: "paystack",
      connected: true,
      // Key-configured state only — the key itself must never leave the Worker.
      paystack_key_configured: Boolean(tenant.paystack_secret_key),
      stripe_account: null,
      application_fee_percent: null,
      currency: "KES",
    }, extra);
  }
  return jsonResponse(request, 200, {
    provider: "stripe",
    connected: Boolean(tenant.stripe_account),
    stripe_account: tenant.stripe_account,
    application_fee_percent: tenant.application_fee_percent,
  }, extra);
}

async function verifyStripeSignature(rawBody, header, secret, toleranceSeconds = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => kv.split("=")).filter((p) => p.length === 2),
  );
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1) return false;
  const ts = Number(t);
  if (!Number.isFinite(ts)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > toleranceSeconds) return false;
  const expected = await hmacSha256Hex(secret, `${t}.${rawBody}`);
  // Constant-time comparison via length-agnostic hex diff.
  if (expected.length !== v1.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}

export async function webhookStripe(request, env) {
  const raw = await request.text();
  const ok = await verifyStripeSignature(raw, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return jsonResponse(request, 400, { error: "bad_signature" });

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return jsonResponse(request, 400, { error: "invalid_body" });
  }

  if (event?.type === "checkout.session.completed") {
    const obj = event?.data?.object ?? {};
    const meta = obj?.metadata ?? {};
    const paymentId = meta.payment_id;
    // Secret key bypasses RLS — this is the contained secret-key-only write
    // path (option a). The webhook is signature-verified but has no user
    // session, so the user-JWT path cannot authenticate it; see
    // docs/worker-deploy.md.
    const secretAuth = { secretKey: true }; // secret key, apikey only
    if (paymentId) {
      await patchSupabase(env, "payments", paymentId, { status: "paid", paid_at: new Date().toISOString() }, secretAuth).catch(() => {});
    } else if (meta.tenant_id && meta.customer_id) {
      // A Stripe link created outside the panel (webhook only) — record the
      // acknowledgment so the table agrees with Stripe about who paid.
      const amount = typeof obj.amount_total === "number" ? obj.amount_total : null;
      const currency = typeof obj.currency === "string" ? obj.currency.toUpperCase() : "KES";
      await insertSupabase(env, "payments", {
        tenant_id: meta.tenant_id,
        customer_id: meta.customer_id,
        amount,
        currency,
        status: "paid",
        paid_at: new Date().toISOString(),
      }, secretAuth).catch(() => {});
    }
  }
  // Always ack a verified event — retries on success would double-write.
  return jsonResponse(request, 200, { ok: true });
}

// Paystack webhooks are verified with the tenant's own key: the event metadata
// resolves the tenant, the row is loaded (secret key, no user session) and the
// stored key decrypted in-Worker — the signature is checked with that, never a
// shared platform secret. A missing tenant or an undecryptable row refuses the
// request. charge.success carries the transaction with metadata threaded from
// transaction/initialize; the payments table gets the same acknowledgment
// write as the Stripe path.
async function verifyPaystackSignature(rawBody, header, secret) {
  if (!header || !secret) return false;
  const expected = await hmacSha512Hex(secret, rawBody);
  if (expected.length !== header.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ header.charCodeAt(i);
  return diff === 0;
}

export async function webhookPaystack(request, env) {
  const raw = await request.text();

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return jsonResponse(request, 400, { error: "invalid_body" });
  }

  // The tenant resolves from the event metadata — the signature is verified
  // with the tenant's own stored key, never a shared platform secret. Missing
  // tenant_id or an undecryptable row refuses the request.
  let meta = event?.data?.metadata;
  if (typeof meta === "string") {
    try { meta = JSON.parse(meta); } catch { meta = null; }
  }
  const tenantId = typeof meta?.tenant_id === "string" && meta.tenant_id ? meta.tenant_id : null;
  if (!tenantId) return jsonResponse(request, 400, { error: "tenant_id_missing" });

  // Secret key, apikey-only — the webhook has no user session. Contained to
  // the tenant-row lookup; the row's encrypted key never leaves the Worker.
  const tenant = await loadTenantRow(env, tenantId, { secretKey: true });
  if (!tenant || !tenant.paystack_secret_key) {
    return jsonResponse(request, 400, { error: "tenant_key_unavailable" });
  }
  let tenantKey;
  try {
    tenantKey = await decryptPaystackKey(env.PAYSTACK_KEY_MASTER_KEY, tenant.paystack_secret_key);
  } catch {
    return jsonResponse(request, 400, { error: "tenant_key_unavailable" });
  }

  const ok = await verifyPaystackSignature(raw, request.headers.get("x-paystack-signature"), tenantKey);
  if (!ok) return jsonResponse(request, 400, { error: "bad_signature" });

  if (event?.event === "charge.success") {
    const data = event?.data ?? {};
    const paymentId = meta?.payment_id;
    // Secret key bypasses RLS — same contained secret-key-only write path as
    // the Stripe webhook (docs/worker-deploy.md).
    const secretAuth = { secretKey: true }; // secret key, apikey only
    if (paymentId) {
      await patchSupabase(env, "payments", paymentId, { status: "paid", paid_at: new Date().toISOString() }, secretAuth).catch(() => {});
    } else if (meta?.tenant_id && meta?.customer_id) {
      // A Paystack charge created outside the panel — record the acknowledgment
      // so the table agrees with Paystack about who paid. Amounts are in
      // cent subunits (KES 500 -> 50000).
      const amount = typeof data.amount === "number" ? data.amount / 100 : null;
      const currency = typeof data.currency === "string" ? data.currency.toUpperCase() : "KES";
      await insertSupabase(env, "payments", {
        tenant_id: meta.tenant_id,
        customer_id: meta.customer_id,
        amount,
        currency,
        status: "paid",
        paid_at: new Date().toISOString(),
      }, secretAuth).catch(() => {});
    }
  }
  // Always ack a verified event — retries on success would double-write.
  return jsonResponse(request, 200, { ok: true });
}
