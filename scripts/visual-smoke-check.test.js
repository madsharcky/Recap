// Behaviour tests for the visual smoke script (scripts/visual-smoke.mjs) —
// the computed-style counterpart to scripts/smoke.mjs (HTML-level checks).
// The seam is the derivation contract the check enforces: render the built
// export in headless Chrome and assert the computed styles of the footer band —
// cascade loss that CSS text cannot see (issue #196).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const guardSrc = "../scripts/visual-smoke.mjs";

test("scripts/visual-smoke.mjs exists and uses the shared checkGate contract", () => {
  assert.ok(existsSync(new URL(guardSrc, import.meta.url)), "scripts/visual-smoke.mjs must exist");
  const src = read(guardSrc);
  assert.match(src, /import\s*\{\s*checkGate\s*\}\s*from\s*["']\.\/check-gate\.mjs["']/, "visual-smoke must import checkGate from ./check-gate.mjs");
  assert.match(src, /checkGate\(\s*["']visual-smoke["']\s*\)/, "visual-smoke must construct the gate as visual-smoke");
});

test("the guard renders the built export and asserts computed styles, not CSS text", () => {
  const src = read(guardSrc);
  assert.match(src, /getComputedStyle/, "visual-smoke must read getComputedStyle from the page");
  assert.match(src, /Runtime\.evaluate|CDP/i, "visual-smoke must drive a real browser via CDP");
  assert.match(src, /out\//, "visual-smoke must serve the built export from out/");
  assert.match(src, /footer\.closing/, "visual-smoke must assert the footer band");
  assert.match(src, /p-inv-bg/, "visual-smoke must resolve the dark band token");
  assert.match(src, /font-style|fontStyle/, "visual-smoke must assert italic links");
});

test("the guard is registered as an npm script", () => {
  const pkg = read("../package.json");
  assert.match(pkg, /"visual-smoke"\s*:\s*"node scripts\/visual-smoke\.mjs"/, "package.json must define npm run visual-smoke");
});
