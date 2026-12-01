-- Tenant-scoped INSERT/UPDATE policies for customers + payments (issue #75).
--
-- RLS gains owner/developer INSERT/UPDATE for the tenant-scoped tables, with
-- current_tenant_id() as check — no client deletes (none today). Writes now
-- happen through the Worker as the user's own JWT (the SPA never talks to
-- Supabase directly; the Worker is the only seam). The webhook acknowledgment
-- write is NOT covered here — it is a contained secret-key-only path
-- (signature-verified, not user-authenticated), see docs/worker-deploy.md.

create policy "customers_insert_own_tenant" on public.customers
  for insert to authenticated
  with check (tenant_id = public.current_tenant_id());

create policy "customers_update_own_tenant" on public.customers
  for update to authenticated
  using (tenant_id = public.current_tenant_id())
  with check (tenant_id = public.current_tenant_id());

create policy "payments_insert_own_tenant" on public.payments
  for insert to authenticated
  with check (tenant_id = public.current_tenant_id());

create policy "payments_update_own_tenant" on public.payments
  for update to authenticated
  using (tenant_id = public.current_tenant_id())
  with check (tenant_id = public.current_tenant_id());
