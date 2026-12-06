-- Stripe Connect per-tenant fields (issue #73).
--
-- tenants.stripe_account (added in the v1 init) stays the per-tenant connected
-- account id — Stripe connected account id (e.g. acct_...), no per-tenant
-- secret keys in the shared DB. This migration adds the platform fee the
-- platform takes on every payment through the connected account, as a
-- percentage (application_fee_percent). Nullable: an unset fee means the
-- platform takes no cut for that tenant yet — the fallback plain-account path
-- applies when stripe_account is unset (issue #73 fallback).

alter table public.tenants
  add column application_fee_percent numeric(5, 2)
  check (application_fee_percent is null
         or (application_fee_percent >= 0 and application_fee_percent <= 100));

comment on column public.tenants.application_fee_percent is
  'Platform application fee percentage (application_fee_percent) taken on every payment link for this tenant. Nullable: no fee when unset.';
