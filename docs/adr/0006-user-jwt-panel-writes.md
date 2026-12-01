# Writes go through the user's own JWT — the secret key leaves the panel paths

Status: supersedes the "writes via the Worker secret key" portion of ADR 0005.

ADR 0005's panel seam was one Worker with the secret key acting for every
panel read and write — RLS never fired and tenant isolation rested on the
Worker's own `tenant_id` filters. Issues #70/#75 reworked this: every panel
read and write (login's users lookup, session validation, customers/payments
inserts, payment patches, the payments list) now goes through PostgREST as the
panel user's own JWT — `SUPABASE_PUBLISHABLE_KEY` as apikey plus the session's
`Authorization: Bearer <access token>`. RLS fires per caller; tenant isolation
comes from the policies (`customers_*`/`payments_*` SELECT-own plus the new
INSERT/UPDATE own-tenant policies, `current_tenant_id()` as check), never from
Worker filters alone.

Keys use the new Supabase model (legacy `anon`/`service_role` JWTs deprecated
in early 2027): publishable key (`sb_publishable_*`) for every panel path and
auth endpoint, secret key (`sb_secret_*`) for the webhook + cron — both
`apikey`-header only; neither is a JWT and both are rejected on the Authorization
Bearer header (`Invalid JWT`). The panel user's access token stays a Bearer JWT
as always; only the platform-issued keys move to `apikey`.

The webhook write is the one contained exception (option a): it has no user
session (Stripe doesn't send one), so the acknowledgment write stays secret-key
only — signature-verified, not user-authenticated, and documented as such
(`docs/worker-deploy.md`). The keep-alive cron is secret key for the same
reason (tenant-less heartbeat). If the webhook ever needs to move off the
secret key, the secret key must be removed from the Worker store in the same
change.

**Considered options**

- Service-role / legacy anon in every panel path (ADR 0005) — rejected: RLS never fires, and
  the only tenant-isolation enforcement is a Worker filter that can be
  forgotten.
- SECURITY DEFINER RPC for the webhook acknowledgment (option b) — not taken:
  adds a second plumbing path for one table; the signature-verified webhook
  plus a narrowly-scoped secret-key write is the smaller, honest attack
  surface. The key stays in the store but only for the two named paths.
- Anon key for everything, no secret key — rejected: the webhook cannot
  authenticate any user session, and the cron has no session by design.

**Consequences**

- `SUPABASE_PUBLISHABLE_KEY` is required in the Worker secret store (new). The panel
  (SPA) and Worker still never talk to Supabase directly — the Worker stays
  the single seam; it now forwards the caller's own JWT.
- The secret key is no longer needed for any panel path — it is used
  only by the webhook acknowledgment and the keep-alive cron. It stays in the
  store for exactly those two paths (issue #75 acceptance: "only the named path
  keeping it").
- Panel tests assert the JWT bearer on every tenant-scoped read and write and
  that the secret key never appears in a panel-path call.
