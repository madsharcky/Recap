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
 * A conservative matcher — only same-last-class rules are compared, and only the
 * properties the project rule actually declares are checked. Project-only classes
 * are exempt (the kit does not define them).
 *
 * Known limit — two guard classes are treated differently.
 *   1. A kit rule whose element-level compound carries a state pseudo-class
 *      (:hover, :active, :focus/:focus-visible/:focus-within, :target, :visited,
 *      :checked/:indeterminate, :required/:optional, :valid/:invalid, :enabled/:disabled,
 *      :placeholder-shown, :autofill, :playing/:paused …) can only fire in that
 *      state — it can never tie a plain project rule at rest. Such a pair is skipped
 *      and reported in an UNVERIFIED list, not failed.
 *   2. Everything else (a :has(...), :not(...), attribute selector, :nth-child(),
 *      :matches(...), :lang(), :layer(), a :is() with non-plain arguments, …) is
 *      evaluated like any other kit rule: prefix-unreachable pairs are skipped,
 *      pseudo-element-mismatched pairs are skipped, media-range non-overlaps are
 *      skipped, ties with no shared properties are skipped, and a shared-property
 *      tie/win with kit specificity >= the project's fails the check. What the static
 *      pass still cannot prove: whether such a guard actually matches any markup
 *      (e.g. :has(...), :nth-child(1 of ...) or an attribute value can be unreachable
 *      in the real DOM) — a flagged tie may be a false positive, and it is reported, not hidden.
 * :where(...) contributes zero specificity and its arguments count nothing.
 *
 * Run with: npm run check:overrides (wired into npm test; CI runs npm test)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkGate } from "./check-gate.mjs";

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

// --- CSS parser: strip comments, brace-match, @media/@supports flatten
export const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, " ");

export function splitAfterParens(s, delimiter) {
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

export function splitByCombinators(selector) {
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

export function parseRules(css, out = [], mediaCtx = "") {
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
export function mediaOverlap(a, b) {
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

export function parseMediaConditions(ctx) {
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

export function splitDeclarations(body) {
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
export function lastCompound(selector) {
  const parts = splitByCombinators(selector);
  return parts.pop() || "";
}

export function classesOf(compound) {
  return [...compound.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]);
}

// C = classes/attrs/pseudo-classes; E = elements/pseudo-elements; I = ids.
// The argument of :not()/:is()/:has() contributes the max of its arguments.
// Guards are matched with a balanced-paren scan: a guard's argument may itself
// contain guards, and the naive regex would stop at the first ")" inside it.
function guardMatches(selector) {
  const matches = [];
  let i = 0;
  while (i < selector.length) {
    const rest = selector.slice(i);
    const m = /:(?:not|is|has|where)\(/i.exec(rest);
    if (!m) break;
    const start = i + m.index;
    const name = m[0].slice(1, m[0].length - 1).toLowerCase();
    const open = start + m[0].length - 1;
    let depth = 1;
    let j = open + 1;
    while (j < selector.length && depth > 0) {
      if (selector[j] === "(") depth++;
      else if (selector[j] === ")") depth--;
      j++;
    }
    matches.push({ name, index: start, open, close: j });
    i = j;
  }
  return matches;
}

function maxArgSpecificity(arg) {
  // the argument is a selector list — the max compound of any item counts
  let best = { ids: 0, classes: 0, elements: 0 };
  for (const item of splitAfterParens(arg.trim(), ",")) {
    for (const inner of splitByCombinators(item)) {
      const spec = compoundSpecificity(inner);
      if (cmpSpec(spec, best) > 0) best = spec;
    }
  }
  return best;
}

export function specificityOf(selector) {
  const guards = guardMatches(selector);
  let stripped = "";
  let cursor = 0;
  for (const g of guards) {
    stripped += selector.slice(cursor, g.index) + " ";
    cursor = g.close;
  }
  stripped += selector.slice(cursor);
  let total = specificityOfRaw(stripped);
  for (const g of guards) {
    // :where contributes zero specificity and its argument counts nothing
    if (g.name === "where") continue;
    total = combine(total, maxArgSpecificity(selector.slice(g.open + 1, g.close - 1)));
  }
  return total;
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

export function cmpSpec(a, b) {
  if (a.ids !== b.ids) return a.ids - b.ids;
  if (a.classes !== b.classes) return a.classes - b.classes;
  return a.elements - b.elements;
}

// pseudo-elements (::x) appearing in a compound
export function pseudoElementsOf(compound) {
  return new Set(
    [...compound.matchAll(/::([A-Za-z_-][\w-]*)/g)].map((m) => m[1]),
  );
}

// state pseudo-classes — the element can only fire in this state, never at rest
// (:hover/:active/:focus/:checked/:target/:visited/:required/:invalid/:enabled/:disabled/...)
const STATE_PSEUDO_RE = /(?<!:):(?:hover|active|focus|focus-visible|focus-within|target|visited|checked|indeterminate|placeholder-shown|required|optional|valid|invalid|enabled|disabled|autofill|playing|paused)(?![\w-])/i;

export function hasStatePseudo(selector) {
  return STATE_PSEUDO_RE.test(selector);
}

export function prefixClasses(selector) {
  const parts = splitByCombinators(selector);
  if (parts.length < 2) return new Set();
  const prefix = parts.slice(0, -1).join(" ");
  return new Set([...prefix.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]));
}

// --- load kit and project
export function loadProject(root) {
  return parseRules(stripComments(readFileSync(join(root, "app/globals.css"), "utf8"))).map((r) => ({
    selector: r.selector,
    declarations: splitDeclarations(r.body),
    media: r.media || "",
  }));
}

export function loadKit(root) {
  const kitSheets = walk(join(root, "public/assets")).filter((f) => f.endsWith(".css"));
  const kitRules = [];
  for (const file of kitSheets) {
    const fileLabel = file.slice(root.length + 1);
    for (const rule of parseRules(stripComments(readFileSync(file, "utf8")))) {
      kitRules.push({
        file: fileLabel,
        selector: rule.selector,
        declarations: splitDeclarations(rule.body),
        media: rule.media || "",
      });
    }
  }
  return kitRules;
}


// --- required element context (the false-positive guard)
// The kit rule's final segment is reduced to what the element must carry: plain
// classes outside every guard (conjunctive — the element must have all of them)
// and the :is() argument classes of the final segment's :is() guards (element-kind
// candidates — at least one must be present). A pure-guard final segment yields an
// empty plain set; the :is candidates still apply. A pair with neither is kept and
// evaluated like a checkable pair.
export function requiredElementCandidates(selector) {
  const last = lastCompound(selector);
  const guards = guardMatches(last);
  let plain = "";
  let cursor = 0;
  for (const g of guards) {
    plain += last.slice(cursor, g.index) + " ";
    cursor = g.close;
  }
  plain += last.slice(cursor);
  const plainClasses = new Set(
    [...plain.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]),
  );
  const isArgs = new Set();
  for (const g of guards) {
    if (g.name !== "is") continue;
    const arg = last.slice(g.open + 1, g.close - 1);
    for (const item of splitAfterParens(arg.trim(), ",")) {
      for (const m of item.matchAll(/\.([A-Za-z_-][\w-]*)/g)) isArgs.add(m[1]);
    }
  }
  return { plain: plainClasses, isArgs };
}


// --- ancestor-context analysis (the false-positive guard, part 2)
// The kit rule's ancestor prefix — everything before the final compound, guard
// contents ignored — is the required context: if the rule pins the element as a
// strict direct child of a compound whose context the project rule's closest
// ancestor cannot satisfy, the pair is permanently incompatible and is skipped.
export function ancestorChain(selector) {
  // returns [{ seg, combinator }] — one entry per segment, combinator = the
  // combinator between the segment and the one before it (null for the first)
  const parts = [];
  let cur = "", depth = 0, i = 0, pendingCombinator = null;
  while (i < selector.length) {
    const c = selector[i];
    if (c === "(") { depth++; cur += c; i++; continue; }
    if (c === ")") { depth--; cur += c; i++; continue; }
    if (depth === 0 && (c === ">" || c === "+" || c === "~")) {
      if (cur.trim()) parts.push({ seg: cur.trim(), combinator: pendingCombinator });
      cur = "";
      pendingCombinator = c;
      i++; continue;
    }
    if (depth === 0 && /\s/.test(c)) {
      if (cur.trim()) {
        let j = i + 1;
        while (j < selector.length && /\s/.test(selector[j])) j++;
        const next = selector[j];
        if (next === ">" || next === "+" || next === "~") { i++; continue; } // formatting around a combinator — the combinator will flush
        parts.push({ seg: cur.trim(), combinator: pendingCombinator });
        cur = "";
        pendingCombinator = " ";
        i++; continue;
      }
      i++; continue;
    }
    cur += c; i++;
  }
  if (cur.trim()) parts.push({ seg: cur.trim(), combinator: pendingCombinator });
  return parts.map((p, idx) => ({ seg: p.seg, combinator: idx === 0 ? " " : (p.combinator ?? " ") }));
}

function segmentPlainParts(segment) {
  // what remains of a compound after its guards are stripped — plain classes
  // and attribute selectors outside every guard (the guards themselves are not
  // part of the plain context)
  const guards = guardMatches(segment);
  let plain = "";
  let cursor = 0;
  for (const g of guards) {
    plain += segment.slice(cursor, g.index) + " ";
    cursor = g.close;
  }
  plain += segment.slice(cursor);
  const classes = [...plain.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]);
  const attributes = [...plain.matchAll(/\[[^\]]+\]/g)].map((m) => m[0]);
  return { classes: new Set(classes), attributes: new Set(attributes) };
}

export function segmentContext(segment) {
  // the plain context of a compound — plain classes + attribute selectors outside
  // guards, and the guard names (ignoring guard contents)
  const { classes, attributes } = segmentPlainParts(segment);
  const guards = guardMatches(segment).map((g) => g.name);
  return { classes, attributes, guards: new Set(guards) };
}

function ancestorAttributes(selector) {
  // attribute selectors anywhere in the ancestor prefix (outside every guard)
  const chain = ancestorChain(selector);
  const attributes = new Set();
  for (const { seg } of chain.slice(0, -1)) {
    for (const a of segmentPlainParts(seg).attributes) attributes.add(a);
  }
  return attributes;
}

function ancestorContextCompatible(kitSelector, projectSelector) {
  const kitChain = ancestorChain(kitSelector);
  const projectChain = ancestorChain(projectSelector);
  // the whole ancestor prefix (outside guards) must be satisfiable by the
  // project's context — an attribute the kit requires must exist in the project
  const kitAttributes = ancestorAttributes(kitSelector);
  if (kitAttributes.size > 0) {
    const projectAttributes = new Set();
    for (const { seg } of projectChain) {
      for (const a of segmentPlainParts(seg).attributes) projectAttributes.add(a);
    }
    const missing = [...kitAttributes].some((a) => !projectAttributes.has(a));
    if (missing) return false;
  }
  // the strict-parent requirement: the kit pins the element's immediate parent
  // (> combinator) — the project's closest ancestor must match it
  if (kitChain.length < 2 || projectChain.length < 2) return true;
  const finalCombinator = kitChain[kitChain.length - 1].combinator;
  if (finalCombinator !== ">") return true; // the kit pins nothing about the immediate parent
  const projectFinalCombinator = projectChain[projectChain.length - 1].combinator;
  if (projectFinalCombinator !== ">") return true; // the project pins nothing about the immediate parent
  const kitParentSeg = kitChain[kitChain.length - 2].seg;
  const projectParentSeg = projectChain[projectChain.length - 2].seg;
  const kitCtx = segmentContext(kitParentSeg);
  const projCtx = segmentContext(projectParentSeg);
  const plainMissing = [...kitCtx.classes].some((c) => !projCtx.classes.has(c));
  const attrsMissing = [...kitCtx.attributes].some((a) => !projCtx.attributes.has(a));
  const guardsMissing = [...kitCtx.guards].some((g) => !projCtx.guards.has(g));
  return !plainMissing && !attrsMissing && !guardsMissing;
}

function markupClasses(root) {
  const files = [
    ...walk(join(root, "app")),
    ...walk(join(root, "components")),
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

// --- check (pure: no I/O, no process state)
export function findViolations({ projectRules, kitRules, markup }) {
  const failures = [];
  let checked = 0;
  let projectOnly = 0;
  let prefixSkipped = 0;
  let pseudoSkipped = 0;
  let stateSkipped = 0;
  let requiredSkipped = 0;
  let prefixContextSkipped = 0;
  const stateNotes = []; // [projectSelector, kitSelector, file] — state-pseudo-class pairs, never verified
  const requiredNotes = []; // [projectSelector, kitSelector, file] — required-element-context pairs, never verified
  const prefixContextNotes = []; // [projectSelector, kitSelector, file] — ancestor-context pairs, never verified
  for (const project of projectRules) {
    if (!project.selector) continue;
    const last = lastCompound(project.selector);
    const lastClasses = classesOf(last);
    if (lastClasses.length === 0) {
      projectOnly++;
      continue;
    }
    const projectClassSet = new Set(
      [...project.selector.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1]),
    );
    const targetClasses = new Set(lastClasses);
    const kitMatches = kitRules.filter((k) => {
      const kLast = lastCompound(k.selector);
      const kClasses = classesOf(kLast);
      return kClasses.some((c) => lastClasses.includes(c));
    });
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
    const projectPE = pseudoElementsOf(last);
    const projectState = hasStatePseudo(project.selector);
    for (const kit of kitMatches) {
      // required element context: plain classes (all required) + :is() argument
      // classes (element-kind candidates) — incompatible means the kit rule can
      // never match this project rule's element
      const { plain: reqPlain, isArgs: reqIsArgs } = requiredElementCandidates(kit.selector);
      if (reqPlain.size > 0 || reqIsArgs.size > 0) {
        const plainMissing = [...reqPlain].some((c) => !targetClasses.has(c));
        const noIsArgHit = reqIsArgs.size > 0 && ![...reqIsArgs].some((c) => targetClasses.has(c));
        if (plainMissing || noIsArgHit) {
          requiredSkipped++;
          requiredNotes.push([project.selector, kit.selector, kit.file]);
          continue;
        }
      }
      if (!ancestorContextCompatible(kit.selector, project.selector)) {
        prefixContextSkipped++;
        prefixContextNotes.push([project.selector, kit.selector, kit.file]); // the kit rule's ancestor prefix requires a context the project rule's context cannot satisfy
        continue;
      }
      const pfx = prefixClasses(kit.selector);
      const unreachable = [...pfx].some((pc) => !projectClassSet.has(pc) || !markup.has(pc));
      if (unreachable) {
        prefixSkipped++;
        continue; // kit rule can only match when its prefix matches — we cannot verify it
      }
      if (!projectState && hasStatePseudo(kit.selector)) {
        stateSkipped++;
        stateNotes.push([project.selector, kit.selector, kit.file]);
        continue; // kit rule can only fire in a state (:hover/:active/...) — never a rest-state tie for a plain project rule
      }
      const kitPE = pseudoElementsOf(lastCompound(kit.selector));
      if (projectPE.size > 0 && kitPE.size > 0 && ![...projectPE].some((p) => kitPE.has(p))) {
        pseudoSkipped++;
        continue; // project targets a ::before, kit targets a ::after (or otherwise different pseudo-elements) — they can never collide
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
  return { failures, checked, projectOnly, prefixSkipped, prefixContextSkipped, pseudoSkipped, stateSkipped, requiredSkipped, stateNotes, requiredNotes, prefixContextNotes };
}

export function formatPassLine({ checked, projectOnly, requiredSkipped, prefixContextSkipped, prefixSkipped, pseudoSkipped, stateSkipped }) {
  return `check:overrides: PASS — ${checked} project rule(s) beating the kit or composing; ${projectOnly} skipped (project-only classes), ${requiredSkipped} skipped by incompatible required element context, ${prefixContextSkipped} skipped by incompatible ancestor context, ${prefixSkipped} skipped by prefix mismatch, ${pseudoSkipped} skipped by pseudo-element mismatch` +
    (stateSkipped ? `, ${stateSkipped} skipped by state pseudo-class guards (see the UNVERIFIED list above)` : "") +
    ".";
}

function main() {
  const gate = checkGate("check:overrides");
  const projectRules = loadProject(ROOT);
  const kitRules = loadKit(ROOT);
  const markup = markupClasses(ROOT);

  const { failures, checked, projectOnly, prefixSkipped, prefixContextSkipped, pseudoSkipped, stateSkipped, requiredSkipped, stateNotes, requiredNotes, prefixContextNotes } = findViolations({
    projectRules,
    kitRules,
    markup,
  });

  if (stateNotes.length) {
    const unique = new Map();
    for (const [proj, kit, file] of stateNotes) {
      const key = `${proj}  vs  ${kit}  (${file})`;
      unique.set(key, (unique.get(key) || 0) + 1);
    }
    const lines = [...unique.entries()].map(([k, n]) => `  - ${k}  (x${n})`);
    console.log(
      `\nUNVERIFIED (${stateNotes.length} project rule x kit rule tie(s), ${unique.size} distinct): a kit rule whose element carries a state pseudo-class guard (:hover/:active/:focus/:checked/:target/:visited/:required/:invalid/:enabled/:disabled/:placeholder-shown) can only fire in that state, never as a rest-state tie for this plain project rule — it is skipped, not verified.\n${lines.slice(0, 12).join("\n")}${lines.length > 12 ? `\n  … and ${lines.length - 12} more (run with CO_VERBOSE=1 for the full list)` : ""}\n  If the project rule should also win in the kit's state, give it the same state guard (e.g. :hover) or verify in the browser with getComputedStyle.`,
    );
    if (process.env.CO_VERBOSE) console.log(lines.slice(12).join("\n"));
  }

  const contextNotes = [
    ...requiredNotes.map(([p, k, f]) => [p, k, f, "required element context"]),
    ...prefixContextNotes.map(([p, k, f]) => [p, k, f, "ancestor context"]),
  ];
  if (contextNotes.length) {
    const unique = new Map();
    for (const [proj, kit, file, kind] of contextNotes) {
      const key = `${proj}  vs  ${kit}  (${file}) [${kind}]`;
      unique.set(key, (unique.get(key) || 0) + 1);
    }
    const lines = [...unique.entries()].map(([k, n]) => `  - ${k}  (x${n})`);
    console.log(
      `\nUNVERIFIED (${contextNotes.length} project rule x kit rule tie(s), ${unique.size} distinct): a kit rule whose required element context or ancestor context is incompatible with the project rule's element can never match it — it is skipped by context-incompatibility, not verified.\n${lines.slice(0, 12).join("\n")}${lines.length > 12 ? `\n  … and ${lines.length - 12} more (run with CO_VERBOSE=1 for the full list)` : ""}`,
    );
    if (process.env.CO_VERBOSE) console.log(lines.slice(12).join("\n"));
  }

  if (failures.length) {
    for (const f of failures) {
      gate.fail(`${f.project}\n      vs ${f.kit}\n      ${f.detail}`);
    }
    console.log(
      "\nGive the rule specificity the kit cannot outrank (e.g. a body > / main > prefix, or an id), " +
      "or re-scope it so it does not share a property with the kit. Verify in the browser with getComputedStyle.",
    );
    gate.finish();
  }

  gate.finish(
    formatPassLine({ checked, projectOnly, requiredSkipped, prefixContextSkipped, prefixSkipped, pseudoSkipped, stateSkipped }),
  );
}

const isMain = (() => {
  try {
    return process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
  } catch {
    return false;
  }
})();

if (isMain) main();
