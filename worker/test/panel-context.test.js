// Behaviour tests for the panel-context seam (issue #148): one interface —
// panelContext(request, env) — owning session cookie read, session refresh,
// owner-tenant lookup and the failure policy. Tests cross the interface with a
// fake fetch (Supabase stubbed at the fetch boundary), never individual routes.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { panelContext } from "../src/panel-context.js";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
};

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "owner@example.com" };
const TENANT = { tenant_id: "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b", role: "owner" };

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

function cookieValue({ access_token = "test-access-token", refresh_token = "test-refresh-token" } = {}) {
  return Buffer.from(JSON.stringify({ access_token, refresh_token }), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function req(cookie, url = "https://worker.example/api/anything") {
  return new Request(url, { headers: { cookie: `recap_session=${cookie}` } });
}

function okSupabase() {
  return (url) => {
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token"))
      return [200, { access_token: "fresh-access-token", refresh_token: "fresh-refresh-token" }];
    if (url.endsWith("/auth/v1/logout")) return [204, {}];
    throw new Error(`unexpected fetch: ${url}`);
  };
}

test("unauthenticated (no cookie) — null, no fetch issued", async () => {
  stubFetch(okSupabase());
  const ctx = await panelContext(new Request("https://worker.example/api/anything"), ENV);
  assert.equal(ctx, null);
  assert.equal(calls.length, 0);
});

test("valid session — resolved user/tenant/userAuth, no set-cookie", async () => {
  stubFetch(okSupabase());
  const ctx = await panelContext(req(cookieValue()), ENV);
  assert.ok(ctx);
  assert.equal(ctx.resolved.user.id, USER.id);
  assert.equal(ctx.resolved.refreshed, false);
  assert.equal(ctx.resolved.setCookie, null);
  assert.equal(ctx.tenant.tenant_id, TENANT.tenant_id);
  assert.equal(ctx.tenant.role, "owner");
  assert.equal(ctx.userAuth.token, "test-access-token");
});

test("expired access token, refresh succeeds — fresh session, refreshed flag and set-cookie", async () => {
  let userCalls = 0;
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) {
      userCalls += 1;
      if (userCalls === 1) return [401, { message: "token expired" }];
      return [200, USER];
    }
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token"))
      return [200, { access_token: "fresh-access-token", refresh_token: "fresh-refresh-token" }];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const ctx = await panelContext(req(cookieValue()), ENV);
  assert.ok(ctx);
  assert.equal(ctx.resolved.refreshed, true);
  assert.equal(ctx.userAuth.token, "fresh-access-token");
  assert.ok(Array.isArray(ctx.resolved.setCookie) && ctx.resolved.setCookie.length >= 1);
  assert.match(ctx.resolved.setCookie.join("; "), /recap_session=/i);
});

test("expired access token, refresh rejected — null", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [401, { message: "token expired" }];
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token"))
      return [400, { error: "invalid_grant" }];
    if (url.includes("/rest/v1/users")) return [200, [TENANT]];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const ctx = await panelContext(req(cookieValue()), ENV);
  assert.equal(ctx, null);
});

test("deactivated owner — null and the session is revoked server-side", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users"))
      return [200, [{ ...TENANT, disabled_at: "2026-12-01T00:00:00Z" }]];
    if (url.endsWith("/auth/v1/logout")) return [204, {}];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const ctx = await panelContext(req(cookieValue()), ENV);
  assert.equal(ctx, null);
  const logoutCalls = calls.filter((c) => c.url.endsWith("/auth/v1/logout"));
  assert.equal(logoutCalls.length, 1);
});

test("missing tenant row — null and the session is revoked server-side", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [200, []];
    if (url.endsWith("/auth/v1/logout")) return [204, {}];
    throw new Error(`unexpected fetch: ${url}`);
  });
  const ctx = await panelContext(req(cookieValue()), ENV);
  assert.equal(ctx, null);
  const logoutCalls = calls.filter((c) => c.url.endsWith("/auth/v1/logout"));
  assert.equal(logoutCalls.length, 1);
});

test("refresh dependency failure (5xx) — DependencyError, never a silent rejection", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [401, { message: "token expired" }];
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token"))
      return [500, { message: "gotrue down" }];
    throw new Error(`unexpected fetch: ${url}`);
  });
  await assert.rejects(
    () => panelContext(req(cookieValue()), ENV),
    (err) => err?.name === "DependencyError"
  );
});

test("user lookup dependency failure (5xx) — DependencyError", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [500, { message: "gotrue down" }];
    throw new Error(`unexpected fetch: ${url}`);
  });
  await assert.rejects(
    () => panelContext(req(cookieValue()), ENV),
    (err) => err?.name === "DependencyError"
  );
});

test("owner-tenant lookup dependency failure (5xx) — DependencyError", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [200, USER];
    if (url.includes("/rest/v1/users")) return [500, { message: "db down" }];
    throw new Error(`unexpected fetch: ${url}`);
  });
  await assert.rejects(
    () => panelContext(req(cookieValue()), ENV),
    (err) => err?.name === "DependencyError"
  );
});

test("refresh returns invalid JSON — DependencyError", async () => {
  stubFetch((url) => {
    if (url.endsWith("/auth/v1/user")) return [401, { message: "token expired" }];
    if (url.endsWith("/auth/v1/token?grant_type=refresh_token")) return [200, "not-json{"];
    throw new Error(`unexpected fetch: ${url}`);
  });
  await assert.rejects(
    () => panelContext(req(cookieValue()), ENV),
    (err) => err?.name === "DependencyError"
  );
});
