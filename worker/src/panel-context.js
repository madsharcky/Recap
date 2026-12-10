// Panel context (issue #148) — the single seam for panel authentication.
// Owns: session cookie read, session refresh, owner-tenant lookup and the
// failure policy (503 on a dependency failure, 401 on a rejected session).
// Routes consume the shape returned here and never re-derive any of these
// rules; the Worker entry maps a thrown DependencyError to a 503.
//
// The login grant stays outside (no session yet). The webhook secret-key
// path stays separate (no user session) and shares only the tenant-loading
// code in supabase.js.

import { base64UrlEncode, base64UrlDecode, DependencyError, isDependencyFailure } from "./util.js";
import { supabaseFetch, resolveOwnerTenant } from "./supabase.js";

const SESSION_COOKIE = "recap_session";
const SESSION_COOKIE_HOST_PREFIX = "__Host-recap_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function cookieNameFor(secure) {
  return secure ? SESSION_COOKIE_HOST_PREFIX : SESSION_COOKIE;
}

function readCookie(request) {
  const header = request.headers.get("cookie") || "";
  // Prefer the current __Host- cookie; fall back to the legacy base-name
  // cookie (set before the __Host- hardening). The browser can carry BOTH
  // cookies at once — the stale legacy one must never win.
  for (const want of [SESSION_COOKIE_HOST_PREFIX, SESSION_COOKIE]) {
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

// All Set-Cookie headers a response carries: the current session cookie
// (new, refreshed or cleared) plus the obsolete legacy cookie.
export function sessionCookieHeaders(session, { secure, clear }) {
  const cookies = [sessionCookie(session, { secure, clear })];
  const legacy = legacyBaseCookieClear(secure);
  if (legacy) cookies.push(legacy);
  return cookies;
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

// Revoke the session server-side via Supabase (POST /auth/v1/logout with the
// access token — the API reference's UserAuth). Best-effort: any failure is
// swallowed so the cookie is always cleared. If the access token is already
// rejected (e.g. expired), refresh once and retry with the fresh token.
export async function revokeSession(env, session) {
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

// Resolve the session behind the request cookie, the owner's tenant and the
// JWT auth object routes consume. Returns null when the session is rejected
// (absent/unusable cookie, rejected refresh, deactivated or unprovisioned
// owner — the session is revoked server-side in the latter case). Throws
// DependencyError when a Supabase dependency fails with a 5xx, so the Worker
// maps it to a 503 instead of a misleading 401.
export async function panelContext(request, env) {
  const raw = readCookie(request);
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
    if (!refreshRes.ok) {
      if (isDependencyFailure(refreshRes)) throw new DependencyError(`refresh grant failed: ${refreshRes.status}`);
      return null;
    }
    let newSession;
    try {
      newSession = await refreshRes.json();
    } catch (err) {
      throw new DependencyError(`refresh grant returned invalid JSON: ${err?.message || err}`);
    }
    if (!newSession?.access_token || !newSession?.refresh_token) return null;
    user = await getUser(env, newSession.access_token);
    if (!user) return null;
    session = { access_token: newSession.access_token, refresh_token: newSession.refresh_token };
    refreshed = true;
  }

  const tenant = await resolveOwnerTenant(env, user.id, session.access_token);
  if (!tenant) {
    // Deactivated or unprovisioned — revoke the session server-side so the
    // stale tokens cannot be reused even if the row is reactivated later.
    await revokeSession(env, session);
    return null;
  }

  let setCookie = null;
  if (refreshed) {
    const secure = new URL(request.url).protocol === "https:";
    setCookie = sessionCookieHeaders(session, { secure, clear: false });
  }

  return {
    resolved: { user, session, refreshed, setCookie },
    tenant,
    userAuth: { token: session.access_token },
  };
}

export { readCookie, SESSION_COOKIE, SESSION_COOKIE_HOST_PREFIX };

// Headers a route spreads onto its response when the context refreshed the
// session — empty when nothing was refreshed. Keeps the set-cookie shape out
// of every route.
export function panelExtraHeaders(ctx) {
  return ctx?.resolved?.setCookie ? { "set-cookie": ctx.resolved.setCookie } : {};
}
