#!/usr/bin/env node
/**
 * Brand guard — the one file pair that carries the RECAP brand guideline into
 * the page: the :root seam in app/layout.tsx (the tokens) and the brand rules in
 * app/globals.css (the page-level work).
 *
 * Why it exists: a truncated-to-EOF edit of globals.css once silently dropped the
 * page-level brand rules (dark footer band, Montserrat nav, gold underline,
 * green h1/h2, Allura tagline). Only check:classes caught one class; the lost
 * rules were kit-provided classes and passed silently. That is the class of loss
 * this guard exists to make loud.
 *
 * Fails when (a) a required :root token is missing or drifted, and (b) a
 * required brand rule in globals.css is missing or no longer carries its brand
 * value. Presence, not exact-text duplication: it reads both files and asserts
 * each brand invariant by selector + required value fragments.
 *
 * Run with: npm run check:brand (wired into npm test + the pre-commit hook)
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkGate } from "./check-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const gate = checkGate("brand");
const { ok, fail } = gate;

const layout = readFileSync(join(ROOT, "app/layout.tsx"), "utf8");
const globals = readFileSync(join(ROOT, "app/globals.css"), "utf8");

// --- (a) the :root seam: required tokens and their documented values
const REQUIRED_ROOT = [
  ["--p-bg", "#FAF8F4"],
  ["--p-surface", "#F2EFE8"],
  ["--p-ink", "#1E1E1B"],
  ["--p-muted", "#454641"],
  ["--p-accent", "#9E7A2F"],
  ["--p-accent-ink", "#0B291A"],
  ["--p-action", "#0B291A"],
  ["--p-inv-bg", "#0B291A"],
  ["--p-inv-muted", "#D6B872"],
  ["--font-display", "Cinzel"],
  ["--font-text", "Open Sans"],
  ["--font-subhead", "Montserrat"],
];
// Allura must appear in the font links (the tagline's script face)
const rootProblems = [];
for (const [token, value] of REQUIRED_ROOT) {
  const re = new RegExp(`${token.replace(/-/g, "\\-")}\\s*:\\s*([^;}]+)`, "i");
  const m = layout.match(re);
  if (!m) {
    rootProblems.push(`layout.tsx :root: missing required token ${token}`);
    continue;
  }
  if (!m[1].toLowerCase().includes(value.toLowerCase())) {
    rootProblems.push(`layout.tsx :root: ${token} drifted — expected ${value}, found "${m[1].trim()}"`);
  }
}
if (!/\bAllura\b/.test(layout)) {
  rootProblems.push("layout.tsx: the Allura font is missing (the tagline's script face)");
}

ok(`layout.tsx :root: checked ${REQUIRED_ROOT.length + 1} brand invariants`);

// --- (b) the globals.css brand rules: required selector + value fragments
// The fragment may be a plain string (escaped) or a RegExp; the selector is a
// regex fragment of the file's rule text (without the closing brace).
const REQUIRED_RULES = [
  {
    name: "green h1/h2",
    selector: "main\\s+h1,\\s*main\\s+h2",
    fragments: ["--p-action"],
  },
  {
    name: "Montserrat nav labels",
    selector: "\\.nav\\s+\\.nav__link",
    fragments: ["--font-subhead", "uppercase"],
  },
  {
    name: "gold underline",
    selector: "\\.nav\\s+\\.nav__link::before",
    fragments: ["--p-accent"],
  },
  {
    name: "Allura tagline",
    selector: "main\\s+\\.hero__tagline",
    fragments: ["Allura", "--p-action"],
  },
  {
    name: "dark green footer band",
    selector: "body\\s*>\\s*footer\\.closing",
    fragments: ["--p-inv-bg"],
  },
  {
    name: "champagne Allura lede",
    selector: "body\\s*>\\s*footer\\.closing\\s+\\.footer__lede",
    fragments: ["Allura", "--p-inv-muted"],
  },
];

const ruleProblems = [];
for (const rule of REQUIRED_RULES) {
  const pattern = new RegExp(`(${rule.selector})[\\s\\S]*?\\{([^}]*)\\}`, "gi");
  let matched = false;
  let good = false;
  for (const block of globals.matchAll(pattern)) {
    matched = true;
    const fragments = rule.fragments.map((f) => new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
    if (fragments.every((re) => re.test(block[2]))) { good = true; break; }
  }
  if (!matched) {
    ruleProblems.push(`globals.css: missing rule {${rule.name}} (selector /${rule.selector}/)`);
  } else if (!good) {
    ruleProblems.push(`globals.css: {${rule.name}} — no rule with /${rule.selector}/ carries ${rule.fragments.join(" and ")}`);
  }
}

ok(`globals.css brand rules: checked ${REQUIRED_RULES.length} required rules`);

for (const msg of rootProblems) fail(`brand (layout.tsx): ${msg}`);
for (const msg of ruleProblems) fail(`brand (globals.css): ${msg}`);

ok(`check:brand: ${REQUIRED_ROOT.length + 1 + REQUIRED_RULES.length} invariants checked`);
gate.finish("check:brand: OK");
