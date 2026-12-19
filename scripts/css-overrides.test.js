// Regression tests for the guard-bearing-rule branch of check:overrides.
//
// A kit rule whose selector carries a guard (an attribute selector, :has(...),
// :not(...), :nth-child(), :matches(...), :lang(...), :layer(...)) used to be
// skipped entirely, so a project rule that ties with it passed silently. The fix:
// guard-bearing rules are evaluated through the shared pipeline — prefix-unreachable
// pairs skipped, pseudo-element-mismatched pairs skipped, media-range non-overlaps
// skipped, tie-with-no-shared-properties skipped, and a shared-property tie/win with
// kit specificity >= project fails the check.
//
// The pure logic under test lives in scripts/css-overrides.mjs (exported, so the
// top-level side effects run only when the script is invoked directly).

import { test } from "node:test";
import assert from "node:assert/strict";
import { findViolations, formatPassLine } from "./css-overrides.mjs";

function rule(selector, props, media = "") {
  const declarations = {};
  for (const p of props) declarations[p] = "test";
  return { selector, declarations, media };
}

function projectRule(selector, props) {
  return rule(selector, props);
}

function kitRule(selector, props, file = "kit.css") {
  return { ...rule(selector, props), file };
}

test("an unevaluable-guard kit tie with shared properties and kit specificity >= project fails the check", () => {
  const projectRules = [projectRule(".nav .nav__link", ["color", "font-size"])];
  const kitRules = [kitRule('.nav .nav__link[aria-current="page"]', ["color"])];
  const markup = new Set(["nav", "nav__link"]);

  const { failures } = findViolations({ projectRules, kitRules, markup });

  assert.equal(failures.length, 1);
  assert.match(failures[0].detail, /shares color/);
});

test("a pseudo-element-mismatched kit tie does not fail the check", () => {
  // project targets ::before, kit targets ::after — they can never collide,
  // and the kit specificity (3 classes + 1 pseudo) would otherwise win.
  const projectRules = [projectRule(".nav .nav__link::before", ["background"])];
  const kitRules = [kitRule('.nav .nav__link[aria-current="page"]::after', ["background"])];
  const markup = new Set(["nav", "nav__link"]);

  const { failures } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
});

test("a prefix-unreachable kit tie does not fail the check", () => {
  // the kit rule can only match when its prefix (.nope .b) is reachable, and
  // the project rule never contains .nope — cannot verify, must not pass silently
  // in the other direction either: it is genuinely unreachable here.
  const projectRules = [projectRule(".a .b .c", ["color"])];
  const kitRules = [kitRule(".nope .b .c[data-x]", ["color"])];
  const markup = new Set(["a", "b", "c"]);

  const { failures } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
});

test("a shared-property tie with kit specificity < project passes", () => {
  const projectRules = [projectRule("#wrap .nav .nav__link", ["color"])];
  const kitRules = [kitRule('.nav .nav__link[aria-current="page"]', ["color"])];
  const markup = new Set(["nav", "nav__link", "wrap"]);

  const { failures } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
});

test("a :where()-wrapped kit rule contributes zero specificity (nested guards inside :where count nothing)", () => {
  // the naive strip-to-the-first-close-paren only sees "main > :is(.hero, .section"
  // and then re-counts the nested :has() argument — the real specificity is 0.
  const projectRules = [projectRule(".grid", ["color"])];
  const kitRules = [kitRule(":where(main > :is(.hero, .section):has(> .wrap))", ["color"])];
  const markup = new Set(["grid"]);

  const { failures } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
});

test("a kit rule carrying a state pseudo-class guard is skipped, not failed", () => {
  const projectRules = [projectRule(".hero--split .btn-row > .btn--secondary", ["background"])];
  const kitRules = [kitRule('html:not([data-motion="off"]) .btn--secondary:hover', ["background"])];
  const markup = new Set(["hero--split", "btn-row", "btn--secondary"]);

  const { failures, stateSkipped, stateNotes } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
  assert.equal(stateSkipped, 1);
  assert.equal(stateNotes.length, 1);
});

test("a kit rule carrying a state pseudo-class guard is evaluated when the project rule carries the same guard", () => {
  // the project rule carries the same state pseudo-class — both fire in that state, so the pair is evaluated
  const projectRules = [projectRule(".btn--secondary:hover", ["background"])];
  const kitRules = [kitRule('html:not([data-motion="off"]) .btn--secondary:hover', ["background"])];
  const markup = new Set(["btn--secondary"]);

  const { failures } = findViolations({ projectRules, kitRules, markup });

  assert.equal(failures.length, 1);
});

test("a checkable kit rule that ties or wins still fails the check (regression)", () => {
  const projectRules = [projectRule(".nav .nav__link", ["color"])];
  const kitRules = [kitRule(".nav .nav__link", ["color"])];
  const markup = new Set(["nav", "nav__link"]);

  const { failures } = findViolations({ projectRules, kitRules, markup });

  assert.equal(failures.length, 1);
});

// --- required element context (the deep fix for the 13 static false positives)
// A kit rule whose final segment is guard-bearing is reduced to what the element
// must carry: plain classes outside every guard (all required) and the :is()
// argument classes of the final segment's :is() guards (element-kind candidates).
// A pair whose required context is incompatible with the project rule's last
// compound is skipped — the kit rule can never match the project rule's element.

test("a pure-guard hero-only kit rule never matches a non-hero wrapper (skipped)", () => {
  // the kit's hero rule — pure-guard final segment, no plain classes at all;
  // the :is() argument classes (hero--place / hero--photo) are the element-kind candidates.
  const projectRules = [projectRule("section.split > .wrap.grid", ["grid-template-rows"])];
  const kitRules = [kitRule('main > :is(.hero--place, :root[data-type="place"] .hero--photo):has(> .hero__bg[data-phone-fill]):has(> .wrap)', ["grid-template-rows"])];
  const markup = new Set(["split", "wrap", "grid"]);

  const { failures, requiredSkipped } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
  assert.equal(requiredSkipped, 1);
});

test("a bg-only background kit rule never matches a statement section (skipped)", () => {
  // the kit requires .section AND one of the bg-* classes — the project element
  // (.section.statement) carries none of them, so the pair is incompatible.
  const projectRules = [projectRule("main > section.section.statement", ["padding-block"])];
  const kitRules = [kitRule(".section:is(.bg-band, .bg-field, .bg-grain, .bg-horizon, .bg-deep, .bg-photo):not(.section--hero, .section--flush-top, .section--rule)", ["padding-block"])];
  const markup = new Set(["section", "statement"]);

  const { failures, requiredSkipped } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
  assert.equal(requiredSkipped, 1);
});

test("a visit-only kit rule never matches a plain .wrap (plain class missing, skipped)", () => {
  // the kit requires .wrap AND .grid — the project rule's element carries .wrap only.
  const projectRules = [projectRule("body > footer.closing > .wrap", ["display"])];
  const kitRules = [kitRule('[data-place="visit"] > .wrap.grid:has(> .pl-photo:last-child)', ["display"])];
  const markup = new Set(["closing", "wrap", "grid"]);

  const { failures, requiredSkipped } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
  assert.equal(requiredSkipped, 1);
});

test("a visit-only kit rule never matches a .grid nested inside a .group (ancestor-context skip)", () => {
  // the kit requires a .grid that is a direct child of a non-.grid .wrap inside a
  // [data-place="visit"] section — the project's .grid is nested inside a .group,
  // so the pair is permanently incompatible and is skipped.
  const projectRules = [projectRule("main > section.g2.section > .wrap > .group > .grid", ["flex"])];
  const kitRules = [kitRule('[data-place="visit"] > .wrap:not(.grid) > .grid:has(> .pl-photo:last-child)', ["flex"])];
  const markup = new Set(["g2", "section", "wrap", "group", "grid"]);

  const { failures, requiredSkipped, prefixContextSkipped } = findViolations({ projectRules, kitRules, markup });

  assert.equal(requiredSkipped, 0);
  assert.equal(prefixContextSkipped, 1);
  assert.deepEqual(failures, []);
});

test("a strict-parent kit rule whose ancestor guard the project does not carry is skipped", () => {
  // the kit requires the element's direct parent to be .wrap:not(.grid) — the
  // project's direct parent is .wrap, which is not ruled out as .grid — cannot
  // statically satisfy the guard — skipped.
  const projectRules = [projectRule(".wrap > .grid", ["flex"])];
  const kitRules = [kitRule('.wrap:not(.grid) > .grid', ["flex"])];
  const markup = new Set(["wrap", "grid"]);

  const { failures, prefixContextSkipped } = findViolations({ projectRules, kitRules, markup });

  assert.deepEqual(failures, []);
  assert.equal(prefixContextSkipped, 1);
});

test("the PASS line summary reports the new context-skip counts", () => {
  const line = formatPassLine({
    checked: 5,
    projectOnly: 1,
    requiredSkipped: 2,
    prefixContextSkipped: 3,
    prefixSkipped: 1,
    pseudoSkipped: 1,
    stateSkipped: 0,
  });

  assert.match(line, /2 skipped by incompatible required element context/);
  assert.match(line, /3 skipped by incompatible ancestor context/);
});
