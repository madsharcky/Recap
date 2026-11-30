# Web Analytics — Cloudflare seam (Worker + panel, issue #54)

The admin panel shows Cloudflare Web Analytics numbers. The Worker is the only
seam — the SPA never talks to Cloudflare directly.

## Endpoint

`GET /api/analytics` (Worker, session-validated) →
`{ windowDays, visits, pageViews, sources: [{ name, visits }] }`.

Failures:
- **401** — no valid session (the panel redirects to login).
- **503** — `CF_API_TOKEN` / `CF_ACCOUNT_ID` / `CF_SITE_TAG` missing — not
  configured yet. The panel renders a clear "not configured" state with the
  dashboard link.
- **502** — the GraphQL call failed (HTTP error, or `errors` in the payload).

## Where the data comes from

Cloudflare's GraphQL Analytics API — `https://api.cloudflare.com/client/v4/graphql`,
`Authorization: Bearer <CF_API_TOKEN>`. The dataset is
`rumPageloadEventsAdaptiveGroups` (site-tag filtered). `count` = page views,
`sum.visits` = visits. `refererHost` is the source dimension (top sites excluding
empty referers). The exact query is in `worker/src/index.js` (`ANALYTICS_QUERY`)
— keep it there, not duplicated.

## Credentials and gotchas

- `CF_API_TOKEN` — an API token with **Account Analytics: Read** (dashboard:
  Account → API Tokens → Custom Token → Account Analytics: Read, or paste an
  existing token). **`cf accounts tokens create` cannot make one** — this
  login lacks `tokens:write` and 403s; the token comes from the dashboard.
- `CF_ACCOUNT_ID` — `e49703b1076bdb2f42ca7b02b71d3462`.
- `CF_SITE_TAG` — the **exact-host** siteTag (`1a424becadc549b9a13488cb3b581ec4`,
  judithskenya.pages.dev). Do NOT use the host-regex siteTag
  (`dbde44029ebd48609abf275d21a3f394`, pattern `(judithskenya.pages.dev)$`) —
  it is a different site. List via `cf rum site-info list`.
- Local dev: `worker/.dev.vars` (gitignored). Production: Worker secret store
  via `npx wrangler secret put <NAME>` (needs `CLOUDFLARE_API_TOKEN` in the shell).
- No custom events table, no client-side counters — only Cloudflare's native numbers.

## The dashboard link

The panel keeps the dashboard link (`https://dash.cloudflare.com/?to=/:account/web-analytics`)
as the full view — the panel shows only headline + top sources, not the full dashboard.
