// Worker — one HTTP seam for all admin routes (issue #51).
// Auth (issue #53): login/logout/session. httpOnly session cookie, validated
// through this Worker — the SPA never talks to Supabase directly.
// Payment Links (issue #56), Stripe webhooks, Analytics (issue #54) and the
// weekly keep-alive cron (issue #57) live here too; content save is a future slice.

const JSON_HEADERS = { "content-type": "application/json" };
const SESSION_COOKIE = "recap_session";
const SESSION_COOKIE_HOST_PREFIX = "__Host-recap_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days (shorter than the previous 30-day default)

class DependencyError extends Error {
  constructor(message) {
    super(message);
    this.name = "DependencyError";
  }
}

function cookieNameFor(secure) {
  return secure ? SESSION_COOKIE_HOST_PREFIX : SESSION_COOKIE;
}

function isDependencyFailure(res) {
  return res && res.status >= 500;
}

function base64UrlEncode(input) {
  return btoa(unescape(encodeURIComponent(input))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(input) {
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  return decodeURIComponent(escape(atob(padded)));
}

function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  // Prefer the current __Host- cookie; fall back to the legacy base-name
  // cookie (set before the __Host- hardening). The browser can carry BOTH
  // cookies at once — the stale legacy one must never win.
  for (const want of [SESSION_COOKIE_HOST_PREFIX, SESSION_COOKIE, name]) {
    for (const part of header.split(";")) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      if (part.slice(0, idx).trim() !== want) continue;
      return part.slice(idx + 1).trim();
    }
  }
  return null;
}

// In the secure/production case, the __Host- cookie is the session and the
// legacy base-name cookie is obsolete — clear it so it cannot linger in the
// browser (and win the next cookie read). In the base-name/localhost case the
// base name IS the current session — do not clear it.
function legacyBaseCookieClear(secure) {
  if (!secure) return null;
  return [SESSION_COOKIE + "=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0", "Secure"].join("; ");
}

// All Set-Cookie headers the login/refresh/logout responses carry: the current
// session cookie (new or cleared) plus the obsolete legacy cookie.
function sessionCookieHeaders(session, { secure, clear }) {
  const cookies = [sessionCookie(session, { secure, clear })];
  const legacy = legacyBaseCookieClear(secure);
  if (legacy) cookies.push(legacy);
  return cookies;
}

function sessionCookie(session, { secure, clear }) {
  const value = clear ? "" : base64UrlEncode(JSON.stringify(session));
  const parts = [
    `${cookieNameFor(secure)}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${clear ? 0 : SESSION_MAX_AGE_SECONDS}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

// CORS allow-list (issue #65) — credentialed CORS is opt-in, never reflected.
// Production: the Pages origin served by the site. Local dev: the Next.js SPA
// on :3000, which points at the Worker by absolute URL. Requests whose URL host
// is localhost/127.0.0.1 (wrangler dev) get the dev list; anything else gets
// the production list — a localhost origin on a production request never works.
const PRODUCTION_ORIGINS = ["https://judithskenya.pages.dev"];
const DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

function allowedOriginsFor(request) {
  const host = new URL(request.url).hostname;
  return host === "localhost" || host === "127.0.0.1" ? DEV_ORIGINS : PRODUCTION_ORIGINS;
}

function corsHeaders(request) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (!allowedOriginsFor(request).includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    vary: "origin",
  };
}

function jsonResponse(request, status, body, extraHeaders = {}) {
  const headers = new Headers({ ...JSON_HEADERS, ...corsHeaders(request) });
  for (const [key, value] of Object.entries(extraHeaders)) {
    if (value === undefined || value === null) continue;
    // An array value carries multiple Set-Cookie headers (the current session
    // cookie plus the legacy clear is exactly this shape).
    if (Array.isArray(value)) {
      for (const v of value) if (v != null) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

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
async function supabaseFetch(env, path, init = {}, auth = {}) {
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
async function resolveOwnerTenant(env, authUserId, accessToken) {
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

// Brute-force protection (issue #66): fixed-window per-email and per-IP failed-attempt
// counters live in the Worker isolate. Best-effort across isolates (no KV binding yet) —
// it caps the fast guessing loop at the edge without a new service.
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_PRUNE_THRESHOLD = 500;
const loginFailures = new Map();

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function clientIp(request) {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function throttleKey(kind, value) {
  return `${kind}:${value}`;
}

function pruneLoginFailures(now) {
  if (loginFailures.size < LOGIN_PRUNE_THRESHOLD) return;
  for (const [key, entry] of loginFailures) {
    if (entry.resetAt <= now) loginFailures.delete(key);
  }
}

function isLoginThrottled(kind, value) {
  const now = Date.now();
  const entry = loginFailures.get(throttleKey(kind, value));
  return Boolean(entry && entry.resetAt > now && entry.count >= LOGIN_MAX_FAILURES);
}

function recordLoginFailure(kind, value) {
  const now = Date.now();
  pruneLoginFailures(now);
  const key = throttleKey(kind, value);
  let entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    loginFailures.set(key, entry);
  }
  entry.count += 1;
}

function resetEmailLoginFailures(email) {
  loginFailures.delete(throttleKey("email", normalizeEmail(email)));
}

function recordLoginFailures(emailKey, ip) {
  recordLoginFailure("email", emailKey);
  recordLoginFailure("ip", ip);
}

function retryAfterSeconds(kind, value) {
  const entry = loginFailures.get(throttleKey(kind, value));
  if (!entry || entry.resetAt <= Date.now()) return 0;
  return Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
}

async function login(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(request, 400, { error: "invalid_body" });
  }
  const email = typeof body?.email === "string" ? body.email : null;
  const password = typeof body?.password === "string" ? body.password : null;
  if (!email || !password) return jsonResponse(request, 400, { error: "invalid_body" });

  const emailKey = normalizeEmail(email);
  const ip = clientIp(request);
  if (isLoginThrottled("email", emailKey) || isLoginThrottled("ip", ip)) {
    const retryAfter = Math.max(retryAfterSeconds("email", emailKey), retryAfterSeconds("ip", ip));
    // Same anti-enumeration discipline as the 401: the 429 reveals nothing about
    // whether the email exists.
    return jsonResponse(request, 429, { error: "too_many_attempts" }, { "retry-after": String(retryAfter || 60) });
  }

  const tokenRes = await supabaseFetch(env, "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!tokenRes.ok) {
    if (isDependencyFailure(tokenRes)) throw new DependencyError(`token grant failed: ${tokenRes.status}`);
    recordLoginFailures(emailKey, ip);
    return jsonResponse(request, 401, { error: "invalid_credentials" });
  }
  let session;
  try {
    session = await tokenRes.json();
  } catch (err) {
    throw new DependencyError(`token grant returned invalid JSON: ${err?.message || err}`);
  }
  const authUserId = session?.user?.id ?? session?.id;
  if (!authUserId || !session?.access_token || !session?.refresh_token) {
    recordLoginFailures(emailKey, ip);
    return jsonResponse(request, 401, { error: "invalid_credentials" });
  }

  const tenant = await resolveOwnerTenant(env, authUserId, session.access_token);
  if (!tenant) {
    // The user is not provisioned or is deactivated — revoke the freshly issued
    // session server-side so it cannot be reused even if the row is reactivated
    // later. The 401 body stays unchanged.
    await revokeSession(env, { access_token: session.access_token, refresh_token: session.refresh_token });
    recordLoginFailures(emailKey, ip);
    return jsonResponse(request, 401, { error: "invalid_credentials" });
  }

  resetEmailLoginFailures(emailKey);

  const secure = new URL(request.url).protocol === "https:";
  return jsonResponse(
    request,
    200,
    { ok: true, tenant_id: tenant.tenant_id },
    {
      "set-cookie": sessionCookieHeaders(
        { access_token: session.access_token, refresh_token: session.refresh_token },
        { secure, clear: false }
      ),
    }
  );
}

async function getUser(env, accessToken) {
  const res = await supabaseFetch(env, "/auth/v1/user", {}, { token: accessToken });
  if (!res.ok) {
    if (isDependencyFailure(res)) throw new DependencyError(`user lookup failed: ${res.status}`);
    return null; // 4xx — token expired/invalid → caller may refresh.
  }
  try {
    return await res.json();
  } catch (err) {
    throw new DependencyError(`user lookup returned invalid JSON: ${err?.message || err}`);
  }
}

// Resolve the session behind the request cookie. Returns null when the cookie is
// absent or unusable. When the stored access token is rejected (expired), the
// refresh token is tried once; if that works, a fresh session is returned marked
// `refreshed: true` so the caller can hand a fresh cookie to the SPA.
async function resolveSession(request, env) {
  const raw = readCookie(request, SESSION_COOKIE);
  if (!raw) return null;
  let session;
  try {
    session = JSON.parse(base64UrlDecode(raw));
  } catch {
    return null;
  }
  if (!session || typeof session.access_token !== "string" || typeof session.refresh_token !== "string") {
    return null;
  }

  let user = await getUser(env, session.access_token);
  let refreshed = false;
  if (!user) {
    const refreshRes = await supabaseFetch(env, "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    if (!refreshRes.ok) return null;
    const newSession = await refreshRes.json();
    if (!newSession?.access_token || !newSession?.refresh_token) return null;
    user = await getUser(env, newSession.access_token);
    if (!user) return null;
    session = { access_token: newSession.access_token, refresh_token: newSession.refresh_token };
    refreshed = true;
  }

  const tenant = await resolveOwnerTenant(env, user.id, session.access_token);
  if (!tenant) {
    // Deactivated or unprovisioned — revoke the session server-side so the stale
    // tokens cannot be reused.
    await revokeSession(env, session);
    return null;
  }
  return { user, tenant, session, refreshed };
}

async function getSession(request, env) {
  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });
  const { user, tenant, session, refreshed } = resolved;
  const extra = {};
  if (refreshed) {
    const secure = new URL(request.url).protocol === "https:";
    extra["set-cookie"] = sessionCookieHeaders(session, { secure, clear: false });
  }
  return jsonResponse(
    request,
    200,
    {
      authenticated: true,
      tenant_id: tenant.tenant_id,
      user: { id: user.id, email: user.email },
    },
    extra
  );
}

// Revoke the session server-side via Supabase (POST /auth/v1/logout with the
// access token — the API reference's UserAuth). Best-effort: any failure is
// swallowed so the cookie is always cleared. If the access token is already
// rejected (e.g. expired), refresh once and retry with the fresh token.
async function revokeSession(env, session) {
  if (!session?.access_token) return;
  try {
    const res = await supabaseFetch(env, "/auth/v1/logout", { method: "POST" }, { token: session.access_token });
    if (res.ok) return;
    if (session.refresh_token) {
      const refreshRes = await supabaseFetch(env, "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });
      if (refreshRes.ok) {
        const fresh = await refreshRes.json().catch(() => null);
        if (fresh?.access_token) {
          await supabaseFetch(env, "/auth/v1/logout", { method: "POST" }, { token: fresh.access_token });
        }
      }
    }
  } catch {
    // Revocation is best-effort — the cookie clear must still happen.
  }
}

async function logout(request, env) {
  const secure = new URL(request.url).protocol === "https:";
  const raw = readCookie(request, SESSION_COOKIE);
  if (raw) {
    let session = null;
    try {
      session = JSON.parse(base64UrlDecode(raw));
    } catch {
      session = null;
    }
    if (session?.access_token || session?.refresh_token) {
      await revokeSession(env, session);
    }
  }
  return jsonResponse(request, 200, { ok: true }, {
    "set-cookie": sessionCookieHeaders({}, { secure, clear: true }),
  });
}

// ── Payment Links (issue #56, Connect migration #73) ────────────────────
// Stripe is the source of truth for the link; the payments table records the
// acknowledgment (who, amount, when, status). When the tenant has a connected
// account (tenants.stripe_account), the link is created as a destination
// charge on that account with the platform application fee; otherwise the
// plain single-account fallback from #56 applies.

const STRIPE_API = "https://api.stripe.com/v1";

// Tenant row (Stripe Connect fields) — the single lookup the payment paths trust.
// Runs through the caller's own JWT (RLS refuses cross-tenant rows).
async function fetchTenantRow(env, tenantId, auth) {
  const res = await supabaseFetch(
    env,
    `/rest/v1/tenants?id=eq.${encodeURIComponent(tenantId)}&select=id,name,slug,stripe_account,application_fee_percent`,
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
  };
}

// Load the tenant row: 4xx from Supabase -> null (the caller 502s); 5xx or
// invalid JSON -> DependencyError (the Worker maps that to a 503).
async function loadTenantRow(env, tenantId, auth) {
  try {
    return await fetchTenantRow(env, tenantId, auth);
  } catch (err) {
    if (err?.name === "DependencyError") throw err;
    return null;
  }
}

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

async function insertSupabase(env, table, row, auth) {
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

async function patchSupabase(env, table, id, patch, auth) {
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

async function createPaymentLink(request, env) {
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

async function listPaymentLinks(request, env) {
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
async function getStripeStatus(request, env) {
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

async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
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

async function webhookStripe(request, env) {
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


// ── Analytics (issue #54) — Cloudflare Web Analytics ─────────────────────
// The Worker is the only seam; the SPA never talks to Cloudflare directly.
// Cloudflare's native Web Analytics numbers (visits, page views, sources) come
// from the GraphQL Analytics API — no custom events table, no client-side
// counters. The panel shows a selectable window of headline numbers (24h / 7d / 30d, default 7d).

const CF_GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";
const ANALYTICS_WINDOWS = { "24h": 1, "7d": 7, "30d": 30 };
const ANALYTICS_DEFAULT_WINDOW_DAYS = 7;
const TOP_SOURCES_LIMIT = 5;
const TOP_COUNTRIES_LIMIT = 5;
const TOP_PAGES_LIMIT = 5;

// Unknown or missing window keys fall back to the 7-day default — the panel
// must always render a window, never an empty one.
function analyticsWindowDays(url) {
  const key = String(url.searchParams.get("window") || "").toLowerCase();
  return ANALYTICS_WINDOWS[key] || ANALYTICS_DEFAULT_WINDOW_DAYS;
}

// The time-series query uses the hourly dimension for every window — the
// Analytics API has no daily dimension (datetimeDay is not in the schema) —
// then the Worker aggregates to daily bins in the response for the 7d/30d
// windows. One point per bin, sorted oldest-first.
function hourlyTimeseriesLimit(days) {
  return days * 24; // worst case: one non-empty hour per hour in the window
}

// Merge hourly bins into one point per hour for the last 24 hours (t = hour
// start, UTC) — filling empty hours with 0-visit points so the chart always
// spans the window and a window with no data renders the flat line at 0.
function fillHourlyBins(points) {
  const merged = new Map();
  for (const p of points) {
    const startOfHour = new Date(p.t);
    startOfHour.setUTCMinutes(0, 0, 0);
    const iso = startOfHour.toISOString().slice(0, 13) + ":00:00Z";
    const existing = merged.get(iso);
    if (existing) {
      existing.visits += p.visits;
      existing.pageViews += p.pageViews;
    } else {
      merged.set(iso, { t: iso, visits: p.visits, pageViews: p.pageViews });
    }
  }
  const end = new Date();
  end.setUTCMinutes(0, 0, 0);
  const start = new Date(end.getTime() - 23 * 60 * 60 * 1000);
  const series = [];
  for (let t = start.getTime(); t <= end.getTime(); t += 60 * 60 * 1000) {
    const iso = new Date(t).toISOString().slice(0, 13) + ":00:00Z";
    series.push(merged.get(iso) || { t: iso, visits: 0, pageViews: 0 });
  }
  return series;
}

// Merge hourly bins into UTC daily bins (t = day start), summing visits and
// page views — then emit one point per day for the WHOLE window (days
// without data become 0-visit points) so the graph always spans the window and
// an empty window renders as 0 visitors, not a misleading empty chart.
// Input is already sorted oldest-first.
function aggregateDailyBins(points, days) {
  const byDay = new Map();
  for (const p of points) {
    const day = p.t.slice(0, 10);
    const existing = byDay.get(day);
    if (existing) {
      existing.visits += p.visits;
      existing.pageViews += p.pageViews;
    } else {
      byDay.set(day, { t: day + "T00:00:00Z", visits: p.visits, pageViews: p.pageViews });
    }
  }
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  const series = [];
  for (let t = start.getTime(); t <= end.getTime(); t += 24 * 60 * 60 * 1000) {
    const day = new Date(t).toISOString().slice(0, 10);
    series.push(byDay.get(day) || { t: day + "T00:00:00Z", visits: 0, pageViews: 0 });
  }
  return series;
}

function analyticsQuery(days) {
  return `
  query Analytics(
    $accountTag: String!
    $siteTag: String!
    $datetimeStart: Time!
    $datetimeEnd: Time!
  ) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        totals: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: 1
        ) {
          count
          sum { visits }
        }
        topSources: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
              { refererHost_neq: "" }
            ]
          }
          limit: ${TOP_SOURCES_LIMIT}
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { metric: refererHost }
        }
        topCountries: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: ${TOP_COUNTRIES_LIMIT}
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { metric: countryName }
        }
        topPages: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: ${TOP_PAGES_LIMIT}
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { metric: requestPath }
        }
        timeseries: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: ${hourlyTimeseriesLimit(days)}
          orderBy: [datetimeHour_ASC]
        ) {
          dimensions { metric: datetimeHour }
          sum { visits }
          count
        }
      }
    }
  }
`;
}

// Cloudflare's ABR sampling collapses a monolithic 30-day query into a handful
// of estimated bins — the docs direct clients to query shorter ranges and
// aggregate client-side instead. Worse, a query whose window start falls
// before the site's data-availability start returns EMPTY even when bins exist
// later in the window (verified live: start < 2026-11-27T00:00:00Z → no rows).
// A weekly chunking scheme loses every bin inside a chunk that starts before
// that boundary, so windows are queried per day and aggregated client-side.
const ANALYTICS_CHUNK_DAYS = 1;

function analyticsSegments(days) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const segments = [];
  let cursor = start.getTime();
  while (cursor < end.getTime()) {
    const segmentEnd = new Date(Math.min(cursor + ANALYTICS_CHUNK_DAYS * 24 * 60 * 60 * 1000, end.getTime()));
    segments.push({ start: new Date(cursor), end: segmentEnd });
    cursor = segmentEnd.getTime();
  }
  return segments;
}

async function fetchAnalyticsChunk(env, start, end) {
  const { CF_API_TOKEN, CF_ACCOUNT_ID, CF_SITE_TAG } = env || {};
  const chunkDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));
  let res;
  try {
    res = await fetch(CF_GRAPHQL_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${CF_API_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({
        query: analyticsQuery(chunkDays),
        variables: {
          accountTag: CF_ACCOUNT_ID,
          siteTag: CF_SITE_TAG,
          datetimeStart: start.toISOString(),
          datetimeEnd: end.toISOString(),
        },
      }),
    });
  } catch (err) {
    throw new Error(String(err?.message || err).slice(0, 200));
  }
  if (!res.ok) throw new Error("graphql " + res.status);
  let json;
  try {
    json = await res.json();
  } catch {
    throw new Error("invalid JSON");
  }
  if (json?.errors?.length) {
    throw new Error(json.errors.map((e) => e?.message).filter(Boolean).join("; ").slice(0, 200));
  }
  const account = json?.data?.viewer?.accounts?.[0];
  return {
    totals: account?.totals?.[0],
    sources: Array.isArray(account?.topSources) ? account.topSources : [],
    countries: Array.isArray(account?.topCountries) ? account.topCountries : [],
    pages: Array.isArray(account?.topPages) ? account.topPages : [],
    timeseries: Array.isArray(account?.timeseries) ? account.timeseries : [],
  };
}

async function getAnalytics(request, env) {
  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });

  const { CF_API_TOKEN, CF_ACCOUNT_ID, CF_SITE_TAG } = env || {};
  if (!CF_API_TOKEN || !CF_ACCOUNT_ID || !CF_SITE_TAG) {
    return jsonResponse(request, 503, { error: "analytics_not_configured" });
  }

  const days = analyticsWindowDays(new URL(request.url));
  const segments = analyticsSegments(days);

  let results;
  try {
    results = await Promise.all(segments.map((s) => fetchAnalyticsChunk(env, s.start, s.end)));
  } catch (err) {
    return jsonResponse(request, 502, { error: "analytics_unavailable", detail: String(err?.message || err).slice(0, 200) });
  }

  const sourceMap = new Map();
  const countryMap = new Map();
  const pageMap = new Map();
  let visits = 0;
  let pageViews = 0;
  let hourlySeries = [];
  for (const r of results) {
    if (r.totals) {
      visits += r.totals?.sum?.visits ?? 0;
      pageViews += r.totals?.count ?? 0;
    }
    for (const row of r.sources) {
      const name = row?.dimensions?.metric || "(direct)";
      sourceMap.set(name, (sourceMap.get(name) || 0) + (row?.sum?.visits ?? 0));
    }
    for (const row of r.countries) {
      const name = row?.dimensions?.metric || "(unknown)";
      countryMap.set(name, (countryMap.get(name) || 0) + (row?.sum?.visits ?? 0));
    }
    for (const row of r.pages) {
      const name = row?.dimensions?.metric || "(unknown)";
      pageMap.set(name, (pageMap.get(name) || 0) + (row?.sum?.visits ?? 0));
    }
    for (const row of r.timeseries) {
      const t = row?.dimensions?.metric;
      if (typeof t !== "string" || t.length === 0) continue;
      hourlySeries.push({ t, visits: row?.sum?.visits ?? 0, pageViews: row?.count ?? 0 });
    }
  }

  const sources = Array.from(sourceMap.entries())
    .map(([name, v]) => ({ name, visits: v }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, TOP_SOURCES_LIMIT);

  const countries = Array.from(countryMap.entries())
    .map(([name, v]) => ({ name, visits: v }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, TOP_COUNTRIES_LIMIT);

  const pages = Array.from(pageMap.entries())
    .map(([name, v]) => ({ name, visits: v }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, TOP_PAGES_LIMIT);

  // One { t, visits, pageViews } point per bin, sorted oldest-first. The
  // 7d/30d windows aggregate hourly bins into daily bins here so the panel
  // always gets one point per day (the 24h window keeps hourly granularity).
  hourlySeries.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  const series = days <= 1 ? fillHourlyBins(hourlySeries) : aggregateDailyBins(hourlySeries, days);

  return jsonResponse(request, 200, {
    windowDays: days,
    visits,
    pageViews,
    sources,
    countries,
    pages,
    series,
  });
}

// ── Keep-alive (issue #57) ───────────────────────────────────────────────
// Writes a genuine heartbeat row once a week so the Supabase free-tier
// project never trips the seven-day inactivity pause. Tenant-less by
// design — not customer data, and not RLS-guarded by the secret key
// (there is no user session for a cron heartbeat).

async function keepalivePing(env) {
  const res = await supabaseFetch(env, "/rest/v1/keepalive", {
    method: "POST",
    headers: { "content-type": "application/json", prefer: "return=minimal" },
    body: JSON.stringify({ last_ping_at: new Date().toISOString() }),
  }, { secretKey: true });
  if (!res.ok) throw new Error(`keepalive insert failed: ${res.status}`);
}

async function route(request, env) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    // Allow-listed origin: 204 with the full credentialed CORS set. Anything
    // else: 204 with no Access-Control-* headers at all (fail closed).
    const cors = corsHeaders(request);
    const headers = { ...cors };
    if (cors["access-control-allow-origin"]) {
      headers["access-control-allow-methods"] = "GET, POST, OPTIONS";
      headers["access-control-allow-headers"] = "content-type";
      headers["access-control-max-age"] = "86400";
    }
    return new Response(null, { status: 204, headers });
  }

  if (url.pathname === "/health") {
    return jsonResponse(request, 200, { ok: true });
  }
  if (url.pathname === "/api/auth/login" && request.method === "POST") {
    return login(request, env);
  }
  if (url.pathname === "/api/auth/logout" && request.method === "POST") {
    return logout(request, env);
  }
  if (url.pathname === "/api/auth/session" && request.method === "GET") {
    return getSession(request, env);
  }
  if (url.pathname === "/api/payment-links" && request.method === "POST") {
    return createPaymentLink(request, env);
  }
  if (url.pathname === "/api/payment-links" && request.method === "GET") {
    return listPaymentLinks(request, env);
  }
  if (url.pathname === "/api/stripe-status" && request.method === "GET") {
    return getStripeStatus(request, env);
  }
  if (url.pathname === "/api/webhooks/stripe" && request.method === "POST") {
    return webhookStripe(request, env);
  }

  if (url.pathname === "/api/analytics" && request.method === "GET") {
    return getAnalytics(request, env);
  }
  return jsonResponse(request, 404, { error: "not_found" });
}

const worker = {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      // Client failures (bad creds, 401s) never surface as 500s; a dependency
      // failure must be reported as an availability problem, not an auth error.
      if (err?.name === "DependencyError") {
        console.error("worker dependency failure:", err?.message || err);
        return jsonResponse(request, 503, { error: "service_unavailable" });
      }
      console.error("unhandled worker error:", err);
      return jsonResponse(request, 500, { error: "internal_error" });
    }
  },

  async scheduled(event, env) {
    try {
      await keepalivePing(env);
    } catch (err) {
      // The cron already fired — the failure must not crash the isolate, but
      // it must be loud in the logs.
      console.error("keepalive cron failed:", err?.message || err);
    }
  },
};

export default worker;
