// Behaviour tests for the enquiry select styling (issue #175).
// Same pattern as the banner/footer-spacing tests: pure logic, no DOM, no browser.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const globals = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

// The enquiry select must be dropped from the native widget and redrawn on the
// site's own tokens. globals.css loads before the kit stylesheets, so the rule
// needs a selector that outranks any kit rule on the same property (the .field
// recipe sets border/background/color for `.field select` at [0,1,1]).
const SELECT_BLOCK = /main \.enquiry select \{[\s\S]*?\}/;

test("globals.css gives the enquiry select an outranking, token-riding rule", () => {
  assert.match(globals, SELECT_BLOCK, "globals.css must carry a 'main .enquiry select { ... }' block");
  const block = globals.match(SELECT_BLOCK)[0];
  assert.match(block, /appearance:\s*none/, "native select widget must be dropped");
  assert.match(block, /background-image:\s*url\("data:image\/svg\+xml/, "a custom chevron must be drawn, not the browser-default arrow");
  assert.match(block, /padding-right:/, "room for the custom chevron on the right");
  assert.doesNotMatch(block, /#[0-9a-f]{3,6}\b/i, "the select block must not carry a hard-coded palette literal");
});

test("the chevron glyph rides the element's colour, not a literal stroke", () => {
  const block = globals.match(SELECT_BLOCK)[0];
  assert.match(block, /stroke='currentColor'/, "the chevron must inherit the token-riding ink colour");
});

test("the select block carries the same inputs' palette (text, background, border, radius)", () => {
  const block = globals.match(SELECT_BLOCK)[0];
  assert.match(block, /background-color:\s*var\(--card\)/);
  assert.match(block, /color:\s*var\(--ink\)/);
  assert.match(block, /border:\s*1px solid var\(--line-strong\)/);
});

test("the select block comes after the generic enquiry input rule (so it wins on shared properties)", () => {
  const generic = globals.indexOf(".enquiry input[type=\"text\"]");
  const select = globals.indexOf("main .enquiry select");
  assert.ok(generic > -1, "generic enquiry input rule must exist");
  assert.ok(select > generic, "the select block must follow the generic rule");
});
