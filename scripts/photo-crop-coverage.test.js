// Behaviour tests for the photo-crop check in the gate's consistency script
// (issue #184, ticket 2). The check guards the #178 class: a cover-fit source in
// a cell clamped short — the source shows whole at naturalH = width * nh / nw,
// a cell shorter than 80% of that is cut off. Hero/full-bleed cells are
// deliberately excluded from the check; split cells (a cover-fit photograph in a
// grid row clamped by its sibling column, or a phone max-height band) are the
// same class and must stay covered.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(
  new URL("../.agents/skills/design-taste-frontend/scripts/consistency.mjs", import.meta.url),
  "utf8",
);

function exclusionList() {
  const m = src.match(/fit === 'cover' && !el\.closest\('([^']+)'\)/);
  assert.ok(m, "the photo-crop guard with its exclusion list must exist in the source");
  return m[1];
}

test("the photo-crop exclusion list keeps the deliberate hero/full-bleed cells", () => {
  const exclusions = exclusionList();
  assert.match(exclusions, /\.hero\b/, "hero cells must stay excluded — deliberate full-bleed");
  assert.match(exclusions, /\.hero__media/, "the hero media must stay excluded");
});

test("the exclusion list does not drop the split photo cells — the #178 class stays checked", () => {
  const exclusions = exclusionList();
  assert.doesNotMatch(exclusions, /split__photo/, "split photo cells are not hero/full-bleed — cover-fit cells clamped short must stay checked");
  assert.doesNotMatch(exclusions, /cat-lead/, "the category lead cell is not hero/full-bleed — it must stay checked");
});

test("the photo-crop check still uses the 80%-of-naturalH threshold", () => {
  assert.match(
    src,
    /const naturalH = \(r\.width \* nh\) \/ nw;\s*\n\s*if \(r\.height < naturalH \* 0\.8\)/,
    "the check must fail a cell shorter than 80% of the source's whole height at the cell width",
  );
});

test("the photo-crop FAIL message stays honest — it names the clamp, not a hero fill", () => {
  assert.match(
    src,
    /the cell is clamped short/,
    "the FIX text must describe the mechanism (clamped cell), not a generic crop",
  );
});
