-- Fix infinite recursion in RLS for the users table (issue #70/#75 follow-up).
--
-- current_tenant_id() is SECURITY INVOKER, so when the users_select_own_tenant
-- policy evaluates `tenant_id = public.current_tenant_id()`, the inner SELECT on
-- public.users is again subject to the same policy — the same call, recursively,
-- and Postgres refuses with "infinite recursion detected in policy for relation
-- users". With the Worker previously bypassing RLS via the service role, this
-- could never fire; once panel reads run as the user's JWT, the recursion
-- surfaced and every login's users lookup failed.
--
-- Making the helper SECURITY DEFINER lets it read the users table as the
-- function owner (bypassing RLS on the inner lookup), so the policy's outer
-- predicate can evaluate it exactly once. auth.uid() is unaffected.
--
-- SECURITY DEFINER here is safe: the function reads only the caller's own
-- tenant (auth.uid() constrains the row), never any other user's row, and it
-- keeps a pinned search_path.

create or replace function public.current_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select tenant_id
  from public.users
  where auth_user_id = auth.uid()
  limit 1;
$$;
