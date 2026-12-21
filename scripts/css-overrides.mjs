#!/usr/bin/env node
/**
 * Override-cascade check — every project rule that touches a kit-defined class
 * must beat the kit rule that sets the same property on the same element.
 *
 * globals.css is linked BEFORE the kit stylesheets (app/layout.tsx), so at equal
 * or lower specificity the kit's unlayered rules win — a project rule can look
 * like it applies while setting nothing.
 *
 * This check is the permanent guard. Two real incidents both died this way:
 *   - footer overrides 'main > footer.closing' matched nothing because the
 *     footer is a sibling of <main> (the footer rendered fullscreen);
 *   - phone '.section-head' at [0,1,0] lost to the kit 'main > .section
 *     .section-head' at [0,2,1] (the FAQ head rendered 32px, not 16px).
 *
 * The rule: for every globals.css rule whose LAST compound contains a kit-defined
 * class, compare it against every kit rule whose last compound contains one of
 * those classes. If a kit rule has >= specificity AND sets a property the project
 * rule declares, the project rule is silently inert and this check fails.
 *
 * A conservative matcher — only same-last-class rules (or, for the footer band,
 * the same tail element) are compared, and only the properties the project rule
 * actually declares are checked. Project-only classes are exempt (the kit does not
 * define them).
 *
 * classless-tail extension (issue #196): project rules whose last compound has no
 * class — e.g. `.footer__col ul a:hover` — are skipped entirely by the
 * class-based matcher, and the footer gold-hover bug class died there. For rules
 * targeting the footer band, the check compares the rule against every kit rule
 * with the identical tail element and shadows a `ul`-scoped prefix. Rules in the
 * footer band WITHOUT `ul` in their prefix (e.g. .socials, .footer__links) may
 * not match the kit's ul-scoped rule and are flagged UNVERIFIED rather than
 * silently passed — the checker cannot prove markup structure statically.
 *
 * Known limit — a kit rule whose selector carries a guard this script cannot
 * evaluate statically (:has(...), :nth-child(), :matches(), :lang(), :layer(),
 * complex :not()/:is() with non-attribute/plain arguments, naked attribute
 * selectors) is skipped and every project rule that ties with it passes silently. The gap is flagged, not hidden: the run
 * prints an UNVERIFIED summary (and the full list with CO_VERBOSE=1) and the
 * script says so at the end of the report.:where(...) selectors evaluate normally —
 * :where contributes zero specificity and its arguments count nothing.
 *
 * Run with: npm run check:overrides (wired into npm test; CI runs npm test)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkGate } from "./check-gate.mjs";

const gate = checkGate("check:overrides");
const { fail } = gate;

// CSS_OVERRIDES_ROOT is a test-only seam: the real default is the repo root.
// Tests pass a scratch tree to avoid mutating the working tree.
const ROOT = process.env.CSS_OVERRIDES_ROOT
  ? resolve(process.env.CSS_OVERRIDES_ROOT)
  : join(dirname(fileURLToPath(import.meta.url)), "..");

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

// --- CSS parser: strip comments, brace-match, @media/@supports flatten
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, " ");

function splitAfterParens(s, delimiter) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === delimiter && depth === 0) {
      parts.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function splitByCombinators(selector) {
  // combinators: >, +, ~, or whitespace — outside parens
  const parts = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (depth === 0 && (c === ">" || c === "+" || c === "~" || /\s/.test(c))) {
      if (cur.trim()) parts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseRules(css, out = [], mediaCtx = "") {
  let i = 0;
  const n = css.length;
  while (i < n) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    let depth = 1;
    let j = open + 1;
    while (j < n && depth > 0) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") depth--;
      j++;
    }
    const close = j - 1;
    const head = stripComments(css.slice(i, open)).trim();
    if (head.startsWith("@media") || head.startsWith("@supports")) {
      // capture the condition (and only width/height-style conditions — anything
      // else is left as the raw head, treated as overlapping by default)
      const ctx = head.replace(/^@(media|supports)\s*/i, "").trim();
      parseRules(css.slice(open + 1, close), out, mediaCtx ? `${mediaCtx} & ${ctx}` : ctx);
      i = close + 1;
      continue;
    }
    if (head && !head.startsWith("@")) {
      for (const selector of splitAfterParens(head, ",")) {
        if (!selector.trim()) continue;
        out.push({ selector: selector.trim(), body: css.slice(open + 1, close), media: mediaCtx });
      }
    }
    i = close + 1;
  }
  return out;
}

// does media context A overlap context B? Conservatively: yes unless both are
// width/height conditions with an unavoidable gap. Unknown conditions overlap.
function mediaOverlap(a, b) {
  if (!a || !b) return true;
  const specsA = parseMediaConditions(a);
  const specsB = parseMediaConditions(b);
  if (!specsA || !specsB) return true;
  // combined condition = AND of both sides' conditions
  const conds = [...specsA, ...specsB];
  // find the smallest/largest width bindings
  let minW = -Infinity;
  let maxW = Infinity;
  for (const c of conds) {
    if (c.type === "min-width") minW = Math.max(minW, c.value);
    if (c.type === "max-width") maxW = Math.min(maxW, c.value);
  }
  if (minW === -Infinity && maxW === Infinity) return true;
  return minW <= maxW; // unknown units/types → assume overlap
}

function parseMediaConditions(ctx) {
  // e.g. "(max-width: 1023px)" or "(min-width: 640px) and (max-width: 1023px)"
  const normalized = String(ctx).replace(/\s*&\s*/g, " and ").trim();
  const parts = normalized.split(/\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const m = part.match(/^\(\s*(min-width|max-width|min-height|max-height)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*(px|rem|em|vh|vw|svh)\s*\)$/i);
    if (!m) return null; // unknown condition — treat as overlapping
    out.push({ type: m[1].toLowerCase(), value: Number(m[2]), unit: m[3].toLowerCase() });
  }
  // refuse mixing width and height or unknown units
  const unit = out[0]?.unit;
  if (unit !== "px" && unit !== "em" && unit !== "rem" && unit !== "vw" && unit !== "vh" && unit !== "svh") return null;
  for (const c of out) {
    if (c.unit !== "px" && c.unit !== "rem" && c.unit !== "em") return null;
  }
  return out;
}

function splitDeclarations(body) {
  const out = {};
  for (const decl of body.split(";")) {
    const colon = decl.indexOf(":");
    if (colon < 0) continue;
    const key = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (key && val) out[key] = val;
  }
  return out;
}

// --- selector analysis
function lastCompound(selector) {
  const parts = splitByCombinators(selector);
  return parts.pop() || "";
}

function classesOf(compound) {
  return [...compound.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]);
}

// C = classes/attrs/pseudo-classes; E = elements/pseudo-elements; I = ids.
// The argument of :not()/:is()/:has() contributes the max of its arguments.
function specificityOf(selector) {
  const stripped = selector.replace(/:(?:not|is|has|where)\(([^)]*)\)/g, " ");
  return combine(specificityOfRaw(stripped), collectArguments(selector));
}

function specificityOfRaw(s) {
  let ids = 0;
  let classes = 0;
  let elements = 0;
  for (const compound of splitByCombinators(s)) {
    const spec = compoundSpecificity(compound);
    ids += spec.ids;
    classes += spec.classes;
    elements += spec.elements;
  }
  return { ids, classes, elements };
}

function collectArguments(selector) {
  let ids = 0;
  let classes = 0;
  let elements = 0;
  for (const m of selector.matchAll(/:(is|not|has|where)\(([^)]*)\)/g)) {
    const name = m[1];
    if (name === "where") continue;
    const args = splitAfterParens(m[2].trim(), ",");
    let best = { ids: 0, classes: 0, elements: 0 };
    for (const arg of args) {
      for (const inner of splitByCombinators(arg)) {
        // take each compound in the argument as its own specificity (the argument
        // is a selector list — for :is() the max of them counts)
        const spec = compoundSpecificity(inner);
        if (cmpSpec(spec, best) > 0) best = spec;
      }
    }
    ids += best.ids;
    classes += best.classes;
    elements += best.elements;
  }
  return { ids, classes, elements };
}

function compoundSpecificity(compound) {
  let ids = 0;
  let classes = 0;
  let elements = 0;
  ids += [...compound.matchAll(/#([A-Za-z_-][\w-]*)/g)].length;
  classes += [...compound.matchAll(/\.([A-Za-z_-][\w-]*)/g)].length;
  classes += [...compound.matchAll(/\[[^\]]+\]/g)].length;
  // pseudo-elements: ::x — count as elements, not classes
  const pseudoElements = compound.match(/::([A-Za-z_-][\w-]*)/g) || [];
  elements += pseudoElements.length;
  const noPE = compound.replace(/::[A-Za-z_-][\w-]*/g, "");
  // single-colon pseudo-classes (pseudo-elements already stripped above)
  classes += [...noPE.matchAll(/:([A-Za-z_-][\w-]*)/g)].length;
  const tag = noPE.match(/^([a-zA-Z][\w-]*)/);
  // a plain tag counts as an element (pseudo-element pseudo-classes are excluded;
  // :where/:not/:is/:has are stripped by specificityOf before reaching this helper)
  if (tag && tag[1] !== "not" && tag[1] !== "is" && tag[1] !== "where" && tag[1] !== "has") elements += 1;
  return { ids, classes, elements };
}

function combine(a, b) {
  return { ids: a.ids + b.ids, classes: a.classes + b.classes, elements: a.elements + b.elements };
}

function cmpSpec(a, b) {
  if (a.ids !== b.ids) return a.ids - b.ids;
  if (a.classes !== b.classes) return a.classes - b.classes;
  return a.elements - b.elements;
}

// --- markup (which classes actually appear in the app)
function markupClasses() {
  const files = [
    ...walk(join(ROOT, "app")),
    ...walk(join(ROOT, "components")),
  ].filter((f) => /\.(tsx|jsx|html)$/.test(f));
  const classes = new Set();
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    for (const m of content.matchAll(/className=["'{]?([^"'}\n]+)/g)) {
      for (const t of m[1].split(/\s+/)) {
        const token = t.trim();
        if (token && !token.startsWith("{")) classes.add(token);
      }
    }
  }
  return classes;
}

// --- load kit and project
const kitSheets = walk(join(ROOT, "public/assets")).filter((f) => f.endsWith(".css"));
const projectRules = parseRules(stripComments(readFileSync(join(ROOT, "app/globals.css"), "utf8"))).map((r) => ({
  selector: r.selector,
  declarations: splitDeclarations(r.body),
  media: r.media || "",
}));

const kitRules = [];
for (const file of kitSheets) {
  const fileLabel = file.slice(ROOT.length + 1);
  for (const rule of parseRules(stripComments(readFileSync(file, "utf8")))) {
    kitRules.push({
      file: fileLabel,
      selector: rule.selector,
      declarations: splitDeclarations(rule.body),
      media: rule.media || "",
    });
  }
}

// --- check
const markup = markupClasses();

const GUARD_RE = /(?::has\(|:matches\(|:nth|:match\(|:lang\(|:layer\()/i;

function kitCheckable(selector) {
  // unverifiable kit rules are skipped, never silently passed
  if (GUARD_RE.test(selector)) return false;
  // :not() is only verifiable for attribute arguments (the kit's guard idiom);
  // specificityOf() already handles those — anything else is unverifiable
  for (const m of selector.matchAll(/:not\(([^)]*)\)/g)) {
    if (!/^\[[^\]]+\]$/.test(m[1].trim())) return false;
  }
  // :is() must contain only plain type/class arguments (the kit's idiom)
  for (const m of selector.matchAll(/:is\(([^)]*)\)/g)) {
    for (const arg of m[1].split(",")) {
      const t = arg.trim();
      if (!/^[a-zA-Z][\w-]*$/.test(t) && !/^\.[A-Za-z_-][\w-]*$/.test(t)) return false;
    }
  }
  return true;
}

function tailState(tail) {
  const idx = tail.indexOf(":");
  return idx < 0 ? "" : tail.slice(idx);
}

function prefixLastElement(selector) {
  const parts = splitByCombinators(selector).slice(0, -1);
  const last = parts.pop() || "";
  const m = last.match(/([a-z][\w-]*)/i);
  return m ? m[1] : "";
}

function prefixClasses(selector) {
  const parts = splitByCombinators(selector);
  if (parts.length < 2) return new Set();
  const prefix = parts.slice(0, -1).join(" ");
  return new Set([...prefix.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]));
}

const failures = [];
let checked = 0;
let projectOnly = 0;
let guardSkipped = 0;
let prefixSkipped = 0;
const unevaluable = []; // [projectSelector, kitSelector, file] — cannot be verified, must not silently pass
for (const project of projectRules) {
  if (!project.selector) continue;
  const last = lastCompound(project.selector);
  const lastClasses = classesOf(last);
  const isClasslessTail = lastClasses.length === 0;
  const projectClassSet = new Set(
    [...project.selector.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]),
  );
  let kitMatches;
  if (isClasslessTail) {
    if (/footer\.closing/.test(project.selector)) {
      // Footer band (issue #196): globals.css loads before the kit, so a tie
      // on the same tail element silently hides the gold hover. The kit's
      // .footer ul a:hover rule only matches anchors inside a <ul> — a project
      // rule with "ul" in its prefix matches the same targets and is checked
      // statically. A footer-band rule without "ul" may not match the kit's
      // targets, which this checker cannot prove without a DOM — flag it
      // UNVERIFIED rather than claim it passes.
      if (project.selector.includes("ul")) {
        kitMatches = kitRules.filter((k) => lastCompound(k.selector) === last && /\.footer\b/.test(k.selector));
      } else {
        unevaluable.push([project.selector, "(footer band, ul-scoped kit hover rule)", "public/assets"]);
        continue;
      }
    } else {
      kitMatches = kitRules.filter(
        (k) => lastCompound(k.selector) === last && prefixLastElement(k.selector) === prefixLastElement(project.selector),
      );
    }
  } else {
    kitMatches = kitRules.filter((k) => {
      const kLast = lastCompound(k.selector);
      const kClasses = classesOf(kLast);
      return kClasses.some((c) => lastClasses.includes(c));
    });
  }
  if (kitMatches.length === 0) {
    projectOnly++;
    continue; // nothing in the kit touches the last compound — nothing to lose to
  }
  const projectProps = Object.keys(project.declarations);
  if (projectProps.length === 0) {
    projectOnly++;
    continue;
  }
  checked++;
  const projectSpec = specificityOf(project.selector);
  for (const kit of kitMatches) {
    if (tailState(last) !== tailState(lastCompound(kit.selector))) continue; // static vs stateful rules never collide
    if (!kitCheckable(kit.selector)) {
      guardSkipped++;
      unevaluable.push([project.selector, kit.selector, kit.file]);
      continue; // guards we cannot evaluate statically (:has, :nth, :matches, complex :not()/:is())
    }
    const pfx = prefixClasses(kit.selector);
    const unreachable = [...pfx].some(
      (pc) => !markup.has(pc) || (!isClasslessTail && !projectClassSet.has(pc)),
    );
    if (unreachable) {
      prefixSkipped++;
      continue; // kit rule can only match when its prefix matches — we cannot verify it
    }
    if (!mediaOverlap(kit.media, project.media)) continue; // media ranges do not intersect
    const kitProps = Object.keys(kit.declarations);
    const overlap = projectProps.filter((p) => kitProps.includes(p));
    if (overlap.length === 0) continue; // no shared property — they compose
    const kitSpec = specificityOf(kit.selector);
    // >= means the kit ties or wins; tie loses because globals.css loads first
    if (cmpSpec(kitSpec, projectSpec) >= 0) {
      failures.push({
        project: `${project.selector}  { ${overlap.join(", ")} }`,
        kit: `${kit.selector} (${kit.file})`,
        detail: `kit specificity [${kitSpec.ids},${kitSpec.classes},${kitSpec.elements}] >= project [${projectSpec.ids},${projectSpec.classes},${projectSpec.elements}], shares ${overlap.join(", ")}`,
      });
    }
  }
}

if (unevaluable.length) {
  const unique = new Map();
  for (const [proj, kit, file] of unevaluable) {
    const key = `${proj}  vs  ${kit}  (${file})`;
    unique.set(key, (unique.get(key) || 0) + 1);
  }
  const lines = [...unique.entries()].map(([k, n]) => `  - ${k}  (x${n})`);
  console.log(
    `\nUNVERIFIED (${unevaluable.length} project rule x kit rule tie(s), ${unique.size} distinct): a kit rule this script cannot evaluate statically (an unevaluable guard — :has/:nth/:matches/complex :not()/:is() — or ul-scoped reachability it cannot prove) can tie or beat the project rule and cannot be verified statically.\n${lines.slice(0, 12).join("\n")}${lines.length > 12 ? `\n  … and ${lines.length - 12} more (run with CO_VERBOSE=1 for the full list)` : ""}\n  Give the project rule specificity the kit cannot outrank, or verify in the browser with getComputedStyle.`,
  );
  if (process.env.CO_VERBOSE) console.log(lines.slice(12).join("\n"));
}

if (failures.length) {
  for (const f of failures) {
    fail(`${f.project}\n      vs ${f.kit}\n      ${f.detail}`);
  }
  console.log(
    "\nGive the rule specificity the kit cannot outrank (e.g. a body > / main > prefix, or an id), " +
    "or re-scope it so it does not share a property with the kit. Verify in the browser with getComputedStyle.",
  );
  gate.finish();
}

gate.finish(
  `check:overrides: PASS — ${checked} project rule(s) beating the kit or composing; ${projectOnly} skipped (project-only classes), ${guardSkipped} kit rule(s) skipped with unevaluable guards (see the UNVERIFIED list above), ${prefixSkipped} skipped by prefix mismatch.`,
);
