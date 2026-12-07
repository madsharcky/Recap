// Auth (issue #53, brute-force protection #66, cookie hardening #67, CORS #65):
// httpOnly session cookie validated through this Worker — the SPA never talks
// to Supabase directly.

import { base64UrlEncode, base64UrlDecode, DependencyError, isDependencyFailure } from "./util.js";
import { jsonResponse } from "./http.js";
import { supabaseFetch, resolveOwnerTenant } from "./supabase.js";

const SESSION_COOKIE = "recap_session";
const SESSION_COOKIE_HOST_PREFIX = "__Host-recap_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days (shorter than the previous 30-day default)

function cookieNameFor(secure) {
  return secure ? SESSION_COOKIE_HOST_PREFIX : SESSION_COOKIE;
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

// Clears the in-isolate throttle counters. Test isolation only — the test
// suite's fresh-Worker-per-test trick cannot re-create this module's Map
// (the index entry statically imports it), so tests call this before each run.
export function clearLoginThrottleForTests() {
  loginFailures.clear();
}

function retryAfterSeconds(kind, value) {
  const entry = loginFailures.get(throttleKey(kind, value));
  if (!entry || entry.resetAt <= Date.now()) return 0;
  return Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
}

export async function login(request, env) {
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
export async function resolveSession(request, env) {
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

export async function getSession(request, env) {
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

export async function logout(request, env) {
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
