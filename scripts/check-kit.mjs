#!/usr/bin/env node
/**
 * Kit check — guards the design-taste-frontend kit against the two failure
 * modes that ship silently every time the kit is edited:
 *
 *   1. A JS/MJS file under .agents/skills/design-taste-frontend/ with a
 *      syntax error. The gate fails on it ~10 minutes in; nothing runs
 *      node --check on the skill before then.
 *   2. The served copy (public/assets/**) drifting from the canonical kit
 *      (.agents/skills/design-taste-frontend/assets/**). Both are committed
 *      and `public/assets/` is what the site actually serves, so a silent
 *      mismatch ships a stale look with no error anywhere.
 *
 * Non-asset files of the kit (SKILL.md, references/, scripts/) are never
 * compared to public/assets — they are not served. Site assets that exist
 * in public/assets/ but not in the kit (photos, icons, photos.json) are
 * allowed and skipped.
 *
 * Fail = non-zero exit.
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KIT = join(ROOT, ".agents", "skills", "design-taste-frontend");
const SERVED = join(ROOT, "public", "assets");

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`✗ ${msg}`);
}

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (st.isFile()) out.push(p);
  }
  return out;
}

// --- Check 1: every JS/MJS of the kit parses ---
const js = walk(KIT).filter(f => /\.(mjs|js)$/.test(f));
for (const file of js) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    const lines = (err.stderr || err.stdout || "").toString().trim().split("\n").map(x => x.trim()).filter(Boolean);
    const out = lines.find(x => /^\w*Error\b:/.test(x)) || lines.find(x => /could not|did not|no such|timed out|not found/i.test(x)) || lines[lines.length - 1] || err.message;
    fail(`${relative(ROOT, file)}: ${out}`);
  }
}
console.log(`✓ ${js.length} kit JS/MJS files parse`);

// --- Check 2: every kit asset is byte-identical in the served copy ---
const kitFiles = walk(join(KIT, "assets"));
let mirrored = 0;
for (const file of kitFiles) {
  const rel = relative(join(KIT, "assets"), file);
  const served = join(SERVED, rel);
  if (!existsSync(served)) {
    fail(`missing served copy public/assets/${rel} (kit file has no served twin: cp the kit's assets over public/assets/)`);
    continue;
  }
  if (sha256(readFileSync(served)) !== sha256(readFileSync(file))) {
    fail(`stale served copy public/assets/${rel} differs from the kit — re-copy the kit's assets over public/assets/`);
    continue;
  }
  mirrored += 1;
}
console.log(`✓ ${mirrored}/${kitFiles.length} kit asset files byte-identical in public/assets/`);

if (failures) {
  console.error(`check:kit: ${failures} failure(s)`);
  process.exit(1);
}
console.log("check:kit: PASS — the kit parses and the served copy is byte-identical");
