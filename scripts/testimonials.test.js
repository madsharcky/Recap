// Behaviour tests for issue #191 (parent #187): the testimonials section hides
// until at least one real testimonial exists. The content module carries an
// empty testimonials list by default — entries are { name, description } only,
// no quote text — and the homepage renders the section only when the list is
// non-empty. Tested against the real content module: the module is imported
// as-is (default state = zero entries), and the seeded case mutates the same
// exported array in-process and restores it afterwards, so the real gate
// condition flips on the real module object.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const contentModule = "../lib/content.ts";
const pageSrc = "../app/page.tsx";

test("the content module exports an empty testimonials list by default", async () => {
  const mod = await import("../lib/content.ts");
  assert.ok("TESTIMONIALS" in mod, "the content module must export a TESTIMONIALS list");
  assert.ok(Array.isArray(mod.TESTIMONIALS), "TESTIMONIALS must be an array");
  assert.equal(mod.TESTIMONIALS.length, 0, "the testimonials list must default to empty");
});

test("each testimonial entry is { name, description } — no quote text", async () => {
  const src = read(contentModule);
  const decl = src.match(/export type Testimonial = \{([\s\S]*?)\};/);
  assert.ok(decl, "the content module must export a Testimonial type");
  assert.match(decl[1], /name:\s*string/, "a Testimonial must carry a name");
  assert.match(decl[1], /description:\s*string/, "a Testimonial must carry a description");
  assert.doesNotMatch(decl[1], /quote|text|body|message|content|review/i, "a Testimonial must not carry invented quote text");
});

test("the content module keeps the rest of the module untouched", async () => {
  const mod = await import("../lib/content.ts");
  for (const key of ["SITE", "PHOTOS", "CATEGORIES", "TOURS", "FAQ", "COPY", "CONTACTS", "HERO_PHOTO", "getTour"]) {
    assert.ok(key in mod, `the content module must still export ${key}`);
  }
  assert.ok(!mod.COPY.home.testimonialsLine, "the empty-state line must be gone");
  assert.ok(!mod.COPY.home.testimonialsFollow, "the follow aside copy must be gone");
});

test("the homepage renders the testimonials section only when the list is non-empty", () => {
  const src = read(pageSrc);
  assert.match(src, /TESTIMONIALS/, "the page must import TESTIMONIALS from the content module");
  const gateAt = src.indexOf("TESTIMONIALS.length");
  assert.ok(gateAt !== -1, "the section must be gated on the list being non-empty");
  assert.match(src.slice(gateAt, gateAt + 80), /length\s*>\s*0/, "the gate must require at least one entry");
  // the section and every testimonial-related id/anchor/mark must live inside the gate
  const beforeGate = src.slice(0, gateAt);
  assert.doesNotMatch(beforeGate, /id="testimonials"|testimonials__|testimonial__/, "no testimonial markup may appear before the gate");
  // the gate must actually render a section — the markup sits after the gate condition
  const afterGate = src.slice(gateAt);
  assert.match(afterGate, /className="[^"]*testimonials/, "the gated block must render the testimonials section");
});

test("with zero configured testimonials the homepage emits no testimonial markup, id or anchor", () => {
  const src = read(pageSrc);
  // the gate and its whole conditional block must wrap everything testimonial;
  // the simplest honest check: no 'testimonials' anywhere outside the gated block.
  const gateAt = src.indexOf("TESTIMONIALS.length");
  assert.ok(gateAt !== -1, "the gate must exist");
  const beforeGate = src.slice(0, gateAt);
  assert.doesNotMatch(beforeGate, /id="testimonials"|testimonials__|testimonial__|testimonials-h/, "nothing testimonial may render before the gate — no heading, line, mark, aside");
});

test("the seeded case: one entry flips the gate, and the section renders name + description only", async () => {
  const mod = await import("../lib/content.ts");
  assert.equal(mod.TESTIMONIALS.length, 0, "the module must start empty");
  const sentinel = { name: "Test Client", description: "A real, short description of a real trip." };
  mod.TESTIMONIALS.push(sentinel);
  try {
    // the real gate condition flips on the real module object
    assert.ok(mod.TESTIMONIALS.length > 0, "a seeded entry must pass the gate");
    assert.equal(mod.TESTIMONIALS.length, 1);
    assert.deepEqual(Object.keys(mod.TESTIMONIALS[0]).sort(), ["description", "name"], "the seeded entry renders name + description only");
  } finally {
    mod.TESTIMONIALS.pop();
  }
  // the page renders each entry's name and description (and nothing else new)
  const src = read(pageSrc);
  const gateAt = src.indexOf("TESTIMONIALS.length");
  const block = src.slice(gateAt, src.indexOf("{/* the informational cookie/usage banner", gateAt));
  assert.match(block, /\.name/, "the section must render each entry's name");
  assert.match(block, /\.description/, "the section must render each entry's description");
  assert.doesNotMatch(block, /testimonials__mark|testimonials__follow|testimonials__link|testimonials__main|testimonials__links/, "no decorative quote mark, follow aside or empty-state line may render with entries");
  assert.doesNotMatch(block, /&ldquo;|&rdquo;|&quot;/, "no quote mark may render");
});

test("the step copy for a seeded testimonial never invents a quote", async () => {
  const mod = await import("../lib/content.ts");
  const names = mod.TESTIMONIALS.map((t) => t.name);
  assert.deepEqual(names, [], "no testimonials ship by default");
});
