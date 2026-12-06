// ── Payment Links (issue #56, Connect migration #73) ────────────────────
// Stripe is the source of truth for the link; the payments table records the
// acknowledgment (who, amount, when, status). When the tenant has a connected
// account (tenants.stripe_account), the link is created as a destination
// charge on that account with the platform application fee; otherwise the
// plain single-account fallback from #56 applies.

import { hmacSha256Hex } from "./util.js";
import { jsonResponse } from "./http.js";
import { resolveSession } from "./auth.js";
import { supabaseFetch, insertSupabase, patchSupabase, loadTenantRow } from "./supabase.js";

const STRIPE_API = "https://api.stripe.com/v1";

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

  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = resolved.tenant.tenant_id;
  const userAuth = { token: resolved.session.access_token };

  const tenant = await loadTenantRow(env, tenantId, userAuth);
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" });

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
    return jsonResponse(request, 502, { error: "storage_unavailable", detail: String(err.message || err).slice(0, 200) });
  }

  try {
    const params = paymentLinkParams({ amount, note, tenant, paymentId: payment.id, customerId: customer.id });
    const link = await createStripePaymentLink(env, params);
    const updated = await patchSupabase(env, "payments", payment.id, { link_id: link.id }, userAuth);
    return jsonResponse(
      request,
      201,
      { id: payment.id, url: link.url, status: updated?.status ?? "pending" },
    );
  } catch (err) {
    // Stripe could not create the link — mark the payment failed so the panel
    // does not pretend it is pending, and surface the failure to the owner.
    await patchSupabase(env, "payments", payment.id, { status: "failed" }, userAuth).catch(() => {});
    return jsonResponse(request, 502, { error: "stripe_failed", detail: String(err.message || err).slice(0, 200) });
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
  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = resolved.tenant.tenant_id;

  const stripe = await listStripePaymentLinks(env);
  if (!stripe.ok) return jsonResponse(request, 502, { error: "stripe_unavailable" });

  // Tenant isolation comes from the metadata the panel threaded at link creation.
  const links = stripe.links.filter((l) => l?.metadata?.tenant_id === tenantId);

  const rowsRes = await supabaseFetch(
    env,
    `/rest/v1/payments?tenant_id=eq.${encodeURIComponent(tenantId)}&select=*,customers(name,email,phone,note)&order=created_at.desc`,
    {},
    { token: resolved.session.access_token }
  );
  if (!rowsRes.ok) return jsonResponse(request, 502, { error: "payments_unavailable" });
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
  return jsonResponse(request, 200, flat);
}

// Connect status for the panel (issue #73) — the tenant's Stripe connected
// account presence and the platform application fee, so the owner knows
// whether money settles in the tenant's own account or on the platform fallback.
export async function getStripeStatus(request, env) {
  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = resolved.tenant.tenant_id;
  const tenant = await loadTenantRow(env, tenantId, { token: resolved.session.access_token });
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" });
  return jsonResponse(request, 200, {
    connected: Boolean(tenant.stripe_account),
    stripe_account: tenant.stripe_account,
    application_fee_percent: tenant.application_fee_percent,
  });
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
