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
  - `SUPABASE_SERVICE_ROLE_KEY` — server-side only
  - `STRIPE_SECRET_KEY` — Payment Link generation (issue #56)
  - `STRIPE_WEBHOOK_SECRET` — verifies incoming webhook signatures (issue #56)
  - `CF_API_TOKEN` — Cloudflare API token for Web Analytics GraphQL (issue #54)
  - `CF_ACCOUNT_ID` — Cloudflare account id
  - `CF_SITE_TAG` — Cloudflare Web Analytics site tag (NOT the host-regex tag)

## Deploy

```sh
export CLOUDFLARE_API_TOKEN=...
cd worker
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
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
