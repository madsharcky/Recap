import { jsonResponse } from "./http.js";
import { panelContext, panelExtraHeaders } from "./panel-context.js";

// ── Analytics (issue #54) — Cloudflare Web Analytics ─────────────────────
// The Worker is the only seam; the SPA never talks to Cloudflare directly.
// Cloudflare's native Web Analytics numbers (visits, page views, sources) come
// from the GraphQL Analytics API — no custom events table, no client-side
// counters. The panel shows a selectable window of headline numbers (24h / 7d / 30d, default 7d).

const CF_GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";
const ANALYTICS_WINDOWS = { "24h": 1, "7d": 7, "30d": 30 };
const ANALYTICS_DEFAULT_WINDOW_DAYS = 7;
const TOP_SOURCES_LIMIT = 5;
const TOP_COUNTRIES_LIMIT = 5;
const TOP_PAGES_LIMIT = 5;

// Unknown or missing window keys fall back to the 7-day default — the panel
// must always render a window, never an empty one.
function analyticsWindowDays(url) {
  const key = String(url.searchParams.get("window") || "").toLowerCase();
  return ANALYTICS_WINDOWS[key] || ANALYTICS_DEFAULT_WINDOW_DAYS;
}

// The time-series query uses the hourly dimension for every window — the
// Analytics API has no daily dimension (datetimeDay is not in the schema) —
// then the Worker aggregates to daily bins in the response for the 7d/30d
// windows. One point per bin, sorted oldest-first.
function hourlyTimeseriesLimit(days) {
  return days * 24; // worst case: one non-empty hour per hour in the window
}

// Merge hourly bins into one point per hour for the last 24 hours (t = hour
// start, UTC) — filling empty hours with 0-visit points so the chart always
// spans the window and a window with no data renders the flat line at 0.
function fillHourlyBins(points) {
  const merged = new Map();
  for (const p of points) {
    const startOfHour = new Date(p.t);
    startOfHour.setUTCMinutes(0, 0, 0);
    const iso = startOfHour.toISOString().slice(0, 13) + ":00:00Z";
    const existing = merged.get(iso);
    if (existing) {
      existing.visits += p.visits;
      existing.pageViews += p.pageViews;
    } else {
      merged.set(iso, { t: iso, visits: p.visits, pageViews: p.pageViews });
    }
  }
  const end = new Date();
  end.setUTCMinutes(0, 0, 0);
  const start = new Date(end.getTime() - 23 * 60 * 60 * 1000);
  const series = [];
  for (let t = start.getTime(); t <= end.getTime(); t += 60 * 60 * 1000) {
    const iso = new Date(t).toISOString().slice(0, 13) + ":00:00Z";
    series.push(merged.get(iso) || { t: iso, visits: 0, pageViews: 0 });
  }
  return series;
}

// Merge hourly bins into UTC daily bins (t = day start), summing visits and
// page views — then emit one point per day for the WHOLE window (days
// without data become 0-visit points) so the graph always spans the window and
// an empty window renders as 0 visitors, not a misleading empty chart.
// Input is already sorted oldest-first.
function aggregateDailyBins(points, days) {
  const byDay = new Map();
  for (const p of points) {
    const day = p.t.slice(0, 10);
    const existing = byDay.get(day);
    if (existing) {
      existing.visits += p.visits;
      existing.pageViews += p.pageViews;
    } else {
      byDay.set(day, { t: day + "T00:00:00Z", visits: p.visits, pageViews: p.pageViews });
    }
  }
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  const series = [];
  for (let t = start.getTime(); t <= end.getTime(); t += 24 * 60 * 60 * 1000) {
    const day = new Date(t).toISOString().slice(0, 10);
    series.push(byDay.get(day) || { t: day + "T00:00:00Z", visits: 0, pageViews: 0 });
  }
  return series;
}

function analyticsQuery(days) {
  return `
  query Analytics(
    $accountTag: String!
    $siteTag: String!
    $datetimeStart: Time!
    $datetimeEnd: Time!
  ) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        totals: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: 1
        ) {
          count
          sum { visits }
        }
        topSources: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
              { refererHost_neq: "" }
            ]
          }
          limit: ${TOP_SOURCES_LIMIT}
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { metric: refererHost }
        }
        topCountries: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: ${TOP_COUNTRIES_LIMIT}
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { metric: countryName }
        }
        topPages: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: ${TOP_PAGES_LIMIT}
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { metric: requestPath }
        }
        timeseries: rumPageloadEventsAdaptiveGroups(
          filter: {
            AND: [
              { datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd }
              { siteTag: $siteTag }
            ]
          }
          limit: ${hourlyTimeseriesLimit(days)}
          orderBy: [datetimeHour_ASC]
        ) {
          dimensions { metric: datetimeHour }
          sum { visits }
          count
        }
      }
    }
  }
`;
}

// Cloudflare's ABR sampling collapses a monolithic 30-day query into a handful
// of estimated bins — the docs direct clients to query shorter ranges and
// aggregate client-side instead. Worse, a query whose window start falls
// before the site's data-availability start returns EMPTY even when bins exist
// later in the window (verified live: start < 2026-11-27T00:00:00Z → no rows).
// A weekly chunking scheme loses every bin inside a chunk that starts before
// that boundary, so windows are queried per day and aggregated client-side.
const ANALYTICS_CHUNK_DAYS = 1;

function analyticsSegments(days) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const segments = [];
  let cursor = start.getTime();
  while (cursor < end.getTime()) {
    const segmentEnd = new Date(Math.min(cursor + ANALYTICS_CHUNK_DAYS * 24 * 60 * 60 * 1000, end.getTime()));
    segments.push({ start: new Date(cursor), end: segmentEnd });
    cursor = segmentEnd.getTime();
  }
  return segments;
}

async function fetchAnalyticsChunk(env, start, end) {
  const { CF_API_TOKEN, CF_ACCOUNT_ID, CF_SITE_TAG } = env || {};
  const chunkDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));
  let res;
  try {
    res = await fetch(CF_GRAPHQL_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${CF_API_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({
        query: analyticsQuery(chunkDays),
        variables: {
          accountTag: CF_ACCOUNT_ID,
          siteTag: CF_SITE_TAG,
          datetimeStart: start.toISOString(),
          datetimeEnd: end.toISOString(),
        },
      }),
    });
  } catch (err) {
    throw new Error(String(err?.message || err).slice(0, 200));
  }
  if (!res.ok) throw new Error("graphql " + res.status);
  let json;
  try {
    json = await res.json();
  } catch {
    throw new Error("invalid JSON");
  }
  if (json?.errors?.length) {
    throw new Error(json.errors.map((e) => e?.message).filter(Boolean).join("; ").slice(0, 200));
  }
  const account = json?.data?.viewer?.accounts?.[0];
  return {
    totals: account?.totals?.[0],
    sources: Array.isArray(account?.topSources) ? account.topSources : [],
    countries: Array.isArray(account?.topCountries) ? account.topCountries : [],
    pages: Array.isArray(account?.topPages) ? account.topPages : [],
    timeseries: Array.isArray(account?.timeseries) ? account.timeseries : [],
  };
}

export async function getAnalytics(request, env) {
  const ctx = await panelContext(request, env);
  if (!ctx) return jsonResponse(request, 401, { error: "unauthenticated" });
  const extra = panelExtraHeaders(ctx);

  const { CF_API_TOKEN, CF_ACCOUNT_ID, CF_SITE_TAG } = env || {};
  if (!CF_API_TOKEN || !CF_ACCOUNT_ID || !CF_SITE_TAG) {
    return jsonResponse(request, 503, { error: "analytics_not_configured" }, extra);
  }

  const days = analyticsWindowDays(new URL(request.url));
  const segments = analyticsSegments(days);

  let results;
  try {
    results = await Promise.all(segments.map((s) => fetchAnalyticsChunk(env, s.start, s.end)));
  } catch (err) {
    return jsonResponse(request, 502, { error: "analytics_unavailable", detail: String(err?.message || err).slice(0, 200) }, extra);
  }

  const sourceMap = new Map();
  const countryMap = new Map();
  const pageMap = new Map();
  let visits = 0;
  let pageViews = 0;
  let hourlySeries = [];
  for (const r of results) {
    if (r.totals) {
      visits += r.totals?.sum?.visits ?? 0;
      pageViews += r.totals?.count ?? 0;
    }
    for (const row of r.sources) {
      const name = row?.dimensions?.metric || "(direct)";
      sourceMap.set(name, (sourceMap.get(name) || 0) + (row?.sum?.visits ?? 0));
    }
    for (const row of r.countries) {
      const name = row?.dimensions?.metric || "(unknown)";
      countryMap.set(name, (countryMap.get(name) || 0) + (row?.sum?.visits ?? 0));
    }
    for (const row of r.pages) {
      const name = row?.dimensions?.metric || "(unknown)";
      pageMap.set(name, (pageMap.get(name) || 0) + (row?.sum?.visits ?? 0));
    }
    for (const row of r.timeseries) {
      const t = row?.dimensions?.metric;
      if (typeof t !== "string" || t.length === 0) continue;
      hourlySeries.push({ t, visits: row?.sum?.visits ?? 0, pageViews: row?.count ?? 0 });
    }
  }

  const sources = Array.from(sourceMap.entries())
    .map(([name, v]) => ({ name, visits: v }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, TOP_SOURCES_LIMIT);

  const countries = Array.from(countryMap.entries())
    .map(([name, v]) => ({ name, visits: v }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, TOP_COUNTRIES_LIMIT);

  const pages = Array.from(pageMap.entries())
    .map(([name, v]) => ({ name, visits: v }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, TOP_PAGES_LIMIT);

  // One { t, visits, pageViews } point per bin, sorted oldest-first. The
  // 7d/30d windows aggregate hourly bins into daily bins here so the panel
  // always gets one point per day (the 24h window keeps hourly granularity).
  hourlySeries.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  const series = days <= 1 ? fillHourlyBins(hourlySeries) : aggregateDailyBins(hourlySeries, days);

  return jsonResponse(request, 200, {
    windowDays: days,
    visits,
    pageViews,
    sources,
    countries,
    pages,
    series,
  }, extra);
}
