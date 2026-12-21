# RECAP Tours and Travel

A public website for RECAP Tours and Travel, a tour business based near Nairobi, Kenya.
All tours are led by Judith, an independent tour guide based near Nairobi. The site
presents tours across Kenya — wildlife safaris and national parks, lake, nature and
adventure, coastal Kenya and beach holidays, and cultural, historical and unique
experiences.

## Tech stack

- Next.js (App Router) with React and TypeScript
- Tailwind CSS for styling
- Cloudflare (Pages for the static site, Workers for the admin API)
- Supabase (auth, database, RLS) behind the Worker
- Stripe for payment links

## Repository structure

```
app/           Next.js App Router pages (tours, about, contact, legal)
components/    Shared React components
lib/           Client-side helpers
public/        Static assets, design kit, admin panel (plain SPA, see below)
scripts/       Verification and check scripts
worker/        Cloudflare Worker — the single API seam for the admin panel
supabase/      Migrations and local config
docs/          Design gate, deployment, and agent docs (see below)
```

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000 to view the site.

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run smoke   # requires `npm run build` first
```

`npm test` runs the full check suite (CSS class/override checks, hook and
workflow checks, admin-export check, kit drift check, payment-seam check,
worker and script unit tests, and a smoke pass). See `docs/agents/` for the
details behind each gate.

## The Worker / admin seam

The admin panel is a plain-static SPA in `public/admin/` (no framework) served
from the same Pages project. It never talks to Supabase directly — every
request goes through the Worker at `worker/src/index.js`, which is the single
API seam (auth, tenant-scoped reads and writes, payment links, webhooks,
analytics). See `docs/agents/supabase.md` and `docs/worker-deploy.md` for the
auth/secrets model and the deploy path.

## Deployment

The site is deployed as a static export (`npm run build` → `out/`) plus the
Worker via Wrangler. Worker secrets live in the Worker secret store (or
`worker/.dev.vars` locally). Deployment details and the full secrets list are
in `docs/worker-deploy.md`.

## Docs

- `AGENTS.md` — agent/repo conventions
- `GLOSSARY.md` — domain language for tours and the business
- `CODING_STANDARDS.md` — coding rules the review stage enforces
- `docs/agents/` — design gate, supabase, issue tracker, triage, domain docs
- `docs/adr/` — architecture decision records
- `docs/worker-deploy.md` — Worker deployment path

## License

MIT for the code — see [LICENSE](LICENSE). The logo, photographs, images,
contact information (email, phone, WhatsApp) and the "RECAP Tours and Travel"
name and mark are not covered and remain © RECAP Tours and Travel.
