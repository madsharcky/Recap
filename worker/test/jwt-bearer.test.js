// Issue #70/#75 — tenant-scoped reads and writes go through PostgREST as the
// panel user's own JWT (publishable key + bearer token). The secret key is
// absent from panel paths; it survives only on the signature-verified webhook
// write and the tenant-less keepalive cron. This file walks the panel flow and
// asserts the header shape on every Supabase call.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
  STRIPE_SECRET_KEY: "sk_test_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_test_secret",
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
const CUSTOMER_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const PAYMENT_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const LINK_ID = "plink_test_123";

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

beforeEach(() => {
  realFetch = globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function getSessionCookie() {
  // Login once — the users lookup (a panel-path read) must go through the user's JWT.
  return async () => {
    const loginReq = new Request("https://worker.example/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
    });
    const loginRes = await worker.fetch(loginReq, ENV);
    assert.equal(loginRes.status, 200);
    return loginRes.headers.get("set-cookie").split(";")[0];
  };
}

function restCalls() {
  return calls.filter((c) => c.url.includes("/rest/v1/"));
}

function assertUserPath(call, tag) {
  const auth = call.options.headers.authorization;
  const apikey = call.options.headers.apikey;
  assert.equal(apikey, "test-publishable-key", `${tag}: apikey must be the publishable key`);
  assert.equal(auth, "Bearer test-access-token", `${tag}: authorization must be the user's access token`);
  assert.ok(!JSON.stringify(call.options).includes("test-secret-key"), `${tag}: secret key must not appear`);
}

test("login: the users-table lookup uses the user JWT — publishable key + bearer token", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) return [200, SESSION_BODY];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.includes("/rest/v1/tenants")) return [200, [{ id: TENANT.tenant_id, name: "RECAP Tours and Travel", slug: "recap-tours-and-travel", stripe_account: null, application_fee_percent: null }]];
    throw new Error(`unexpected fetch: ${url}`);
  });
  await getSessionCookie()();
  const usersCall = calls.find((c) => c.url.includes("/rest/v1/users"));
  assert.ok(usersCall, "expected a users lookup");
  assertUserPath(usersCall, "login users lookup");
});

test("session: /auth/v1/user and the users lookup both use the user JWT", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) return [200, SESSION_BODY];
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.includes("/rest/v1/tenants")) return [200, [{ id: TENANT.tenant_id, name: "RECAP Tours and Travel", slug: "recap-tours-and-travel", stripe_account: null, application_fee_percent: null }]];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const cookie = await getSessionCookie()();
  calls = []; // only the session request, not the login
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/session", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const userCall = calls.find((c) => c.url.endsWith("/auth/v1/user"));
  const usersCall = calls.find((c) => c.url.includes("/rest/v1/users"));
  assert.ok(userCall, "expected /auth/v1/user call");
  assert.ok(usersCall, "expected users lookup");
  assertUserPath(userCall, "/auth/v1/user");
  assertUserPath(usersCall, "session users lookup");
  // The secret key must never appear anywhere in the session path.
  for (const c of calls) {
    assert.ok(!JSON.stringify(c.options).includes("test-secret-key"), `secret key leaked in: ${c.url}`);
  }
});

test("POST /api/payment-links: customers + payments writes use the user JWT (no secret key)", async () => {
  stubFetch((url, options) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) return [200, SESSION_BODY];
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.includes("/rest/v1/tenants")) return [200, [{ id: TENANT.tenant_id, name: "RECAP Tours and Travel", slug: "recap-tours-and-travel", stripe_account: null, application_fee_percent: null }]];
    if (url.includes("/rest/v1/customers") && options.method === "POST") {
      const body = JSON.parse(options.body);
      return [201, [{ id: CUSTOMER_ID, ...body }]];
    }
    if (url.includes("/rest/v1/payments") && options.method === "POST") {
      const body = JSON.parse(options.body);
      return [201, [{ id: PAYMENT_ID, ...body }]];
    }
    if (url.includes("/rest/v1/payments") && options.method === "PATCH") {
      const body = JSON.parse(options.body);
      return [200, [{ id: PAYMENT_ID, ...body }]];
    }
    if (url.includes("/v1/payment_links") && options.method === "POST") {
      return [200, { id: LINK_ID, url: "https://buy.stripe.com/c/test" }];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const cookie = await getSessionCookie()();
  calls = [];

  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 500 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 201);

  const writes = restCalls().filter((c) => c.options.method === "POST" || c.options.method === "PATCH");
  assert.ok(writes.length >= 3, `expected customer insert + payment insert + payment patch, got ${writes.length}`);
  for (const c of writes) assertUserPath(c, `POST /api/payment-links write ${c.url}`);
  for (const c of calls) {
    assert.ok(!JSON.stringify(c.options).includes("test-secret-key"), `secret key leaked in: ${c.url}`);
  }
});

test("GET /api/payment-links: the payments read uses the user JWT", async () => {
  stubFetch((url, options) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) return [200, SESSION_BODY];
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.includes("/rest/v1/tenants")) return [200, [{ id: TENANT.tenant_id, name: "RECAP Tours and Travel", slug: "recap-tours-and-travel", stripe_account: null, application_fee_percent: null }]];
    if (url.includes("/rest/v1/payments") && !options.method) {
      return [200, [{
        id: PAYMENT_ID,
        tenant_id: TENANT.tenant_id,
        customer_id: CUSTOMER_ID,
        link_id: LINK_ID,
        amount: 500,
        currency: "KES",
        status: "pending",
        created_at: "2026-11-30T10:00:00Z",
        paid_at: null,
        customers: { name: "Jane", email: "jane@example.com", phone: null, note: null },
      }]];
    }
    if (url.includes("/v1/payment_links") && !options.method) {
      return [200, { data: [{ id: LINK_ID, url: "https://buy.stripe.com/c/test", metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID, customer_id: CUSTOMER_ID } }] }];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const cookie = await getSessionCookie()();
  calls = [];

  const res = await worker.fetch(
    new Request("https://worker.example/api/payment-links", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const paymentsCall = restCalls().find((c) => c.url.includes("/rest/v1/payments"));
  assert.ok(paymentsCall, "expected the payments read");
  assertUserPath(paymentsCall, "GET /api/payment-links read");
  for (const c of calls) {
    assert.ok(!JSON.stringify(c.options).includes("test-secret-key"), `secret key leaked in: ${c.url}`);
  }
});

test("session: an empty (RLS-filtered) users result refuses the session — 401", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) return [200, SESSION_BODY];
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [200, []]; // RLS filtered everything out
    throw new Error(`unexpected fetch: ${url}`);
  });
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  // Login must fail too (empty users result = unprovisioned = invalid credentials)
  const loginRes = await worker.fetch(loginReq, ENV);
  assert.equal(loginRes.status, 401);

  // A live cookie (minted in the normal flow, e.g. before the tenant row was
  // deleted/disabled) must also be refused at session time: /auth/v1/user
  // succeeds but the users lookup returns nothing.
  const cookieValue = Buffer.from(JSON.stringify({ access_token: "test-access-token", refresh_token: "test-refresh-token" }), "utf8")
    .toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const res = await worker.fetch(
    new Request("https://worker.example/api/auth/session", {
      headers: { cookie: `recap_session=${cookieValue}` },
    }),
    ENV
  );
  assert.equal(res.status, 401);
});

test("webhook: no user session — the contained secret-key write path", async () => {
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/payments") && options.method === "PATCH") {
      return [200, [{ id: PAYMENT_ID, ...JSON.parse(options.body) }]];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const event = {
    id: "evt_1",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_1", metadata: { payment_id: PAYMENT_ID, tenant_id: TENANT.tenant_id } } },
  };
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = await import("node:crypto").then((m) =>
    m.createHmac("sha256", ENV.STRIPE_WEBHOOK_SECRET).update(`${t}.${payload}`).digest("hex")
  );
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/stripe", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 200);
  const paymentsCall = restCalls()[0];
  assert.ok(paymentsCall, "expected the webhook payment patch");
  assert.equal(paymentsCall.options.headers.apikey, "test-secret-key");
  assert.equal(paymentsCall.options.headers.authorization, undefined, "secret key must NOT ride on the Authorization header");
  assert.ok(!calls.some((c) => String(c.options.headers.authorization || "").includes("test-access-token")), "the user bearer must not appear on webhook calls");
});
