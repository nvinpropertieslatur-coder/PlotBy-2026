-- Allow authenticated owners to update their own Plot records.
-- This does not grant anonymous updates and does not change public read/insert access.
begin;

alter table public.properties enable row level security;

drop policy if exists "Plot owners update their properties" on public.properties;
create policy "Plot owners update their properties"
  on public.properties
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant update on public.properties to authenticated;
revoke update on public.properties from anon;

notify pgrst, 'reload schema';
commit;
