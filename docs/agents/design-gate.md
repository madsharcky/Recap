# Design gate

The visual quality gate for pages. It is a checker script, not a test runner — run it
against a production build, and let waivers be honest false findings, not blockers.

## When to run it

After a page build, before reporting a page as done:

- `npm run build` (the gate serves the prod build)
- `npm run smoke` (needs the build; asserts routes + SSR markup)
- `npm run start -- -p 3004` (any port the gate can reach — pass it to --start below)
- `node .agents/skills/design-taste-frontend/scripts/gate.mjs --start "http://127.0.0.1:3004/tours"` — arms the build (3 rounds), prints the command. With a build already open it keeps that build's rounds ("a build is already open here… its rounds stay"); with a build already closed (`build.done.json` present) it opens a fresh 3-round build. `--start --new` forces a fresh build regardless.
- `node .agents/skills/design-taste-frontend/scripts/gate.mjs | tee .taste-skill/gate.log` — runs it (~10 min on CPU Chrome). Tee the output: a backgrounded run truncates its stream and the log file is the only complete record. `gate.log` is transient; never commit it.

Keep the gate in the foreground (one run at a time, 10-minute timeout) — never background it. If you must back it, end the turn and act only on the completion notification; do not foreground-wait on it (a `sleep` polling a backgrounded gate hung this exact run and got cut short by the user).

The gate takes ~8–10 minutes per run. Iterate to a stable state first — fill the layout
problems, the closing-section split, the copy, the moment — and do not restart the gate mid-fix. Killing and restarting on a half-changed page burns 10 minutes per round for a verdict that describes a build that doesn't exist. That means one gate run per page change: after all fixes settle, not one per edit. Batch the fixes, then rebuild (`rm -rf .next && npm run build`), then one gate run — never gate mid-fix, never re-gate between a CSS fix and a copy fix. Before the gate, confirm the built stylesheet serves the new rule (`curl` the served CSS and grep the changed class; if it doesn't, rebuild with `rm -rf .next && npm run build`) — the built bundle can be stale even when you just built, and `npm run smoke`'s built-CSS guard will also fail with "built stylesheet is stale" if it is.

## Rounds

`--start` arms a build with 3 rounds (`--rounds N` overrides). Each manual run of the gate on a page whose
content or waivers changed since the last round is one round — the first run by hand in the build counts
round 1 of 3, and exiting 1 on a FAIL after round 1 is correct, not fatal.

A hook stop before the gate's first run by hand in the build is not a round — it lists the FAILs and blocks
once. After the first manual run, a hook block on an unchanged page allows the next stop once without a round
(a question to the user); further stops on the unchanged page block twice, then each counts as one.

At the last round (rounds used up) the gate exits with `GATE: OPEN` (exit 1), the open FAILs go in the report,
and the build is closed (`build.done.json` renamed over `build.json`) like a pass — every later stop is allowed.
Waivers and the FAILs in the final report come from `.taste-skill/gate.json` and `gate.log` as usual.

## Diagnosis map — where a FAIL comes from

Read the FAIL's `check` id, not the message. Every check is a self-contained function with a
`FIX['<id>']` entry that names the fix — find both with:

```
grep -n "'<id>'\|\"<id>\"" .agents/skills/design-taste-frontend/scripts/consistency.mjs
```

- `consistency.mjs` (the main checker, ~11k lines) — nearly every FAIL/WARN id in the gate output
  (copy-headline, copy-fact, off-viewport, no-visual, fold-cut, hero-lines, container-edges, ...). Its
  `FIX` map names each fix in one line; `consistency.mjs --help` is not the source — the grep is.
- `assets/layout/check.mjs` — the layout-geometry checks (hero sizing, off-grid, hero-maxchars, fold).
- `gate.mjs` — the orchestrator: writes `.taste-skill/gate.json` (status, round, waivers, WARN list) and
  closes the build on PASS. Waivers live in `.taste-skill/waivers.json` — one finding each, never edited
  to hide a FAIL; a waiver whose finding never fires ("waiver ignored") is dead weight and should be
  pruned before reporting.
- `gate.mjs --quick` is the look between rounds (1440 + 390, no build-closing) — useful for
  confirming a one-line fix before committing to a full run.

## Verdict trust order

`.taste-skill/` state files answer different questions — do not read `gate.json` alone:

1. `build.done.json` — the build is closed (gate passed). It renames from `build.json` on success.
2. `gate.json` — the latest verdict on disk (status, round, waivers, WARN list, failures). The WARN/FAIL set it shows can predate a later gate run or a page change — check its timestamp.
3. Process output — the only verdict that is true *now*.

A backgrounded gate's completion notification is a report of that run, not a verdict about the page — if it reports FAILs against a page that no longer exists (an earlier build), the foreground run's output and `gate.json` (check its timestamp) are the verdict that applies.

`waivers.json` is the signed waiver ledger (max 5, one finding each, `check` + `target` + `reason`). It is never edited to hide a FAIL; a waiver goes in only when the finding is genuinely false for this page. A waiver whose finding never fires is ignored by the gate ("waiver ignored (matches no open finding)") — prune it before reporting or keep it with the reason written down, so the ledger does not carry dead entries.

## Contract decisions (durable)

The gate's waivers and entrance contract are durable decisions — the transient
`.taste-skill/waivers.json` is the signed waiver ledger, not the durable record.

### Hidden-content contract (issue #183) — keep the kit-canonical contract

The `m-enter` entrance is added only by the head inline script in `app/layout.tsx`
(`document.documentElement.classList.add('m-enter')` plus `m-enter-done` on a 700ms
timeout) — never in the SSR markup, never in plain CSS. With scripts off or failed,
the SSR hero shows as written; with `prefers-reduced-motion`, the finished page shows.
The contract is pinned by `scripts/smoke.mjs`, which asserts for every non-admin route
that the head inline script contains `classList.add('m-enter')` and that the SSR
`<html>` carries no `m-enter` class (regex on the body:
`/<html[\s>][^>]*class="[^"]*m-enter/`).

Honest caveat: the full smoke run and the served-page verdict need a real `npm run build`
plus serving the build, which a symlinked-`node_modules` worktree cannot run
(turbopack refuses the symlink). The assertion above is cited as the contract pin, not a
served-page result — verify in the main checkout after a prod build.

### Waivable gate findings (issue #184) — keep, with reasons

- `button-styles` — KEEP the kit's own dark-surface treatment: the champagne Enquire
  button on the dark safari-green nav bar. It is the kit's inverted-ground pattern
  (champagne on dark, like the footer band); the gate counts it as a third fill next
  to the page's green primary and ivory secondary instead of recognising the
  inverted-ground pattern. Waiver lives in the transient `.taste-skill/waivers.json`
  (main checkout; not copied into repo files).
- `hero-lines` — KEEP the waiver. The h1 is brand-locked copy; the stress test fills it
  to 45 chars (with words from the lead) to count lines on the synthetic heading, not
  the real heading.
- `container-edges` — KEEP the waiver. The closing call is removed from the footer by
  direction: each page closes on its own statement section, and a second wide Get a
  quote after it is the same ask in two places. The footer keeps its legal row.

The three waivers stand as decisions: `hero-lines`, `container-edges`, `button-styles`
(max 5, one finding each). The ledger itself is transient — `.taste-skill/waivers.json` lives
in the main checkout and is gitignored — so it is not repo-shippable: a fresh gate run (or a new
checkout) resurfaces all three findings until the waivers are re-applied locally. This section
records the durable decision, not a copy of the transient ledger; do not treat this file as the
ledger.

## Honesty rules

- Never edit the kit (`public/assets/**`, `.agents/skills/**`) to satisfy the gate.
- Never hide the page from the checker.
- A waiver must name the finding and say why it is false — kit-edited or checker-gaming findings get no waiver.
- `npm test` runs the smoke check (`scripts/smoke.mjs`); CI runs lint, build, then test.

## Non-kit layout gotchas (page-specific)

CSS overrides in `app/globals.css` can fail SILENTLY — two distinct ways this
has bitten twice (footer fullscreen + dead phone FAQ heading, both in issue #132):

1. **The bundle loads first.** `globals.css` is linked before the kit
   stylesheets in `app/layout.tsx`, so at equal or lower specificity the kit's
   unlayered rules win. A project rule like `.section-head { … }` is inert.
   Give overrides selector prefixes that outrank the kit (e.g.
   `main > section.g2.section`, `body > footer.closing`) — same pattern as the
   statement override.
2. **The selector must match the real markup tree.** `main > footer.closing`
   matched nothing because the footer is a sibling of `<main>` (`<main id="top">`
   then `<SiteFooter />` in `app/layout.tsx`) — a footer override written that
   way is inert even with strong specificity.

Always verify an override in the browser with `getComputedStyle` on the element
(before/after the fix), not by reading the rule. A rule that looks like it
applies while setting nothing is worse than no rule — check it by computed value.

`npm run check:overrides` (wired into `npm test` and the pre-commit hook) is the
static guard for exactly this class: it compares every globals.css rule against
the kit rules that set the same property on the same last-compound class, and
fails when the project rule loses the specificity fight — or targets a kit
rule it can never match. Guard-bearing kit rules are evaluated like any other;
a pair whose required element context is incompatible with the project rule's
last compound is skipped (the element is not the same kind), prefix-unreachable
and pseudo-element-mismatched pairs are skipped, the kit's strict-parent ancestor
context is checked (the kit rule pins the element's direct parent — a context the
project rule's direct parent cannot satisfy — is skipped), state-guard pairs are
reported UNVERIFIED — treat the skip counts as expected coverage, not as a pass
for those rules. The `.g2 .grid` rule (`max-width: 1023px`)
is the reference example: the kit's own `.g2 .grid:last-child` override only
applies at ≥1024px, so the project override stays phone-scoped instead of being
inert on desktop.

The `.g2` two-group sections (hero + categories): the kit's `.fill` image column collapses at phone/tablet (`flex: 1 1 0`). The page overrides it in `app/globals.css` with `main > section.g2.section` specificity — keep the specificity at the `main > section.g2.section` level, not the kit's bare selector.

Empty categories (no live tours in the module) use plain `.cat-col` / `.cat-photo` wrappers, NOT `.span-6` wrappers — `.span-6` puts the empty column inside the card family and triggers the empty-area gate finding. Note that `.cat-photo` is an existing class with an existing meaning on /tours — grep for a class name before reusing it; an invented class in the stylesheet must not shadow or collide with one.

A split photograph uses the shared `.split__photo` column with an `img.split-photo` (`app/globals.css`: `.split > .wrap.grid > .split__photo .split-photo`) — never a parallel class: check this selector before adding one, the shared pattern is what the other split sections (why-RECAP, how) already use and what the gate's container-edges/split-pair rules read.

Cards keep `.fill` + `.tour-card__photo` so the card visual reads as a real photograph (the hole/fill checks); every card carries its photo's fill rather than an empty band.

## Sharp photo gotcha

The stand-in photo variants in public/assets/photos/ are named "-500"/"-960" but
are not really 500/960px — a "-500" file can be ~390x292. A cell stretched taller
than the source (e.g. a phone photo stretched taller than its source, e.g. a large fill inside a two-group split) fails
photo-upscale. Either drop the srcSet for that image and use the full-size file,
or stop stretching the cell taller than the source supports. Inline the cell
rule last in globals.css so it wins over the kit's 360px phone cap.

## Verifying the page is right

Browser-probe the served page (protocol is `http://127.0.0.1:3004/tours`) before trusting a gate run: the dev server may be stale (`rm -rf .next`, restart), and a previous build can serve under a fresh browser. A 390px check is cheapest where the gate is blind: probe the served hero at 390px and eyeball the two buttons — stacked full-width (same as the home page's hero) and the secondary a filled/outlined button, not the kit's text-link treatment — plus the page's rhythm. The gate checks screen geometry, not button fills.

Metric override resets: `browser_exec`'s `cdp('Emulation.setDeviceMetricsOverride', …)` is dropped on every navigation (`new_tab`/`goto_url`) — re-set it after landing, then let the page settle before measuring. A stale override from a previous page silently makes every measurement wrong.
