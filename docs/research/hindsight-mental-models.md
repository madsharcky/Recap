# Hindsight Mental Models — Best Practices & Bank Audit

Research notes for the rewrite of the six mental models in the local `judithskenya` bank.
Date: 2026-11-18 (scrubbed 2026-11-30 — private chat transcripts and third-party
names removed; findings redacted to non-personal conclusions). Method: primary sources
(Hindsight official docs + source-adjacent deep dive, empirical soul.md guide with
its cited studies), plus a full audit of the local bank via its API.

## 1. How mental models work (official docs)

A mental model is "a standing answer to a question about a bank": you define the
question once (`source_query`); Hindsight writes the answer, stores it, and rewrites
it in the background as the bank learns more. Retrieval hierarchy during reflect:
**mental models → observations → raw facts**. A fresh mental model covering the
question lets reflect answer without descending.
Source: https://hindsight.vectorize.io/developer/mental-models

Schema (one row per model): `id`, `source_query`, `content`, `trigger` (JSONB),
`tags`, `max_tokens`, `structured_content` (AST), `last_refreshed_source_query`,
`reflect_response` (provenance), `history`.

### full vs delta

- `full` (default): every refresh re-runs the reflect pipeline and regenerates the
  document from scratch. Right for short docs or models whose shape still shifts.
- `delta`: refresh emits typed operations (add section / append bullet / replace
  block / remove stale paragraph). Untouched sections are copied byte-identical.
  Right for long-lived playbook-style documents you want to evolve incrementally.
- Delta only looks at facts newer than `last_refreshed_at`; changing `source_query`
  invalidates the baseline → falls back to full synthesis.
- Gotcha: many small delta refreshes can accumulate drift; periodic clear + refresh
  rebuilds a clean baseline (docs recommend e.g. every 48 h for long-lived delta models).

### Pages (document-mode models)

- `fact_types: ["observation"]` — reads consolidated beliefs, not raw conversational detail.
- `exclude_mental_models: true` — a page never reads sibling pages.
- `mode: "delta"` — edits, doesn't regenerate.
- `max_tokens` default 4096 (plain models default 2048).

### Tags — the foot-gun

Model tags filter which memories the refresh path may read and gate which
recall/reflect calls can see the model. Default matching is `all_strict`: a refresh
only sees memories carrying **all** of the model's tags, and untagged memories are
excluded. Fix: backfill tags onto source memories first, or override via
`trigger.tags_match` (`any`, `any_strict`).

## 2. Official best practices (what applies here)

- Create narrow, scoped models — one per knowledge dimension.
- Missions must match the data type (retain/reflect missions are free-text; list
  what to extract and what to ignore).
- Disposition traits (skepticism, literalism, empathy, 1–5) — set deliberately.
- Retain hygiene: always set `context`; use stable `document_id` (upsert); always set
  `timestamp`; never pre-summarize.

## 3. soul.md best practices (empirical guide + example)

A SOUL.md is the persistent identity file injected into the system prompt: who the
agent is, what it values, how it communicates, what it will never do.

- **Structure (8 layers)**: frontmatter → identity → values → personality (stable)
  vs tone (context-dependent) → authority bounds → behavioral examples → guardrails
  → security covenant.
- **Budget: 800–2,500 tokens.**
- Research findings: persona drift is mathematically guaranteed (design for
  recovery, not prevention); personas don't improve factual accuracy (justifies
  soul.md on brand/tone/traceability grounds, not capability); SOUL.md is an
  attack vector, not a defense (real security needs architectural controls).

## 4. Audit of the local bank (2026-11-18, local API)

### Inventory

Six models, all untagged, `refresh_after_consolidation: true`,
`exclude_mental_models: true` except the two models that legitimately read siblings.

### Bank statistics

- 19 memories (10 experience, 9 world), **0 observations**, auto-consolidation on,
  10 documents.
- Config: `disposition_literalism: 5`, `skepticism: 3`, `empathy: 3`;
  `enable_observations: true`; `recall_prefer_observations: false`.
- Missions: retain/reflect/observations missions are all **code-focused** while the
  bank's actual payload is client-communication facts — the exact mismatch the
  best-practices page warns about.
- No directives in the bank.

### Per-model findings

1. **ToDo's** — near-duplicate lines about the question list; a project-as-task
   listed as a pending action; one status claim unverified against the source.
2. **Client profile** — unsupported claims (invented preferences, tooling
   complaints, experience not evidenced by the source material) mixed with a
   small set of well-evidenced facts (independent guide near Nairobi, met the
   developer via an introduction, warm tone, delegates process to the developer,
   working in a questions → prototypes workflow).
3. **clientConversation** — largely correct; invented timeline precision and
   editorializing.
4. **developer preferences** — almost no evidenced content; tool capabilities listed
   as preferences; missing real evidence (no sub-agents, local LLM).
5. **Project context** — facts check out against the repo (Next.js 16, React 19,
   Tailwind 4, TS; single app-router route); framing errors (calls it a
   "client-server" or "single-page application"; mixes nonexistent code conventions
   with Hindsight-ingest workflow rules); missing real AGENTS.md conventions.
6. **soul.md** — answers "how to write soul.md" instead of *being* the soul;
   duplicates Project context facts; the profile's actual SOUL.md is boilerplate.

### Systemic causes

1. `full` mode on thin evidence — every refresh regenerates from scratch, so the
   synthesizer must fill the document with *something*.
2. No observations (0) — models read raw world/experience strings carrying
   "WHY it matters" padding.
3. No scope isolation — all models untagged, each reads the whole bank.
4. No directives — nothing instructs the synthesizer to refuse speculation.
5. Missions mismatched to the data.

## 5. Recommended rewrite plan

Per model: (a) rewrite `source_query` to one tight question; (b) hand-write
evidence-only content with explicit `UNKNOWN:` gaps; (c) switch `trigger.mode` to
`delta`; (d) keep `fact_types` as-is until observations exist; (e) optionally tag
memories + models for scope isolation (mind the all_strict foot-gun).

Bank-level: (f) add directives (evidence-only synthesis, mark unknowns, never
infer unexpressed preferences); (g) re-point retain/reflect/observations missions
at the bank's real data type; (h) schedule a periodic clear + full refresh to reset
delta drift; (i) keep raw-fact sourcing until observations exist.

The `soul.md` model should become the *actual* project SOUL.md (8-layer structure,
800–2,500 tokens, identity/values/bounds/examples) for the `judithskenya` profile,
not meta-guidance about writing souls.

## Sources

- Hindsight docs — Mental Models; Knowledge Pages API; Pages; Best Practices
- Hindsight blog — "How Hindsight Learns: A Deep Dive Into Mental Models" (2026-06-05)
- soul-md (empirical guide): README, `templates/base.md`, `examples/elena-financial.md`
- Local bank: `http://localhost:8888` (judithskenya) — queried 2026-11-18
- Repo: `/home/mad/code/judithskenya` — package.json, app/*.tsx, AGENTS.md, docs/agents/*.md
