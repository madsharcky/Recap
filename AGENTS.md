<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Agent skills

### Issue tracker

Issues live in GitHub Issues (madsharcky/judithskenya), managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Skills layout

Project skills live in `.hermes/skills/` only — real files there, no `.agents/skills/` copy and no `.claude/skills/` symlink trees. One skill, one directory, one place. (`.agents/skills/` is for the kit/`design-taste-frontend` skill used by the gate, which is not duplicated.)

### Domain docs

Single-context: `GLOSSARY.md` at the repo root + `docs/adr/`. See `docs/agents/domain.md`. Coding rules the review stage enforces: `CODING_STANDARDS.md`.

### Client brief and research

`docs/customer-local/to-questionnaire-judiths-kenya-tours.md` — the client's verbatim answers; the source of truth for requirements and copy. This path is local-only (gitignored): never commit it. `docs/research/styling-guide-research.md` — the visual direction: palette, fonts, page structure.

### Admin panel

Plain-static SPA in `public/admin/` (no framework, no imports from the public bundle) served from the same Pages project; the Worker at `worker/src/index.js` is its single API seam (SPA never talks to Supabase directly). Auth, secrets, schema and the local-dev seam live in `docs/agents/supabase.md` — read that before touching either side. `public/admin/config.js` picks same-origin (prod) vs `:8787` (local dev).

`public/_headers` carries the admin panel's security headers (self-only CSP with no inline scripts/styles, frame-ancestors, HSTS, nosniff) — the SPA must stay external-file-only; `check:admin` enforces both the inline-script ban and header presence.

### SEO / metadata

Every SEO fact derives from `lib/content.ts` (the content module) — never invented, never hardcoded elsewhere. When the client wires the real domain (issue #198), everything follows from one constant.

- `lib/site-url.ts` — `NEXT_PUBLIC_SITE_URL` (build-time, static export). Null when unset: no canonical, no sitemap URLs, no OG/JSON-LD image URLs, no absolute llms.txt links — the site never claims a fake domain.
- `lib/seo.ts` — `pageMetadata()` builds per-page title/description/OG+Twitter card/canonical; every page uses it (tour pages via `generateMetadata`).
- `lib/routes.ts` — the public route list (single source; `app/sitemap.ts` and `app/llms.txt/route.ts` import it; `scripts/check-seo.mjs` derives the expected routes from it).
- `lib/jsonld.ts` — JSON-LD builders (TravelAgency + Organization on home; TouristTrip per tour; FAQPage non-placeholder on contact). No reviews markup.
- `app/sitemap.ts`, `app/robots.ts`, `app/llms.txt/route.ts` — build-time outputs. Admin panel excluded: robots disallows /admin/.
- `scripts/check-seo.mjs` — verifies the built output (robots, sitemap, llms.txt, canonicals). Wired into npm test and the pre-commit hook; needs `npm run build` first.

### Cloudflare

`cf` is installed (beta) and `cf auth` is signed in to the Jonathan account. This repo has a Wrangler configuration file (`worker/wrangler.toml`) — keep `npx wrangler` for dev/build/deploy of the Worker; use `cf` only for resource commands (DNS, storage, zones) that Wrangler does not cover. Before running any `cf` command, load the `cf-cli` skill and use `cf schema <command>` (or `cf cli search`) for the required-field shape — don't discover required fields by iterative error. `--dry-run` before any create. For the Worker deploy path (token, secrets, secret-store vs `.dev.vars`), see `docs/worker-deploy.md`.

### Next.js route authoring

After adding or deleting a route, run `npx next typegen` before relying on the `PageProps`/`LayoutProps` helpers (or the build) — the route literal types only exist once the generator has run, otherwise you get a confusing constraint error. For an unresolved fallback segment (`/tours/[slug]` with no `generateStaticParams`), the page needs `export const instant = false` and `params` accessed inside a `<Suspense>` boundary.

### Design kit

The kit is served as plain CSS from `public/assets/`, linked in `app/layout.tsx` (never imported through the bundler) — that file's ordered `<link>` notes are the index. `public/assets/**` is a byte-identical mirror of `.agents/skills/design-taste-frontend/assets/**`: after any kit edit, re-copy the edited files across (`cp .agents/skills/design-taste-frontend/assets/<file> public/assets/<file>`) — `npm run check:kit` diffs them and fails on drift. `check:kit` also runs `node --check` on every JS/MJS of the kit (it is not lint-covered) and is in `npm test` and the pre-commit hook. `backgrounds.css` is linked but `backgrounds.js` is NOT loaded: ground tints (`--g-k`, `--g-kl`, `--g-kd`) keep the CSS default (`1`), so grounds render at full strength and no contrast-headroom detection runs. If a palette is ever swapped or a dark ground is used, check that before adding/editing one.

A project rule that sets a property a kit rule sets must carry strictly higher specificity — `globals.css` loads BEFORE the kit, so an equal-or-lower-specificity override is silently inert. `npm run check:overrides` (also in `npm test` and the pre-commit hook) enforces this; see `docs/agents/design-gate.md` ("CSS overrides can fail SILENTLY") for the rule, why it matters, and the markup-tree requirement for the footer (a sibling of `<main>`).

### Design gate

Visual quality gate for pages: see `docs/agents/design-gate.md` (workflow, verdict trust order, waivers).

Gate state is transient and repo-unshippable: `.taste-skill/waivers.json`, `gate.json` and friends live in the main checkout only (gitignored) — a worktree cannot see them. A waiver cited as "kept" is a decision, not a repo artifact; a fresh gate run resurfaces the finding. Cite the transient ledger, don't copy it into repo files.

### Pre-commit hook

Not installed by default. Run `npm run setup:hooks` once after cloning — it installs a local pre-commit hook (refuses direct commits to main/master, then lint + the class contract) that runs offline before every commit. Hook is a local file in `.git/hooks/`, never committed; CI re-runs the full lint + build + test on every PR.

Lint carve-out: `@next/next/no-sync-scripts` false-positives on `type="module"` scripts (the Cloudflare beacon is the canonical case — `app/layout.tsx`). Use a scoped `eslint-disable-next-line` with the reason inline; do not widen the config or rewrite the snippet as `next/script` to please the rule.

### CI checks

When wiring a check into a workflow, load the `ci-check-verification` skill first — break what the check guards, run the full check locally, confirm it fails non-zero, restore, confirm green, then document where it runs and how to re-run locally. Never read a command's exit code through a pipe (`cmd | tail` reports tail's code); capture without the pipe or read `${PIPESTATUS[0]}`.

### Dev server and stale CSS

After editing CSS, confirm the served stylesheet actually contains the new rule before re-checking (page HTML and `/_next/static/chunks/*.css` can both be stale under a running dev server — kill it, `rm -rf .next`, and restart). The production-mode smoke check ships with the repo: `npm run smoke` (needs `npm run build` first). It also guards a stale built stylesheet — every class defined in `app/globals.css` must survive into the built bundle, or it fails with "built stylesheet is stale".

The same staleness trap applies to the admin SPA (`public/admin/` — plain files, no build step): `out/admin/` is copied from `public/admin/` at `npm run build` time, and the browser will happily serve stale markup if you edit the SPA and don't rebuild. `npm run check:admin` (part of `npm test`) fails loudly if `out/admin/` or `out/_headers` differ from `public/`, if either admin page carries inline `<script>`/`<style>`, if a referenced script is missing or unparseable, or if required SPA elements are missing — run `npm run build` after editing the SPA.

### Hindsight (persistent memory)

Use Hindsight (hindsight_retain / hindsight_recall / hindsight_reflect) as well as the local Memory tool — the bank is the cross-session source for client, project and environment facts, not just per-session state. Memory entries are retained asynchronously ("Memory queued for storage") and may take up to ~10 minutes before a recall/reflect can reliably return them — don't claim a fact is stored until a recall confirms it or the wait is sufficient.
