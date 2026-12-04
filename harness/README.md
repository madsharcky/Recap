# Panel harness (issue #84)

Hermetic real-Postgres integration run for the admin panel seam. Boots a
scratch stack, applies the production migration chain, seeds a fixture
tenant/owner row, runs the repo's actual Worker code against it, and asserts
the login + tenant-scoped read path. No mocks, no stubbed fetches, no external
services beyond Docker.

## Run

```sh
npm run harness
```

That wraps `node harness/run.mjs`. Requires: Docker (compose), Node 22+.
The DB is torn down after every run (`docker compose down -v`);
`HARNESS_KEEP=1 npm run harness` skips teardown for debugging.

## What happens

1. `docker compose up -d --wait` (`harness/docker-compose.yml`):
   - postgres:17-alpine — `POSTGRES_HOST_AUTH_METHOD=trust` on the ephemeral
     harness network. The `auth` schema, roles and `auth.uid()` come from
     `harness/auth-shim.sql`, mounted into the image's initdb step.
   - supabase/gotrue:v2.199.0 — the auth endpoints (`/auth/v1/*`).
   - postgrest/postgrest:v12.2.8 — the data API (`/rest/v1/*`).
2. Migrations in `supabase/migrations/` applied via psql, in filename order.
3. Origin shim (`harness/proxy.mjs`, 127.0.0.1:54321) routes `/auth/v1/*` to
   GoTrue and `/rest/v1/*` to PostgREST — the same shape the production Kong
   gateway takes between one `SUPABASE_URL` and the two services.
4. The Worker (`worker/src/index.js`) is imported directly in-process and
   served on 127.0.0.1:8788 — no wrangler/workerd. The `fetch`/`Response`
   seam is the same object the production runtime and worker tests use.
5. Two scratch auth users are signed up through the real `/auth/v1/signup`
   endpoint, and fixture tenants + owner `public.users` rows are seeded via SQL
   (same path as the manual Judith provisioning in `docs/agents/supabase.md`) —
   one for the primary tenant and one for the cross-tenant tenant. PostgREST is
   nudged to reload its schema cache (`NOTIFY pgrst, 'reload schema'`) after
   migrations apply, since the tables were created after the container booted.
6. Assertions (~40 checks): login 200 + tenant id echoed; session 200 +
   tenant id echoed; a direct tenant-scoped PostgREST read of the `users` row;
   and — the negative control — the same read with no JWT returns nothing. Then the scenario walk:
   - **Happy path** — customer insert (201), payment insert (201, customer
     matches), payment patch (200, status paid), payment list (embedded
     customer row) — all under the user's JWT (the same calls the Worker
     issues).
   - **Cross-tenant refusal** — tenant B logs in through the Worker (200),
     cannot read tenant A's customers/users (empty), cannot insert into
     tenant A (refused), cannot patch tenant A's payment (A's row stays
     `paid`); tenant A cannot read tenant B's customers/users (empty).
   - **Regression pins (2026-12-01)** — the `authenticated` role is asserted
     to hold SELECT on every tenant-scoped table and INSERT/UPDATE on
     customers + payments (missing-grant failure), and `current_tenant_id()`
     is asserted to be SECURITY DEFINER (infinite-recursion failure).

Ports (all loopback): postgREST 54340, GoTrue 54344, shim 54321, Worker 8788.
Keep them free. 54320 is taken on this machine by an existing Firefox
connection; the harness deliberately avoids it.

## Scratch only

The tenant UUID, email and password are fixtures, never real client
credentials. The stack and DB are deleted on teardown. The fixed JWT secret
in the compose file protects nothing — the DB is discarded.

## Troubleshooting

- **gotrue:v2.177.0 crashes during init** (`type "auth.factor_type" does not
  exist`). Known upstream bug in that build; the harness uses v2.199.0
  (already in the local image cache). Do not downgrade.
- **`POSTGRES_HOST_AUTH_METHOD=trust` is load-bearing** on this sandbox:
  cross-container TCP auth to vanilla postgres fails ("password authentication
  failed" even with the password set) on this machine; trust is the reliable
  pattern here and is fine because the DB is ephemeral and local. The socket
  connections and migrations still run inside the container, and trust does
  not weaken any policies, grants or RLS — those operate after the schema is
  in place.
- **Address already in use on port 54320**: expect it — an existing Firefox
  connection holds it. The harness moved to 54340/54344; if anything else
  moves, update both the compose file (`54340:3000`, `54344:9999`) and
  `harness/run.mjs` (`REST_PORT`/`AUTH_PORT`).
- **Shim ports already in use**: `proxy.mjs` binds 54321 and the Worker binds
  8788; if either is busy, pick another pair and update the constants in
  `harness/run.mjs` and `harness/proxy.mjs` together.
- **Migrations `create role` fails**: that's only possible if the shim didn't
  run at image init time — check `docker compose logs db` for the initdb
  output.
- **Worker import warning about module type**: Node prints a `MODULE_TYPELESS_PACKAGE_JSON`
  warning on import; harmless. Do not set `"type": "module"` in the repo
  root to silence it — that would change the semantics of the public
  package.

## Scope

This harness is deliberately separate from the local dev stack (which stays
broken — see `docs/agents/supabase.md`) and from `npm test`. It IS part of CI:
the `harness` job in `.github/workflows/ci.yml` runs it on every pull request
and every push to `main`, alongside the existing lint/build/test job.

## CI

- **Where it runs**: every PR and every push to `main` (`.github/workflows/ci.yml`,
  job `harness`) — same triggers as the `check` job.
- **What it needs**: GitHub-hosted `ubuntu-latest` (Docker + compose are
  preinstalled), Node 22, a free loopback port pair. No secrets, no service
  containers beyond the scratch stack itself — the harness fixtures are fixed
  and the scratch DB is discarded on teardown.
- **Re-running locally**: `npm run harness` (requires Docker). Ports must be
  free; see Troubleshooting above. `HARNESS_KEEP=1 npm run harness` skips
  teardown for debugging.

The happy-path writes and the payment list go through the PostgREST seam
directly (the same `/rest/v1/*` calls the Worker issues with the user's JWT).
The Worker's `POST /api/payment-links` path was deliberately not exercised:
it also calls Stripe, which is external and unavailable in a hermetic run.
That is the one panel path with no harness coverage today.
