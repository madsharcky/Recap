// Behaviour tests for issue #161 (spec #158): JSON-LD structured data.
// The seam is the source level — lib/jsonld.ts (the shared builder) and the
// page sources — same pattern as the other scripts/*.test.js files.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const libSrc = "../lib/jsonld.ts";
const homeSrc = "../app/page.tsx";
const tourSrc = "../app/tours/[slug]/page.tsx";
const contactSrc = "../app/contact/page.tsx";
const travelSrc = "../app/travel-information/page.tsx";

test("lib/jsonld.ts exists and exports the JSON-LD builders", () => {
  assert.ok(existsSync(new URL(libSrc, import.meta.url)), "lib/jsonld.ts must exist");
  const src = read(libSrc);
  for (const name of ["buildHomeJsonLd", "buildTourJsonLd", "buildFaqJsonLd", "serializeJsonLd"]) {
    assert.match(src, new RegExp(`export (?:function|const) ${name}\\b`), `lib/jsonld.ts must export ${name}`);
  }
});

test("lib/jsonld.ts derives everything from the content module — no invented facts", () => {
  const src = read(libSrc);
  assert.match(src, /from ["']@\/lib\/content["']|from ["']\.\.?[/\\]lib[/\\]content["']/, "lib/jsonld.ts must import from the content module");
  assert.match(src, /SITE/, "the home JSON-LD must use SITE");
  assert.match(src, /TOURS|getTour|FAQ|CONTACTS/, "the JSON-LD must use the content module's tour/FAQ data");
  assert.doesNotMatch(src, /RECAP/, "no hardcoded business-name literals — every fact derives from the content module");
  assert.doesNotMatch(src, /https?:\/\/(?!schema\.org)/, "no hardcoded domain claims (schema.org context is the only allowed literal)");
});

test("the home page renders TravelAgency + Organization JSON-LD via the shared builder", () => {
  const src = read(homeSrc);
  assert.match(src, /application\/ld\+json/, "the home page must render a JSON-LD script");
  assert.match(src, /buildHomeJsonLd/, "the home JSON-LD must come from the shared builder");
  assert.match(src, /dangerouslySetInnerHTML/, "the JSON-LD script must use dangerouslySetInnerHTML");
});

test("the home JSON-LD carries TravelAgency and Organization, derived from the content module", () => {
  const src = read(libSrc);
  assert.match(src, /TravelAgency/, "the home payload must include a TravelAgency");
  assert.match(src, /Organization/, "the home payload must include an Organization");
  assert.match(src, /SITE\.businessName/, "the TravelAgency must use SITE.businessName");
  assert.match(src, /SITE\.tagline|SITE\.locatedIn/, "the TravelAgency must use the tagline/locatedIn");
});

test("the tour page renders Tour JSON-LD via the shared builder", () => {
  const src = read(tourSrc);
  assert.match(src, /application\/ld\+json/, "the tour page must render a JSON-LD script");
  assert.match(src, /buildTourJsonLd/, "the tour JSON-LD must come from the shared builder");
});

test("the tour JSON-LD carries name, description, image and an honest offer", () => {
  const src = read(libSrc);
  assert.match(src, /TouristTrip/, "the tour payload must be a TouristTrip (schema.org's tour type)");
  assert.match(src, /name/, "the tour payload must carry name");
  assert.match(src, /description/, "the tour payload must carry description");
  assert.match(src, /offers/, "the tour payload must carry offers");
  assert.match(src, /referencePrice/, "offers must be gated on the content module's referencePrice");
  assert.match(src, /priceCurrency/, "the offer must carry the currency from the content module");
});

test("the travel-information page renders FAQPage JSON-LD via the shared builder", () => {
  const src = read(travelSrc);
  assert.match(src, /application\/ld\+json/, "the travel-information page must render a JSON-LD script");
  assert.match(src, /buildFaqJsonLd/, "the travel-information JSON-LD must come from the shared builder");
});

test("the contact page renders no JSON-LD", () => {
  const src = read(contactSrc);
  assert.doesNotMatch(src, /application\/ld\+json/, "the contact page must not render a JSON-LD script");
  assert.doesNotMatch(src, /buildFaqJsonLd/, "the contact page must not emit FAQ JSON-LD");
});

test("FAQPage structured data covers only real (non-placeholder) answers", () => {
  const src = read(libSrc);
  assert.match(src, /FAQPage/, "the FAQ JSON-LD must be an FAQPage");
  assert.match(src, /FAQ/, "the FAQPage must read from the FAQ entries");
  assert.match(src, /placeholder/, "placeholder answers must be excluded");
  assert.match(src, /filter/, "placeholder answers must be filtered out");
});

test("no reviews or testimonials structured data anywhere", () => {
  for (const path of [libSrc, homeSrc, tourSrc, contactSrc, travelSrc]) {
    const src = read(path);
    assert.doesNotMatch(src, /aggregateRating|reviewCount/i, `${path} must not emit review markup`);
  }
});

test("JSON-LD scripts escape '<' to prevent script-breakout", () => {
  const src = read(libSrc);
  assert.match(src, /u003c/, "serializeJsonLd must escape '<' as \\u003c");
});
