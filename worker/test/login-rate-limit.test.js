// Behaviour tests for the login brute-force throttle (issue #66). Same seam as the
// auth tests: request in, response out, Supabase stubbed at the fetch boundary.
// Each test imports a fresh Worker instance (query-string module URLs bypass the ESM
// cache) so the in-isolate counters never leak between tests.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
};
const USER = { id: "11111111-1111-1111-1111-111111111111", email: "owner@example.com" };
const TENANT = { tenant_id: "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b", role: "owner" };
const SESSION_BODY = { access_token: "test-access-token", refresh_token: "test-refresh-token", user: USER };

const MAX_FAILURES = 5;

let realFetch;
let calls;
let counter = 0;

async function freshWorker() {
  counter += 1;
  // The throttle counters live in the shared auth module (index.js statically
  // imports it, so the query-string trick cannot re-create it) — clear them
  // explicitly so each test's cohort starts fresh.
  const { clearLoginThrottleForTests } = await import("../src/auth.js");
  clearLoginThrottleForTests();
  const mod = await import(`../src/index.js?fresh=${counter}`);
  return mod.default;
}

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

function wrongCredentials() {
  return (url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [400, { error: "invalid_grant", error_description: "Invalid login credentials" }];
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
}

function loginReq(email, password = "wrong", ip = "203.0.113.1") {
  return new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify({ email, password }),
  });
}

beforeEach(() => {
  realFetch = globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("per-email throttle — bounded failures then 429, not 401, and no Supabase call on throttle", async () => {
  const worker = await freshWorker();
  stubFetch(wrongCredentials());

  for (let i = 0; i < MAX_FAILURES; i++) {
    const res = await worker.fetch(loginReq("owner@example.com"), ENV);
    assert.equal(res.status, 401, `attempt ${i + 1}`);
  }
  const tokenCallsBefore = calls.length;

  const res = await worker.fetch(loginReq("owner@example.com"), ENV);
  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.error, "too_many_attempts");
  assert.equal(res.headers.get("set-cookie"), null);
  assert.ok(Number(res.headers.get("retry-after")) > 0);
  // The throttle short-circuits before striking Supabase.
  assert.equal(calls.length, tokenCallsBefore);
});

test("per-IP throttle — different emails from one IP get 429 once the IP counter maxes out", async () => {
  const worker = await freshWorker();
  stubFetch(wrongCredentials());

  for (let i = 0; i < MAX_FAILURES; i++) {
    const res = await worker.fetch(loginReq(`attacker-${i}@example.com`, "wrong", "198.51.100.7"), ENV);
    assert.equal(res.status, 401, `attempt ${i + 1}`);
  }
  const res = await worker.fetch(loginReq("never-seen@example.com", "wrong", "198.51.100.7"), ENV);
  assert.equal(res.status, 429);
});

test("successful login resets that email's counter — a fresh cohort of failures is allowed", async () => {
  const worker = await freshWorker();
  // Fail 4 times, then succeed, then fail again: the post-success failures must not
  // reuse the pre-success counter.
  let mode = "fail";
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return mode === "ok" ? [200, SESSION_BODY] : [400, { error: "invalid_grant" }];
    }
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    throw new Error(`unexpected fetch: ${url}`);
  });

  for (let i = 0; i < MAX_FAILURES - 1; i++) {
    const res = await worker.fetch(loginReq("owner@example.com", "wrong", "203.0.113.9"), ENV);
    assert.equal(res.status, 401, `pre-success fail ${i + 1}`);
  }

  mode = "ok";
  const okRes = await worker.fetch(loginReq("owner@example.com", "hunter2", "203.0.113.9"), ENV);
  assert.equal(okRes.status, 200);

  mode = "fail";
  // Post-success failures from a fresh IP: the email counter was reset, so they
  // must see 401s (not the 429 the pre-success cohort would have hit).
  for (let i = 0; i < MAX_FAILURES - 1; i++) {
    const res = await worker.fetch(loginReq("owner@example.com", "wrong", "203.0.113.10"), ENV);
    assert.equal(res.status, 401, `post-success fail ${i + 1}`);
  }
});

test("429 does not leak whether the email exists — body is identical to a plain failure", async () => {
  const worker = await freshWorker();
  stubFetch(wrongCredentials());
  for (let i = 0; i < MAX_FAILURES; i++) {
    await worker.fetch(loginReq("ghost@example.com"), ENV);
  }
  const res = await worker.fetch(loginReq("ghost@example.com"), ENV);
  assert.equal(res.status, 429);
  const body = await res.json();
  // Generic body — nothing about emails, existence, or attempts left.
  assert.deepEqual(Object.keys(body), ["error"]);
  assert.equal(body.error, "too_many_attempts");
});
