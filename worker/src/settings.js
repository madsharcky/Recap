// Settings (issue #129) — the panel's own-account entry point for the tenant's
// Paystack secret key. The Worker encrypts the key in-Worker and stores the
// ciphertext in the tenant row; the plaintext never leaves the Worker, and no
// response ever returns the key or the ciphertext — only configured/not-configured.
//
// The write is a contained secret-key-only path (option a): the tenants table
// carries no authenticated UPDATE policy (panel paths use the user JWT), so the
// PATCH runs with the secret key — the tenant id comes from the authenticated
// session, never from the request body.

import { jsonResponse } from "./http.js";
import { resolveSession } from "./auth.js";
import { loadTenantRow, patchSupabase } from "./supabase.js";
import { encryptPaystackKey } from "./crypto.js";

const MAX_KEY_LENGTH = 256;

export async function getSettings(request, env) {
  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = resolved.tenant.tenant_id;
  const tenant = await loadTenantRow(env, tenantId, { token: resolved.session.access_token });
  if (!tenant) return jsonResponse(request, 502, { error: "tenant_unavailable" });
  return jsonResponse(request, 200, { paystack_key_configured: Boolean(tenant.paystack_secret_key) });
}

export async function saveSettings(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(request, 400, { error: "invalid_body" });
  }
  const key = typeof body?.paystack_secret_key === "string" ? body.paystack_secret_key.trim() : "";
  if (!key || key.length > MAX_KEY_LENGTH) {
    return jsonResponse(request, 400, { error: "invalid_key" });
  }

  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });
  const tenantId = resolved.tenant.tenant_id;

  let encrypted;
  try {
    encrypted = await encryptPaystackKey(env.PAYSTACK_KEY_MASTER_KEY, key);
  } catch (err) {
    if (err?.name === "PaystackKeyError") {
      return jsonResponse(request, 502, { error: "key_unavailable" });
    }
    throw err;
  }

  try {
    // Contained secret-key path (tenants has no authenticated UPDATE policy):
    // the tenant id is the resolved session tenant — never the request body.
    await patchSupabase(env, "tenants", tenantId, { paystack_secret_key: encrypted }, { secretKey: true });
  } catch {
    return jsonResponse(request, 502, { error: "storage_unavailable" });
  }

  return jsonResponse(request, 200, { paystack_key_configured: true });
}
