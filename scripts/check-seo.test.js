// Behaviour tests for issue #162 (spec #158): scripts/check-seo.mjs.
// The seam is the source level — the guard must derive its expected facts from
// the single sources of truth (lib/routes.ts + lib/content.ts), never from a
// hand-maintained list or a parsed-and-fragile copy in app/sitemap.ts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const guardSrc = "../scripts/check-seo.mjs";

test("scripts/check-seo.mjs exists and uses the shared checkGate contract", () => {
  assert.ok(existsSync(new URL(guardSrc, import.meta.url)), "scripts/check-seo.mjs must exist");
  const src = read(guardSrc);
  assert.match(src, /import\s*\{\s*checkGate\s*\}\s*from\s*["']\.\/check-gate\.mjs["']/, "check:seo must import checkGate from ./check-gate.mjs");
  assert.match(src, /checkGate\(\s*["']check:seo["']\s*\)/, "check:seo must construct the gate as check:seo");
});

test("the guard derives static routes from lib/routes.ts — never from a parsed inline block in app/sitemap.ts", () => {
  const src = read(guardSrc);
  assert.match(src, /lib["'/]+routes\.ts/, "check:seo must read the shared route list (lib/routes.ts)");
  assert.match(src, /PUBLIC_ROUTES/, "check:seo must parse PUBLIC_ROUTES from lib/routes.ts");
  // the regression guard: the guard must NOT parse the old inline staticRoutes
  // block out of app/sitemap.ts (the routes.ts refactor silently broke that path)
  assert.doesNotMatch(src, /app["'\/\\]+sitemap\.ts/, "check:seo must not read app/sitemap.ts as a route source");
});

test("the guard derives the other facts from lib/content.ts", () => {
  const src = read(guardSrc);
  assert.match(src, /lib["'/]+content\.ts/, "check:seo must read the content module");
  assert.match(src, /businessName/, "check:seo must derive the business name from the content module");
  assert.match(src, /tagline/, "check:seo must derive the tagline from the content module");
  assert.match(src, /slug/, "check:seo must derive tour slugs from the content module");
});

test("the guard covers the contract: robots disallow, exact route set, llms.txt, canonicals", () => {
  const src = read(guardSrc);
  assert.match(src, /admin/, "check:seo must verify the robots disallow for /admin/");
  assert.match(src, /sitemap\.xml/, "check:seo must verify sitemap.xml");
  assert.match(src, /llms\.txt/, "check:seo must verify llms.txt");
  assert.match(src, /rel="canonical"/, "check:seo must scan built HTML for canonical tags");
  assert.match(src, /NEXT_PUBLIC_SITE_URL/, "check:seo must read NEXT_PUBLIC_SITE_URL");
});

test("the guard is wired into package.json as check:seo and into npm test", () => {
  const pkg = read("../package.json");
  assert.match(pkg, /"check:seo"\s*:\s*"node scripts\/check-seo\.mjs"/, "package.json must define npm run check:seo");
  const testChain = pkg.match(/"test"\s*:\s*"([^"]+)"/)?.[1] ?? "";
  assert.match(testChain, /check:seo/, "npm test must run check:seo");
});
