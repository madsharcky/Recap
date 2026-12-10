// Behaviour tests for the pure banner logic (scripts/banner.mjs).
// Same pattern as the footer-spacing tests: pure logic, no DOM, no browser.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEGAL_HREF,
  AUTO_DISMISS_MS,
  BANNER_COPY,
  isIdlePastAutoDismiss,
} from "./banner.mjs";

test("the banner links to the legal page", () => {
  assert.equal(LEGAL_HREF, "/legal");
});

test("the banner auto-disappears after 10 seconds", () => {
  assert.equal(AUTO_DISMISS_MS, 10000);
});

test("the banner states cookie-less analytics and links to /legal", () => {
  assert.match(BANNER_COPY.text, /cookie-less/i);
  assert.match(BANNER_COPY.text, /Cloudflare Web Analytics/);
  assert.equal(BANNER_COPY.linkHref, LEGAL_HREF);
  assert.ok(BANNER_COPY.linkLabel.length > 0);
});

test("the banner is informational, not a consent gate", () => {
  const text = `${BANNER_COPY.text} ${BANNER_COPY.linkLabel}`.toLowerCase();
  for (const word of ["accept", "consent", "agree", "allow cookies", "manage cookies"]) {
    assert.ok(!text.includes(word), `banner copy must not gate on consent (found "${word}")`);
  }
});

test("isIdlePastAutoDismiss is true at and past the threshold, false below it", () => {
  const now = 1_000_000;
  assert.equal(isIdlePastAutoDismiss(now, now, AUTO_DISMISS_MS), false, "no idle time yet");
  assert.equal(isIdlePastAutoDismiss(now + AUTO_DISMISS_MS - 1, now, AUTO_DISMISS_MS), false, "just under the threshold");
  assert.equal(isIdlePastAutoDismiss(now + AUTO_DISMISS_MS, now, AUTO_DISMISS_MS), true, "exactly at the threshold");
  assert.equal(isIdlePastAutoDismiss(now + AUTO_DISMISS_MS * 3, now, AUTO_DISMISS_MS), true, "well past the threshold");
});
