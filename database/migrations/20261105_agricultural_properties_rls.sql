-- RLS for the existing public.agricultural_properties table whose ownership
-- column is created_by. Authentication must be implemented before submission.
begin;

alter table public.agricultural_properties enable row level security;

-- Remove the earlier temporary anonymous-development policies, if present.
drop policy if exists "Temporary anonymous read agriculture" on public.agricultural_properties;
drop policy if exists "Temporary anonymous insert agriculture" on public.agricultural_properties;
revoke insert, update, delete on public.agricultural_properties from anon;

drop policy if exists "Authenticated members read shared agriculture" on public.agricultural_properties;
drop policy if exists "Authenticated members insert agriculture" on public.agricultural_properties;
drop policy if exists "Creators update agriculture" on public.agricultural_properties;
drop policy if exists "Creators delete agriculture" on public.agricultural_properties;

create policy "Authenticated members read shared agriculture"
  on public.agricultural_properties
  for select to authenticated
  using (true);

create policy "Authenticated members insert agriculture"
  on public.agricultural_properties
  for insert to authenticated
  with check (created_by = auth.uid());

create policy "Creators update agriculture"
  on public.agricultural_properties
  for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "Creators delete agriculture"
  on public.agricultural_properties
  for delete to authenticated
  using (created_by = auth.uid());

grant select, insert, update, delete on public.agricultural_properties to authenticated;

notify pgrst, 'reload schema';
commit;
