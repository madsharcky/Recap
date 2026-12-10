// Contract tests for the PaymentProvider seam (issue #147). Both adapters —
// stripe and paystack — must satisfy the same interface:
//   createCharge(env, tenant, { amount, note, email, paymentId, customerId })
//     -> { url, linkId }
//   list(env, tenant, { tenantId, userAuth })
//     -> flat items: { id, link_id, url, amount, currency, status, created_at, paid_at, customer }
//   status(tenant) -> { provider, connected, ... }
//   verifyWebhook(env, tenant, rawBody, header) -> boolean
//   ackPaidEvent(env, event) -> void (the payments row is marked paid)
// The contract never imports route code — this is the adapter's external
// surface, stubbed at the fetch boundary.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { getProvider, ProviderListError } from "../src/payment-provider.js";

const PAYMENT_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const CUSTOMER_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const TENANT_ID = "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b";

const MASTER_KEY = Buffer.alloc(32, 7);
const TENANT_PLAIN = "«redacted:sk_…»";

function encryptKey(plaintext, masterKey = MASTER_KEY) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([iv, ct, cipher.getAuthTag()]).toString("base64");
}

const STRIPE_ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
  STRIPE_SECRET_KEY: "sk_test_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_test_secret",
};
const PAYSTACK_ENV = {
  ...STRIPE_ENV,
  PAYSTACK_KEY_MASTER_KEY: MASTER_KEY.toString("base64"),
};

const STRIPE_TENANT = {
  id: TENANT_ID,
  name: "RECAP Tours and Travel",
  slug: "recap-tours-and-travel",
  stripe_account: null,
  application_fee_percent: null,
  payment_provider: "stripe",
  paystack_secret_key: null,
};
const PAYSTACK_TENANT = {
  id: TENANT_ID,
  name: "RECAP Tours and Travel",
  slug: "recap-tours-and-travel",
  stripe_account: null,
  application_fee_percent: null,
  payment_provider: "paystack",
  paystack_secret_key: encryptKey(TENANT_PLAIN),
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

beforeEach(() => { realFetch = globalThis.fetch; });
afterEach(() => { globalThis.fetch = realFetch; });

function jsonBody(options) {
  return JSON.parse(options.body);
}

// ── Shared contract: create + list + status + verify + ack, for both adapters ──

function contract(name, adapter, { env, tenant, createHandler, listHandler, webhookPayload, webhookHeader }) {
  test(`${name}: createCharge returns a url and linkId`, async () => {
    stubFetch(createHandler);
    const result = await adapter.createCharge(env, tenant, {
      amount: 500, note: "Loop tour", email: "jane@example.com", paymentId: PAYMENT_ID, customerId: CUSTOMER_ID,
    });
    assert.ok(result.url, "expected a checkout URL");
    assert.ok(result.linkId, "expected a linkId");
  });

  test(`${name}: list returns flat items with the shared shape`, async () => {
    stubFetch(listHandler);
    const items = await adapter.list(env, tenant, { tenantId: TENANT_ID, userAuth: { token: "tok" } });
    assert.ok(Array.isArray(items) && items.length >= 1);
    for (const item of items) {
      for (const key of ["id", "link_id", "url", "amount", "currency", "status", "created_at", "paid_at", "customer"]) {
        assert.ok(key in item, `missing key: ${key}`);
      }
    }
    assert.ok(items[0]);
  });

  test(`${name}: status returns provider and connected state`, () => {
    const s = adapter.status(tenant);
    assert.equal(s.provider, name);
    assert.equal(typeof s.connected, "boolean");
  });

  test(`${name}: verifyWebhook accepts a valid signature and rejects an invalid one`, async () => {
    const valid = await adapter.verifyWebhook(env, tenant, webhookPayload, webhookHeader(webhookPayload));
    assert.equal(valid, true);
    const invalid = await adapter.verifyWebhook(env, tenant, webhookPayload, "t=0,v1=bogus");
    assert.equal(invalid, false);
  });

  test(`${name}: ackPaidEvent marks the payment paid`, async () => {
    stubFetch(listHandler);
    const event = {
      id: "evt_contract_1",
      type: name === "stripe" ? "checkout.session.completed" : "charge.success",
      event: name === "paystack" ? "charge.success" : undefined,
      data: name === "stripe"
        ? { object: { id: "cs_contract_1", amount_total: 500, currency: "kes", metadata: { tenant_id: TENANT_ID, customer_id: CUSTOMER_ID, payment_id: PAYMENT_ID } } }
        : { reference: "contract_ref", amount: 50000, currency: "KES", metadata: { tenant_id: TENANT_ID, customer_id: CUSTOMER_ID, payment_id: PAYMENT_ID } },
    };
    let patchBody = null;
    globalThis.fetch = async (url, options = {}) => {
      const [status, body] = url.includes("/rest/v1/payments") && options.method === "PATCH"
        ? [200, []]
        : listHandler(String(url), options);
      if (url.includes("/rest/v1/payments") && options.method === "PATCH") {
        patchBody = jsonBody(options);
        return new Response(JSON.stringify([{ id: PAYMENT_ID, ...patchBody }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    };
    await adapter.ackPaidEvent(env, event);
    assert.ok(patchBody, "expected the payments row to be patched");
    assert.equal(patchBody.status, "paid");
    assert.ok(patchBody.paid_at, "expected paid_at to be set");
  });
}

// ── Stripe adapter contract ────────────────────────────────────────────────

const stripeAdapter = getProvider("stripe");

const stripeCreateHandler = (url, options) => {
  if (url.endsWith("/v1/payment_links") && options.method === "POST") {
    return [200, { id: "plink_contract_1", object: "payment_link", url: "https://buy.stripe.com/c/contract" }];
  }
  throw new Error(`unexpected fetch: ${url} ${options.method}`);
};

const stripeListHandler = (url, options) => {
  if (url.includes("/v1/payment_links") && !options.method) {
    return [200, { data: [
      { id: "plink_contract_1", object: "payment_link", active: true, url: "https://buy.stripe.com/c/contract", metadata: { tenant_id: TENANT_ID, payment_id: PAYMENT_ID, customer_id: CUSTOMER_ID } },
    ] }];
  }
  if (url.includes("/rest/v1/payments") && !options.method) {
    return [200, [{
      id: PAYMENT_ID,
      tenant_id: TENANT_ID,
      customer_id: CUSTOMER_ID,
      link_id: "plink_contract_1",
      amount: 500,
      currency: "KES",
      status: "pending",
      created_at: "2026-11-30T10:00:00Z",
      paid_at: null,
      customers: { name: "Jane", email: "jane@example.com", phone: null, note: null },
    }]];
  }
  throw new Error(`unexpected fetch: ${url} ${options.method}`);
};

const stripeWebhookPayload = JSON.stringify({
  id: "evt_contract_stripe",
  type: "checkout.session.completed",
  data: { object: { id: "cs_contract_stripe", amount_total: 500, currency: "kes", metadata: { tenant_id: TENANT_ID, customer_id: CUSTOMER_ID, payment_id: PAYMENT_ID } } },
});

const stripeHeader = (payload) => {
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", STRIPE_ENV.STRIPE_WEBHOOK_SECRET).update(`${t}.${payload}`).digest("hex");
  return `t=${t},v1=${sig}`;
};

contract("stripe", stripeAdapter, {
  env: STRIPE_ENV,
  tenant: STRIPE_TENANT,
  createHandler: stripeCreateHandler,
  listHandler: stripeListHandler,
  webhookPayload: stripeWebhookPayload,
  webhookHeader: stripeHeader,
});

// ── Paystack adapter contract ──────────────────────────────────────────────

const paystackAdapter = getProvider("paystack");

const paystackCreateHandler = (url, options) => {
  if (url.endsWith("/transaction/initialize") && options.method === "POST") {
    return [200, {
      status: true,
      message: "Authorization URL created",
      data: { authorization_url: "https://checkout.paystack.com/0peioxfhpn", reference: "contract_ref" },
    }];
  }
  throw new Error(`unexpected fetch: ${url} ${options.method}`);
};

const paystackListHandler = (url, options) => {
  if (url.includes("/rest/v1/payments") && !options.method) {
    return [200, [{
      id: PAYMENT_ID,
      tenant_id: TENANT_ID,
      customer_id: CUSTOMER_ID,
      link_id: "https://checkout.paystack.com/0peioxfhpn",
      amount: 500,
      currency: "KES",
      status: "pending",
      created_at: "2026-11-30T10:00:00Z",
      paid_at: null,
      customers: { name: "Jane", email: "jane@example.com", phone: null, note: null },
    }]];
  }
  throw new Error(`unexpected fetch: ${url} ${options.method}`);
};

const paystackWebhookPayload = JSON.stringify({
  event: "charge.success",
  data: { reference: "contract_ref", amount: 50000, currency: "KES", metadata: { tenant_id: TENANT_ID, customer_id: CUSTOMER_ID, payment_id: PAYMENT_ID } },
});

const paystackHeader = (payload) => {
  return crypto.createHmac("sha512", TENANT_PLAIN).update(payload).digest("hex");
};

contract("paystack", paystackAdapter, {
  env: PAYSTACK_ENV,
  tenant: PAYSTACK_TENANT,
  createHandler: paystackCreateHandler,
  listHandler: paystackListHandler,
  webhookPayload: paystackWebhookPayload,
  webhookHeader: paystackHeader,
});

// ── Dispatch ───────────────────────────────────────────────────────────────

test("getProvider falls back to stripe for an unsupported/missing provider", () => {
  assert.equal(getProvider("stripe").name, "stripe");
  assert.equal(getProvider("paystack").name, "paystack");
  assert.equal(getProvider("bogus").name, "stripe");
  assert.equal(getProvider(undefined).name, "stripe");
  assert.equal(getProvider(null).name, "stripe");
});

test("ProviderListError carries the panel error code", () => {
  const err = new ProviderListError("stripe_unavailable");
  assert.equal(err.panelError, "stripe_unavailable");
});
