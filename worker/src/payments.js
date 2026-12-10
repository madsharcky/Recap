// ── Payment Links routes (issue #56, Connect #73, PaymentProvider seam #147) ──
// The routes are provider-agnostic: they validate input, resolve the panel
// context, load the tenant and write the customer/payment rows, then cross the
// PaymentProvider seam for the provider interaction (charge, list, status,
// webhook verification and the acknowledgment write).
//
// The webhook secret-key bypass stays explicit at the seam: the two routes
// differ in how they resolve the tenant (stripe: env secret, no tenant row;
// paystack: tenant row from the event metadata via the secret key, no user
// session). Both always ack a verified event.

import { jsonResponse } from "./http.js";
import { panelContext, panelExtraHeaders } from "./panel-context.js";
import { insertSupabase, patchSupabase, loadTenantRow } from "./supabase.js";
import { getProvider, ProviderListError } from "./payment-provider.js";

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

  const provider = getProvider(tenant.payment_provider);
  // Paystack transactions require an email; refuse before anything is written.
  if (provider.name === "paystack" && !email) {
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
    const charge = await provider.createCharge(env, tenant, {
      amount, note, email, paymentId: payment.id, customerId: customer.id,
    });
    const updated = await patchSupabase(env, "payments", payment.id, { link_id: charge.linkId }, userAuth);
    return jsonResponse(
      request,
      201,
      { id: payment.id, url: charge.url, status: updated?.status ?? "pending" },
      extra
    );
  } catch (err) {
    // The provider could not create the charge — mark the payment failed so
    // the panel does not pretend it is pending, and surface the failure.
    await patchSupabase(env, "payments", payment.id, { status: "failed" }, userAuth).catch(() => {});
    const isKeyError = err?.name === "PaystackKeyError";
    return jsonResponse(request, 502, {
      error: isKeyError ? "paystack_key_missing" : `${provider.name}_failed`,
      detail: String(err.message || err).slice(0, 200),
    }, extra);
  }
}

export async function listPaymentLinks(request, env) {
  const ctx = await panelContext(request, env);
  if (!ctx) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = ctx.tenant.tenant_id;
  const userAuth = ctx.userAuth;
  const extra = panelExtraHeaders(ctx);

  const tenant = await loadTenantRow(env, tenantId, userAuth);
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" }, extra);

  const provider = getProvider(tenant.payment_provider);
  try {
    const items = await provider.list(env, tenant, { tenantId, userAuth });
    return jsonResponse(request, 200, items, extra);
  } catch (err) {
    if (err instanceof ProviderListError) {
      return jsonResponse(request, 502, { error: err.panelError }, extra);
    }
    throw err;
  }
}

// Connect status for the panel — the tenant's connected-account presence and
// the platform application fee (Stripe) / key-configured state (Paystack), so
// the owner knows whether money settles in their own account or on the
// platform fallback. The provider payload comes from the seam; the Worker adds
// nothing.
export async function getStripeStatus(request, env) {
  const ctx = await panelContext(request, env);
  if (!ctx) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = ctx.tenant.tenant_id;
  const extra = panelExtraHeaders(ctx);
  const tenant = await loadTenantRow(env, tenantId, ctx.userAuth);
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" }, extra);
  const provider = getProvider(tenant.payment_provider);
  return jsonResponse(request, 200, provider.status(tenant), extra);
}

// Stripe webhook — the route is stripe-only: the signature is verified with
// the env secret, the tenant is resolved from the event metadata (no tenant
// row load, no user session) and the acknowledgment write stays contained to
// the secret-key path. Both webhooks always ack a verified event.
export async function webhookStripe(request, env) {
  const raw = await request.text();
  const provider = getProvider("stripe");
  const ok = await provider.verifyWebhook(env, null, raw, request.headers.get("stripe-signature"));
  if (!ok) return jsonResponse(request, 400, { error: "bad_signature" });

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return jsonResponse(request, 400, { error: "invalid_body" });
  }

  await provider.ackPaidEvent(env, event);
  // Always ack a verified event — retries on success would double-write.
  return jsonResponse(request, 200, { ok: true });
}

// Paystack webhook — the tenant resolves from the event metadata: the row is
// loaded through the secret key (no user session), the signature is verified
// with the tenant's own stored key (decrypted in-Worker, never a shared
// platform secret) and the acknowledgment write stays contained to the
// secret-key path.
export async function webhookPaystack(request, env) {
  const raw = await request.text();
  const provider = getProvider("paystack");

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return jsonResponse(request, 400, { error: "invalid_body" });
  }

  // Resolve the tenant from the event metadata — kept explicit at the seam:
  // the tenant-row lookup and key decrypt are the paystack-specific bypass.
  const meta = provider.parseWebhookMeta(event);
  const tenantId = typeof meta?.tenant_id === "string" && meta.tenant_id ? meta.tenant_id : null;
  if (!tenantId) return jsonResponse(request, 400, { error: "tenant_id_missing" });

  const tenant = await loadTenantRow(env, tenantId, { secretKey: true });
  if (!tenant || !tenant.paystack_secret_key) {
    return jsonResponse(request, 400, { error: "tenant_key_unavailable" });
  }

  let ok;
  try {
    ok = await provider.verifyWebhook(env, tenant, raw, request.headers.get("x-paystack-signature"));
  } catch (err) {
    // Missing/undecryptable key — never a silent fallback to another provider.
    if (err?.name === "PaystackKeyError") {
      return jsonResponse(request, 400, { error: "tenant_key_unavailable" });
    }
    throw err;
  }
  if (!ok) return jsonResponse(request, 400, { error: "bad_signature" });

  await provider.ackPaidEvent(env, event);
  // Always ack a verified event — retries on success would double-write.
  return jsonResponse(request, 200, { ok: true });
}
