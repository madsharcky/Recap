// Behaviour tests for the settings seam (issue #129). POST /api/settings
// encrypts and stores the tenant's Paystack secret key; GET /api/settings
// reports configuration state only — the key never leaves the Worker.
// External behavior only: request in, response code + payload out. Supabase
// is stubbed at the fetch boundary.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import worker from "../src/index.js";

const MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
const TENANT_PLAIN = "***";
const TENANT_ID = "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  PAYSTACK_KEY_MASTER_KEY: MASTER_KEY,
};

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "owner@example.com" };
const TENANT = { tenant_id: TENANT_ID, role: "owner" };
const SESSION_BODY = {
  access_token: "test-access-token",
  refresh_token: "test-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  user: USER,
};

// Independent helper: decrypts with node:crypto (not the Worker's webcrypto),
// so expected values do not come from the implementation.
function decryptKey(stored, masterKey = Buffer.alloc(32, 7)) {
  const raw = Buffer.from(stored, "base64");
  assert.ok(raw.length >= 12 + 16, "ciphertext must be at least IV + tag");
  const iv = raw.slice(0, 12);
  const ct = raw.slice(12);
  const tag = ct.slice(ct.length - 16);
  const ciphertext = ct.slice(0, ct.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", masterKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

let tenantRow = {
  id: TENANT_ID,
  name: "RECAP Tours and Travel",
  slug: "recap-tours-and-travel",
  stripe_account: null,
  application_fee_percent: null,
  payment_provider: "paystack",
  paystack_secret_key: "gAAAAAAAAAAAAA=",
};
let calls;
let realFetch;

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

function stubSession() {
  return (url, options) => {
    if (url.endsWith("/auth/v1/token?grant_type=password")) return [200, SESSION_BODY];
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.includes("/rest/v1/tenants") && (!options.method || options.method === "GET")) return [200, [tenantRow]];
    if (url.includes("/rest/v1/tenants") && options.method === "PATCH") {
      const body = JSON.parse(options.body);
      return [200, [{ id: TENANT_ID, ...body }]];
    }
    throw new Error(`unexpected fetch: ${url} ${options.method}`);
  };
}

async function getSessionCookie() {
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const loginRes = await worker.fetch(loginReq, ENV);
  const cookie = loginRes.headers.get("set-cookie").split(";")[0];
  return cookie;
}

beforeEach(() => {
  realFetch = globalThis.fetch;
  tenantRow = {
    id: TENANT_ID,
    name: "RECAP Tours and Travel",
    slug: "recap-tours-and-travel",
    stripe_account: null,
    application_fee_percent: null,
    payment_provider: "paystack",
    paystack_secret_key: "gAAAAAAAAAAAAA=",
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function postSettings(body, cookie) {
  return new Request("https://worker.example/api/settings", {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

test("POST /api/settings — valid key: encrypts and stores the ciphertext, never the plaintext", async () => {
  stubFetch(stubSession());
  const cookie = await getSessionCookie();
  const res = await worker.fetch(postSettings({ paystack_secret_key: TENANT_PLAIN }, cookie), ENV);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.paystack_key_configured, true);
  assert.equal(body.paystack_secret_key, undefined);
  assert.ok(!JSON.stringify(body).includes(TENANT_PLAIN));

  const patch = calls.find((c) => c.url.includes("/rest/v1/tenants") && c.options.method === "PATCH");
  assert.ok(patch, "expected a PATCH to the tenants table");
  const stored = JSON.parse(patch.options.body);
  assert.ok(stored.paystack_secret_key, "expected a stored ciphertext");
  assert.notEqual(stored.paystack_secret_key, TENANT_PLAIN);
  assert.equal(decryptKey(stored.paystack_secret_key), TENANT_PLAIN);
  // The Worker writes through the caller's own JWT — RLS (tenants_update_own_tenant)
  // scopes the tenant, never the secret key.
  assert.equal(patch.options.headers.apikey, "test-publishable-key");
  assert.equal(patch.options.headers.authorization, "Bearer test-access-token");
});

test("POST /api/settings — missing/empty key — 400, no write", async () => {
  stubFetch(stubSession());
  const cookie = await getSessionCookie();
  for (const body of [{}, { paystack_secret_key: "" }, { paystack_secret_key: "   " }, { paystack_secret_key: 42 }]) {
    const res = await worker.fetch(postSettings(body, cookie), ENV);
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.error, "invalid_key");
  }
  assert.equal(calls.find((c) => c.options.method === "PATCH"), undefined);
});

test("POST /api/settings — absurdly long key — 400, no write", async () => {
  stubFetch(stubSession());
  const cookie = await getSessionCookie();
  const res = await worker.fetch(postSettings({ paystack_secret_key: "sk_test_" + "a".repeat(1000) }, cookie), ENV);
  assert.equal(res.status, 400);
  assert.equal(calls.find((c) => c.options.method === "PATCH"), undefined);
});

test("POST /api/settings — unauthenticated — 401, no write", async () => {
  stubFetch(stubSession());
  const res = await worker.fetch(postSettings({ paystack_secret_key: TENANT_PLAIN }, null), ENV);
  assert.equal(res.status, 401);
  assert.equal(calls.find((c) => c.options.method === "PATCH"), undefined);
});

test("POST /api/settings — encryption unavailable — 502, no write", async () => {
  stubFetch(stubSession());
  const cookie = await getSessionCookie();
  const envNoKey = { ...ENV };
  delete envNoKey.PAYSTACK_KEY_MASTER_KEY;
  const res = await worker.fetch(postSettings({ paystack_secret_key: TENANT_PLAIN }, cookie), envNoKey);
  assert.equal(res.status, 502);
  assert.equal(calls.find((c) => c.options.method === "PATCH"), undefined);
});

test("GET /api/settings — 200, key configured: reports true, never the key or ciphertext", async () => {
  stubFetch(stubSession());
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/settings", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.provider, "paystack");
  assert.equal(body.paystack_key_configured, true);
  assert.equal(body.paystack_secret_key, undefined);
  const raw = JSON.stringify(body);
  assert.ok(!raw.includes("gAAAAAAAAAAAAA="));
});

test("GET /api/settings — stripe tenant reports the stripe provider", async () => {
  tenantRow = { ...tenantRow, payment_provider: "stripe", stripe_account: "acct_test_123" };
  stubFetch(stubSession());
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/settings", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.provider, "stripe");
});

test("GET /api/settings — 200, key not set: reports false", async () => {
  tenantRow = { ...tenantRow, paystack_secret_key: null };
  stubFetch(stubSession());
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/settings", { headers: { cookie } }),
    ENV
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.paystack_key_configured, false);
});

test("GET /api/settings — unauthenticated — 401", async () => {
  stubFetch(stubSession());
  const res = await worker.fetch(new Request("https://worker.example/api/settings"), ENV);
  assert.equal(res.status, 401);
});
