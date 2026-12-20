// Behaviour tests for issue #160 (spec #158): sitemap.xml + robots.txt, both
// derived from the content module and SITE_URL. The seam is the source level —
// app/sitemap.ts and app/robots.ts — same pattern as the other scripts/*.test.js
// files. The parse-on-build verification (check:seo) is owned by #162.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const sitemapSrc = "../app/sitemap.ts";
const robotsSrc = "../app/robots.ts";

test("app/sitemap.ts exists and default-exports a function", () => {
  assert.ok(existsSync(new URL(sitemapSrc, import.meta.url)), "app/sitemap.ts must exist");
  const src = read(sitemapSrc);
  assert.match(src, /export default function/, "the sitemap must default-export a function");
});

test("the sitemap derives everything from the content module and SITE_URL", () => {
  const src = read(sitemapSrc);
  assert.match(src, /from ["']@[/\\]lib[/\\]content["']|from ["']\.\.?[/\\]lib[/\\]content["']|from ["']@\/lib\/content["']/, "the sitemap must import TOURS from the content module");
  assert.match(src, /SITE_URL/, "the sitemap must read SITE_URL");
  assert.match(src, /TOURS/, "the sitemap must list tours from TOURS");
  assert.doesNotMatch(src, /https?:\/\//, "the sitemap must not hardcode a domain");
});

test("the sitemap lists the real public routes via the shared route list", () => {
  const src = read(sitemapSrc);
  assert.match(src, /from ["']@\/lib\/routes["']|from ["']\.\.?[/\\]lib[/\\]routes["']/, "the sitemap must import the shared public route list");
  const routesSrc = read("../lib/routes.ts");
  for (const route of ["/", "/about", "/contact", "/destinations", "/travel-information", "/tours", "/credits", "/legal"]) {
    assert.ok(routesSrc.includes(`"${route}"`) || routesSrc.includes(`'${route}'`), `the shared route list must list ${route}`);
  }
  assert.match(src, /\/tours\//, "the sitemap must list tour detail routes");
  assert.match(src, /\.map\(/, "tour slugs must be derived by mapping TOURS, not hand-listed");
  assert.doesNotMatch(src, /["'`]\/admin/, "the sitemap must never list an /admin route");
});

test("sitemap URLs come from SITE_URL — no domain is claimed when it is unset", () => {
  const src = read(sitemapSrc);
  assert.match(src, /SITE_URL/, "sitemap entries must be gated on SITE_URL");
  assert.match(src, /SITE_URL\s*\?/, "the sitemap must only emit URLs when SITE_URL is set");
  assert.doesNotMatch(src, /https?:\/\//, "no fake domain anywhere in the sitemap");
});

test("app/robots.ts exists and default-exports a function", () => {
  assert.ok(existsSync(new URL(robotsSrc, import.meta.url)), "app/robots.ts must exist");
  const src = read(robotsSrc);
  assert.match(src, /export default function/, "robots must default-export a function");
});

test("robots disallows /admin/ and allows everything else", () => {
  const src = read(robotsSrc);
  assert.match(src, /disallow/i, "robots must carry a disallow rule");
  assert.match(src, /\/admin\//, "robots must disallow /admin/");
  assert.match(src, /allow/i, "robots must carry an allow rule");
  assert.match(src, /\/["']|\/["']/, "robots must allow /");
});

test("robots points at the sitemap only when SITE_URL is set", () => {
  const src = read(robotsSrc);
  assert.match(src, /sitemap/i, "robots must point at the sitemap");
  assert.match(src, /SITE_URL/, "the sitemap directive must be gated on SITE_URL");
  assert.match(src, /SITE_URL\s*\?/, "the sitemap directive must be conditional on SITE_URL being set");
  assert.doesNotMatch(src, /https?:\/\//, "no fake domain anywhere in robots");
});