// Behaviour tests for issue #161 (spec #158): /llms.txt at root.
// The seam is the source level — app/llms.txt/route.ts — plus the content module.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const routeSrc = "../app/llms.txt/route.ts";

test("app/llms.txt/route.ts exists and exports a static GET handler", () => {
  assert.ok(existsSync(new URL(routeSrc, import.meta.url)), "app/llms.txt/route.ts must exist");
  const src = read(routeSrc);
  assert.match(src, /export const dynamic\s*=\s*["']force-static["']/, "llms.txt must be a force-static route");
  assert.match(src, /export (?:async )?function GET\(/, "llms.txt must export a GET handler");
  assert.match(src, /text\/plain/, "llms.txt must be served as text/plain");
});

test("llms.txt derives everything from the content module — no invented facts", () => {
  const src = read(routeSrc);
  assert.match(src, /from ["']@\/lib\/content["']|from ["']\.\.?[/\\]lib[/\\]content["']/, "llms.txt must import from the content module");
  for (const name of ["SITE", "CATEGORIES", "TOURS", "CONTACTS"]) {
    assert.match(src, new RegExp(`\\b${name}\\b`), `llms.txt must use ${name}`);
  }
  assert.doesNotMatch(src, /RECAP/, "no hardcoded business-name literals — every fact derives from the content module");
  assert.doesNotMatch(src, /https?:\/\//, "no hardcoded domain claims");
});

test("llms.txt emits the business summary, the offer (categories + tours) and the contact", () => {
  const src = read(routeSrc);
  assert.match(src, /SITE\.businessName/, "llms.txt must name the business");
  assert.match(src, /SITE\.tagline/, "llms.txt must carry the tagline");
  assert.match(src, /SITE\.locatedIn/, "llms.txt must carry the location");
  assert.match(src, /CATEGORIES/, "llms.txt must list the categories");
  assert.match(src, /TOURS/, "llms.txt must list the tours");
  assert.match(src, /CONTACTS/, "llms.txt must carry contact/location info");
});

test("llms.txt links every public route via the shared route list", () => {
  const src = read(routeSrc);
  assert.match(src, /from ["']@\/lib\/routes["']|from ["']\.\.?[/\\]lib[/\\]routes["']/, "llms.txt must import the shared public route list");
  const routesSrc = read("../lib/routes.ts");
  for (const route of ["/", "/about", "/destinations", "/tours", "/contact", "/credits", "/legal", "/travel-information"]) {
    assert.ok(routesSrc.includes(`"${route}"`) || routesSrc.includes(`'${route}'`), `the shared route list must list ${route}`);
  }
  assert.match(src, /TOURS/, "tour detail links must be derived from TOURS");
  assert.match(src, /tours\//, "llms.txt must link tour detail pages");
  assert.doesNotMatch(src, /["'`]\/admin/, "llms.txt must never link an /admin route");
});

test("llms.txt derives the trip-kind count from the categories — no hardcoded literal", () => {
  const src = read(routeSrc);
  assert.match(src, /CATEGORIES\.length[^a-z]*?kinds of trip/, "the trip-kind count must come from CATEGORIES.length");
  assert.doesNotMatch(src, /Four kinds of trip/, "no hardcoded count — derive it from the categories");
});