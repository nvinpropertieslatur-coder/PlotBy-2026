-- TEMPORARY TESTING-ONLY GUEST ACCESS.
-- Review and run manually in Supabase SQL Editor. Do not use in production.
-- Guests may SELECT shared records and INSERT ownerless records only.
-- Anonymous UPDATE and DELETE remain prohibited.
begin;

alter table public.properties enable row level security;
alter table public.agricultural_properties enable row level security;

-- Guest-created rows have no fabricated owner identity.
alter table public.properties add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.properties alter column user_id drop not null;
alter table public.properties alter column user_id drop default;
alter table public.agricultural_properties alter column created_by drop not null;
alter table public.agricultural_properties alter column created_by drop default;

drop policy if exists "Temporary guests read properties" on public.properties;
drop policy if exists "Temporary guests insert properties" on public.properties;
create policy "Temporary guests read properties"
  on public.properties for select to anon
  using (true);
create policy "Temporary guests insert properties"
  on public.properties for insert to anon
  with check (user_id is null);

drop policy if exists "Temporary guests read agriculture" on public.agricultural_properties;
drop policy if exists "Temporary guests insert agriculture" on public.agricultural_properties;
create policy "Temporary guests read agriculture"
  on public.agricultural_properties for select to anon
  using (true);
create policy "Temporary guests insert agriculture"
  on public.agricultural_properties for insert to anon
  with check (created_by is null);

grant select, insert on public.properties to anon;
grant select, insert on public.agricultural_properties to anon;
revoke update, delete on public.properties from anon;
revoke update, delete on public.agricultural_properties from anon;

notify pgrst, 'reload schema';
commit;

-- PRODUCTION ROLLBACK (run when authentication becomes mandatory):
-- drop policy if exists "Temporary guests read properties" on public.properties;
-- drop policy if exists "Temporary guests insert properties" on public.properties;
-- drop policy if exists "Temporary guests read agriculture" on public.agricultural_properties;
-- drop policy if exists "Temporary guests insert agriculture" on public.agricultural_properties;
-- revoke select, insert on public.properties from anon;
-- revoke select, insert on public.agricultural_properties from anon;
