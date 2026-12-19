// Behaviour tests for the /about credentials separator (app/globals.css).
// The strip must separate its entries with a visible rule so the slots read as
// three distinct slots, not a wall of text. The home page reuses the same
// .credentials__list classes, so the rule stays scoped to .credentials--about.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

// Grab every rule whose selector contains a `+` combinator between
// .credential entries, and check each one is scoped to the about page.
function separatorSelectors() {
  const selectors = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const head = m[1].replace(/\/\*[\s\S]*?\*\//g, " ").trim();
    if (/\.credential\s*\+\s*\.credential/.test(head)) selectors.push(head);
  }
  return selectors;
}

test("the about credentials strip separates held entries with a left rule on desktop", () => {
  const bodies = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => /\.credential\s*\+\s*\.credential/.test(m[1]) && /border-left/.test(m[2]))
    .map((m) => ({ selectors: m[1].trim(), body: m[2] }));
  assert.ok(bodies.length > 0, "expected a left-rule separator rule in globals.css");
  for (const { selectors } of bodies) {
    for (const selector of selectors.split(/,\s*/)) {
      assert.match(
        selector,
        /credentials--about/,
        `separator selector "${selector}" must be scoped to the about page's credentials block`,
      );
      assert.match(selector, /:not\(\.credential--future\)/, `"${selector}" must leave the dashed growable slot's own dashed frame intact`);
    }
  }
  assert.match(bodies[0].body, /border-left:\s*1px solid var\(--line-strong\)/);
  assert.match(bodies[0].body, /padding-left:\s*var\(--s-\d+\)/);
});

test("the about credentials strip separates held entries with a top rule stacked below the desktop breakpoint", () => {
  const bodies = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => /\.credential\s*\+\s*\.credential/.test(m[1]) && /border-top/.test(m[2]))
    .map((m) => ({ selectors: m[1].trim(), body: m[2] }));
  assert.ok(bodies.length > 0, "expected a top-rule separator rule in globals.css");
  for (const { selectors } of bodies) {
    assert.match(selectors, /credentials--about/);
  }
  assert.match(bodies[0].body, /border-top:\s*1px solid var\(--line(\s*-strong)?\)/);
  assert.match(bodies[0].body, /padding-top:\s*var\(--s-\d+\)/);
});

test("the separator never leaks onto the home page's credentials strip", () => {
  const selectors = separatorSelectors();
  assert.ok(selectors.length > 0, "expected the scoped separator rules to exist");
  for (const head of selectors) {
    for (const selector of head.split(/,\s*/)) {
      assert.match(
        selector,
        /credentials--about/,
        `unscoped separator "${selector}" would also hit the home page's Why RECAP credentials strip`,
      );
    }
  }
});

test("the mobile top-rule separator lives inside a max-width media query (stacked layout)", () => {
  // locate the about separator block by the marker comment, then confirm the
  // stacked rule inside it sits inside a max-width media query
  const blockStart = css.indexOf("about: separate the credential slots");
  assert.ok(blockStart >= 0, "expected the about separator block to exist");
  const blockEnd = css.indexOf("the legal page", blockStart);
  const block = css.slice(blockStart, blockEnd);
  const maxWidthBlock = block.match(/@media[^{}]*\{[^{}]*\{[^{}]*border-top[^{}]*\}[^{}]*\}/);
  assert.ok(maxWidthBlock, "expected the stacked top-rule separator inside a media query");
  assert.match(maxWidthBlock[0], /max-width: 1023px/);
  assert.match(maxWidthBlock[0], /credentials--about/);
});
