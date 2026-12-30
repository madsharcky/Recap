// Behaviour tests for issue #189 (spec #185): FAQ moves from the Contact page
// to the Travel Information page — same copy, same list pattern, same placeholders.
// Pure file-content checks, same pattern as the other scripts/*.test.js files.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const travelSrc = "../app/travel-information/page.tsx";
const contactSrc = "../app/contact/page.tsx";
const contentSrc = "../lib/content.ts";

test("the travel-information page renders the full FAQ after the practical sections", () => {
  const src = read(travelSrc);
  assert.match(src, /data-faq=""/, "the travel-information page must render an FAQ section");
  assert.match(src, /<dl className="faq__list">/, "the FAQ must render the shared faq list pattern");
  assert.match(src, /faq__item/, "each FAQ entry must render as a faq__item");
  assert.match(src, /faq__q/, "each FAQ entry must carry a faq__q");
  assert.match(src, /faq__a/, "each FAQ answer must carry a faq__a");
  assert.match(src, /FAQ/, "the FAQ content must come from the content module");
  assert.match(src, /data-placeholder/, "honest placeholders must survive the move");
  // the FAQ section must render after the practical sections and before the closing call
  const practical = src.indexOf("How bookings run");
  const faq = src.indexOf('data-faq=""');
  const closing = src.indexOf('id="closing"');
  assert.ok(practical !== -1, "the practical sections must still render");
  assert.ok(faq !== -1, "the FAQ section must render");
  assert.ok(closing !== -1, "the closing call must still render");
  assert.ok(practical < faq && faq < closing, "the FAQ must render after the practical sections and before the closing call");
});

test("the contact page renders no FAQ", () => {
  const src = read(contactSrc);
  assert.doesNotMatch(src, /data-faq=""/, "the contact page must not render an FAQ section");
  assert.doesNotMatch(src, /faq__list/, "the contact page must not render the FAQ list");
  assert.doesNotMatch(src, /buildFaqJsonLd/, "the contact page must not emit FAQ JSON-LD");
  assert.doesNotMatch(src, /application\/ld\+json/, "the contact page must not emit a JSON-LD script");
  assert.doesNotMatch(src, /import\s*(?:\{[^}]*\bFAQ\b[^}]*\}|FAQ\b)/, "the contact page must not import FAQ from the content module");
});

test("the travel-information page emits the FAQPage JSON-LD via the shared builder", () => {
  const src = read(travelSrc);
  assert.match(src, /application\/ld\+json/, "the travel-information page must render a JSON-LD script");
  assert.match(src, /buildFaqJsonLd/, "the travel-information JSON-LD must come from the shared builder");
});

test("the content module keeps the FAQ entries untouched", () => {
  const src = read(contentSrc);
  const block = src.match(/export const FAQ: Faq\[\] = \[[\s\S]*?\n\];/);
  assert.ok(block, "expected the FAQ export in lib/content.ts");
  const entries = [...block[0].matchAll(/q: "([^"]+)"/g)];
  assert.ok(entries.length >= 9, "the FAQ export must carry all the current entries");
  assert.match(block[0], /placeholder: true/, "placeholder entries must remain marked");
});
