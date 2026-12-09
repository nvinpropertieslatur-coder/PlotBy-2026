-- Temporary PlotBy guest-testing RLS configuration.
-- Run after the table/schema migrations. RLS remains enabled.
-- Anonymous users may read listings and insert ownerless test rows.
-- Anonymous UPDATE/DELETE remain blocked because ownerless rows have no safe
-- ownership predicate. Authenticated users can manage their own rows.
begin;

alter table public.properties enable row level security;
alter table public.agricultural_properties enable row level security;

-- Guest inserts must be able to leave ownership unset during testing.
alter table public.properties alter column user_id drop not null;
alter table public.properties alter column user_id drop default;
alter table public.agricultural_properties alter column created_by drop not null;
alter table public.agricultural_properties alter column created_by drop default;

-- Keep the authenticated Plot policies, but ensure the standard names are
-- present and ownership remains enforced.
drop policy if exists "Temporary guests read properties" on public.properties;
drop policy if exists "Temporary guests insert properties" on public.properties;
create policy "Temporary guests read properties"
  on public.properties for select to anon using (true);
create policy "Temporary guests insert properties"
  on public.properties for insert to anon with check (user_id is null);
grant select, insert on public.properties to anon;
revoke update, delete on public.properties from anon;

-- Agriculture ownership is created_by in the existing app/service.
drop policy if exists "Temporary guests read agriculture" on public.agricultural_properties;
drop policy if exists "Temporary guests insert agriculture" on public.agricultural_properties;
create policy "Temporary guests read agriculture"
  on public.agricultural_properties for select to anon using (true);
create policy "Temporary guests insert agriculture"
  on public.agricultural_properties for insert to anon
  with check (created_by is null);
grant select, insert on public.agricultural_properties to anon;
revoke update, delete on public.agricultural_properties from anon;

drop policy if exists "Authenticated members read shared agriculture" on public.agricultural_properties;
drop policy if exists "Authenticated members insert agriculture" on public.agricultural_properties;
drop policy if exists "Creators update agriculture" on public.agricultural_properties;
drop policy if exists "Creators delete agriculture" on public.agricultural_properties;
drop policy if exists "Creators or admins update agriculture" on public.agricultural_properties;
drop policy if exists "Creators or admins delete agriculture" on public.agricultural_properties;
create policy "Authenticated members read shared agriculture"
  on public.agricultural_properties for select to authenticated using (true);
create policy "Authenticated members insert agriculture"
  on public.agricultural_properties for insert to authenticated
  with check (created_by = auth.uid());
create policy "Creators update agriculture"
  on public.agricultural_properties for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());
create policy "Creators delete agriculture"
  on public.agricultural_properties for delete to authenticated
  using (created_by = auth.uid());
grant select, insert, update, delete on public.agricultural_properties to authenticated;

notify pgrst, 'reload schema';
commit;

-- Verification queries to run after applying:
-- select schemaname, tablename, policyname, roles, cmd, qual, with_check
-- from pg_policies
-- where schemaname = 'public'
--   and tablename in ('properties', 'agricultural_properties')
-- order by tablename, policyname;
-- select grantee, table_name, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public'
--   and table_name in ('properties', 'agricultural_properties')
--   and grantee in ('anon', 'authenticated')
-- order by table_name, grantee, privilege_type;
