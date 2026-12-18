// Behaviour tests for the /travel-information "How bookings run" step-by-step treatment (issue #176).
// Same pattern as the about-credentials/footer-spacing tests: pure file-content checks, no DOM, no browser.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/travel-information/page.tsx", import.meta.url), "utf8");
const content = readFileSync(new URL("../lib/content.ts", import.meta.url), "utf8");

test("the content module carries three honest booking steps (label + sub) for the booking section", () => {
  const block = content.match(/travelInformation:\s*\{[\s\S]*?\n  \},\n  faq:/);
  assert.ok(block, "expected the travelInformation block in lib/content.ts");
  assert.match(block[0], /bookingSteps:\s*\[/, "the booking steps must come from the content module");
  const steps = [...block[0].matchAll(/\{\s*label:\s*"([^"]+)",\s*sub:\s*"([^"]+)"\s*\}/g)];
  assert.equal(steps.length, 3, "expected exactly three booking steps (pick, chat, deposit)");
  assert.equal(steps[0][1], "Pick a tour");
  assert.equal(steps[1][1], "Chat on WhatsApp");
  assert.equal(steps[2][1], "Confirm with a deposit");
  for (const step of steps) {
    assert.ok(step[2].length > 0, `step "${step[1]}" must carry an honest one-line sub`);
  }
});

test("the page renders the booking section as a numbered step-by-step treatment with icons", () => {
  const shared = readFileSync(new URL("../components/booking-steps.tsx", import.meta.url), "utf8");
  assert.match(page, /<BookingSteps/, "the page must render the booking steps through the shared component");
  assert.match(shared, /<ol className="how__steps"/, "the shared component must render an <ol className=\"how__steps\">");
  assert.match(shared, /how__num/, "each step must be numbered");
  assert.match(shared, /how__ic/, "each step must carry a real icon");
});

test("the step copy comes from the content module, not from a page-local constant", () => {
  assert.match(page, /c\.bookingSteps/, "the page must render the booking steps from the content module");
  assert.doesNotMatch(page, /const HOW_STEPS/, "the travel-information page must not carry a page-local HOW_STEPS copy");
});

test("the not-final line stays an honest placeholder in the content module", () => {
  assert.match(content, /What is not final yet/, "the not-final heading must stay in the content module");
  assert.match(content, /confirmed per package/, "the not-final body must stay an honest placeholder");
});

test("the non-booking sections still render as .legal-item blocks", () => {
  assert.match(page, /className="legal-item"/, "the non-booking sections must keep the .legal-item treatment");
});

test("the booking block keeps the section copy from the content module (heading + body)", () => {
  assert.match(page, /section\.heading/, "the booking heading must come from the content module");
  assert.match(page, /section\.body/, "the booking body must come from the content module");
});
