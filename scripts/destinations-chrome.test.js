// Behaviour tests for issue #180: remove the word "Destinations" from the
// /destinations page chrome — the metadata title, the category section
// headings, and the label above the category lists. The four category
// sections, their blurbs, location lists and photos stay untouched.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/destinations/page.tsx", import.meta.url), "utf8");
const content = readFileSync(new URL("../lib/content.ts", import.meta.url), "utf8");

test("the metadata title does not name the page 'Destinations'", () => {
  const meta = page.match(/pageMetadata\(\{[\s\S]*?\)/);
  assert.ok(meta, "the page must export metadata via the shared helper");
  const title = meta[0].match(/title:\s*"([^"]+)"/);
  assert.ok(title, "the helper must carry a title");
  assert.doesNotMatch(title[1], /Destinations/i, "the metadata title must not name the page Destinations");
});

test("the category section headings carry only the category name", () => {
  const h2s = [...page.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
  assert.ok(h2s.length > 0, "the page must render category section headings");
  for (const h2 of h2s) {
    assert.doesNotMatch(h2, /Destinations/i, `section heading must not carry the word Destinations: "${h2}"`);
  }
  assert.match(page, /<h2 id=\{`cat-\$\{category\.id\}-h`\}>\{category\.name\}<\/h2>/, "the category heading must render only the category name");
});

test("the label above the category lists is gone", () => {
  assert.doesNotMatch(page, /destinationsHeading/, "the page must not render the old Destinations label");
  assert.doesNotMatch(page, /<p className="t-label">\{c\.destinationsHeading\}<\/p>/, "no t-label may name the page");
});

test("the content module no longer carries the word Destinations as page chrome", () => {
  const block = content.match(/destinations: \{[\s\S]*?\n  \},/);
  assert.ok(block, "the content module must carry the destinations block");
  assert.doesNotMatch(block[0], /destinationsHeading/, "the destinations COPY block must not carry the Destinations label");
  assert.doesNotMatch(block[0], /"Destinations"/, "the destinations COPY block must not carry the word Destinations");
});

test("the four category sections, their blurbs and location lists stay unchanged", () => {
  assert.match(page, /CATEGORIES\.map\(\(category\)/, "the page must still render one section per category");
  assert.match(page, /\{category\.blurb\}/, "the blurb must still render");
  assert.match(page, /category\.destinations\.map\(\(destination\)/, "each category must still render its location list");
  assert.match(page, /src=\{category\.photo\.src\}/, "each category must still render its photo");
});
