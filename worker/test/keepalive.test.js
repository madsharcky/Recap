// Behaviour tests for the weekly keep-alive cron (issue #57). The cron must
// write a genuine heartbeat row to the tenant-less keepalive table — not a
// fake counter. Supabase is stubbed at the fetch boundary (same seam the
// production runtime uses). External behaviour only: what the Worker writes and
// does when the insert fails.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SECRET_KEY: "test-secret-key",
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

async function freshWorker() {
  // Query-string module URL bypasses the ESM cache so the tests stay isolated.
  const counter = Math.random();
  const mod = await import(`../src/index.js?keepalive=${counter}`);
  return mod.default;
}

beforeEach(() => {});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("scheduled writes a genuine heartbeat row (last_ping_at)", async () => {
  realFetch = globalThis.fetch;
  stubFetch(() => [201, { id: "row-1", last_ping_at: new Date().toISOString() }]);
  const worker = await freshWorker();
  await worker.scheduled({}, ENV, {});
  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.equal(call.url, "https://test.supabase.co/rest/v1/keepalive");
  assert.equal(call.options.method, "POST");
  assert.equal(call.options.headers.prefer, "return=minimal");
  // secret key on the apikey header only — never on Authorization (not a JWT)
  assert.equal(call.options.headers.apikey, "test-secret-key");
  assert.equal(call.options.headers.authorization, undefined);
  const body = JSON.parse(call.options.body);
  assert.ok(typeof body.last_ping_at === "string");
  assert.ok(!Number.isNaN(Date.parse(body.last_ping_at)), "last_ping_at must be a real timestamp");
  // ~now, and not a far-past or far-future value
  const age = Math.abs(Date.now() - Date.parse(body.last_ping_at));
  assert.ok(age < 60_000, `last_ping_at is stale (${age}ms off)`);
});

test("scheduled swallows a failed insert (stays loud, does not throw)", async () => {
  realFetch = globalThis.fetch;
  stubFetch(() => [500, { message: "boom" }]);
  const worker = await freshWorker();
  // Must not reject — the cron already fired; the failure is logged, not raised.
  await worker.scheduled({}, ENV, {});
  assert.equal(calls.length, 1);
});
