-- Per-tenant deactivation for the developer testing account (issue #53 follow-up).
-- The developer must stay in the system — the auth user remains, and the row
-- persists — but lose panel access for the specific customer. Going live means
-- setting disabled_at on the Judith-tenant row; reactivating for that customer
-- means clearing it. Other tenants are unaffected (each tenant's row has its own
-- disabled_at).

alter table public.users
  add column disabled_at timestamptz;
