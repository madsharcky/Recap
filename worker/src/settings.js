// Settings (issue #129) — the panel's own-account entry point for the tenant's
// Paystack secret key. The Worker encrypts the key in-Worker and stores the
// ciphertext in the tenant row; the plaintext never leaves the Worker, and no
// response ever returns the key or the ciphertext — only configured/not-configured.
//
// Writes go through the caller's own JWT (tenant UPDATE policy + column-level
// GRANT on paystack_secret_key) — the tenant row's other columns stay read-only
// for the authenticated role.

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
  return jsonResponse(request, 200, {
    provider: tenant.payment_provider,
    paystack_key_configured: Boolean(tenant.paystack_secret_key),
  });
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
    // Contained to the caller's own JWT — RLS (tenants_update_own_tenant)
    // scopes the tenant and the column GRANT confines the write to the key.
    await patchSupabase(env, "tenants", tenantId, { paystack_secret_key: encrypted }, { token: resolved.session.access_token });
  } catch {
    return jsonResponse(request, 502, { error: "storage_unavailable" });
  }

  return jsonResponse(request, 200, { paystack_key_configured: true });
}
