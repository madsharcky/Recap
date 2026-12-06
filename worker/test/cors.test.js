// Behaviour tests for the Worker's CORS allow-list (issue #65). External
// behavior only: request in, response code/headers out — Supabase stubbed at
// the fetch boundary like the other seam tests.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
};

let realFetch;
beforeEach(() => { realFetch = globalThis.fetch; });
afterEach(() => { globalThis.fetch = realFetch; });

// Only /health is exercised here — no Supabase dependency needed.
function stubFetch() {
  globalThis.fetch = async () => new Response("{}", { status: 200 });
}

const PROD = {
  url: "https://recap-worker.workers.dev/health",
  allowedOrigin: "https://judithskenya.pages.dev",
};

const DEV = {
  url: "http://127.0.0.1:8787/health",
  allowedOrigin: "http://localhost:3000",
};

test("production request — allow-listed origin gets ACAO + credentials + Vary, nothing for others", async () => {
  stubFetch();
  const ok = await worker.fetch(
    new Request(PROD.url, { headers: { origin: PROD.allowedOrigin } }),
    ENV
  );
  assert.equal(ok.headers.get("access-control-allow-origin"), PROD.allowedOrigin);
  assert.equal(ok.headers.get("access-control-allow-credentials"), "true");
  assert.match(ok.headers.get("vary") || "", /origin/i);

  const rejected = await worker.fetch(
    new Request(PROD.url, { headers: { origin: "https://evil.example" } }),
    ENV
  );
  assert.equal(rejected.headers.get("access-control-allow-origin"), null);
  assert.equal(rejected.headers.get("access-control-allow-credentials"), null);
  assert.equal(rejected.headers.get("vary"), null);
});

test("dev request — localhost allow-list, rejected origin gets nothing", async () => {
  stubFetch();
  const ok = await worker.fetch(
    new Request(DEV.url, { headers: { origin: DEV.allowedOrigin } }),
    ENV
  );
  assert.equal(ok.headers.get("access-control-allow-origin"), DEV.allowedOrigin);
  assert.equal(ok.headers.get("access-control-allow-credentials"), "true");

  const rejected = await worker.fetch(
    new Request(DEV.url, { headers: { origin: "https://judithskenya.pages.dev" } }),
    ENV
  );
  assert.equal(rejected.headers.get("access-control-allow-origin"), null);

  const otherHost = await worker.fetch(
    new Request(DEV.url, { headers: { origin: "http://example.com" } }),
    ENV
  );
  assert.equal(otherHost.headers.get("access-control-allow-origin"), null);
});

test("OPTIONS preflight — 204 with CORS headers for allow-listed origin, 204 without for others", async () => {
  stubFetch();
  const ok = await worker.fetch(
    new Request(PROD.url, {
      method: "OPTIONS",
      headers: { origin: PROD.allowedOrigin, "access-control-request-method": "POST" },
    }),
    ENV
  );
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("access-control-allow-origin"), PROD.allowedOrigin);
  assert.equal(ok.headers.get("access-control-allow-credentials"), "true");

  const rejected = await worker.fetch(
    new Request(PROD.url, {
      method: "OPTIONS",
      headers: { origin: "https://evil.example", "access-control-request-method": "POST" },
    }),
    ENV
  );
  assert.equal(rejected.status, 204);
  assert.equal(rejected.headers.get("access-control-allow-origin"), null);
  assert.equal(rejected.headers.get("access-control-allow-credentials"), null);
  assert.equal(rejected.headers.get("vary"), null);
  assert.equal(rejected.headers.get("access-control-allow-methods"), null);
});
