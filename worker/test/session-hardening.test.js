// Behaviour tests for the session-hardening slice (issue #69): __Host- cookie,
// shorter Max-Age, server-side revocation on logout and on the deactivation
// path, and 503-vs-401 separation between dependency and credential failures.
// Same seam as auth.test.js: real worker code, Supabase stubbed at fetch.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
};

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "owner@example.com" };
const TENANT = { tenant_id: "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b", role: "owner" };
const SESSION_BODY = {
  access_token: "test-access-token",
  refresh_token: "test-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  user: USER,
};

let realFetch;
let calls;

function stubFetch(handler) {
  calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const [status, body] = handler(String(url), options);
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
}

function okSupabase() {
  return (url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) return [200, SESSION_BODY];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token")) return [200, SESSION_BODY];
    if (url.endsWith("/auth/v1/logout")) return [204, {}];
    throw new Error(`unexpected fetch: ${url}`);
  };
}

function setCookieValue(response) {
  return response.headers.get("set-cookie");
}

function cookieValueOf(response) {
  const header = setCookieValue(response);
  return header ? header.split(";")[0] : null;
}

beforeEach(() => { realFetch = globalThis.fetch; });
afterEach(() => { globalThis.fetch = realFetch; });

async function loginCookie(stub = okSupabase()) {
  stubFetch(stub);
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 200, "login should succeed for setup");
  return cookieValueOf(res);
}

test("login sets a __Host- prefixed cookie with Secure, Path=/, HttpOnly, SameSite=Lax and a shorter Max-Age", async () => {
  stubFetch(okSupabase());
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 200);
  const cookie = setCookieValue(res);
  assert.match(cookie, /__host-recap_session=/i);
  assert.match(cookie, /secure/i);
  assert.match(cookie, /path=\//i);
  assert.match(cookie, /httponly/i);
  assert.match(cookie, /samesite=lax/i);
  const maxAge = Number(cookie.match(/max-age=(\d+)/i)?.[1]);
  assert.ok(maxAge > 0, "expected a Max-Age");
  assert.ok(maxAge < 30 * 24 * 60 * 60, "Max-Age should be shorter than the 30-day default");
});

test("logout revokes the session server-side (Supabase /logout with the access token) and clears the cookie", async () => {
  const cookie = await loginCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/logout", {
      method: "POST",
      headers: { cookie },
    }),
    ENV
  );
  assert.equal(res.status, 200);
  const logoutCalls = calls.filter((c) => c.url.endsWith("/auth/v1/logout"));
  assert.equal(logoutCalls.length, 1);
  assert.equal(logoutCalls[0].options.headers.authorization, "Bearer test-access-token");
  const cleared = setCookieValue(res);
  assert.match(cleared, /__host-recap_session=;/i);
  assert.match(cleared, /max-age=0/i);
});

test("logout clears the cookie even when server-side revocation fails", async () => {
  const cookie = await loginCookie();
  // Revocation dependency is down — logout must still succeed client-side.
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/logout")) return [500, { message: "boom" }];
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token")) return [500, { message: "boom" }];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/logout", {
      method: "POST",
      headers: { cookie },
    }),
    ENV
  );
  assert.equal(res.status, 200);
  assert.match(setCookieValue(res), /max-age=0/i);
});

test("login with a dependency failure (token endpoint 5xx) — 503 with a non-revealing body, no cookie", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [500, { message: "internal gotrue failure with sensitive detail" }];
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.ok(body.error, "expected an error code");
  assert.equal(body.error.length < 40, true);
  assert.doesNotMatch(JSON.stringify(body), /sensitive|gotrue|detail|stack|token/i);
  assert.equal(setCookieValue(res), null);
});

test("session with a dependency failure (users lookup 5xx) — 503, not a misleading 401", async () => {
  const cookie = await loginCookie();
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [500, { message: "db down" }];
    if (url.endsWith("/auth/v1/logout")) return [204, {}];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/session", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.ok(body.error);
  assert.doesNotMatch(JSON.stringify(body), /db down|stack|token/i);
});

test("session with a deactivated user — 401 and revokes the session server-side", async () => {
  const cookie = await loginCookie();
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) {
      return [200, [{ tenant_id: TENANT.tenant_id, role: "developer", disabled_at: "2026-12-01T00:00:00Z" }]];
    }
    if (url.endsWith("/auth/v1/logout")) return [204, {}];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/session", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 401);
  const logoutCalls = calls.filter((c) => c.url.endsWith("/auth/v1/logout"));
  assert.equal(logoutCalls.length, 1);
  assert.equal(logoutCalls[0].options.headers.authorization, "Bearer test-access-token");
});

test("wrong credentials stay 401 with the same body (invalid_credentials), never a 503", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [400, { error: "invalid_grant", error_description: "Invalid login credentials" }];
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "wrong" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "invalid_credentials" });
});

// ── Legacy-cookie hardening ──────────────────────────────────────────────
// The pre-__Host- deploy set a base-name cookie (recap_session). Browsers that
// carried that stale cookie through the __Host- cutover send BOTH cookies — the
// worker must read the fresh __Host- one and clear the stale one.

function encodeSessionCookie(session) {
  return Buffer.from(JSON.stringify(session), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function setCookieHeaders(res) {
  if (typeof res.headers.getSetCookie === "function") return res.headers.getSetCookie();
  // Fall back to the comma-joined get() for older runtimes.
  const joined = res.headers.get("set-cookie");
  return joined ? [joined] : [];
}

test("login response carries both the __Host- session cookie and the legacy-cookie clear", async () => {
  stubFetch(okSupabase());
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 200);
  const cookies = setCookieHeaders(res);
  assert.ok(
    cookies.some((c) => /__host-recap_session=/i.test(c) && !/max-age=0/i.test(c)),
    "expected the __Host- session cookie"
  );
  assert.ok(
    cookies.some((c) => /^recap_session=/i.test(c.trim()) && /max-age=0/i.test(c)),
    "expected the legacy base-name cookie cleared"
  );
});

test("session reads the fresh __Host- cookie even when a stale legacy cookie is sent alongside it", async () => {
  // Login first to get the fresh __Host- cookie (the browser's real post-login
  // state), then stub the session call to reject the stale token but accept the fresh one.
  stubFetch(okSupabase());
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const loginRes = await worker.fetch(loginReq, ENV);
  const fresh = setCookieHeaders(loginRes)
    .find((c) => /__host-recap_session=/i.test(c) && !/max-age=0/i.test(c))
    .split(";")[0];

  const staleValue = encodeSessionCookie({ access_token: "stale-access-token", refresh_token: "stale-refresh-token" });
  stubFetch((url, options = {}) => {
    const authz = options.headers?.authorization;
    if (url.endsWith("/auth/v1/user")) {
      if (authz === "Bearer stale-access-token") return [403, { message: "token is expired" }];
      return [200, USER];
    }
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    throw new Error(`unexpected fetch: ${url}`);
  });

  const req = new Request("https://worker.example/api/auth/session", {
    // The stale legacy cookie comes first, as a browser holding both cookies would send it.
    headers: { cookie: `recap_session=${staleValue}; ${fresh}` },
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 200, "fresh __Host- cookie must win over the stale legacy one");
  const body = await res.json();
  assert.equal(body.authenticated, true);
});
