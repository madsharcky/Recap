# Supabase — shared project + local dev

Issue #51. One shared Supabase project backs every tenant — tenant_id on every
table, RLS enforced per tenant. Vercel (or the future Cloudflare pipeline) will
deploy the site; this doc is the database side.

## Where things live

- Production project: **Website_DB** (ref `rgjhhluwdszgpbnlliqr`), eu-central-2,
  free tier, linked via the Supabase CLI (`npx supabase link`).
- Local dev: Supabase CLI (`supabase start`, local stack on 54321). Runs the
  same migrations plus any local overrides in `supabase/.env`.
- Worker: `worker/` (wrangler). Reads Supabase with the service-role key only.

## Schema (v1)

`supabase/migrations/20261130101747_init.sql` — tenants, users, content,
customers, payments, keepalive. Every table carries `tenant_id` (all but the
tenant-less keepalive heartbeat). RLS is ON for every table; every scoped
table has an authenticated SELECT-own policy with no tenant filter applied.
Writes happen via the Worker (service role, bypasses RLS); the admin SPA only
reads. `public.current_tenant_id()` resolves the caller's tenant.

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

Required secrets today: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (Worker only)
plus `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` (client, if the
admin SPA ever reads Supabase directly). Stripe keys land with the payment slice.

## Judith provisioning (manual)

- Tenant: created by hand — `RECAP Tours and Travel`
  (slug `recap-tours-and-travel`, id `b77a4fe1-b429-4a03-b76a-bc2e9f502a5b`),
  domain and `stripe_account` left empty until those are provided.
- Owner auth user: NOT yet provisioned — it requires Judith's email/username,
  which has not been provided. To finish: create the auth user in the dashboard
  (or via `auth.admin.createUser`), then create the `public.users` row with
  `tenant_id = <tenant id above>`, `auth_user_id = <auth user id>`,
  `role = 'owner'`.

## Local dev — known status

`supabase start` currently fails to start the local stack: the postgrest
image referenced by the CLI (`supabase/postgrest:v17.1`) is not found in
public.ecr.aws, ghcr.io or docker.io. The remote path is unaffected (migration
push and advisors work). Either wait for the CLI/registry to fix the tag or
pin a postgrest version that resolves — before relying on local-stack
development. Local development against the managed project works today via
`supabase db query --remote` and `db push --remote`.
