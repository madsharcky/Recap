-- Per-tenant payment provider (issue #77).
--
-- Which payment provider the tenant's payment links are created through.
-- Stripe is the default for tenants in Stripe-supported countries; Paystack
-- covers Stripe-unsupported countries (Kenya first — Kenya is not a Stripe-
-- supported country, see docs/research/stripe-connect-international-customers.md).
-- Provider is a property of the tenant row, not an env var: flipping a tenant
-- to Paystack is a data change, not a redeploy/secret swap.

alter table public.tenants
  add column payment_provider text not null default 'stripe'
  check (payment_provider in ('stripe', 'paystack'));

comment on column public.tenants.payment_provider is
  'Payment provider used for this tenant''s payment links: ''stripe'' (default) or ''paystack'' (Stripe-unsupported countries, e.g. Kenya).';
