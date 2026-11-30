#!/usr/bin/env node
/**
 * Admin export check — guards the static admin panel against the two failure
 * modes that silently render stale or broken markup:
 *
 *   1. Stale export: out/admin/index.html (and style.css) drifted from public/admin/.
 *      The admin SPA is NOT rebuilt by `next build` in a way that proves freshness —
 *      it is copied at build time — so compare hashes, not timestamps.
 *   2. Broken inline script: the inline <script> block in index.html must parse.
 *      The SPA ships no bundler, so a syntax error ships silently.
 *
 * Both fail loudly with a rebuild hint. Fail = non-zero exit.
 */

import { readFile } from "node:fs/promises";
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
for (const file of ["index.html", "style.css", "app.js", "helpers.js", "config.js"]) {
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

// --- Check 2: inline script syntax + required elements ---
let html;
try {
  html = await readFile(join(ROOT, "public", "admin", "index.html"), "utf8");
} catch (err) {
  fail(`cannot read public/admin/index.html: ${err.message}`);
  html = "";
}

if (html) {
  // Inline script blocks (no src=) must parse as JS.
  const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  if (inlineScripts.length === 0) {
    fail("no inline <script> block found in public/admin/index.html");
  }
  for (const [i, m] of inlineScripts.entries()) {
    try {
      new Function(m[1]);
      ok(`inline script #${i + 1} parses`);
    } catch (err) {
      fail(`inline script #${i + 1} does not parse: ${err.message}`);
    }
  }

  // Required SPA elements — without these the panel renders nothing useful.
  for (const needle of ["id=\"link-form\"", "id=\"link-list\"", "id=\"panel-meta\"", "id=\"logout-button\"", "id=\"analytics-visits\"", "id=\"analytics-sources\""]) {
    if (html.includes(needle)) ok(`has ${needle}`);
    else fail(`missing element: ${needle}`);
  }

}

if (failures > 0) {
  console.error(`\nadmin-export: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nadmin-export: OK");
