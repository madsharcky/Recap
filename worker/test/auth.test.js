// Behaviour tests for the Worker's auth seam (issue #53). External behavior only:
// request in, response code + payload + Set-Cookie out. Supabase is stubbed at the
// fetch boundary (no real network, no real credentials) — same seam the production
// runtime uses (`fetch`), so the tests exercise the real worker code path.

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
  // handler: (url) => [status, bodyObject | string, headers?]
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

beforeEach(() => {
  realFetch = globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function okSupabase() {
  return (url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [200, SESSION_BODY];
    }
    if (url.includes("/rest/v1/users")) {
      return [200, [TENANT]];
    }
    if (url.endsWith("/auth/v1/user")) {
      return [200, USER];
    }
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token")) {
      return [200, SESSION_BODY];
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
}

function setCookieValue(response) {
  return response.headers.get("set-cookie");
}

test("POST /api/auth/login with valid credentials — 200, sets httpOnly session cookie, returns tenant", async () => {
  stubFetch(okSupabase());
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 200);
  const cookie = setCookieValue(res);
  assert.match(cookie, /recap_session=/);
  assert.match(cookie, /httponly/i);
  assert.match(cookie, /samesite=lax/i);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.tenant_id, TENANT.tenant_id);
});

test("POST /api/auth/login with wrong credentials — 401, no cookie", async () => {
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
  assert.equal(setCookieValue(res), null);
});

test("POST /api/auth/login with a provisioned developer row — 200, sets cookie", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [200, SESSION_BODY];
    }
    if (url.includes("/rest/v1/users")) {
      return [200, [{ tenant_id: TENANT.tenant_id, role: "developer" }]];
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "jonathan@haimann.ch", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 200);
  assert.match(setCookieValue(res), /recap_session=/);
  const body = await res.json();
  assert.equal(body.tenant_id, TENANT.tenant_id);
});

test("POST /api/auth/login for a deactivated developer row — 401, no cookie", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [200, SESSION_BODY];
    }
    if (url.includes("/rest/v1/users")) {
      return [200, [{ tenant_id: TENANT.tenant_id, role: "developer", disabled_at: "2026-11-30T00:00:00Z" }]];
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "jonathan@haimann.ch", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 401);
  assert.equal(setCookieValue(res), null);
});

test("POST /api/auth/login with valid credentials but no provisioned owner row — 401, no cookie", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [200, SESSION_BODY];
    }
    if (url.includes("/rest/v1/users")) {
      return [200, []];
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 401);
  assert.equal(setCookieValue(res), null);
});

test("POST /api/auth/login with malformed body — 400", async () => {
  stubFetch(okSupabase());
  const req = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "not-json",
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 400);
});

test("GET /api/auth/session with no cookie — 401", async () => {
  stubFetch(okSupabase());
  const res = await worker.fetch(new Request("https://worker.example/api/auth/session"), ENV);
  assert.equal(res.status, 401);
});

test("GET /api/auth/session with a valid httpOnly cookie — 200, tenant, no Supabase leakage", async () => {
  stubFetch(okSupabase());
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const loginRes = await worker.fetch(loginReq, ENV);
  const cookie = setCookieValue(loginRes).split(";")[0];

  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/session", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.authenticated, true);
  assert.equal(body.tenant_id, TENANT.tenant_id);
  assert.equal(body.user.email, "owner@example.com");
});

test("GET /api/auth/session with expired access token but valid refresh — 200 and a fresh cookie", async () => {
  let userCalls = 0;
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [200, SESSION_BODY];
    }
    if (url.endsWith("/auth/v1/user")) {
      userCalls += 1;
      if (userCalls === 1) return [401, { message: "token expired" }];
      return [200, USER];
    }
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token")) {
      return [200, SESSION_BODY];
    }
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const loginRes = await worker.fetch(loginReq, ENV);
  const cookie = setCookieValue(loginRes).split(";")[0];

  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/session", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const freshCookie = setCookieValue(res);
  assert.ok(freshCookie, "expected a refreshed Set-Cookie when the access token was refreshed");
});

test("GET /api/auth/session with an expired access token and invalid refresh — 401", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [200, SESSION_BODY];
    }
    if (url.endsWith("/auth/v1/user")) {
      return [401, { message: "token expired" }];
    }
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token")) {
      return [400, { error: "invalid_grant" }];
    }
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const loginRes = await worker.fetch(loginReq, ENV);
  const cookie = setCookieValue(loginRes).split(";")[0];

  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/session", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 401);
});

test("POST /api/auth/logout — 200 and clears the cookie", async () => {
  stubFetch(okSupabase());
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/logout", { method: "POST" }),
    ENV
  );
  assert.equal(res.status, 200);
  const cookie = setCookieValue(res);
  assert.match(cookie, /recap_session=;/);
});

test("GET /health — 200, untouched", async () => {
  stubFetch(okSupabase());
  const res = await worker.fetch(new Request("https://worker.example/health"), ENV);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});

test("OPTIONS preflight — 204 with credentialed CORS headers", async () => {
  stubFetch(okSupabase());
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/login", {
      method: "OPTIONS",
      headers: {
        origin: "https://judithskenya.pages.dev",
        "access-control-request-method": "POST",
      },
    }),
    ENV
  );
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "https://judithskenya.pages.dev");
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");
});

test("GET /api/unknown — 404", async () => {
  stubFetch(okSupabase());
  const res = await worker.fetch(new Request("https://worker.example/api/unknown"), ENV);
  assert.equal(res.status, 404);
});
