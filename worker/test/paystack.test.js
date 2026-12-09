// Behaviour tests for the Worker's Paystack seam (issue #77). External
// behavior only: request in, response code + payload out. Supabase and Paystack
// are stubbed at the fetch boundary (no real network, no real credentials).
// Stripe is covered by payment-links.test.js and must not be affected.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import worker from "../src/index.js";

// 32-byte master key (base64) — the Worker's encryption key for the tenant's
// stored Paystack secret key. Test-only value; real value lives in the Worker
// secret store.
const MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
  STRIPE_SECRET_KEY: "sk_test_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_test_secret",
  PAYSTACK_KEY_MASTER_KEY: MASTER_KEY,
};

// The tenant key plaintext used throughout the tests (base64-free;
// the fixture encrypts it with the same node:crypto helper the tests expect).
const TENANT_PLAIN = "sk_tenant_key_123";

// Encrypts a payload exactly the way the Worker decrypts it — node:crypto,
// independently of the Worker's own webcrypto code — so the expected values
// do not come from the implementation.
function encryptKey(plaintext, masterKey = Buffer.alloc(32, 7)) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([iv, ct, cipher.getAuthTag()]).toString("base64");
}

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "owner@example.com" };
const TENANT = { tenant_id: "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b", role: "owner" };
// A Paystack tenant: the default tenant row with payment_provider=paystack.
const PAYSTACK_TENANT_ROW = {
  id: "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b",
  name: "RECAP Tours and Travel",
  slug: "recap-tours-and-travel",
  stripe_account: null,
  application_fee_percent: null,
  payment_provider: "paystack",
  paystack_secret_key: encryptKey(TENANT_PLAIN),
};
let tenantRow = PAYSTACK_TENANT_ROW;

const SESSION_BODY = {
  access_token: "test-access-token",
  refresh_token: "test-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  user: USER,
};

const CUSTOMER_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const PAYMENT_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const TX_REF = "7PVGX8MEk85tgeEpVDtD";
const AUTH_URL = "https://checkout.paystack.com/0peioxfhpn";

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
  tenantRow = PAYSTACK_TENANT_ROW;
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

function stubPaystackSession(url, options) {
  if (url.endsWith("/auth/v1/token?grant_type=password")) {
    return [200, SESSION_BODY];
  }
  if (url.endsWith("/auth/v1/user")) return [200, USER];
  if (url.includes("/rest/v1/users")) return [200, [TENANT]];
  if (url.includes("/rest/v1/tenants")) return [200, [tenantRow]];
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
        link_id: AUTH_URL,
        amount: 500,
        currency: "KES",
        status: "pending",
        created_at: "2026-12-06T10:00:00Z",
        paid_at: null,
        customers: { name: "Jane", email: "jane@example.com", phone: null, note: null },
      },
    ]];
  }
  if (url.endsWith("/transaction/initialize") && options.method === "POST") {
    const body = JSON.parse(options.body);
    assert.match(body.email, /@/);
    return [200, {
      status: true,
      message: "Authorization URL created",
      data: { authorization_url: AUTH_URL, access_code: "0peioxfhpn", reference: TX_REF },
    }];
  }
  throw new Error(`unexpected fetch: ${url} ${options.method}`);
}

test("POST /api/payment-links (paystack) — initializes a Paystack transaction, not Stripe", async () => {
  stubFetch(stubPaystackSession);
  const cookie = await getSessionCookie();

  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 500, note: "Loop tour" }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.url, AUTH_URL);
  assert.equal(body.id, PAYMENT_ID);

  const paystackCall = calls.find((c) => c.url.endsWith("/transaction/initialize"));
  assert.ok(paystackCall, "expected a Paystack transaction initialize call");
  assert.equal(paystackCall.options.method, "POST");
  // The tenant's stored (decrypted) key is used — never the old shared env key.
  assert.equal(paystackCall.options.headers.authorization, "Bearer " + TENANT_PLAIN);
  const sent = JSON.parse(paystackCall.options.body);
  assert.equal(sent.email, "jane@example.com");
  // Paystack KES subunit is the cent — multiply by 100 (500 KES -> 50000).
  assert.equal(sent.amount, "50000");
  assert.equal(sent.currency, "KES");
  const meta = JSON.parse(sent.metadata);
  assert.equal(meta.tenant_id, TENANT.tenant_id);
  assert.equal(meta.payment_id, PAYMENT_ID);
  assert.equal(meta.customer_id, CUSTOMER_ID);

  const stripeCall = calls.find((c) => c.url.includes("api.stripe.com"));
  assert.equal(stripeCall, undefined, "Stripe must not be called for a Paystack tenant");

  const paymentUpdate = calls.find((c) => c.url.includes("/rest/v1/payments") && c.options.method === "PATCH");
  assert.ok(paymentUpdate, "expected the payment row to be patched with the link id");
  assert.match(paymentUpdate.options.body, /checkout\.paystack\.com/);
});

test("POST /api/payment-links (paystack) — phone-only contact is refused before any write (Paystack requires an email)", async () => {
  stubFetch(stubPaystackSession);
  const cookie = await getSessionCookie();

  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", phone: "+254****0000", amount: 300 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "paystack_email_required");
  assert.equal(calls.find((c) => c.url.includes("/rest/v1/customers") && c.options.method === "POST"), undefined);
  assert.equal(calls.find((c) => c.url.includes("/rest/v1/payments") && c.options.method === "POST"), undefined);
  assert.equal(calls.find((c) => c.url.endsWith("/transaction/initialize")), undefined);
});

test("POST /api/payment-links (paystack) — Paystack failure — 502, payment row marked failed", async () => {
  stubFetch((url, options) => {
    if (url.endsWith("/transaction/initialize")) return [402, { status: false, message: "paystack says no" }];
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
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 300 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error, "paystack_failed");
  const failPatch = calls.find((c) => c.url.includes("/rest/v1/payments") && c.options.method === "PATCH");
  assert.ok(failPatch, "expected the payment row to be marked failed");
  assert.match(failPatch.options.body, /"status":"failed"/);
});

test("POST /api/payment-links (paystack) — no usable key — 502, visible failure, no initialize call", async () => {
  tenantRow = { ...PAYSTACK_TENANT_ROW, paystack_secret_key: null };
  stubFetch(stubPaystackSession);
  const cookie = await getSessionCookie();
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 300 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error, "paystack_key_missing");
  assert.equal(calls.find((c) => c.url.endsWith("/transaction/initialize")), undefined);
  const failPatch = calls.find((c) => c.url.includes("/rest/v1/payments") && c.options.method === "PATCH");
  assert.ok(failPatch, "expected the payment row to be marked failed");
  assert.match(failPatch.options.body, /"status":"failed"/);
});

test("POST /api/payment-links (paystack) — undecryptable key — 502, never falls back to the shared env key", async () => {
  tenantRow = { ...PAYSTACK_TENANT_ROW, paystack_secret_key: "***" };
  stubFetch(stubPaystackSession);
  const cookie = await getSessionCookie();
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 300 }),
  });
  const res = await worker.fetch(req, ENV);
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error, "paystack_key_missing");
  assert.equal(calls.find((c) => c.url.endsWith("/transaction/initialize")), undefined);
});

test("POST /api/payment-links (paystack) — encryption key unavailable — 502, visible failure", async () => {
  const envWithoutKey = { ...ENV };
  delete envWithoutKey.PAYSTACK_KEY_MASTER_KEY;
  stubFetch(stubPaystackSession);
  const cookie = await getSessionCookie();
  const req = new Request("https://worker.example/api/payment-links", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Jane", email: "jane@example.com", amount: 300 }),
  });
  const res = await worker.fetch(req, envWithoutKey);
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error, "paystack_key_missing");
  assert.equal(calls.find((c) => c.url.endsWith("/transaction/initialize")), undefined);
});

test("GET /api/payment-links (paystack) — 200, lists the tenant's payments from the table", async () => {
  stubFetch(stubPaystackSession);
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/payment-links", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.length, 1);
  assert.equal(body[0].id, PAYMENT_ID);
  assert.equal(body[0].status, "pending");
  assert.equal(body[0].url, AUTH_URL);
  assert.equal(body[0].customer.name, "Jane");
});

test("GET /api/stripe-status (paystack tenant) — 200, reports provider paystack", async () => {
  stubFetch(stubPaystackSession);
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/stripe-status", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.provider, "paystack");
  assert.equal(body.connected, true);
  assert.equal(body.paystack_key_configured, true);
  // The stored key must never reach a panel surface.
  assert.equal(body.paystack_secret_key, undefined);
  assert.ok(!JSON.stringify(body).includes("sk_tenant_key"));
});

test("POST /api/webhooks/paystack — valid signature, charge.success marks the payment paid", async () => {
  let paymentUpdateBody = null;
  const event = {
    event: "charge.success",
    data: {
      reference: TX_REF,
      amount: 50000,
      currency: "KES",
      metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID, customer_id: CUSTOMER_ID },
    },
  };
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/tenants")) return [200, [tenantRow]];
    if (url.includes("/rest/v1/payments") && options.method === "PATCH") {
      paymentUpdateBody = JSON.parse(options.body);
      return [200, [{ id: PAYMENT_ID, ...paymentUpdateBody }]];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });

  const payload = JSON.stringify(event);
  const sig = crypto.createHmac("sha512", TENANT_PLAIN).update(payload).digest("hex");
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": sig },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 200);
  assert.equal(paymentUpdateBody.status, "paid");
  assert.ok(paymentUpdateBody.paid_at, "expected paid_at to be set");
  // The tenant's own key, not a shared platform key, is used.
  const stripeCalls = calls.filter((c) => c.url.includes("api.stripe.com"));
  assert.equal(stripeCalls.length, 0);
});

test("POST /api/webhooks/paystack — bad signature — 400, no payment update", async () => {
  const event = {
    event: "charge.success",
    data: {
      reference: TX_REF,
      amount: 50000,
      currency: "KES",
      metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID },
    },
  };
  const payload = JSON.stringify(event);
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/tenants")) return [200, [tenantRow]];
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": "bogus" },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 400);
});


test("POST /api/webhooks/paystack — missing tenant_id — 400, no Supabase calls", async () => {
  const event = {
    event: "charge.success",
    data: {
      reference: TX_REF,
      amount: 50000,
      currency: "KES",
      metadata: { payment_id: PAYMENT_ID },
    },
  };
  const payload = JSON.stringify(event);
  const sig = crypto.createHmac("sha512", TENANT_PLAIN).update(payload).digest("hex");
  stubFetch(() => { throw new Error("no Supabase calls should happen"); });
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": sig },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "tenant_id_missing");
});

test("POST /api/webhooks/paystack — shared-key signature — 400, refused (no fallback)", async () => {
  const event = {
    event: "charge.success",
    data: {
      reference: TX_REF,
      amount: 50000,
      currency: "KES",
      metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID },
    },
  };
  const payload = JSON.stringify(event);
  // A signature made with the old shared platform key must never verify.
  const sig = crypto.createHmac("sha512", "sk_shared_platform_key").update(payload).digest("hex");
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/tenants")) return [200, [tenantRow]];
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": sig },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "bad_signature");
  assert.equal(calls.find((c) => c.url.includes("/rest/v1/payments")), undefined);
});

test("POST /api/webhooks/paystack — missing tenant row — 400, no payment update", async () => {
  const event = {
    event: "charge.success",
    data: {
      reference: TX_REF,
      amount: 50000,
      currency: "KES",
      metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID },
    },
  };
  const payload = JSON.stringify(event);
  const sig = crypto.createHmac("sha512", TENANT_PLAIN).update(payload).digest("hex");
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/tenants")) return [200, []];
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": sig },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "tenant_key_unavailable");
  assert.equal(calls.find((c) => c.url.includes("/rest/v1/payments")), undefined);
});

test("POST /api/webhooks/paystack — undecryptable stored key — 400, no payment update", async () => {
  const badRow = { ...PAYSTACK_TENANT_ROW, paystack_secret_key: "not-a-valid-ciphertext" };
  const event = {
    event: "charge.success",
    data: {
      reference: TX_REF,
      amount: 50000,
      currency: "KES",
      metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID },
    },
  };
  const payload = JSON.stringify(event);
  const sig = crypto.createHmac("sha512", TENANT_PLAIN).update(payload).digest("hex");
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/tenants")) return [200, [badRow]];
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": sig },
      body: payload,
    }),
    ENV
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "tenant_key_unavailable");
  assert.equal(calls.find((c) => c.url.includes("/rest/v1/payments")), undefined);
});

test("POST /api/webhooks/paystack — master key missing — 400, no payment update", async () => {
  const envNoMasterKey = { ...ENV };
  delete envNoMasterKey.PAYSTACK_KEY_MASTER_KEY;
  const event = {
    event: "charge.success",
    data: {
      reference: TX_REF,
      amount: 50000,
      currency: "KES",
      metadata: { tenant_id: TENANT.tenant_id, payment_id: PAYMENT_ID },
    },
  };
  const payload = JSON.stringify(event);
  const sig = crypto.createHmac("sha512", TENANT_PLAIN).update(payload).digest("hex");
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/tenants")) return [200, [tenantRow]];
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": sig },
      body: payload,
    }),
    envNoMasterKey
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "tenant_key_unavailable");
  assert.equal(calls.find((c) => c.url.includes("/rest/v1/payments")), undefined);
});

test("POST /api/webhooks/paystack — outside-the-panel acknowledgment insert (metadata only, no payment_id)", async () => {
  let insertedBody = null;
  const event = {
    event: "charge.success",
    data: {
      reference: "outside_panel_ref",
      amount: 50000,
      currency: "KES",
      metadata: { tenant_id: TENANT.tenant_id, customer_id: CUSTOMER_ID },
    },
  };
  stubFetch((url, options) => {
    if (url.includes("/rest/v1/tenants")) return [200, [tenantRow]];
    if (url.includes("/rest/v1/payments") && options.method === "POST") {
      insertedBody = JSON.parse(options.body);
      return [201, [{ id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", ...insertedBody }]];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  });
  const payload = JSON.stringify(event);
  const sig = crypto.createHmac("sha512", TENANT_PLAIN).update(payload).digest("hex");
  const res = await worker.fetch(
    new Request("https://worker.example/api/webhooks/paystack", {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": sig },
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
