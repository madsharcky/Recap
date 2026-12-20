#!/usr/bin/env node
/**
 * SEO build-output check — verifies the static export (out/) against the
 * declared contract:
 *
 *   1. robots.txt exists and disallows /admin/.
 *   2. sitemap.xml exists and lists EXACTLY the public routes (static routes
 *      from app/sitemap.ts + one entry per tour slug from lib/content.ts's TOURS)
 *      — no /admin route, no extra route.
 *   3. llms.txt exists and contains the business name and tagline from
 *      lib/content.ts.
 *   4. Every canonical tag found in the built HTML points at the declared
 *      SITE_URL (when NEXT_PUBLIC_SITE_URL is set); when it is unset, no
 *      canonical may appear at all.
 *
 * Everything is derived from the repo itself (lib/content.ts + app/sitemap.ts +
 * the built output), never from a hand-maintained list. Fail loudly with the
 * offending file and value named. Fail = non-zero exit.
 *
 * Like smoke.mjs, this needs a built export — run `npm run build` first.
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { checkGate } from "./check-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");

const gate = checkGate("check:seo");
const { ok, fail } = gate;

// --- Declared SITE_URL (same read logic as lib/site-url.ts) ---
function readSiteUrl() {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : null;
}
const SITE_URL = readSiteUrl();

// --- Derived facts: business name, tagline, tour slugs, static routes ---
const contentSrc = readFileSync(join(ROOT, "lib", "content.ts"), "utf8");
const sitemapSrc = readFileSync(join(ROOT, "app", "sitemap.ts"), "utf8");

const businessName = contentSrc.match(/businessName:\s*"([^"]+)"/)?.[1];
const tagline = contentSrc.match(/tagline:\s*"([^"]+)"/)?.[1];
const slugs = [...contentSrc.matchAll(/slug:\s*"([^"]+)"/g)].map((m) => m[1]);
const staticBlock = sitemapSrc.match(/staticRoutes\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? "";
const staticRoutes = [...staticBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]);

if (!businessName) fail("lib/content.ts: businessName not found — cannot verify llms.txt");
if (!tagline) fail("lib/content.ts: tagline not found — cannot verify llms.txt");
if (slugs.length === 0) fail("lib/content.ts: no tour slugs found — cannot verify sitemap.xml");
if (staticRoutes.length === 0) fail("app/sitemap.ts: staticRoutes not found — cannot verify sitemap.xml");

const expectedRoutes = [...staticRoutes, ...slugs.map((slug) => `/tours/${slug}`)];

// --- Missing build ---
if (!existsSync(OUT)) {
  fail("the static export is missing — out/ does not exist. Run: npm run build");
  gate.finish();
}

// --- robots.txt ---
const robotsPath = join(OUT, "robots.txt");
if (!existsSync(robotsPath)) {
  fail("missing out/robots.txt — the static export is missing; run: npm run build");
} else {
  const robots = readFileSync(robotsPath, "utf8");
  const disallowsAdmin = /^\s*disallow\s*:\s*\/admin\//im.test(robots);
  if (!disallowsAdmin) {
    fail(`out/robots.txt does not disallow /admin/ — expected 'Disallow: /admin/' (got: ${robots.trim().split("\n")[0] || "<empty>"}; actual content:\n${robots})`);
  } else {
    ok("out/robots.txt disallows /admin/");
  }
}

// --- sitemap.xml ---
const sitemapPath = join(OUT, "sitemap.xml");
if (!existsSync(sitemapPath)) {
  fail("missing out/sitemap.xml — the static export is missing; run: npm run build");
} else {
  const xml = readFileSync(sitemapPath, "utf8");
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((m) => {
    const trimmed = m[1].trim().replace(/\/+$/, "");
    return trimmed || "/";
  });
  // strip the origin for the path comparison and compare each loc's path against
  // the expected route set; the URL form above is what SITE_URL-prefixed locs are checked against
  if (SITE_URL) {
    const expected = expectedRoutes.map((p) => (p === "/" ? SITE_URL : `${SITE_URL}${p}`));
    const actualSet = new Set(locs);
    const expectedSet = new Set(expected);
    for (const loc of locs) {
      if (!expectedSet.has(loc)) fail(`out/sitemap.xml lists a route that is not a public route: ${loc}`);
    }
    for (const url of expected) {
      if (!actualSet.has(url)) fail(`out/sitemap.xml is missing the expected route: ${url}`);
    }
    if (locs.length === 0) {
      fail("out/sitemap.xml is empty — expected the public routes when SITE_URL is set");
    }
    if (locs.length > 0 && !locs.some((l) => l.includes("/admin"))) {
      ok(`out/sitemap.xml lists ${locs.length} route(s)`);
    }
  } else {
    if (locs.length > 0) {
      fail(`out/sitemap.xml lists ${locs.length} URL(s) while SITE_URL is unset — nothing may be emitted without a declared domain (got: ${locs.join(", ")})`);
    } else {
      ok("out/sitemap.xml emits no URLs (SITE_URL unset)");
    }
  }
}

// --- llms.txt ---
const llmsPath = join(OUT, "llms.txt");
if (!existsSync(llmsPath)) {
  fail("missing out/llms.txt — the static export is missing; run: npm run build");
} else {
  const llms = readFileSync(llmsPath, "utf8");
  if (businessName && !llms.includes(businessName)) fail(`out/llms.txt is missing the business name ${JSON.stringify(businessName)}`);
  if (tagline && !llms.includes(tagline)) fail(`out/llms.txt is missing the tagline ${JSON.stringify(tagline)}`);
  if (businessName && tagline && llms.includes(businessName) && llms.includes(tagline)) {
    ok("out/llms.txt contains the business name and tagline");
  }
}

// --- canonical tags in built HTML ---
function walkHtml(dir) {
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d)) {
      const p = join(d, entry);
      const st = statSync(p);
      if (st.isDirectory()) {
        const rel = relative(dir, p);
        // /admin/ is the SPA panel and /assets/ holds the design-kit demo files —
        // neither is a built route page.
        if (rel === "admin" || rel.startsWith("admin/")) continue;
        if (rel === "assets" || rel.startsWith("assets/")) continue;
        walk(p);
      } else if (st.isFile() && entry.endsWith(".html")) out.push(p);
    }
  };
  walk(dir);
  return out;
}

const htmlFiles = walkHtml(OUT);
let canonicalCount = 0;
let canonicalFailures = 0;
for (const file of htmlFiles) {
  // strip comments before matching: a commented-out placeholder is not a tag
  const html = readFileSync(file, "utf8").replace(/<!--[\s\S]*?-->/g, "");
  for (const m of html.matchAll(/<link[^>]*rel="canonical"[^>]*>/gi)) {
    canonicalCount += 1;
    const href = m[0].match(/href="([^"]*)"/i)?.[1];
    const label = relative(ROOT, file);
    if (!href) {
      canonicalFailures += 1;
      fail(`${label}: canonical <link> has no href`);
      continue;
    }
    if (!SITE_URL) {
      canonicalFailures += 1;
      fail(`${label}: canonical tag ${JSON.stringify(href)} present while NEXT_PUBLIC_SITE_URL is unset — no canonical may appear`);
      continue;
    }
    if (!href.startsWith(SITE_URL)) {
      canonicalFailures += 1;
      fail(`${label}: canonical ${JSON.stringify(href)} does not point at the declared SITE_URL ${JSON.stringify(SITE_URL)}`);
      continue;
    }
    // canonical path must be one of the public routes (or their SITE_URL-prefixed URL)
    const path = href.slice(SITE_URL.length) || "/";
    if (!expectedRoutes.includes(path)) {
      canonicalFailures += 1;
      fail(`${label}: canonical ${JSON.stringify(href)} is a route that is not public: ${path}`);
    }
  }
}
if (canonicalFailures === 0) {
  if (SITE_URL) ok(`${canonicalCount} canonical tag(s) across ${htmlFiles.length} built page(s)`);
  else if (canonicalCount === 0) ok(`no canonical tags across ${htmlFiles.length} built page(s) (SITE_URL unset)`);
}

gate.finish("check:seo: PASS — robots.txt, sitemap.xml, llms.txt and canonicals verified against the built export");
