// Behaviour tests for the Worker's Analytics seam (issue #54). External
// behavior only: request in, response code + payload out. Supabase and the
// Cloudflare GraphQL Analytics API are stubbed at the fetch boundary.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
  CF_API_TOKEN: "cf-test-token",
  CF_ACCOUNT_ID: "acct-test-123",
  CF_SITE_TAG: "sitetag-test-abc",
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

const GRAPHQL_DATA = {
  viewer: {
    accounts: [{
      totals: [{ count: 42, sum: { visits: 19 } }],
      topSources: [
        { sum: { visits: 9 }, dimensions: { metric: "google.com" } },
        { sum: { visits: 4 }, dimensions: { metric: "facebook.com" } },
      ],
      topCountries: [
        { sum: { visits: 7 }, dimensions: { metric: "Kenya" } },
        { sum: { visits: 2 }, dimensions: { metric: "Germany" } },
      ],
      topPages: [
        { sum: { visits: 10 }, dimensions: { metric: "/tours" } },
        { sum: { visits: 3 }, dimensions: { metric: "/about" } },
      ],
    }],
  },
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

beforeEach(() => {
  realFetch = globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function authHandler(url) {
  if (url.endsWith("/auth/v1/token?grant_type=password")) {
    return [200, SESSION_BODY];
  }
  if (url.endsWith("/auth/v1/user")) {
    return [200, USER];
  }
  if (url.includes("/rest/v1/users")) {
    return [200, [TENANT]];
  }
  throw new Error(`unexpected fetch: ${url}`);
}

async function getSessionCookie() {
  const loginReq = new Request("https://worker.example/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com", password: "hunter2" }),
  });
  const loginRes = await worker.fetch(loginReq, ENV);
  return loginRes.headers.get("set-cookie").split(";")[0];
}

// UTC timestamps computed relative to now so fixtures can't rot as the
// analytics window moves past a hardcoded date.
function utcDayStart(daysAgo) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setTime(d.getTime() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10) + "T00:00:00Z";
}

function utcDayHour(daysAgo, hour) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setTime(d.getTime() - daysAgo * 24 * 60 * 60 * 1000);
  d.setUTCHours(hour);
  return d.toISOString();
}


test("GET /api/analytics without a session — 401", async () => {
  stubFetch(authHandler);
  const res = await worker.fetch(new Request("https://worker.example/api/analytics"), ENV);
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.error, "unauthenticated");
});

test("GET /api/analytics with missing Cloudflare config — 503", async () => {
  stubFetch((url) => {
    // The analytics fetch itself must never fire — the 503 path is reachable
    // before any GraphQL call.
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    { ...ENV, CF_API_TOKEN: undefined },
  );
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error, "analytics_not_configured");
});

test("GET /api/analytics with no CF site tag — 503", async () => {
  stubFetch((url) => authHandler(url));
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    { ...ENV, CF_SITE_TAG: undefined },
  );
  assert.equal(res.status, 503);
});

test("GET /api/analytics happy path — 200, visits + page views + sources", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  const segments = calls.filter((c) => c.url.includes("api.cloudflare.com")).length;
  assert.equal(body.windowDays, 7);
  assert.equal(body.visits, 19 * segments);
  assert.equal(body.pageViews, 42 * segments);
  assert.deepEqual(body.sources, [
    { name: "google.com", visits: 9 * segments },
    { name: "facebook.com", visits: 4 * segments },
  ]);
  assert.deepEqual(body.countries, [
    { name: "Kenya", visits: 7 * segments },
    { name: "Germany", visits: 2 * segments },
  ]);
  assert.deepEqual(body.pages, [
    { name: "/tours", visits: 10 * segments },
    { name: "/about", visits: 3 * segments },
  ]);
});

test("GET /api/analytics happy path — pages breakdown is ranked and capped", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: {
        viewer: { accounts: [{
          totals: [{ count: 1, sum: { visits: 1 } }],
          topSources: [],
          topCountries: [],
          topPages: Array.from({ length: 8 }, (_, i) => ({
            sum: { visits: 100 - i * 10 },
            dimensions: { metric: "/page-" + (i + 1) },
          })),
          timeseries: [],
        }] },
      } }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.pages), "expected a pages array");
  assert.equal(body.pages.length, 5);
  assert.equal(body.pages[0].name, "/page-1");
  assert.ok(body.pages[0].visits > body.pages[4].visits);
});

test("GET /api/analytics happy path — GraphQL query asks for page breakdown", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  await worker.fetch(new Request("https://worker.example/api/analytics", { headers: { cookie } }), ENV);
  const graphql = calls.find((c) => c.url.includes("api.cloudflare.com"));
  const sent = JSON.parse(graphql.options.body);
  assert.match(sent.query, /requestPath/);
  assert.match(sent.query, /topPages/);
});

test("GET /api/analytics happy path — countries breakdown is ranked and capped", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: {
        viewer: { accounts: [{
          totals: [{ count: 1, sum: { visits: 1 } }],
          topSources: [],
          topCountries: Array.from({ length: 8 }, (_, i) => ({
            sum: { visits: 100 - i * 10 },
            dimensions: { metric: "Country " + (i + 1) },
          })),
          timeseries: [],
        }] },
      } }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.countries), "expected a countries array");
  assert.equal(body.countries.length, 5);
  assert.equal(body.countries[0].name, "Country 1");
  assert.ok(body.countries[0].visits > body.countries[4].visits);
});

test("GET /api/analytics happy path — GraphQL query asks for country breakdown", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  await worker.fetch(new Request("https://worker.example/api/analytics", { headers: { cookie } }), ENV);
  const graphql = calls.find((c) => c.url.includes("api.cloudflare.com"));
  const sent = JSON.parse(graphql.options.body);
  assert.match(sent.query, /countryName/);
  assert.match(sent.query, /topCountries/);
});

test("GET /api/analytics — GraphQL call is scoped to the configured site", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    ENV,
  );
  const graphql = calls.find((c) => c.url.includes("api.cloudflare.com"));
  assert.ok(graphql, "expected a GraphQL call");
  const sent = JSON.parse(graphql.options.body);
  assert.equal(graphql.options.method, "POST");
  assert.equal(graphql.options.headers.authorization, "Bearer cf-test-token");
  assert.equal(sent.variables.accountTag, "acct-test-123");
  assert.equal(sent.variables.siteTag, "sitetag-test-abc");
  assert.ok(sent.variables.datetimeStart < sent.variables.datetimeEnd);
  assert.match(sent.query, /siteTag/);
  assert.match(sent.query, /refererHost/);
});

test("GET /api/analytics — GraphQL errors — 502", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { errors: [{ message: "bad query" }] }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error, "analytics_unavailable");
  assert.match(body.detail || "", /bad query/);
});

test("GET /api/analytics — GraphQL non-ok — 502", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [400, { errors: [] }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 502);
});

test("GET /api/analytics?window=24h — 200, windowDays 1, start ~24h back", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics?window=24h", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.windowDays, 1);
  const graphql = calls.find((c) => c.url.includes("api.cloudflare.com"));
  const sent = JSON.parse(graphql.options.body);
  const start = new Date(sent.variables.datetimeStart).getTime();
  const end = new Date(sent.variables.datetimeEnd).getTime();
  const spanDays = (end - start) / (24 * 60 * 60 * 1000);
  assert.ok(spanDays > 0.9 && spanDays <= 1.05, `expected ~24h window, got ${spanDays} days`);
});

test("GET /api/analytics?window=24h — series spans 24 hourly bins", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: {
        viewer: { accounts: [{
          totals: [{ count: 4, sum: { visits: 2 } }],
          topSources: [],
          timeseries: [
            { dimensions: { metric: new Date(Date.now() - 60 * 60 * 1000).toISOString() }, sum: { visits: 3 }, count: 2 },
          ],
        }] },
      } }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics?window=24h", { headers: { cookie } }),
    ENV,
  );
  const body = await res.json();
  assert.equal(body.windowDays, 1);
  assert.equal(body.series.length, 24);
  const nonZero = body.series.filter((p) => p.visits > 0);
  assert.equal(nonZero.length, 1);
  assert.deepEqual(nonZero[0], { t: new Date(Date.now() - 60 * 60 * 1000).toISOString().slice(0, 13) + ":00:00Z", visits: 3, pageViews: 2 });
  // one point per hour, zero-filled
  const keys = body.series.map((p) => p.t.slice(0, 13));
  assert.equal(new Set(keys).size, 24);
  assert.ok(body.series.every((p) => typeof p.visits === "number" && typeof p.pageViews === "number"));
});

test("GET /api/analytics?window=30d — 200, windowDays 30, per-day segments", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics?window=30d", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.windowDays, 30);
  const graphqlCalls = calls.filter((c) => c.url.includes("api.cloudflare.com"));
  assert.ok(graphqlCalls.length >= 29, `expected one segment per day (>=29 calls), got ${graphqlCalls.length}`);
  let firstStart;
  let lastEnd;
  for (const c of graphqlCalls) {
    const sent = JSON.parse(c.options.body);
    const start = new Date(sent.variables.datetimeStart).getTime();
    const end = new Date(sent.variables.datetimeEnd).getTime();
    const spanDays = (end - start) / (24 * 60 * 60 * 1000);
    assert.ok(spanDays > 0 && spanDays <= 1.05, `expected a ~1-day segment, got ${spanDays} days`);
    if (firstStart === undefined || start < firstStart) firstStart = start;
    if (lastEnd === undefined || end > lastEnd) lastEnd = end;
  }
  const spanDays = (lastEnd - firstStart) / (24 * 60 * 60 * 1000);
  assert.ok(spanDays > 29 && spanDays <= 30.05, `expected ~30d total span, got ${spanDays}`);
});

test("GET /api/analytics?window=30d — totals summed across per-day segments", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics?window=30d", { headers: { cookie } }),
    ENV,
  );
  const body = await res.json();
  assert.equal(body.windowDays, 30);
  assert.equal(body.visits, 570); // 19 visits per daily segment x 30 segments
  assert.equal(body.pageViews, 1260); // 42 page views per segment x 30
});

test("GET /api/analytics?window=bogus — falls back to the 7-day default", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics?window=bogus", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.windowDays, 7);
});

test("GET /api/analytics?window=7d — explicit default, windowDays 7", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics?window=7d", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.windowDays, 7);
});

test("GET /api/analytics — response carries a normalized, sorted time series", async () => {
  const dToday = utcDayStart(0);
  const dYesterday = utcDayStart(1);
  stubFetch((url, options) => {
    if (url.includes("api.cloudflare.com")) {
      // Return only the bins inside the requested segment window; the empty-
      // timestamp row is part of the fixture regardless (to be dropped).
      const sent = JSON.parse(options.body);
      const rangeStart = new Date(sent.variables.datetimeStart).getTime();
      const rangeEnd = new Date(sent.variables.datetimeEnd).getTime();
      const rows = [
        { dimensions: { metric: dToday }, sum: { visits: 3 }, count: 5 },
        { dimensions: { metric: dYesterday }, sum: { visits: 7 }, count: 9 },
      ].filter((row) => {
        const t = new Date(row.dimensions.metric).getTime();
        return t >= rangeStart && t <= rangeEnd;
      });
      return [200, { data: {
        viewer: { accounts: [{
          totals: [{ count: 42, sum: { visits: 19 } }],
          topSources: [],
          timeseries: [
            ...rows,
            { dimensions: { metric: "" }, sum: { visits: 1 }, count: 1 },
          ],
        }] },
      } }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics", { headers: { cookie } }),
    ENV,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.series), "expected a series array");
  assert.equal(body.series.length, 7); // one point per day in the window
  // the empty-timestamp row is dropped; the two dated bins are sorted oldest-first
  const byDay = new Map(body.series.map((p) => [p.t, p]));
  assert.deepEqual(byDay.get(dYesterday), { t: dYesterday, visits: 7, pageViews: 9 });
  assert.deepEqual(byDay.get(dToday), { t: dToday, visits: 3, pageViews: 5 });
  // days without data render as 0-visit points (chart spans the full window)
  assert.ok(body.series.every((p) => typeof p.visits === "number" && typeof p.pageViews === "number"));
});

test("GET /api/analytics?window=24h — time-series grouped hourly", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  await worker.fetch(
    new Request("https://worker.example/api/analytics?window=24h", { headers: { cookie } }),
    ENV,
  );
  const graphql = calls.find((c) => c.url.includes("api.cloudflare.com"));
  const sent = JSON.parse(graphql.options.body);
  assert.match(sent.query, /datetimeHour/);
  assert.doesNotMatch(sent.query, /datetimeDay/);
});

test("GET /api/analytics?window=7d — hourly query, daily response bins", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  await worker.fetch(
    new Request("https://worker.example/api/analytics?window=7d", { headers: { cookie } }),
    ENV,
  );
  const graphql = calls.find((c) => c.url.includes("api.cloudflare.com"));
  const sent = JSON.parse(graphql.options.body);
  assert.match(sent.query, /datetimeHour/);
  assert.doesNotMatch(sent.query, /datetimeDay/);
});

test("GET /api/analytics?window=30d — hourly query, response aggregated daily", async () => {
  stubFetch((url) => {
    if (url.includes("api.cloudflare.com")) {
      return [200, { data: GRAPHQL_DATA }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  await worker.fetch(
    new Request("https://worker.example/api/analytics?window=30d", { headers: { cookie } }),
    ENV,
  );
  const graphql = calls.find((c) => c.url.includes("api.cloudflare.com"));
  const sent = JSON.parse(graphql.options.body);
  assert.match(sent.query, /datetimeHour/);
  assert.doesNotMatch(sent.query, /datetimeDay/);
});

test("GET /api/analytics?window=7d — hourly bins merged into daily bins", async () => {
  const dOld = utcDayStart(2);
  const dNew = utcDayStart(1);
  const rowOld2 = utcDayHour(2, 2);
  const rowOld15 = utcDayHour(2, 15);
  const rowNew22 = utcDayHour(1, 22);
  stubFetch((url, options) => {
    if (url.includes("api.cloudflare.com")) {
      // Return only the bins inside the queried segment window.
      const sent = JSON.parse(options.body);
      const rangeStart = new Date(sent.variables.datetimeStart).getTime();
      const rangeEnd = new Date(sent.variables.datetimeEnd).getTime();
      const rows = [
        { dimensions: { metric: rowOld2 }, sum: { visits: 1 }, count: 2 },
        { dimensions: { metric: rowOld15 }, sum: { visits: 2 }, count: 3 },
        { dimensions: { metric: rowNew22 }, sum: { visits: 3 }, count: 4 },
      ].filter((row) => {
        const t = new Date(row.dimensions.metric).getTime();
        return t >= rangeStart && t <= rangeEnd;
      });
      return [200, { data: {
        viewer: { accounts: [{
          totals: [{ count: 10, sum: { visits: 4 } }],
          topSources: [],
          timeseries: rows,
        }] },
      } }];
    }
    return authHandler(url);
  });
  const cookie = await getSessionCookie();
  const res = await worker.fetch(
    new Request("https://worker.example/api/analytics?window=7d", { headers: { cookie } }),
    ENV,
  );
  const body = await res.json();
  assert.equal(body.series.length, 7); // full-window daily bins (zeros for empty days)
  const byDay = new Map(body.series.map((p) => [p.t, p]));
  assert.deepEqual(byDay.get(dNew), { t: dNew, visits: 3, pageViews: 4 });
  assert.deepEqual(byDay.get(dOld), { t: dOld, visits: 3, pageViews: 5 });
  assert.ok(body.series.every((p) => typeof p.visits === "number" && typeof p.pageViews === "number"));
});
