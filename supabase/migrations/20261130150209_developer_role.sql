-- Add the 'developer' role — a distinct, deactivatable role for the maintainer's
-- own end-to-end testing account (issue #53 follow-up). Owner remains the only
-- role the client's production panel uses; the developer account has full panel
-- access but is deactivated per tenant when the site goes live

alter table public.users drop constraint users_role_check;

alter table public.users
  add constraint users_role_check check (role in ('owner', 'developer'));
