-- payment_provider as a proper enum + tenants UPDATE policy (issue #129).
--
-- Two changes in one migration, both about the tenants table:
--
-- 1. payment_provider was a text column with a CHECK constraint ("'stripe'
--    or 'paystack'"). It is now a proper enum type — the type enforces the
--    domain; the CHECK constraint goes away with it.
--
-- 2. The tenants table had no authenticated UPDATE policy — writes went
--    through the secret key (see docs/worker-deploy.md). Panel paths
--    (issue #75) now write through the caller's own JWT: a policy grants
--    row-level ownership and a column-level GRANT confines the write to
--    paystack_secret_key. The tenant row's other columns stay read-only
--    for the authenticated role.

create type public.payment_provider as enum ('stripe', 'paystack');

grant usage on type public.payment_provider to authenticated;

alter table public.tenants
  alter column payment_provider drop default;

alter table public.tenants
  alter column payment_provider type public.payment_provider
  using payment_provider::public.payment_provider;

alter table public.tenants
  alter column payment_provider set default 'stripe'::public.payment_provider;

alter table public.tenants
  drop constraint if exists tenants_payment_provider_check;

-- Row-level ownership: the tenant's own row is the only writable tenant.
create policy "tenants_update_own_tenant" on public.tenants
  for update to authenticated
  using (id = public.current_tenant_id())
  with check (id = public.current_tenant_id());

-- Column-level confinement: the authenticated role may update only the
-- encrypted Paystack secret key — never the provider, the Stripe account,
-- or the platform fee.
grant update (paystack_secret_key) on public.tenants to authenticated;
