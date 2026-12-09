-- payment_provider as a proper enum + tenants UPDATE policy (issue #129).
--
-- Two changes in one migration, both about the tenants table:
--
-- 1. payment_provider was a text column with a CHECK constraint ("'stripe'
--    or 'paystack'"). The column is dropped (CHECK constraint goes with it)
--    and re-added as a proper enum type — the type enforces the domain.
--    Existing values are preserved via a temp-table backup rather than
--    silently resetting to the default.
--
-- 2. The tenants table had no authenticated UPDATE policy — writes went
--    through the secret key (see docs/worker-deploy.md). Panel paths
--    (issue #75) now write through the caller's own JWT: a policy grants
--    row-level ownership and a column-level GRANT confines the write to
--    paystack_secret_key. The tenant row's other columns stay read-only
--    for the authenticated role.

create type public.payment_provider as enum ('stripe', 'paystack');

grant usage on type public.payment_provider to authenticated;

-- Preserve existing values before the column goes away.
create temp table payment_provider_backup as
  select id, payment_provider from public.tenants;

alter table public.tenants
  drop column payment_provider;

alter table public.tenants
  add column payment_provider public.payment_provider not null
  default 'stripe'::public.payment_provider;

comment on column public.tenants.payment_provider is
  'Payment provider used for this tenant''s payment links: ''stripe'' (default) or ''paystack'' (Stripe-unsupported countries, e.g. Kenya).';

update public.tenants t
  set payment_provider = b.payment_provider::public.payment_provider
  from payment_provider_backup b
  where b.id = t.id;

drop table payment_provider_backup;

-- Row-level ownership: the tenant's own row is the only writable tenant.
create policy "tenants_update_own_tenant" on public.tenants
  for update to authenticated
  using (id = public.current_tenant_id())
  with check (id = public.current_tenant_id());

-- Column-level confinement: the authenticated role may update only the
-- encrypted Paystack secret key — never the provider, the Stripe account,
-- or the platform fee.
grant update (paystack_secret_key) on public.tenants to authenticated;
