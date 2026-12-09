#!/usr/bin/env node
/**
 * Migration check — guards the SQL in supabase/migrations/ against the failure
 * mode that reaches production silently: a file that fails to parse (a typo,
 * an unbalanced paren, an identifier that isn't Postgres), or that is named or
 * ordered so it would apply in a surprising sequence.
 *
 * For every migration file it:
 *   1. checks the filename convention: <14-digit timestamp>_<snake_case>.sql
 *   2. checks the files sort in strictly increasing timestamp order
 *   3. parses the file with the real PostgreSQL parser (libpg-query, a wasm
 *      build of the Postgres C parser) — a syntax error fails loudly
 *
 * Deliberately does NOT claim to catch semantic errors (type/column name
 * collisions, missing types) — those need a database. If the parse passes but
 * the migration would misbehave, run it against the DB first (dry-run or a
 * rolled-back transaction).
 *
 * Run with: npm run check:migrations (wired into npm test + setup:hooks)
 */
import { readdir, readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadModule, parseSync } from "libpg-query";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = join(ROOT, "supabase", "migrations");

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`✗ ${msg}`);
}
function ok(msg) {
  console.log(`✓ ${msg}`);
}

const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort();
if (files.length === 0) {
  fail(`no migration files in supabase/migrations/`);
  process.exit(1);
}

for (const file of files) {
  const label = `supabase/migrations/${file}`;
  const nameMatch = /^(\d{14})_([a-z0-9_]+)\.sql$/.exec(file);
  if (!nameMatch) {
    fail(`${label}: filename must be '<14-digit timestamp>_<snake_case>.sql'`);
    continue;
  }
}

// Timestamps must be unique and strictly increasing in filename order — the
// CLI applies migrations in filename order.
const timestamps = files.map((f) => /^(\d{14})_/.exec(f)?.[1]);
for (let i = 1; i < timestamps.length; i++) {
  const prev = timestamps[i - 1], cur = timestamps[i];
  if (!prev || !cur) continue; // handled by the per-file check
  if (cur <= prev) {
    fail(`supabase/migrations/${files[i]}: timestamp ${cur} is not greater than ${prev} — migrations apply in filename order`);
  }
}

await loadModule();
for (const file of files) {
  const label = `supabase/migrations/${file}`;
  if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(file)) continue; // already reported
  const sql = await readFile(join(MIGRATIONS, file), "utf8");
  try {
    parseSync(sql);
    ok(`${label}: parses`);
  } catch (err) {
    fail(`${label}: does not parse — ${err?.message || err}`);
  }
}

if (failures > 0) {
  console.error(`\ncheck-migrations: ${failures} check(s) failed`);
  process.exit(1);
}
console.log(`\ncheck-migrations: OK (${files.length} files)`);
