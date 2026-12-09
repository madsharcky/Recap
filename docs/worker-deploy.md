# Worker deployment

The Worker is the single HTTP seam for the admin panel (`worker/`, wrangler).
This doc is the deployment path: what it takes to deploy the Worker, and the
secrets it needs. The wrangler config lives in `worker/wrangler.toml`; the
template for local dev secrets lives in `worker/.dev.vars.example`.

## What you need

- **A Cloudflare API token** in `CLOUDFLARE_API_TOKEN` — `wrangler` refuses to
  deploy or manage secrets without it. It is not in the repo, not in `.env`, and
  not in `worker/.dev.vars` (those carry Supabase values, not Cloudflare
  credentials). Set it in the shell: `export CLOUDFLARE_API_TOKEN=…`. The
  `cf` CLI uses `cf auth` instead (see AGENTS.md) — `wrangler` is for dev/build/deploy.
- **Worker secrets** in the Worker secret store (production) or
  `worker/.dev.vars` (local `wrangler dev`, gitignored):
  - `SUPABASE_URL` — the managed project URL
  - `SUPABASE_PUBLISHABLE_KEY` — the publishable key (`sb_publishable_*`); every
    panel-path read AND write goes through PostgREST as the panel user's own JWT
    (apikey + bearer token) — RLS fires per caller. Never the secret key in a panel path.
  - `SUPABASE_SECRET_KEY` — the secret key (`sb_secret_*`), webhook acknowledgment
    + keep-alive cron ONLY (see "Webhook write path" below). Never used in any panel path.
  - `STRIPE_SECRET_KEY` — Payment Link generation (issue #56)
  - `STRIPE_WEBHOOK_SECRET` — verifies incoming webhook signatures (issue #56)
  - `PAYSTACK_SECRET_KEY` — Paystack charges for Stripe-unsupported tenants
    (issue #77). Used both for the API calls and to verify incoming Paystack webhook
    signatures (HMAC-SHA512 of the raw body, `x-paystack-signature` header)
  - `CF_API_TOKEN` — Cloudflare API token for Web Analytics GraphQL (issue #54)
  - `CF_ACCOUNT_ID` — Cloudflare account id
  - `CF_SITE_TAG` — Cloudflare Web Analytics site tag (NOT the host-regex tag)

## Key handling (Supabase publishable + secret)

Legacy `anon`/`service_role` JWTs are deprecated in early 2027 — this Worker
uses the new key model:

- Publishable and secret keys are **`apikey`-header only**. They are not JWTs;
  the platform tries to parse them as JWTs on `Authorization: Bearer` and
  rejects the request with `Invalid JWT`. Never send them on Bearer.
- The panel user's **access token** is a JWT from Supabase Auth — it goes on
  `Authorization: Bearer`, and the publishable key rides on `apikey`. That
  pair (user JWT + publishable key) is the user-scoped path; RLS fires per caller.
- The secret key (webhook + cron) goes on `apikey` only, with NO Authorization
  header.
- New keys live in Dashboard > Settings > API Keys (create once under the name
  `default`). `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` are the legacy
  names and are not read by the Worker anymore.

## Webhook write path (decision: option a — contained secret-key path)

The Stripe webhook has no user session (Stripe doesn't send one), so the
user-JWT path cannot authenticate it. The payment-acknowledgment write is kept
as a **contained secret-key-only path** (option a):

- Signature-verified, not user-authenticated: `POST /api/webhooks/stripe`
  verifies `stripe-signature` (HMAC-SHA256, 300 s tolerance) before anything
  else happens; on failure the request is 400 and nothing is written.
- Both webhook writes — the `checkout.session.completed` patch on an existing
  payment and the outside-the-panel acknowledgment insert — use the secret
  key (apikey) and nothing else. The panel's own writes (customers/payments,
  tenant settings incl. the encrypted Paystack key) never do.
- No alternative path is added behind an RPC wrapper; if this ever needs
  to move, the day it does the key must be gone from the Worker store, not left
  behind (option b).

The weekly keep-alive cron is also secret-key only — it writes the tenant-less
`keepalive` heartbeat, which has no user session by design.

Everything else — login, session validation, tenant-scoped reads and writes —
goes through the user's own JWT.

## Deploy

```sh
export CLOUDFLARE_API_TOKEN=...
cd worker
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
npx wrangler secret put SUPABASE_SECRET_KEY
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put PAYSTACK_SECRET_KEY
npx wrangler secret put CF_API_TOKEN
npx wrangler secret put CF_ACCOUNT_ID
npx wrangler secret put CF_SITE_TAG
npx wrangler deploy
```

`wrangler secret put` prompts for the value interactively — never pass secrets
in the command line. `worker/.dev.vars` is local-dev only and is gitignored.

## Local dev

```sh
cd worker
cp .dev.vars.example .dev.vars   # fill in the values locally
npx wrangler dev                 # listens on :8787
```

The SPA's `public/admin/config.js` points at `http://127.0.0.1:8787` on
localhost and at same-origin `/api/*` everywhere else.

## Payment providers (issue #77) — Stripe vs Paystack, per tenant

Stripe is the provider for tenants in Stripe-supported countries (default).
Tenants in Stripe-unsupported countries — Kenya first, see
`docs/research/stripe-connect-international-customers.md` — use Paystack
instead (Stripe's extended-network channel for Kenya):

- `tenants.payment_provider` — data, not env var. `'stripe'` (default) or
  `'paystack'`. It has no panel UI — set it directly on the tenant row
  (Supabase dashboard / SQL), the same way `stripe_account` is set. Flipping a
  tenant to Paystack is a database change.
- Worker: `POST /api/payment-links` branches on the tenant's provider —
  Paystack tenants get a charge via Paystack's `transaction/initialize`
  (email required, KES amounts in cent subunits, metadata threaded through to
  the webhook). Stripe tenants take the #56/#73 path unchanged.
- Paystack webhooks: `POST /api/webhooks/paystack`, verified with
  `x-paystack-signature` (HMAC-SHA512 of the raw body, hex, signed with
  `PAYSTACK_SECRET_KEY`). `charge.success` → payments row marked paid (same
  shape as the Stripe path) or the outside-the-panel acknowledgment insert.
- The Paystack checkout URL is stored on the payment row's `link_id` (there is
  no Paystack "list link" API — the table is the source of truth for the list).
- **Settlement currency: KES.** Paystack settles in the integration currency
  (default KES for the Kenyan tenant; the Worker sends `currency: "KES"` on
  every charge). International cards and M-PESA + local bank transfers are
  both available on the Paystack channel.
- Paystack account + keys per tenant are an ops step, the same pattern as the
  Stripe keys (one account + key for the platform, per-tenant selection in the
  tenant row — not a per-tenant key in the DB).

## Shape today

The SPA and the Worker are same-origin in production. The Pages project serves
the static export; `out/_worker.js` (advanced mode) forwards `/api/*` to the
deployed Worker via a service binding on the Pages project (key `WORKER`,
service `recap-worker`, applied to both production and preview), and serves
everything else as static assets. `npm run build` copies `worker/_worker.js`
into `out/` — do not hand-edit `out/`.

The Worker is deployed separately from Pages (wrangler). Currently deployed:
the Worker is live at `recap-worker.jonathan-497.workers.dev`; the weekly
keep-alive cron is active (`0 6 * * sun`). The `/api/*` path on the Pages
domain is NOT live until a Pages deployment picks up `_worker.js` — merge to
main (or push the PR branch for a preview) and check the preview URL before
considering the live end-to-end verification done.

## Deploy verification

The Pages project build command is `npm run build` (builds and copies
`worker/_worker.js` into `out/`). It lives in the Pages project's dashboard
config, not in the repo — check it once after any Pages reconfiguration:

```sh
cf pages list  # build_config.build_command must read `npm run build`
```

After any deployment (preview or production), verify it with:

```sh
npm run verify:deploy -- <deployment-id>
```

The script polls the deployment until terminal, checks the build log for
`Found _worker.js in output directory`, and then hits the deployed URL — `/`,
`/admin/login`, `/api/auth/session` (expect 401 JSON) and `POST /api/auth/login`
with bad credentials (expect 401 JSON). Any failure means the deploy is NOT
verified; do not treat it as done.

## CI deploy (deploy-worker.yml)

`.github/workflows/deploy-worker.yml` ships the Worker on every merge to main
that touches `worker/**` — it runs `wrangler deploy` from `worker/` with
`CLOUDFLARE_API_TOKEN` from the repo's Actions secrets (the same Workers-Scripts
token the deploy docs above call out), then a verify step that polls
`/health` and checks a 401 from `/api/auth/session` against the workers.dev URL
(`recap-worker.jonathan-497.workers.dev`) — not the Pages path. Consequences:

- Merges that don't touch `worker/**` skip the workflow entirely (paths filter).
- The verify step proves the Worker is live, not that the Pages `/api/*` hand-off
  works — the full end-to-end check is the `npm run verify:deploy` flow above.
- If the verify step fails, the worker is already deployed — the workflow only
  reports the failure.

## Auth logs (readonly access)

The Worker talks to the managed Supabase project directly — the panel's login and
session calls appear in the **auth** logs. Getting them is a read-only path and
needs the Supabase CLI v3, not the Worker secrets:

```sh
# one-time: install + authenticate the CLI (browser OAuth; it needs log-read
# access for the project — not the service_role key)
npm install -g supabase
supabase login

# then, querying the production project (readonly — no writes)
supabase logs --remote=rgjhhluwdszgpbnlliqr --service auth --since 30m --limit 50 --output-format text
```

Cheap reads beat full dumps: bound the window (`--since`), bound the rows
(`--limit`), and narrow with `--search` (case-insensitive literal match) instead
of pulling a full hour per check. The CLI's interactive browser (omit
`--output-format`) does not work from an agent session — always use
`--output-format text` or `--output-format json`. Piping the output through `jq`
to extract specific fields (`action`, `status`, `error`) instead of printing
every record keeps the context cheap. If the CLI is not installed or not logged
in, do not guess the failure mode — install/authenticate it first, or the
fallback is a browser paste of the Dashboard > Logs > Auth events.

## Stripe Connect (issue #73) — per-tenant connected accounts

Tenants in Stripe-supported countries route payment-link money through their own
Stripe connected account (destination charge). The platform keeps a per-tenant
platform fee via `application_fee_percent` — Stripe splits the payment
automatically, no manual fund movement. Kenyan tenants are excluded by design
(Kenya is not a Stripe-supported country; see
`docs/research/stripe-connect-international-customers.md` and #77); the
plain single-account path from #56 stays as the fallback for tenants without a
connected account.

Schema: `tenants.stripe_account` (the connected account id, plain `acct_...`,
no per-tenant secret keys in the shared DB) and
`tenants.application_fee_percent` (numeric %, nullable — no fee when unset).

Onboarding is a done-once manual step per tenant (documented manual step, not an
in-app onboarding flow):

1. In the platform Stripe Dashboard, Connect > Onboard a new account, or via
   `POST /v1/account_links` with `type=account` — the tenant completes the
   Stripe-hosted onboarding there (this takes a Stripe-supported country; Kenya
   fails this check, so do not attempt it for Kenyan tenants).
2. Once the account is onboarded, the maintainer sets, e.g.:
   `update public.tenants set stripe_account = 'acct_...', application_fee_percent = 2.5 where slug = '<tenant-slug>'`
   (fee left NULL for no fee).
3. The panel then shows the tenant's connection status (`GET /api/stripe-status`)
   and Payment Links are created against the connected account automatically.
   To roll back: clear `stripe_account` — the fallback path resumes.

API details (verified against the official docs — Stripe API Reference
`POST /v1/payment_links` and the guide `https://docs.stripe.com/connect/payment-links`):

- Endpoint: `POST https://api.stripe.com/v1/payment_links` (form-encoded).
- Destination charge (the tenant receives the money): `transfer_data[destination]=<acct_...>`
  (Connect only). Do NOT set `on_behalf_of` — that is the settlement-merchant
  variant; without it the platform sells the link, keeps the application fee
  and transfers the remainder to the connected account.
- Platform fee: `application_fee_percent=<number>` (Connect only) — a percent of
  the charge kept by the platform, split automatically by Stripe. Note the
  dashboard guide lists **fixed amounts** (`application_fee_amount`, integer,
  Connect only) for one-time payments; the API reference accepts
  `application_fee_percent` for Payment Links regardless, and issue #73
  specifies the percent form.
- Both params are needed only for connected-account tenants; an unconnected
  tenant gets no `transfer_data` / no fee (the plain single-account path).
- Destination charges split funds automatically — no transfers, no top-ups;
  the remainder (after the fee) settles in the tenant's connected account.
- For international tenants, cross-border payouts to some countries are not
  supported by Stripe (see `docs/research/stripe-connect-international-customers.md`).
