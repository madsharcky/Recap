-- Scratch-environment shim for the auth schema shape the production migrations
-- expect (issue #84). Applied at Postgres image init time (initdb), before the migration chain,
-- so the policies and grants resolve against the same objects production uses:
--
--   - `anon`, `authenticated`, `service_role` roles — Supabase's data-API roles
--   - auth.uid() — mirrors the real function body (reads the JWT claim GUC
--     PostgREST binds from the request)
--
-- The gotrue container owns the auth schema's tables; this shim only provides
-- the roles + helper function before any migrations run.

create schema if not exists auth;

-- GoTrue's queries (and our psql-applied migrations) reference unqualified
-- auth.* names — the production supabase/postgres image configures this role
-- to default to the auth schema.
alter role postgres set search_path = auth, public;

-- Roles Supabase creates in production. `authenticated` gets SELECT/INSERT/UPDATE
-- via explicit GRANTs in the migration chain — nothing is implicit here.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
