// Behaviour tests for the shared booking-steps treatment (issue: deduplicate booking-step treatment).
// Pure file-content checks, same pattern as the travel-steps / tour-inclusions-icons tests:
// the three booking steps come from the content module in BOTH pages, the icons are declared
// once in the shared component, and the copy is not re-declared per page.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const travel = readFileSync(new URL("../app/travel-information/page.tsx", import.meta.url), "utf8");
const content = readFileSync(new URL("../lib/content.ts", import.meta.url), "utf8");
const shared = readFileSync(new URL("../components/booking-steps.tsx", import.meta.url), "utf8");

test("the shared booking-steps module renders the step treatment with a keyword-matched icon map", () => {
  assert.match(
    shared,
    /<ol className="how__steps"/,
    "the shared module must render the how__steps <ol>",
  );
  assert.match(shared, /how__text/, "the shared module must render the step text");
  assert.match(shared, /how__label/, "the shared module must render the step label");
  assert.match(shared, /how__sub/, "the shared module must render the step sub");
  assert.match(shared, /how__badge/, "the shared module must render the badge");
  assert.match(shared, /how__num/, "the shared module must number the step");
  assert.match(shared, /how__ic/, "the shared module must render the icon");
  assert.match(
    shared,
    /\/pick|\/chat|\/whatsapp|\/deposit|\/payment/i,
    "the icon mapper must match on the step's own wording (pick / chat / deposit)",
  );
});

test("the shared module does not carry page-local booking copy or per-page icons", () => {
  assert.doesNotMatch(
    shared,
    /"Pick a tour"|"Chat on WhatsApp"|"Confirm with a deposit"/,
    "the booking step copy must live in the content module, not the shared component",
  );
});

test("the home page renders the booking steps from the content module via the shared component", () => {
  assert.match(
    home,
    /BookingSteps/,
    "the home page must consume the shared booking-steps component",
  );
  assert.match(
    home,
    /COPY\.travelInformation\.bookingSteps|c\.bookingSteps/,
    "the home page must render the booking steps from the content module",
  );
  assert.doesNotMatch(home, /const HOW_STEPS/, "the home page must not carry a page-local HOW_STEPS copy");
  assert.doesNotMatch(home, /<circle cx="12" cy="12" r="10"/, "the home page must not declare the booking icons inline");
});

test("the travel-information page renders the booking steps from the content module via the shared component", () => {
  assert.match(
    travel,
    /BookingSteps/,
    "the travel-information page must consume the shared booking-steps component",
  );
  assert.match(
    travel,
    /c\.bookingSteps/,
    "the travel-information page must render the booking steps from the content module",
  );
  assert.doesNotMatch(travel, /const BOOKING_ICONS/, "the travel-information page must not carry page-local icons");
  assert.doesNotMatch(travel, /<circle cx="12" cy="12" r="10"/, "the travel-information page must not declare the booking icons inline");
});

test("both pages render the same three step copy from the content module (single source of truth)", () => {
  const block = content.match(/travelInformation:\s*\{[\s\S]*?\n  \},\n  faq:/);
  assert.ok(block, "expected the travelInformation block in lib/content.ts");
  const steps = [...block[0].matchAll(/\{\s*label:\s*"([^"]+)",\s*sub:\s*"([^"]+)"\s*\}/g)];
  assert.equal(steps.length, 3, "expected exactly three booking steps");
  for (const label of ["Pick a tour", "Chat on WhatsApp", "Confirm with a deposit"]) {
    assert.ok(
      steps.some((s) => s[1] === label),
      `the content module must carry "${label}"`,
    );
  }
  assert.equal(home.includes("Pick a tour"), false, "the home page must not re-declare the label copy");
  assert.equal(travel.includes("Pick a tour"), false, "the travel-information page must not re-declare the label copy");
});
