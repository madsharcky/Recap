// Behaviour tests for the wildlife category photo on /tours (issue #178).
// Pure file-content checks, same pattern as tour-card-link / travel-steps:
// the wildlife photo renders whole — its cell sizes to the source instead of
// the clamped two-group fill — and the content module carries the full-size
// file without a misleading srcSet. Browser-level geometry (what the cell
// actually renders) is verified with browser_exec / the gate, not here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const content = readFileSync(new URL("../lib/content.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("the wildlife photo carries no srcSet — the full-size file only", () => {
  const block = content.match(/wildlife:\s*\{([\s\S]*?)\n  \},/);
  assert.ok(block, "the wildlife photo must exist in the content module");
  assert.match(block[1], /src:\s*"\/assets\/photos\/photo-f124793824\.webp"/, "the wildlife photo must use the full-size file");
  assert.doesNotMatch(block[1], /srcSet/, "the wildlife photo must not advertise a srcSet of misleading stand-in variants");
});

test("the two-group photo cell is not clamped taller or shorter than the source", () => {
  const cell = css.match(/main > section\.g2\.section > \.wrap > \.group > \.fill > \.split-photo\s*\{([^}]*)\}/g);
  assert.ok(cell && cell.length > 0, "the two-group photo cell rule must exist");
  for (const rule of cell) {
    assert.doesNotMatch(rule, /height:\s*100%/, "the cell must not force the photo to fill the row (cropping it)");
    assert.doesNotMatch(rule, /height:\s*320px/, "the cell must not carry the phone 320px band (crops the source)");
    assert.doesNotMatch(rule, /max-height:\s*(?!none)\S/, "the cell must not carry a max-height clamp (crops the source)");
  }
});

test("the two-group cell sizes to the source — width 100%, height auto", () => {
  assert.match(
    css,
    /main > section\.g2\.section > \.wrap > \.group > \.fill > \.split-photo\s*\{[^}]*width:\s*100%/,
    "the photo cell must span the column",
  );
  assert.match(
    css,
    /main > section\.g2\.section > \.wrap > \.group > \.fill > \.split-photo\s*\{[^}]*height:\s*auto/,
    "the photo cell must size to the source's height, not a forced or clamped one",
  );
});
