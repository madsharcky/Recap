#!/usr/bin/env node
/**
 * Content exports guard — fails when a COPY leaf in lib/content.ts is unused.
 *
 * The content module is the one source of truth for the public site's copy.
 * A section whose copy moved (issue #189: FAQ moved from /contact to
 * /travel-information) leaves dead leaves behind — nothing references them,
 * and the module silently drifts. This check makes that drift loud.
 *
 * For every leaf key in the COPY literal it asserts, by name, that the leaf
 * string appears somewhere in the consumer source tree (app/, components/,
 * lib/, scripts/, worker/ — excluding lib/content.ts itself).
 *
 * Honesty notes — what this does NOT claim to catch:
 *   - Leaf keys under an array (e.g. howSteps: [{ step, line }]) are data-shape
 *     keys of the element objects, not COPY-facing — they are skipped.
 *   - The presence check uses the leaf's terminal segment (a string), so generic
 *     names like "h1"/"lead"/"heading" can never fail. The check catches
 *     distinctive dead leaves — the class of drift that bit us.
 *   - Only reads lib/content.ts; rewrites nothing.
 *
 * Run with: npm run check:content-exports (wired into npm test + the pre-commit hook)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkGate } from "./check-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const gate = checkGate("check-content-exports");
const { ok, fail } = gate;

const CONTENT = join(ROOT, "lib", "content.ts");
const contentSrc = readFileSync(CONTENT, "utf8");

// --- extract the COPY literal (from the declaration to its closing "} as const;")
const declAt = contentSrc.indexOf("export const COPY");
if (declAt === -1) {
  fail("lib/content.ts: no `export const COPY` declaration found");
  gate.finish();
}
const endAt = contentSrc.indexOf("} as const;", declAt);
if (endAt === -1) {
  fail("lib/content.ts: could not find the end of the COPY literal ('} as const;')");
  gate.finish();
}
const literal = contentSrc.slice(declAt, endAt);

// --- token-walk the literal: identifiers and punctuation; strings, line
// --- comments and block comments skipped
const tokens = [];
let i = 0;
while (i < literal.length) {
  const ch = literal[i];
  if (ch === " " || ch === "\n" || ch === "\t" || ch === "\r") { i++; continue; }
  if (ch === "/" && literal[i + 1] === "/") {
    const e = literal.indexOf("\n", i);
    i = e === -1 ? literal.length : e + 1;
    continue;
  }
  if (ch === "/" && literal[i + 1] === "*") {
    const e = literal.indexOf("*/", i + 2);
    i = e === -1 ? literal.length : e + 2;
    continue;
  }
  if (ch === "\"" || ch === "'" || ch === "`") {
    const q = ch;
    i++;
    while (i < literal.length && literal[i] !== q) {
      if (literal[i] === "\\") i++;
      i++;
    }
    i++;
    tokens.push({ type: "string" });
    continue;
  }
  if (/[A-Za-z_$]/.test(ch)) {
    let j = i;
    while (j < literal.length && /[\w$]/.test(literal[j])) j++;
    tokens.push({ type: "ident", value: literal.slice(i, j) });
    i = j;
    continue;
  }
  if ("{}[]:,=".includes(ch)) {
    tokens.push({ type: ch });
    i++;
    continue;
  }
  i++;
}

// --- walk the token stream, collecting leaf paths.
// Frames are pushed ONLY at a key-colon that opens a nested object/array —
// that is the only place a frame is legitimately created. Plain `{`/`}`/`[`/`]`
// tokens inside arrays (data-shape element objects) are skipped entirely;
// leaves inside an array frame are excluded by the inArray check below.
const stack = [{ type: "obj", key: null }];
const leafPaths = [];

for (let k = 0; k < tokens.length; k++) {
  const tok = tokens[k];
  if (tok.type === "}" || tok.type === "]") {
    stack.pop();
    continue;
  }
  if (tok.type !== "ident") continue;
  if (tokens[k + 1]?.type !== ":") continue; // not a key
  const key = tok.value;
  const afterColon = tokens[k + 2];
  if (!afterColon) continue;
  if (afterColon.type === "{") {
    stack.push({ type: "obj", key });
    continue;
  }
  if (afterColon.type === "[") {
    stack.push({ type: "array", key });
    continue;
  }
  // leaf — excluded if inside any array frame (data-shape element keys)
  const inArray = stack.some((f) => f.type === "array");
  if (!inArray) {
    const path = stack
      .filter((f) => f.type === "obj")
      .map((f) => f.key)
      .filter(Boolean)
      .join(".");
    leafPaths.push(path ? `${path}.${key}` : key);
  }
}

// --- collect the consumer source tree (exclude lib/content.ts itself)
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "out", "public", "harness", "worker"]);
const CONSUMER_EXTS = new Set([".ts", ".tsx", ".js", ".mjs", ".jsx"]);
const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (SKIP_DIRS.has(entry)) continue;
    const st = statSync(full);
    if (st.isDirectory()) { walk(full); continue; }
    const dot = full.lastIndexOf(".");
    if (dot === -1 || !CONSUMER_EXTS.has(full.slice(dot))) continue;
    if (full.endsWith(join("lib", "content.ts"))) continue;
    files.push(full);
  }
})(ROOT);

let haystack = "";
for (const f of files) haystack += readFileSync(f, "utf8");

// --- every leaf must be referenced somewhere in the consumer tree
const unused = [];
for (const path of leafPaths) {
  const leaf = path.split(".").pop();
  if (!haystack.includes(leaf)) unused.push(path);
}

ok(`lib/content.ts: ${leafPaths.length} COPY leaf keys collected`);
ok(`consumer tree: ${files.length} files`);

for (const u of unused) fail(`lib/content.ts: COPY ${u} is unused — no reference in the consumer source tree`);

gate.finish(`check:content-exports: OK (${leafPaths.length} leaves)`);
