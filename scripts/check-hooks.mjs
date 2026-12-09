#!/usr/bin/env node
/**
 * Hook check — guards the pre-commit hook against silent drift. The hook is
 * generated (scripts/pre-commit.mjs) from a hardcoded BODY string that names
 * checks by npm script name. If a script is renamed or dropped from
 * package.json, the hook breaks at commit time — too late to fix attributably.
 *
 * For every `npm run <name>` command in the pre-commit BODY it:
 *   1. asserts the NAME exists in package.json scripts
 *   2. asserts package.json parses as JSON
 *
 * Deliberately does NOT verify that the on-disk hook matches the generated
 * BODY — it is a local, untracked file that CI cannot see; the honest check
 * is on the generated source of truth. Re-run `npm run setup:hooks` to
 * reinstall after the BODY changes.
 *
 * Run with: npm run check:hooks (wired into npm test)
 */
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`✗ ${msg}`);
}
function ok(msg) {
  console.log(`✓ ${msg}`);
}

const generator = await readFile(join(ROOT, "scripts", "pre-commit.mjs"), "utf8");
const bodyMatch = /const BODY = `([\s\S]*?)`;/.exec(generator);
if (!bodyMatch) {
  fail("scripts/pre-commit.mjs: could not extract the BODY template literal");
  process.exit(1);
}
const body = bodyMatch[1];

const bodyLines = body.split("\n").filter((l) => l.trim().startsWith("npm run"));
const names = [...new Set(bodyLines.flatMap((l) => [...l.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1])))];
if (names.length === 0) {
  fail("scripts/pre-commit.mjs: no `npm run <name>` commands found in the BODY");
  process.exit(1);
}

let pkg;
try {
  pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
} catch (err) {
  fail(`package.json: does not parse — ${err?.message || err}`);
  process.exit(1);
}

for (const name of names) {
  if (!pkg.scripts?.[name]) {
    fail(`package.json: the pre-commit hook runs 'npm run ${name}', but no '${name}' script exists`);
  } else {
    ok(`npm run ${name}: exists in package.json (${pkg.scripts[name]})`);
  }
}

if (failures > 0) {
  console.error(`\ncheck-hooks: ${failures} check(s) failed`);
  process.exit(1);
}
console.log(`\ncheck-hooks: OK (${names.length} hook steps)`);
