// Behaviour tests for the Worker's Payment Links seam (issue #56). External
// behavior only: request in, response code + payload out. Supabase and Stripe
// are stubbed at the fetch boundary (no real network, no real credentials).

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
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
// Tenant row as the Worker now reads it (Stripe Connect fields, #73): no
// connected account by default — the plain single-account fallback.
const TENANT_ROW = {
  id: "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b",
  name: "RECAP Tours and Travel",
  slug: "recap-tours-and-travel",
  stripe_account: null,
  application_fee_percent: null,
};
// A tenant with a connected account: the destination-charge + application-fee path.
const CONNECTED_TENANT_ROW = {
  ...TENANT_ROW,
  stripe_account: "acct_test_456",
  application_fee_percent: 2.5,
};
// Tests mutate this; reset before each test.
let tenantRow = TENANT_ROW;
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
  tenantRow = TENANT_ROW;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function authSupabase() {
  return (url) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) {
      return [200, SESSION_BODY];
    }
    if (url.endsWith("/auth/v1/user")) {
      return [200, USER];
    }
    if (url.includes("/rest/v1/users")) {
      return [200, [TENANT]];
    }
    if (url.includes("/rest/v1/tenants")) {
      return [200, [tenantRow]];
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
}

async function getSessionCookie(env = ENV) {
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const loginRes = await worker.fetch(loginReq, env);
  const cookie = loginRes.headers.get("set-cookie").split(";")[0];
  return cookie;
}

function stubPaymentUrlSession(url, options) {
  if (url.endsWith("/auth/v1/token?grant_type=password")) {
    return [200, SESSION_BODY];
  }
  if (url.endsWith("/auth/v1/user")) return [200, USER];
  if (url.includes("/rest/v1/users")) return [200, [TENANT]];
  if (url.includes("/rest/v1/tenants")) return [200, [tenantRow]];
  // Supabase REST calls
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
    const id = decodeURIComponent(new URL(url).searchParams.get("id") ?? "").replace("eq.", "");
    return [200, [{ id, ...body }]];
  }
  if (url.includes("/rest/v1/payments") && !options.method) {
    return [200, [
      {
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
      },
    ]];
  }
  if (url.includes("/v1/payment_links") && !options.method) {
    return [200, { data: [
      {
        id: LINK_ID,
        object: "payment_link",
        active: true,
        url: "https://buy.stripe.com/c/test_jane",
        metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID, customer_id: CUSTOMER_ID },
      },
    ] }];
  }
  if (url.endsWith("/v1/payment_links") && options.method === "POST") {
    return [200, { id: LINK_ID, object: "payment_link", url: "https://buy.stripe.com/c/test_jane", active: true }];
  }
  throw new Error(`unexpected fetch: ${url} ${options.method}`);
}

test("POST /api/payment-links without a session — 401", async () => {
  stubFetch(authSupabase());
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 500 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 401);
});

test("POST /api/payment-links — creates the link, the customer and the pending payment row, returns the URL", async () => {
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();

  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 500, note: "Loop tour" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.url, "https://buy.stripe.com/c/test_jane");
  assert.equal(body.id, PAYMENT_ID);

  const stripeCall = calls.find((c) => c.url.endsWith("/v1/payment_links"));
  assert.ok(stripeCall, "expected a Stripe payment link creation call");
  assert.equal(stripeCall.options.method, "POST");
  assert.match(stripeCall.options.body, /line_items%5B0%5D%5Bprice_data%5D%5Bcurrency%5D=kes/i);
  assert.match(stripeCall.options.body, /line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=500/);
  assert.match(stripeCall.options.body, new RegExp("metadata%5Btenant_id%5D=" + encodeURIComponent(TENANT.tenant_id)));
  assert.match(stripeCall.options.body, new RegExp("metadata%5Bpayment_id%5D=" + encodeURIComponent(PAYMENT_ID)));

  const paymentUpdate = calls.find((c) => c.url.includes("/rest/v1/payments") && c.options.method === "PATCH");
  assert.ok(paymentUpdate, "expected the payment row to be patched with the link id");
  assert.match(paymentUpdate.options.body, /plink_test_123/);
});

test("POST /api/payment-links with missing contact — 400 (email OR phone required)", async () => {
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", amount: 500 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 400);
});

test("POST /api/payment-links with invalid amount — 400", async () => {
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: -5 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 400);
});

test("POST /api/payment-links when Stripe fails — 502, payment row marked failed", async () => {
  stubFetch((url, options) => {
    if (url.includes("/v1/payment_links")) return [402, { error: { message: "Stripe says no" } }];
    if (url.includes("/rest/v1/payments") && options.method === "PATCH") {
      const body = JSON.parse(options.body);
      const id = decodeURIComponent(new URL(url).searchParams.get("id") ?? "").replace("eq.", "");
      return [200, [{ id, ...body }]];
    }
    if (url.includes("/rest/v1/payments") && options.method === "POST") {
      const body = JSON.parse(options.body);
      return [201, [{ id: PAYMENT_ID, ...body }]];
    }
    if (url.includes("/rest/v1/customers") && options.method === "POST") {
      const body = JSON.parse(options.body);
      return [201, [{ id: CUSTOMER_ID, ...body }]];
    }
    return authSupabase()(url, options);
  });
  const cookie = await getSessionCookie();
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", phone: "+254700000000", amount: 300 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 502);
  const failPatch = calls.find(
    (c) => c.url.includes("/rest/v1/payments") && c.options.method === "PATCH"
  );
  assert.ok(failPatch, "expected the payment row to be marked failed");
  assert.match(failPatch.options.body, /"status":"failed"/);
});

test("GET /api/payment-links — 200, lists the tenant's links with payment status", async () => {
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/payment-links", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.length, 1);
  assert.equal(body[0].customer.name, "Jane");
  assert.equal(body[0].status, "pending");
  assert.equal(body[0].amount, 500);
  assert.equal(body[0].url, "https://buy.stripe.com/c/test_jane");
});

test("GET /api/payment-links — Stripe list failing — 502", async () => {
  stubFetch((url, options) => {
    if (url.includes("/v1/payment_links")) return [400, { error: { message: "stripe down" } }];
    return authSupabase()(url, options);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/payment-links", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 502);
});

test("GET /api/payment-links — links from other tenants are excluded", async () => {
  stubFetch((url, options) => {
    if (url.includes("/v1/payment_links") && !options.method) {
      return [200, { data: [
        { id: "plink_other", object: "payment_link", url: "https://buy.stripe.com/c/other", metadata: { tenant_id: "somebody-else" } },
        { id: LINK_ID, object: "payment_link", url: "https://buy.stripe.com/c/test_jane", metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID } },
      ] }];
    }
    if (url.includes("/rest/v1/payments") && !options.method) {
      return [200, [{ id: PAYMENT_ID, tenant_id: TENANT.tenant_id, customer_id: CUSTOMER_ID, link_id: LINK_ID, amount: 500, currency: "KES", status: "paid", created_at: "2026-11-30T10:00:00Z", paid_at: "2026-11-30T11:00:00Z", customers: { name: "Jane", email: "jane@example.com", phone: null, note: null } }]];
    }
    return authSupabase()(url, options);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/payment-links", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.length, 1);
  assert.equal(body[0].id, LINK_ID);
  assert.equal(body[0].status, "paid");
});

test("POST /api/webhooks/stripe — valid signature, checkout.session.completed marks the payment paid", async () => {
  let paymentUpdateBody = null;
  const event = {
    id: "evt_test_1",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_1", metadata: { payment_id: PAYMENT_ID, tenant_id: TENANT.tenant_id } } },
  };
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/payments") && options.method === "PATCH") {
      paymentUpdateBody = JSON.parse(options.body);
      return [200, [{ id: PAYMENT_ID, ...paymentUpdateBody }]];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });

  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto
    .createHmac("sha256", ENV.STRIPE_WEBHOOK_SECRET)
    .update(`${t}.${payload}`)
    .digest("hex");
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/stripe", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 200);
  assert.equal(paymentUpdateBody.status, "paid");
  assert.ok(paymentUpdateBody.paid_at, "expected paid_at to be set");
});

test("POST /api/payment-links — link metadata carries tenant_id, payment_id and customer_id", async () => {
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 500 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 201);
  const stripeCall = calls.find((c) => c.url.endsWith("/v1/payment_links"));
  assert.match(stripeCall.options.body, new RegExp("metadata%5Bcustomer_id%5D=" + encodeURIComponent(CUSTOMER_ID)));
});

test("POST /api/webhooks/stripe — bad signature — 400, no payment update", async () => {
  const payload = JSON.stringify({ id: "evt_x", type: "checkout.session.completed", data: { object: {} } });
  stubFetch(() => { throw new Error("no Supabase calls should happen"); });
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/stripe", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=bogus" },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 400);
});

test("POST /api/webhooks/stripe — no payment_id in metadata, records acknowledgment from session data", async () => {
  let insertedBody = null;
  const event = {
    id: "evt_test_2",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_2",
        amount_total: 500,
        currency: "kes",
        metadata: { tenant_id: TENANT.tenant_id, customer_id: CUSTOMER_ID },
      },
    },
  };
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/payments") && options.method === "POST") {
      insertedBody = JSON.parse(options.body);
      return [201, [{ id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", ...insertedBody }]];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", ENV.STRIPE_WEBHOOK_SECRET).update(`${t}.${payload}`).digest("hex");
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/stripe", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 200);
  assert.equal(insertedBody.tenant_id, TENANT.tenant_id);
  assert.equal(insertedBody.customer_id, CUSTOMER_ID);
  assert.equal(insertedBody.amount, 500);
  assert.equal(insertedBody.currency, "KES");
  assert.equal(insertedBody.status, "paid");
  assert.ok(insertedBody.paid_at);
});

test("POST /api/payment-links — connected tenant: link carries transfer_data destination and application_fee_percent", async () => {
  tenantRow = CONNECTED_TENANT_ROW;
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();

  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 500, note: "Loop tour" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 201);

  const stripeCall = calls.find((c) => c.url.endsWith("/v1/payment_links"));
  assert.ok(stripeCall, "expected a Stripe payment link creation call");
  assert.match(stripeCall.options.body, /transfer_data%5Bdestination%5D=acct_test_456/);
  assert.match(stripeCall.options.body, /application_fee_percent=2\.5/);
  assert.match(stripeCall.options.body, new RegExp("metadata%5Btenant_id%5D=" + encodeURIComponent(TENANT.tenant_id)));
});

test("POST /api/payment-links — connected tenant with no fee configured: destination only, no application_fee_percent", async () => {
  tenantRow = { ...CONNECTED_TENANT_ROW, application_fee_percent: null };
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();

  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", phone: "+254****0000", amount: 300 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 201);

  const stripeCall = calls.find((c) => c.url.endsWith("/v1/payment_links"));
  assert.match(stripeCall.options.body, /transfer_data%5Bdestination%5D=acct_test_456/);
  assert.doesNotMatch(stripeCall.options.body, /application_fee_percent/);
});

test("POST /api/payment-links — fallback tenant without connected account: plain link, no transfer_data", async () => {
  stubFetch(stubPaymentUrlSession); // default tenantRow — no stripe_account
  const cookie = await getSessionCookie();

  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 500 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 201);

  const stripeCall = calls.find((c) => c.url.endsWith("/v1/payment_links"));
  assert.doesNotMatch(stripeCall.options.body, /transfer_data/);
  assert.doesNotMatch(stripeCall.options.body, /application_fee_percent/);
});

test("GET /api/stripe-status — 200, shows the connected account and platform fee", async () => {
  tenantRow = CONNECTED_TENANT_ROW;
  stubFetch(stubPaymentUrlSession);
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/stripe-status", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.connected, true);
  assert.equal(body.stripe_account, "acct_test_456");
  assert.equal(body.application_fee_percent, 2.5);
});

test("GET /api/stripe-status — 200, reports not connected with the fallback single-account path", async () => {
  stubFetch(stubPaymentUrlSession); // default tenantRow — no connected account
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/stripe-status", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.connected, false);
  assert.equal(body.stripe_account, null);
  assert.equal(body.application_fee_percent, null);
});

test("GET /api/stripe-status — unauthenticated — 401", async () => {
  stubFetch(authSupabase());
  const res = await worker.fetch(
    new Request("https://worker.example/api/stripe-status"),
    ENV
  );
  assert.equal(res.status, 401);
});
