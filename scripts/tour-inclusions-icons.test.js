// Behaviour tests for the icons on the /tours/[slug] "What is included" list (issue #179).
// Pure file-content checks, same pattern as the travel-steps / tour-card-link tests:
// the page renders an honest icon per inclusion item, the copy still comes from
// the content module, and the exclusions block stays the plain checklist.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/tours/[slug]/page.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const content = readFileSync(new URL("../lib/content.ts", import.meta.url), "utf8");

test("the inclusions list renders an honest icon per item", () => {
  assert.match(
    page,
    /<ul className="checklist inclusions">/,
    "the inclusions list must render with the inclusions treatment (ul.checklist inclusions)",
  );
  assert.match(page, /inclusions__icon/, "each inclusion must carry an icon badge");
  assert.match(
    page,
    /fill:\s*"none"[\s\S]*?stroke:\s*"currentColor"/,
    "the icons must be Lucide-style stroke SVGs (fill:none, stroke:currentColor)",
  );
});

test("the inclusions copy comes from the content module, not a page-local constant", () => {
  assert.match(page, /tour\.inclusions\.map\(/, "the page must render inclusion items from tour.inclusions");
  assert.doesNotMatch(
    page,
    /"Transport in a suitable/,
    "the page must not carry the inclusion items as page-local copy",
  );
  assert.doesNotMatch(
    page,
    /"Professional driver-guide service"/,
    "the page must not carry inclusion copy as page-local constants",
  );
});

test("the inclusions render as plain text next to the icon, one <li> per item", () => {
  assert.match(page, /tour\.inclusions[\s\S]*?<li[^>]*>[\s\S]*?<\/li>/, "the inclusions list must render one <li> per item");
});

test("the exclusions block stays the plain .checklist treatment (no icons)", () => {
  const block = page.slice(page.indexOf("exclusionsHeading"));
  assert.match(
    block,
    /<ul className="checklist">/,
    "the exclusions list must keep the plain .checklist treatment",
  );
  assert.doesNotMatch(
    block,
    /inclusions__icon/,
    "the exclusions list must not carry inclusion icons",
  );
});

test("the icons are chosen honestly by item content, never invented", () => {
  assert.match(
    page,
    /inclusionIcon|inclusionIconFor|iconForInclusion/,
    "the page must pick the icon from the item's own text",
  );
  assert.match(page, /Transport|transport/, "the icon mapper must match on the item's transport wording");
});

test("the stylesheet wires the inclusions list to the .how__ic treatment", () => {
  assert.match(css, /#inclusions\s+\.inclusions\s+li/, "the inclusions list must carry an li layout rule scoped to the section");
  assert.match(css, /#inclusions\s+\.inclusions\s+li[^}]*display:\s*flex/, "the inclusions li must lay the icon and text out in a row");
});

test("the content module still carries the honest inclusion copy", () => {
  assert.match(content, /inclusions:\s*\[/, "the content module must carry the inclusions list");
  assert.match(content, /Accommodation/, "the content module must carry the honest accommodation item");
});
