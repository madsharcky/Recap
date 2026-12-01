-- Grant the `authenticated` role its privileges on the tenant-scoped tables.
--
-- The RLS policies (issue #70/#75) govern WHAT rows a user may see or write,
-- but Postgres privileges govern whether the `authenticated` role may touch
-- the table at all — and no GRANT statements exist in the v1 migrations
-- (the earlier service-role-only Worker bypassed RLS and never needed them).
-- Under the user-JWT panel paths, every read and write was refused with
-- 42501 "permission denied for table ..." — surface as 401 at the Worker and
-- login failures at the SPA.
--
-- Shape: SELECT on every tenant-scoped table the Worker reads; INSERT/UPDATE
-- on customers + payments only (the tenant-scoped writes of issue #75; owner/
-- developer role enforcement stays in the Worker). No DELETE for the
-- authenticated role (none today). The tenant-less keepalive heartbeat gets
-- no grants — it is service-role only by design.

grant select on public.tenants to authenticated;
grant select on public.users to authenticated;
grant select on public.content to authenticated;
grant select on public.customers to authenticated;
grant select on public.payments to authenticated;

grant insert, update on public.customers to authenticated;
grant insert, update on public.payments to authenticated;
