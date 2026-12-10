// Behaviour tests for the admin SPA's analytics view (public/admin/analytics.js).
// Fake DOM (fake elements) + the real section seam + the real pure helpers —
// no browser, no network. Same fake-DOM pattern as admin-section.test.js.

import { test } from "node:test";
import assert from "node:assert/strict";
import helpers from "../public/admin/helpers.js";
import section from "../public/admin/section.js";
import analytics from "../public/admin/analytics.js";
import links from "../public/admin/links.js";

const { createAnalyticsView } = analytics;

function makeEl(id) {
  const el = {
    id: id || "",
    className: "",
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    value: "",
    attrs: {},
    listeners: {},
    style: {},
    classList: {
      toggle(cls, on) {
        const classes = el.className.split(/\s+/).filter(Boolean);
        const i = classes.indexOf(cls);
        if (on) { if (i === -1) classes.push(cls); }
        else if (i !== -1) classes.splice(i, 1);
        el.className = classes.join(" ");
      },
    },
    setAttribute(k, v) { el.attrs[k] = v; },
    getAttribute(k) { return k in el.attrs ? el.attrs[k] : null; },
    removeAttribute(k) { delete el.attrs[k]; },
    addEventListener(type, fn) { (el.listeners[type] = el.listeners[type] || []).push(fn); },
    click() { (el.listeners.click || []).forEach((f) => f()); },
  };
  return el;
}

const ANALYTICS_IDS = [
  "analytics-visits", "analytics-pageviews", "analytics-sources",
  "analytics-countries", "analytics-pages", "analytics-window",
  "analytics-chart", "analytics-note", "analytics-retry",
];

function makeAnalyticsDom() {
  const els = {};
  for (const id of ANALYTICS_IDS) els[id] = makeEl(id);
  const buttons = ["24h", "7d", "30d"].map((w) => {
    const b = makeEl("btn-" + w);
    b.setAttribute("data-window", w);
    if (w === "7d") { b.classList.toggle("active", true); b.setAttribute("aria-pressed", "true"); }
    else b.setAttribute("aria-pressed", "false");
    return b;
  });
  const doc = {
    getElementById(id) { return els[id] || null; },
    querySelectorAll(sel) {
      return sel === "#analytics-window-selector button" ? buttons : [];
    },
  };
  return { doc, els, buttons };
}

function fakeApi(impl) {
  const calls = [];
  return {
    calls,
    api: async (path) => {
      calls.push(path);
      return await impl(path);
    },
  };
}

const GOOD_BODY = {
  windowDays: 7, visits: 12, pageViews: 30,
  sources: [{ name: "google.com", visits: 5 }],
  countries: [{ name: "Kenya", visits: 6 }],
  pages: [{ name: "/", visits: 9 }],
  series: [{ t: "2026-11-30T00:00:00Z", visits: 3, pageViews: 5 }],
};

test("a successful load renders stats, lists and chart; buttons re-enable", async () => {
  const { doc, els, buttons } = makeAnalyticsDom();
  const api = fakeApi(async () => ({ ok: true, status: 200, body: GOOD_BODY }));
  const view = createAnalyticsView({ document: doc, api: api, helpers, section });
  await view.refresh();
  assert.equal(els["analytics-visits"].textContent, "12");
  assert.equal(els["analytics-pageviews"].textContent, "30");
  assert.match(els["analytics-sources"].innerHTML, /Google/);
  assert.match(els["analytics-countries"].innerHTML, /Kenya/);
  assert.match(els["analytics-pages"].innerHTML, /\//);
  assert.match(els["analytics-chart"].innerHTML, /<svg/);
  assert.equal(els["analytics-note"].hidden, true);
  assert.ok(buttons.every((b) => !b.disabled));
  assert.equal(els["analytics-retry"].hidden, true);
  assert.match(api.calls[0], /window=7d/);
});

test("window buttons are disabled and the chart shows a spinner while a load is in flight", async () => {
  const { doc, els, buttons } = makeAnalyticsDom();
  let resolveLoad;
  const api = fakeApi(() => new Promise((res) => { resolveLoad = () => res({ ok: true, status: 200, body: GOOD_BODY }); }));
  const view = createAnalyticsView({ document: doc, api: api, helpers, section });
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(buttons.every((b) => b.disabled));
  assert.match(els["analytics-chart"].innerHTML, /analytics-chart-loading/);
  assert.equal(els["analytics-chart"].attrs["aria-busy"], "true");
  resolveLoad();
  await view.refresh();
  assert.ok(buttons.every((b) => !b.disabled));
  assert.equal(els["analytics-chart"].attrs["aria-busy"], undefined);
});

test("a failed load shows the failure note, re-enables buttons, and retry re-runs the load", async () => {
  const { doc, els, buttons } = makeAnalyticsDom();
  const calls = [];
  const api = {
    api: async (path) => {
      calls.push(path);
      return calls.length === 1
        ? { ok: false, status: 0, unreachable: true, body: null }
        : { ok: true, status: 200, body: GOOD_BODY };
    },
  };
  const view = createAnalyticsView({ document: doc, api: api, helpers, section });
  await view.refresh();
  assert.equal(els["analytics-visits"].textContent, "—");
  assert.match(els["analytics-note"].textContent, /unreachable/);
  assert.equal(els["analytics-note"].hidden, false);
  assert.ok(buttons.every((b) => !b.disabled));
  assert.equal(els["analytics-retry"].hidden, false);
  els["analytics-retry"].click();
  await view.refresh();
  assert.equal(calls.length, 2);
  assert.equal(els["analytics-visits"].textContent, "12");
  assert.equal(els["analytics-note"].hidden, true);
  assert.equal(els["analytics-retry"].hidden, true);
});

test("a 503 failure shows the not-configured copy from the Worker contract", async () => {
  const { doc, els } = makeAnalyticsDom();
  const api = fakeApi(async () => ({ ok: false, status: 503, body: null }));
  const view = createAnalyticsView({ document: doc, api: api, helpers, section });
  await view.refresh();
  assert.match(els["analytics-note"].textContent, /CF_API_TOKEN/);
});

test("switching windows re-renders with the new window and moves the active button", async () => {
  const { doc, els, buttons } = makeAnalyticsDom();
  const api = fakeApi(async () => ({ ok: true, status: 200, body: { ...GOOD_BODY, windowDays: 1 } }));
  const view = createAnalyticsView({ document: doc, api: api, helpers, section });
  await view.refresh();
  buttons[0].click(); // 24h
  await view.refresh();
  assert.match(api.calls[1], /window=24h/);
  assert.equal(buttons[0].attrs["aria-pressed"], "true");
  assert.equal(buttons[1].attrs["aria-pressed"], "false");
  assert.equal(els["analytics-window"].textContent, "Last 24 hours");
});

test("links view: failed list load clears the list and offers a retry that re-runs the load", async () => {
  const ids = ["link-form", "link-error", "link-result", "link-list", "link-list-error", "link-retry", "stripe-status"];
  const els = {};
  for (const id of ids) els[id] = makeEl(id);
  const doc = {
    getElementById(id) { return els[id] || null; },
    querySelectorAll() { return []; },
    createElement() { return makeEl(); },
  };
  const calls = [];
  const api = {
    api: async (path) => {
      calls.push(path);
      if (path === "/api/stripe-status") return { ok: true, status: 200, body: { provider: "paystack" } };
      return calls.filter((c) => c === "/api/payment-links").length === 1
        ? { ok: false, status: 0, unreachable: true, body: null }
        : { ok: true, status: 200, body: [{ status: "pending", amount: 10, customer: { name: "Jane", email: "jane@example.com" } }] };
    },
  };
  const view = links.createLinksView({ document: doc, api, helpers, section });
  await view.refresh();
  assert.equal(els["link-list"].innerHTML, "");
  assert.equal(els["link-list-error"].hidden, false);
  assert.equal(els["link-retry"].hidden, false);
  els["link-retry"].click();
  await view.refresh();
  assert.equal(els["link-list-error"].hidden, true);
  assert.equal(els["link-retry"].hidden, true);
  assert.match(els["link-list"].innerHTML, /Jane/);
});
