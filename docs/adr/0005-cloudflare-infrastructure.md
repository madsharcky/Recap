# Cloudflare infrastructure for the v1 site

Status: supersedes the hosting, auth and analytics portions of ADR 0004 (see below). ADR 0003's Stripe-Payment-Links and ADR 0002's WhatsApp-first / no-self-service-booking decisions stand.

The v1 site is static-exported (Next.js `output: 'export'`) and served from its own Cloudflare Pages project — one Pages project per tenant. The public site serves the design-system pages; a separate, plain-static admin SPA (`public/admin/`, never imported into the public bundle) is served from the same Pages project and talks to the Worker as its single HTTP seam. The Worker (one, shared across tenants) owns auth, the admin routes, Stripe webhooks and the weekly Supabase keep-alive cron. Supabase (managed, free tier) is the single shared database: tenant-less keepalive heartbeat plus tenant-scoped tables (tenants, users, content, customers, payments), RLS enforced per tenant, writes via the Worker service role. Analytics come from Cloudflare Web Analytics via the Worker's GraphQL seam. Vercel is unlinked from the repo once the end-to-end verification passes (Pages + Worker + auth + panel) — not before.

**Considered options**

- Keep the original Vercel deployment (ADR 0004) — rejected: the Cloudflare Pages + Worker pipeline keeps the whole v1 stack on one vendor and removes the Vercel-as-server-host requirement for /admin.
- GitHub Pages + separate API host — considered; rejected in favour of one Cloudflare Pages project for the public site and admin SPA together.
- Split Pages projects per tenant — rejected for v1: one Pages project per tenant is the target (per-tenant isolation), but the current v1 is single-tenant; the per-project-per-tenant rule is the migration seam, not a refactor.

**Consequences**

- ADR 0004 is superseded for: host (Vercel → Cloudflare Pages), auth (Vercel env-var password → Supabase Auth with per-tenant roles), analytics (Vercel Web Analytics → Cloudflare Web Analytics) and the single-tenant framing (Supabase multi-tenant schema with RLS). The Stripe-Payment-Link generator and Stripe-hosted checkout portions of ADR 0003/0004 stand.
- The admin SPA never talks to Supabase directly; every panel API call flows through the Worker — same-origin in production (Pages serves the export; an advanced-mode `_worker.js` forwards `/api/*` to the Worker via a Pages service binding) and `:8787` in local dev.
- The Worker's cron writes a real keepalive heartbeat row weekly so the free-tier Supabase project never trips the seven-day inactivity pause.
- Vercel is left linked until the end-to-end verification passes; only then is it unlinked (GitHub/Vercel integration removed) and the `.vercel` project file removed.
- PR previews and production deploy are driven by Cloudflare Pages (unique preview URL per PR, production deploy on merge to main).
