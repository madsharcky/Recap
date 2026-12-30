// Behaviour tests for the pure banner logic (scripts/banner.mjs).
// Same pattern as the footer-spacing tests: pure logic, no DOM, no browser.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEGAL_HREF,
  AUTO_DISMISS_MS,
  BANNER_COPY,
  BANNER_OK_LABEL,
} from "./banner.mjs";

test("the banner links to the legal page", () => {
  assert.equal(LEGAL_HREF, "/legal");
});

test("the banner auto-dismisses after 10 seconds", () => {
  assert.equal(AUTO_DISMISS_MS, 10000);
});

test("the banner states cookie-less analytics and links to /legal", () => {
  assert.match(BANNER_COPY.text, /cookie-less/i);
  assert.match(BANNER_COPY.text, /Cloudflare Web Analytics/);
  assert.equal(BANNER_COPY.linkHref, LEGAL_HREF);
  assert.ok(BANNER_COPY.linkLabel.length > 0);
});

test("the banner is informational, not a consent gate", () => {
  const text = `${BANNER_COPY.text} ${BANNER_COPY.linkLabel} ${BANNER_OK_LABEL}`.toLowerCase();
  for (const word of ["accept", "consent", "agree", "allow cookies", "manage cookies"]) {
    assert.ok(!text.includes(word), `banner copy must not gate on consent (found "${word}")`);
  }
});

test("the banner carries an OK dismiss label", () => {
  assert.equal(BANNER_OK_LABEL, "OK");
});
