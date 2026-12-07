// Supabase access — the panel-JWT path and the secret-key path (issue #75).
// Panel paths (login grant, session, tenant-scoped reads/writes) go through the
// user's own JWT; the webhook acknowledgment + the tenant-less keep-alive cron
// go through the secret key.

import { DependencyError, isDependencyFailure } from "./util.js";

// Panel paths go through the user's own JWT: apikey = publishable key
// (sb_publishable_*, `apikey` header only) + Authorization: Bearer <the panel
// user's own access token>. RLS fires per caller; the users-table lookup,
// customers/payments reads and writes all use this path. Tenant isolation
// comes from the policies, not from Worker filters alone.
// The webhook acknowledgment + keep-alive cron use the secret key
// (sb_secret_*, `apikey` header only — never on Authorization, where the
// platform tries to parse it as a JWT and rejects it with Invalid JWT). They
// bypass RLS and are only safe for those signature-verified / tenant-less
// writes.
// Auth endpoints (login grant, refresh) send the publishable key only — no user
// token yet at login, and the refresh grant is keyed off the refresh token.
export async function supabaseFetch(env, path, init = {}, auth = {}) {
  const { secretKey = false, token = null } = auth;
  const headers = {
    apikey: secretKey ? env.SUPABASE_SECRET_KEY : env.SUPABASE_PUBLISHABLE_KEY,
  };
  if (!secretKey && token) headers.authorization = `Bearer ${token}`;
  return fetch(`${env.SUPABASE_URL}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers || {}) },
  });
}

// Resolve the owner's tenant for a Supabase auth user — the single lookup the
// panel trusts. The lookup runs through the user's own JWT (RLS refuses
// cross-tenant rows); the Worker still rejects anyone with no owner/developer
// role. Both 'owner' (the tenant's real user) and 'developer' (the maintainer's
// testing account) get full panel access.
export async function resolveOwnerTenant(env, authUserId, accessToken) {
  const res = await supabaseFetch(
    env,
    `/rest/v1/users?auth_user_id=eq.${encodeURIComponent(authUserId)}&select=tenant_id,role,disabled_at`,
    {},
    { token: accessToken }
  );
  if (!res.ok) {
    if (isDependencyFailure(res)) throw new DependencyError(`users lookup failed: ${res.status}`);
    return null; // 4xx — not provisioned/unavailable, treated as a normal reject.
  }
  let rows;
  try {
    rows = await res.json();
  } catch (err) {
    throw new DependencyError(`users lookup returned invalid JSON: ${err?.message || err}`);
  }
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || (row.role !== "owner" && row.role !== "developer")) return null;
  // Deactivated (e.g. the developer account going live) — stays in the system,
  // loses access for this tenant.
  if (row.disabled_at) return null;
  return { tenant_id: row.tenant_id, role: row.role };
}

// Tenant row (Stripe Connect fields) — the single lookup the payment paths trust.
// Runs through the caller's own JWT (RLS refuses cross-tenant rows).
async function fetchTenantRow(env, tenantId, auth) {
  const res = await supabaseFetch(
    env,
    `/rest/v1/tenants?id=eq.${encodeURIComponent(tenantId)}&select=id,name,slug,stripe_account,application_fee_percent,payment_provider,paystack_secret_key`,
    {},
    auth
  );
  if (!res.ok) {
    if (isDependencyFailure(res)) throw new DependencyError(`tenant lookup failed: ${res.status}`);
    return null; // 4xx — treated as "no tenant", the caller decides.
  }
  let rows;
  try {
    rows = await res.json();
  } catch (err) {
    throw new DependencyError(`tenant lookup returned invalid JSON: ${err?.message || err}`);
  }
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    stripe_account: typeof row.stripe_account === "string" && row.stripe_account ? row.stripe_account : null,
    application_fee_percent:
      row.application_fee_percent === null || row.application_fee_percent === undefined
        ? null
        : Number(row.application_fee_percent),
    payment_provider: row.payment_provider === "paystack" ? "paystack" : "stripe",
    // Encrypted at rest (base64 of IV|ciphertext|tag) — Worker-only, never
    // returned to a panel surface.
    paystack_secret_key: typeof row.paystack_secret_key === "string" && row.paystack_secret_key ? row.paystack_secret_key : null,
  };
}

// Load the tenant row: 4xx from Supabase -> null (the caller 502s); 5xx or
// invalid JSON -> DependencyError (the Worker maps that to a 503).
export async function loadTenantRow(env, tenantId, auth) {
  try {
    return await fetchTenantRow(env, tenantId, auth);
  } catch (err) {
    if (err?.name === "DependencyError") throw err;
    return null;
  }
}

export async function insertSupabase(env, table, row, auth) {
  const res = await supabaseFetch(env, `/rest/v1/${table}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: JSON.stringify(row),
  }, auth);
  if (!res.ok) throw new Error(`insert ${table} failed: ${res.status}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : null;
}

export async function patchSupabase(env, table, id, patch, auth) {
  const res = await supabaseFetch(env, `/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: JSON.stringify(patch),
  }, auth);
  if (!res.ok) throw new Error(`patch ${table} failed: ${res.status}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : null;
}
