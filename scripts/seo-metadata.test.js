// Behaviour tests for issue #159 (spec #158): per-page titles, descriptions,
// OG/Twitter cards and canonical URLs, all derived from the content module.
// The seam is the source level — the shared metadata helper plus each page's
// own metadata export — same pattern as the other scripts/*.test.js files.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const siteUrlFile = "../lib/site-url.ts";
const seoFile = "../lib/seo.ts";

test("lib/site-url.ts exists and reads the build-time env constant", () => {
  assert.ok(existsSync(new URL(siteUrlFile, import.meta.url)), "the site-url helper must exist");
  const src = read(siteUrlFile);
  assert.match(src, /NEXT_PUBLIC_SITE_URL/, "the constant must be read from NEXT_PUBLIC_SITE_URL");
  assert.match(src, /export const SITE_URL/, "the helper must export a SITE_URL constant");
});

test("lib/seo.ts exists and builds title, description, OG and Twitter metadata", () => {
  assert.ok(existsSync(new URL(seoFile, import.meta.url)), "the seo helper must exist");
  const src = read(seoFile);
  assert.match(src, /openGraph/, "the helper must build an openGraph object");
  assert.match(src, /twitter/, "the helper must build a twitter object");
  assert.match(src, /title/, "the helper must carry the title");
  assert.match(src, /description/, "the helper must carry the description");
});

test("canonical is emitted only when SITE_URL is set", () => {
  const src = read(seoFile);
  assert.match(src, /canonical/, "the helper must emit a canonical link");
  assert.match(src, /SITE_URL/, "the helper must gate the canonical on SITE_URL being set");
});

test("the helper derives everything from the content module — no hardcoded facts or domains", () => {
  const src = read(seoFile);
  assert.match(src, /from ["']\.\/content["']/, "the helper must import from the content module");
  assert.doesNotMatch(src, /https?:\/\//, "the helper must not hardcode a domain");
  assert.doesNotMatch(src, /"RECAP Tours and Travel"|'RECAP Tours and Travel'/, "the helper must not re-state the business name");
});

test("the root layout carries metadata — title, description, metadataBase and the OG/Twitter shell", () => {
  const src = read("../app/layout.tsx");
  assert.match(src, /export const metadata/, "the layout must export metadata");
  assert.match(src, /metadataBase/, "the layout must set metadataBase (when SITE_URL is set)");
  assert.match(src, /openGraph|siteName/, "the layout must set openGraph siteName");
  assert.match(src, /twitter/, "the layout must set a twitter card");
});

const PAGE_PATHS = [
  "../app/page.tsx",
  "../app/about/page.tsx",
  "../app/contact/page.tsx",
  "../app/credits/page.tsx",
  "../app/destinations/page.tsx",
  "../app/legal/page.tsx",
  "../app/tours/page.tsx",
  "../app/travel-information/page.tsx",
];

for (const path of PAGE_PATHS) {
  test(`${path} exports per-page metadata built by the shared helper`, () => {
    const src = read(path);
    assert.match(src, /pageMetadata|metadata/, "the page must export metadata");
    assert.match(src, /seo/, "the page must build its metadata via the shared helper");
    assert.doesNotMatch(
      src,
      /title:\s*"[^"]*RECAP Tours and Travel/,
      "the page must not hardcode a title with the business suffix",
    );
  });
}

test("tour detail page exports generateMetadata using the tour's own photo", () => {
  const src = read("../app/tours/[slug]/page.tsx");
  assert.match(src, /export async function generateMetadata|export function generateMetadata/, "the tour page must export generateMetadata");
  assert.doesNotMatch(src, /export const metadata\s*=/, "the tour page must not export a static metadata const");
  assert.match(src, /tour\.photo\.src|photo:\s*tour\.photo|tour\.photo/, "the tour page must use the tour's own photograph for the OG image");
  assert.match(src, /getTour/, "the tour page must resolve the tour from the content module");
});

test("no page's metadata hardcodes an absolute URL (no fake domain)", () => {
  for (const path of PAGE_PATHS) {
    const src = read(path);
    const meta = src.match(/(?:export const metadata[\s\S]*?;|pageMetadata\([\s\S]*?\))/);
    assert.ok(meta, `metadata export must exist: ${path}`);
    assert.doesNotMatch(meta[0], /https?:\/\//, `metadata must not hardcode an absolute URL: ${path}`);
  }
});
