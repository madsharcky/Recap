#!/usr/bin/env node
/**
 * Admin export check — guards the static admin panel against the two failure
 * modes that silently render stale or broken markup:
 *
 *   1. Stale export: out/admin/index.html (and style.css) drifted from public/admin/.
 *      The admin SPA is NOT rebuilt by `next build` in a way that proves freshness —
 *      it is copied at build time — so compare hashes, not timestamps.
 *   2. No inline scripts/styles: the CSP is self-only, so both admin pages must
 *      ship external files only. The SPA ships no bundler, so a syntax error
 *      would ship silently — the external JS files are checked on disk instead.
 *
 * Both fail loudly with a rebuild hint. Fail = non-zero exit.
 */

import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`✗ ${msg}`);
}
function ok(msg) {
  console.log(`✓ ${msg}`);
}

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

const ROOT = new URL("../", import.meta.url).pathname;

// --- Check 1: fresh export ---
// Enumerated from public/admin/, so a new file added to the SPA is automatically
// freshness-checked — no hand-maintained list to drift out of sync.
const adminFiles = (await readdir(join(ROOT, "public", "admin")))
  .filter((f) => /\.(html|css|js)$/.test(f))
  .sort();
for (const file of adminFiles) {
  const srcPath = join(ROOT, "public", "admin", file);
  const outPath = join(ROOT, "out", "admin", file);
  let srcBuf, outBuf;
  try {
    srcBuf = await readFile(srcPath);
  } catch (err) {
    fail(`missing source file ${srcPath}: ${err.message}`);
    continue;
  }
  try {
    outBuf = await readFile(outPath);
  } catch {
    fail(`missing export ${outPath} — the static export is missing. Run: npm run build`);
    continue;
  }
  if (sha256(srcBuf) !== sha256(outBuf)) {
    fail(`stale export: out/admin/${file} differs from public/admin/${file} — run: npm run build`);
  } else {
    ok(`out/admin/${file} matches public/admin/${file}`);
  }
}

// --- Check 1b: _headers file must exist and be fresh ---
{
  const srcPath = join(ROOT, "public", "_headers");
  const outPath = join(ROOT, "out", "_headers");
  let srcBuf, outBuf;
  try { srcBuf = await readFile(srcPath); } catch (err) { fail(`missing source _headers: ${err.message}`); }
  try { outBuf = await readFile(outPath); } catch { fail(`missing export out/_headers — the static export is missing. Run: npm run build`); }
  if (srcBuf && outBuf) {
    if (sha256(srcBuf) !== sha256(outBuf)) fail("stale export: out/_headers differs from public/_headers — run: npm run build");
    else ok("out/_headers matches public/_headers");
  }
  if (srcBuf) {
    const text = srcBuf.toString("utf8");
    for (const needle of ["Content-Security-Policy", "frame-ancestors 'none'", "Referrer-Policy", "Strict-Transport-Security", "X-Content-Type-Options: nosniff"]) {
      if (text.includes(needle)) ok(`_headers contains ${needle}`);
      else fail(`_headers is missing: ${needle}`);
    }
  }
}

// --- Check 2: no inline styles/scripts + required elements ---
// The CSP is self-only (no 'unsafe-inline'), so both admin pages must be free of
// inline <script>/<style> blocks — the SPA ships as external files only.
const readAdminPage = async (name) => {
  try {
    return await readFile(join(ROOT, "public", "admin", name), "utf8");
  } catch (err) {
    fail(`cannot read public/admin/${name}: ${err.message}`);
    return "";
  }
};
const pages = {
  "index.html": await readAdminPage("index.html"),
  "login.html": await readAdminPage("login.html"),
};
for (const [name, page] of Object.entries(pages)) {
  if (!page) continue;
  const inlineScripts = [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  if (inlineScripts.length > 0) {
    fail(`${name}: ${inlineScripts.length} inline <script> block(s) — move to an external file (CSP is self-only)`);
  } else {
    ok(`${name}: no inline <script> blocks`);
  }
  if (/<style[^>]*>/i.test(page)) {
    fail(`${name}: inline <style> block — move to style.css (CSP is self-only)`);
  } else {
    ok(`${name}: no inline <style> blocks`);
  }
  // Every external script referenced must exist on disk next to the page and parse.
  const seen = new Set();
  for (const m of page.matchAll(/<script\s+src="([^"]+)"/gi)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    let buf;
    try {
      buf = await readFile(join(ROOT, "public", "admin", m[1]), "utf8");
      ok(`${name}: references existing script ${m[1]}`);
    } catch {
      fail(`${name}: references missing script ${m[1]}`);
      continue;
    }
    try {
      new Function(buf);
      ok(`${m[1]} parses`);
    } catch (err) {
      fail(`${m[1]} does not parse: ${err.message}`);
    }
  }
}

const html = pages["index.html"];
if (html) {
  // Required SPA elements — without these the panel renders nothing useful.
  for (const needle of ["id=\"link-form\"", "id=\"link-list\"", "id=\"panel-meta\"", "id=\"logout-button\"", "id=\"analytics-visits\"", "id=\"analytics-sources\"", "id=\"analytics-countries\"", "id=\"analytics-pages\"", "id=\"analytics-window-selector\"", "id=\"analytics-chart\"", "id=\"settings-form\"", "id=\"settings-status\"", "id=\"link-list-error\"", "id=\"link-retry\"", "id=\"settings-retry\"", "id=\"analytics-retry\""]) {
    if (html.includes(needle)) ok(`has ${needle}`);
    else fail(`missing element: ${needle}`);
  }
}

if (failures > 0) {
  console.error(`\nadmin-export: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nadmin-export: OK");
