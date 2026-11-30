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

## Deploy

```sh
export CLOUDFLARE_API_TOKEN=...
cd worker
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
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

The SPA and the Worker are same-origin in production (Pages serves the site;
the Worker is bound at the `/api` route). No Worker deployment has happened yet —
that is the open step the live end-to-end verification is blocked on.
