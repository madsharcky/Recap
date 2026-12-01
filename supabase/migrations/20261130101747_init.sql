-- v1 multi-tenant schema for the shared Supabase project (issue #51).
-- One shared project across all tenants; tenant_id on every table (except the
-- tenant-less keepalive heartbeat). RLS enforces per-tenant isolation: every
-- query is refused cross-tenant even when no tenant filter is applied.
-- Writes happen via the Worker (service role, bypasses RLS). Clients (the admin
-- SPA) only READ.

-- ── tables ──────────────────────────────────────────────────────────────────

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  domain text,
  stripe_account text,
  created_at timestamptz not null default now()
);

create table public.users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner')),
  created_at timestamptz not null default now()
);

create table public.content (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  key text not null,
  value jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, key)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  note text,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  link_id text,
  amount numeric(12, 2),
  currency text not null default 'KES',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table public.keepalive (
  id uuid primary key default gen_random_uuid(),
  last_ping_at timestamptz not null default now()
);

-- ── helpers ─────────────────────────────────────────────────────────────────

-- Resolves the calling user's own tenant_id. Returns null for service-role /
-- no-membership users — policies then see NULL and refuse the row.
-- SECURITY INVOKER (default): no privilege bypass; runs under the caller.
create or replace function public.current_tenant_id()
returns uuid
language sql
stable
set search_path = public
as $$
  select tenant_id
  from public.users
  where auth_user_id = auth.uid()
  limit 1;
$$;

-- ── RLS ───────────────────────────────────────────────────────────────────

alter table public.tenants enable row level security;
alter table public.users enable row level security;
alter table public.content enable row level security;
alter table public.customers enable row level security;
alter table public.payments enable row level security;
alter table public.keepalive enable row level security;

-- ── policies ────────────────────────────────────────────────────────────────
-- Tenant-scoped tables: a member may SELECT only rows in their own tenant.
-- No client INSERT/UPDATE/DELETE — all writes go through the Worker (service
-- role). A policy with no tenant filter applied returns only own-tenant rows,
-- so cross-tenant visibility is refused even when nowhere is filtered.

create policy "tenants_select_own" on public.tenants
  for select to authenticated
  using (id = public.current_tenant_id());

create policy "users_select_own_tenant" on public.users
  for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "content_select_own_tenant" on public.content
  for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "customers_select_own_tenant" on public.customers
  for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "payments_select_own_tenant" on public.payments
  for select to authenticated
  using (tenant_id = public.current_tenant_id());

-- keepalive: no client reads or writes — service-role only.

-- ── indexes ────────────────────────────────────────────────────────────────

create index users_tenant_id_idx on public.users(tenant_id);
create index users_auth_user_id_idx on public.users(auth_user_id);
create index content_tenant_id_idx on public.content(tenant_id);
create index customers_tenant_id_idx on public.customers(tenant_id);
create index payments_tenant_id_idx on public.payments(tenant_id);
create index payments_customer_id_idx on public.payments(customer_id);
