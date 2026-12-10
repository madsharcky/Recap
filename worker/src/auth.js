// Auth (issue #53, brute-force protection #66, cookie hardening #67, CORS #65):
// httpOnly session cookie validated through this Worker — the SPA never talks
// to Supabase directly.
//
// Session resolution, tenant lookup and the failure policy live in
// panel-context.js (issue #148) — this module keeps the login grant (no session
// yet), the logout/revocation path and the getSession response.

import { base64UrlDecode, DependencyError, isDependencyFailure } from "./util.js";
import { jsonResponse } from "./http.js";
import { supabaseFetch, resolveOwnerTenant } from "./supabase.js";
import { panelContext, readCookie, revokeSession, sessionCookieHeaders } from "./panel-context.js";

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

export async function getSession(request, env) {
  const ctx = await panelContext(request, env);
  if (!ctx) return jsonResponse(request, 401, { error: "unauthenticated" });
  const { user } = ctx.resolved;
  const extra = {};
  if (ctx.resolved.setCookie) extra["set-cookie"] = ctx.resolved.setCookie;
  return jsonResponse(
    request,
    200,
    {
      authenticated: true,
      tenant_id: ctx.tenant.tenant_id,
      user: { id: user.id, email: user.email },
    },
    extra
  );
}

export async function logout(request, env) {
  const secure = new URL(request.url).protocol === "https:";
  const raw = readCookie(request);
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
