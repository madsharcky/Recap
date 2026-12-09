// Behaviour tests for the pure footer/statement spacing logic (scripts/footer-spacing.mjs).
// Same pattern as the admin helpers tests: pure logic, no DOM, no browser.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FOOTER_SPACING,
  STATEMENT_SPEC,
  validateFooterSpacing,
  footerCss,
  statementCss,
  overrideCss,
} from "./footer-spacing.mjs";

test("every footer spacing token is a kit spacing variable", () => {
  assert.deepEqual(validateFooterSpacing(), []);
  for (const [key, token] of Object.entries(FOOTER_SPACING)) {
    assert.match(token, /^--s-([1-9]|10)$/, `${key}: "${token}" must be a kit --s-* variable`);
  }
});

test("the footer block carries no hard-coded pixel (or other literal) spacing", () => {
  const css = footerCss();
  assert.doesNotMatch(css, /\d+(px|rem|em|vh|vw|svh|lvh)/, "footer CSS must not carry literal lengths");
});

test("the statement override removes the full-screen height (dead band gone)", () => {
  assert.equal(STATEMENT_SPEC.height, "auto");
  assert.equal(STATEMENT_SPEC.minHeight, "0");
  const css = statementCss();
  assert.match(css, /height:\s*auto/);
  assert.match(css, /min-height:\s*0/);
});

test("the statement override still carries kit spacing variables, not pixels", () => {
  const css = statementCss();
  const literals = css.match(/var\(--s-\d+\)/g) || [];
  assert.equal(literals.length, 2, "padding-block top and bottom must both be kit spacing variables");
  assert.doesNotMatch(css, /\d+(px|rem|em|vh|vw|svh|lvh)/);
});

test("the override block contains both the footer and the statement rules", () => {
  const css = overrideCss();
  assert.match(css, /footer\.closing/);
  assert.match(css, /main > section\.section\.statement/);
});

test("the shipped globals.css carries exactly the generated override block (no drift)", () => {
  const globals = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(globals, /body > footer\.closing\s*\{[^}]*padding-block:\s*var\(--s-5\)/);
  assert.match(globals, /main > section\.section\.statement\s*\{[^}]*height:\s*auto[^}]*min-height:\s*0/);
});
