-- Per-tenant Paystack secret key, encrypted at rest (issue #128).
--
-- Tenants in Stripe-unsupported countries (Kenya first) hold their own Paystack
-- account. The tenant row carries the tenant's Paystack secret key, encrypted
-- in-Worker (AES-256-GCM, random 12-byte IV per save, stored as base64 of
-- IV || ciphertext || tag) — the plaintext never lives in the DB and never
-- leaves the Worker. The Worker decrypts it in-Worker at charge time and uses
-- it for transaction/initialize. A tenant with no usable key fails the charge
-- visibly; there is no silent fallback to a shared key.
--
-- Replaces the unpushed #125 subaccount column (tenants.paystack_subaccount —
-- never existed in the schema); the tenant now holds the Paystack account
-- herself (issue #127, architecture decision 2026-12-07).
--
-- Ops: the maintainer pushes this migration; the tenant's key entry is an ops
-- step (Judith enters her key in the panel — issue #129 — after the migration
-- is pushed).

alter table public.tenants
  add column paystack_secret_key text;

comment on column public.tenants.paystack_secret_key is
  'Encrypted Paystack secret key (tenant-owned account, issue #128): base64 of IV || ciphertext || tag, AES-256-GCM with the Worker master key. Never returned to any panel surface.';
