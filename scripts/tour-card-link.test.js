// Behaviour tests for the whole-card link on the tour card (issue #177).
// Pure file-content checks, same pattern as the travel-steps / footer-spacing tests:
// the component carries one accessible link that covers the whole card, and the
// stylesheet carries the stretched overlay that makes every card surface clickable.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../components/tour-card.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("the tour card renders exactly one link — the one that covers the whole card", () => {
  const links = component.match(/<Link\b/g) ?? [];
  assert.equal(links.length, 1, "the card must carry exactly one <Link> (an accessible whole-card link)");
  assert.match(component, /<Link[^>]*className="card__link tour-card__view"/, "the link must be the visible 'View' link");
  assert.match(component, /href=\{`\/tours\/\$\{tour\.slug\}`\}/, "the link must point at the tour's detail page");
});

test("the link carries the card's identity for assistive tech", () => {
  assert.match(component, /aria-label=\{`[^`]*\$\{tour\.name\}/, "the whole-card link must carry an aria-label naming the tour");
});

test("no other interactive element competes with the card link", () => {
  assert.doesNotMatch(component, /<article[^>]*href/, "the article must not itself be a link");
  assert.doesNotMatch(component, /<button/, "the card must not carry a button");
});

test("the stylesheet gives the card link a full-card stretched overlay", () => {
  assert.match(css, /\.tour-card__view::after\s*\{[^}]*position:\s*absolute/s, "the overlay rule must position the stretched link");
  assert.match(css, /\.tour-card__view::after\s*\{[^}]*inset:\s*0/s, "the overlay must cover the whole card");
});

test("the stylesheet keeps a focus ring on the card link", () => {
  assert.match(css, /\.tour-card__view:focus-visible\s*\{[^}]*outline:\s*2px solid/, "focus must show a 2px ring on the link");
});

test("the card anchors the stretched overlay (position: relative on the card)", () => {
  assert.match(
    css,
    /\.tour-card\s*\{[^}]*position:\s*relative/,
    "the card must position its stretched overlay to itself, not the section",
  );
});
