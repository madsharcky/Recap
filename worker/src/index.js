// Worker — one HTTP seam for all admin routes (issue #51).
// Auth (issue #53): login/logout/session. httpOnly session cookie, validated
// through this Worker — the SPA never talks to Supabase directly.
// Content-save, Payment Links, webhooks and the keep-alive cron land in their
// own slices.

const JSON_HEADERS = { "content-type": "application/json" };
const SESSION_COOKIE = "recap_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days (Supabase refresh rotates)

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
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return null;
}

function sessionCookie(session, { secure, clear }) {
  const value = clear ? "" : base64UrlEncode(JSON.stringify(session));
  const parts = [
    `${SESSION_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${clear ? 0 : SESSION_MAX_AGE_SECONDS}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function corsHeaders(request) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    vary: "origin",
  };
}

function jsonResponse(request, status, body, extraHeaders = {}) {
  const headers = { ...JSON_HEADERS, ...corsHeaders(request), ...extraHeaders };
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined || value === null) delete headers[key];
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function supabaseFetch(env, path, init = {}) {
  return fetch(`${env.SUPABASE_URL}${path}`, {
    ...init,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      ...(init.headers || {}),
    },
  });
}

// Resolve the owner's tenant for a Supabase auth user — the single lookup the
// panel trusts. Service role bypasses RLS; tenant isolation is enforced here by
// scoping every query (and rejecting anyone with no role). Both 'owner' (the
// tenant's real user) and 'developer' (the maintainer's testing account) get
// full panel access.
async function resolveOwnerTenant(env, authUserId) {
  const res = await supabaseFetch(
    env,
    `/rest/v1/users?auth_user_id=eq.${encodeURIComponent(authUserId)}&select=tenant_id,role,disabled_at`
  );
  if (!res.ok) return null;
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || (row.role !== "owner" && row.role !== "developer")) return null;
  // Deactivated (e.g. the developer account going live) — stays in the system,
  // loses access for this tenant.
  if (row.disabled_at) return null;
  return { tenant_id: row.tenant_id, role: row.role };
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

  const tokenRes = await supabaseFetch(env, "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!tokenRes.ok) return jsonResponse(request, 401, { error: "invalid_credentials" });
  const session = await tokenRes.json();
  const authUserId = session?.user?.id ?? session?.id;
  if (!authUserId || !session?.access_token || !session?.refresh_token) {
    return jsonResponse(request, 401, { error: "invalid_credentials" });
  }

  const tenant = await resolveOwnerTenant(env, authUserId);
  if (!tenant) return jsonResponse(request, 401, { error: "invalid_credentials" });

  const secure = new URL(request.url).protocol === "https:";
  const cookie = sessionCookie(
    { access_token: session.access_token, refresh_token: session.refresh_token },
    { secure, clear: false }
  );
  return jsonResponse(request, 200, { ok: true, tenant_id: tenant.tenant_id }, { "set-cookie": cookie });
}

async function getUser(env, accessToken) {
  const res = await supabaseFetch(env, "/auth/v1/user", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  return res.json();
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

  const tenant = await resolveOwnerTenant(env, user.id);
  if (!tenant) return null;
  return { user, tenant, session, refreshed };
}

async function getSession(request, env) {
  const resolved = await resolveSession(request, env);
  if (!resolved) return jsonResponse(request, 401, { error: "unauthenticated" });
  const { user, tenant, session, refreshed } = resolved;
  const extra = {};
  if (refreshed) {
    const secure = new URL(request.url).protocol === "https:";
    extra["set-cookie"] = sessionCookie(session, { secure, clear: false });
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

async function logout(request) {
  const secure = new URL(request.url).protocol === "https:";
  return jsonResponse(request, 200, { ok: true }, {
    "set-cookie": sessionCookie({}, { secure, clear: true }),
  });
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(request),
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "86400",
        },
      });
    }

    if (url.pathname === "/health") {
      return jsonResponse(request, 200, { ok: true });
    }
    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      return login(request, env);
    }
    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      return logout(request);
    }
    if (url.pathname === "/api/auth/session" && request.method === "GET") {
      return getSession(request, env);
    }

    return jsonResponse(request, 404, { error: "not_found" });
  },

  // weekly keepalive cron — placeholder until the keep-alive slice (issue #57).
  async scheduled() {},
};

export default worker;
