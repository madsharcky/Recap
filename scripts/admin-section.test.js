// Behaviour tests for the admin SPA's panel-section seam (public/admin/section.js).
// Same fake-function pattern as admin-helpers.test.js — no DOM, no fetch.

import { test } from "node:test";
import assert from "node:assert/strict";
import section from "../public/admin/section.js";

const { createPanelSection, LOADING_LABEL, RETRY_LABEL, FAILURE_MESSAGE } = section;

function fakeApi(impl) {
  // impl: (callIndex) => Promise<res>
  const calls = [];
  return {
    calls,
    load: async () => {
      const call = calls.length;
      calls.push(call);
      return await impl(call);
    },
  };
}

test("a successful load renders the response and settles to success", async () => {
  const api = fakeApi(async () => ({ ok: true, status: 200, body: { visits: 42 } }));
  const rendered = [];
  const busy = [];
  const failures = [];
  const section1 = createPanelSection({
    load: api.load,
    render: (res) => rendered.push(res),
    onBusy: (b) => busy.push(b),
    onError: (fail) => failures.push(fail),
  });
  await section1.refresh();
  assert.equal(rendered.length, 1);
  assert.equal(rendered[0].body.visits, 42);
  assert.deepEqual(busy, [true, false]);
  assert.equal(failures.length, 0);
  assert.equal(section1.getState(), "success");
});

test("an unreachable response triggers onError and never renders data", async () => {
  const api = fakeApi(async () => ({ ok: false, status: 0, unreachable: true, body: null }));
  const rendered = [];
  const failures = [];
  const section1 = createPanelSection({
    load: api.load,
    render: (res) => rendered.push(res),
    onError: (fail) => failures.push(fail),
  });
  await section1.refresh();
  assert.equal(rendered.length, 0);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].message, FAILURE_MESSAGE);
  assert.equal(failures[0].retry instanceof Function, true);
  assert.equal(section1.getState(), "error");
});

test("retry re-runs the failing load and renders on success", async () => {
  const api = fakeApi(async (call) => (call === 0
    ? { ok: false, status: 0, unreachable: true, body: null }
    : { ok: true, status: 200, body: { visits: 7 } }));
  const rendered = [];
  const failures = [];
  const section1 = createPanelSection({
    load: api.load,
    render: (res) => rendered.push(res),
    onError: (fail) => failures.push(fail),
  });
  await section1.refresh();
  assert.equal(api.calls.length, 1);
  assert.equal(rendered.length, 0);
  await failures[0].retry();
  assert.equal(api.calls.length, 2);
  assert.equal(rendered.length, 1);
  assert.equal(rendered[0].body.visits, 7);
  assert.equal(section1.getState(), "success");
});

test("a second refresh while a load is in flight never races the first", async () => {
  let resolveLoad;
  const api = fakeApi(async () => {
    await new Promise((res) => { resolveLoad = res; });
    return { ok: true, status: 200, body: {} };
  });
  let renders = 0;
  const section1 = createPanelSection({
    load: api.load,
    render: () => { renders += 1; },
  });
  const first = section1.refresh();
  const second = section1.refresh();
  await new Promise((r) => setTimeout(r, 10));
  resolveLoad(undefined);
  await Promise.all([first, second]);
  assert.equal(api.calls.length, 1);
  assert.equal(renders, 1);
});

test("busy fires around every load — spinner on, spinner off, on failure too", async () => {
  const api = fakeApi(async (call) => (call === 0
    ? { ok: false, status: 0, unreachable: true, body: null }
    : { ok: true, status: 200, body: {} }));
  const busy = [];
  const section1 = createPanelSection({
    load: api.load,
    render: () => {},
    onBusy: (b) => busy.push(b),
  });
  await section1.refresh();
  await section1.retry();
  assert.deepEqual(busy, [true, false, true, false]);
});

test("an explicit failure message (per-section copy) overrides the default", async () => {
  const api = fakeApi(async () => ({ ok: false, status: 503, body: null }));
  const failures = [];
  const section1 = createPanelSection({
    load: api.load,
    render: () => {},
    failureMessage: (res) => (res && res.status === 503 ? "Analytics not configured." : FAILURE_MESSAGE),
    onError: (fail) => failures.push(fail),
  });
  await section1.refresh();
  assert.equal(failures[0].message, "Analytics not configured.");
  assert.equal(typeof LOADING_LABEL, "string");
  assert.equal(typeof RETRY_LABEL, "string");
});
