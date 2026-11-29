#!/usr/bin/env node
/**
 * Class contract check — every class used in the project's markup must exist in
 * the stylesheet chain (the kit's linked .css files under public/assets/ plus
 * app/globals.css). A class with no rule anywhere is dead markup — it renders
 * nothing and usually means a rename left a dangling selector or a spot where
 * the two sides drifted apart.
 *
 * The check is deliberately one-directional and cheap:
 *   FAIL  class used in markup, defined nowhere
 *   WARN  class defined in app/globals.css, used nowhere (reported, non-failing)
 *
 * The kit CSS is a superset — it is scanned but never reported dead; only the
 * project's own stylesheet is judged for stale rules.
 *
 * Run with: npm run check:classes (wired into npm test)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// --- every stylesheet the site links + the project stylesheet
const kitSheets = walk(join(ROOT, "public/assets")).filter((f) => f.endsWith(".css"));
const ownSheets = [join(ROOT, "app/globals.css")];

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, " ");
// Classes the runtime scripts add at runtime (system.js toggles .is-open on the nav),
// so they appear neither in markup nor in a className. Documented here, not special-cased away.
const RUNTIME_CLASSES = new Set(["is-open"]);

const defined = new Map(); // class -> file that defined it
for (const file of [...kitSheets, ...ownSheets]) {
  const css = stripComments(readFileSync(file, "utf8"));
  for (const m of css.matchAll(/\.([A-Za-z][A-Za-z0-9_-]*)/g)) {
    if (!defined.has(m[1])) defined.set(m[1], file);
  }
}

// --- every class used in the project's markup
const JSX = [join(ROOT, "app"), join(ROOT, "components")];
const used = new Map(); // class -> [{file, line}]
for (const dir of JSX) {
  for (const file of walk(dir)) {
    if (!/\.(tsx|ts|jsx|js)$/.test(file)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/className="([^"]*)"/g)) {
        for (const cls of m[1].split(/\s+/).filter(Boolean)) {
          if (!used.has(cls)) used.set(cls, []);
          used.get(cls).push({ file: file.slice(ROOT.length + 1), line: i + 1 });
        }
      }
    });
  }
}

// Classes that exist in markup to be read by the gate audit or the smoke test,
// not to be styled — the kit's own documented hooks. They are not dead markup.
const HOOKS = new Map([
  ["statement", "the gate's statement-section rule reads it (consistency.mjs, STATEMENT)"],
  ["testimonials", "the gate audit labels the testimonials section by its class"],
]);

const problems = [];
for (const [cls, uses] of used) {
  if (!defined.has(cls) && !HOOKS.has(cls)) problems.push({ cls, uses });
}
const hooks = [...used.keys()].filter((cls) => !defined.has(cls) && HOOKS.has(cls));
for (const cls of hooks) {
  const where = used.get(cls).map((u) => `${u.file}:${u.line}`).join(", ");
  console.log(`  HOOK .${cls} — deliberate audit/agent hook, not styled: ${HOOKS.get(cls)} (${where})`);
}

const missing = problems.length;
console.log(
  `css-classes: ${used.size} classes used in markup, ${defined.size} selectors in the stylesheet chain; ${missing} missing`,
);
for (const { cls, uses } of problems) {
  const where = uses.map((u) => `${u.file}:${u.line}`).join(", ");
  console.log(`  MISSING .${cls} — used at ${where}`);
}

// informational: rules in the project stylesheet nobody references
const ownClasses = new Set();
for (const f of ownSheets) {
  for (const m of stripComments(readFileSync(f, "utf8")).matchAll(/\.([A-Za-z][A-Za-z0-9_-]*)/g)) {
    ownClasses.add(m[1]);
  }
}
const ownDead = [...ownClasses].filter((cls) => !used.has(cls) && !RUNTIME_CLASSES.has(cls) && !HOOKS.has(cls));
if (ownDead.length) {
  console.log(
    `css-classes: ${ownDead.length} rule(s) in app/globals.css no markup references: ${JSON.stringify(ownDead)}`,
  );
}

if (missing) {
  console.error(`css-classes: FAIL — ${missing} class(es) used in markup are not defined in any stylesheet`);
  process.exit(1);
}
