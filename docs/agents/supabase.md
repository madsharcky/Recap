# Supabase — shared project + local dev

Issue #51. One shared Supabase project backs every tenant — tenant_id on every
table, RLS enforced per tenant. Vercel (or the future Cloudflare pipeline) will
deploy the site; this doc is the database side.

## Where things live

- Production project: **Website_DB** (ref `rgjhhluwdszgpbnlliqr`), eu-central-2,
  free tier, linked via the Supabase CLI (`npx supabase link`).
- Local dev: Supabase CLI (`supabase start`, local stack on 54321). Runs the
  same migrations plus any local overrides in `supabase/.env`.
- Worker: `worker/` (wrangler). Panel paths (login, session, tenant-scoped
  reads and writes) call Supabase with the user's own JWT
  (`SUPABASE_PUBLISHABLE_KEY` + Bearer <access token>) — RLS fires per caller. The
  secret key is used only for the signature-verified webhook acknowledgment
  write and the tenant-less keep-alive cron. Layout: `worker/src/index.js`
  (thin router) plus one module per concern — `util.js` (low-level helpers),
  `http.js` (CORS + JSON responses), `supabase.js` (data access), `auth.js`
  (session), `payments.js` (Payment Links + Connect status + webhook routes —
  provider logic crosses the `payment-provider.js` seam), `analytics.js` and `cron.js`.

## Admin SPA + Worker auth (issue #53)

The admin panel is a separate plain-static SPA (`public/admin/`, no framework,
no imports from the public bundle) served from the same Cloudflare Pages
project — never imported into the Next.js build. The old `/admin/login` route
was removed; the panel is at `/admin/` and the login form at `/admin/login.html`.

Pages serves clean URLs, so the browser sees `/admin/login` (extensionless) —
the `.html` exists on disk only. The SPA's onLogin guard (via
`AdminHelpers.isLoginPath`) matches both forms, with or without a trailing
slash: a 401 on the login page must never redirect (Pages bounces you to the
same URL forever). Keep the two in sync.

Auth flow: the SPA posts credentials to the Worker
(`POST /api/auth/login`), the Worker verifies them against Supabase Auth
(email + password grant), checks that the auth user is provisioned and has role
`owner` for the tenant (`public.users` lookup), and sets an httpOnly session
cookie. The SPA never talks to Supabase directly. On every panel API call the
Worker validates the cookie against Supabase (`/auth/v1/user`, with one refresh
via the refresh token when the access token is rejected) and re-checks the
owner/tenant before answering. Unauthenticated requests get 401 and the SPA
redirects to the login page.

The Worker is one HTTP seam — also the home of content-save, Payment Links,
webhooks and the keep-alive cron (see `worker/src/index.js`). Production: the
Pages project serves the static export and forwards `/api/*` to the Worker via
a service binding (key `WORKER`, service `recap-worker`; advanced-mode
`out/_worker.js`, copied from `worker/_worker.js` at build time). Local dev:
`wrangler dev` on :8787 and the SPA points at it via `public/admin/config.js`.

## Schema (v1)

`supabase/migrations/20261130101747_init.sql` — tenants, users, content,
customers, payments, keepalive. Every table carries `tenant_id` (all but the
tenant-less keepalive heartbeat). RLS is ON for every table; every scoped
table has an authenticated SELECT-own policy with no tenant filter applied.
Owner/developer INSERT/UPDATE policies for customers + payments (issue #75)
are in `20261201000000_tenant_write_policies.sql`. Panel-path reads and writes
happen through the Worker as the user's JWT (RLS enforces per-tenant isolation);
the webhook acknowledgment write is the one contained secret-key path.
`public.current_tenant_id()` resolves the caller's tenant.

## Migration workflow

1. Edit/add a migration with `npx supabase migration new <name>`.
2. Review it, then `npx supabase db push --remote --yes` (push to production;
   never push to main unreviewed).
3. Verify with `npx supabase migration list --remote` and
   `npx supabase db advisors --remote` (advisors: no issues expected).
4. Never edit a migration that has already been pushed — add a new one.

## Secrets layout

Never in the repo. Production values go in the Worker secret store via
`wrangler secret put <NAME>` (wrangler runs in `worker/`). Local wrangler dev
uses a gitignored `worker/.dev.vars` (template: `worker/.dev.vars.example`).
Next.js reads `.env.local` (or the environment) locally — never committed;
template: `.env.example`.

Required secrets today: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (panel-path JWT
path) and `SUPABASE_SECRET_KEY` (webhook acknowledgment + keep-alive cron
only), plus `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (payment links
slice, #56), plus `PAYSTACK_KEY_MASTER_KEY` (base64-encoded 32-byte AES key —
encrypts/decrypts the tenant-owned Paystack key at rest, #128), plus `CF_API_TOKEN`,
`CF_ACCOUNT_ID` and `CF_SITE_TAG` (Web Analytics slice, #54) — Worker only. See `docs/agents/web-analytics.md` for the
GraphQL seam and the siteTag gotcha. Client-side (if the public site ever reads
Supabase): `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` —
the admin SPA never talks to Supabase directly; it talks to the Worker only.

## Paystack per-tenant key (issues #128/#129/#130)

The Paystack per-tenant key is stored encrypted at rest in
`tenants.paystack_secret_key` (base64 of IV || ciphertext || tag, AES-256-GCM,
random 12-byte IV per save; the master key comes from the Worker secret store
as `PAYSTACK_KEY_MASTER_KEY`). The panel settings endpoint is the only writer
(issue #129): it encrypts the tenant's key in-Worker and stores the ciphertext;
neither the panel nor any Worker response ever returns the key. The charge path
and the webhook both decrypt in-Worker — the charge uses the decrypted key for
`transaction/initialize`, and `webhookPaystack` verifies the signature with it.
The webhook resolves the tenant from the event metadata, loads the row
(secret key, no user session) and refuses (400) on missing `tenant_id`, a
missing/undecryptable row, or a failed signature — never a shared-secret
fallback. There is no `PAYSTACK_SECRET_KEY` in the Worker or the secret store;
the shared env key was removed (issue #130).

## Judith provisioning (manual)

- Tenant: created by hand — `RECAP Tours and Travel`
  (slug `recap-tours-and-travel`, id `b77a4fe1-b429-4a03-b76a-bc2e9f502a5b`),
  domain and `stripe_account` left empty until those are provided.
- Owner auth user: NOT yet provisioned — it requires Judith's email/username,
  which has not been provided. To finish: create the auth user in the dashboard
  (or via `auth.admin.createUser`), then create the `public.users` row with
  `tenant_id = <tenant id above>`, `auth_user_id = <auth user id>`,
  `role = 'owner'`.

## Developer account (manual, deactivatable)

`jonathan@haimann.ch` is the maintainer's end-to-end testing account. It has
full panel access (owner-equivalent in the current panel) but loses access for
this customer when the site goes live.

- Role `developer` — distinct from `owner` (migration
  `20261130150209_developer_role.sql`); the Worker accepts both roles.
- The developer stays in the system — the auth user remains, and the row
  persists — but is deactivated for Judith's tenant only: going live means
  `update public.users set disabled_at = now() where auth_user_id = <id> and tenant_id = <tenant id above>`.
  Reactivating for that customer means clearing `disabled_at`. Other tenants are
  unaffected (different row each).
- Deactivation is per-tenant: the auth user itself is never deleted. The
  Worker rejects the row on every request once `disabled_at` is set.

## Local harness — real-Postgres integration environment (issues #84/#85)

`npm run harness` boots a hermetic scratch Supabase stack and runs the repo's
actual Worker code against it — no mocks. Full run steps, ports and
troubleshooting are in `harness/README.md`; read that before touching
anything in `harness/`. Structure is documented there, not duplicated here.

It is wired into CI: the `harness` job in `.github/workflows/ci.yml` runs it on every PR and push to `main`, alongside the existing lint/build/test job. No secrets or service containers beyond the scratch stack itself (fixtures are fixed); see `harness/README.md` for the CI section and how to re-run locally.

## Local dev — known status

`supabase start` currently fails to start the local stack: the postgrest
image referenced by the CLI (`supabase/postgrest:v17.1`) is not found in
public.ecr.aws, ghcr.io or docker.io. The remote path is unaffected (migration
push and advisors work). Either wait for the CLI/registry to fix the tag or
pin a postgrest version that resolves — before relying on local-stack
development. Local development against the managed project works today via
`supabase db query --remote` and `db push --remote`.
