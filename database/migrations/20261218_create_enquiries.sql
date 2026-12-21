begin;
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  property_type text not null default 'plot',
  preferred_location text not null,
  preferred_city text,
  locality text,
  pincode text,
  min_area numeric,
  max_area numeric,
  area_unit text,
  min_budget numeric,
  max_budget numeric,
  facing text,
  road_access text,
  purpose text,
  additional_requirements text,
  contact_name text not null,
  mobile text not null,
  email text,
  status text not null default 'pending' check (status in ('pending','contacted','completed','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.enquiries enable row level security;
drop policy if exists enquiries_select_own on public.enquiries;
drop policy if exists enquiries_insert_own on public.enquiries;
drop policy if exists enquiries_update_own on public.enquiries;
drop policy if exists enquiries_delete_own on public.enquiries;
create policy enquiries_select_own on public.enquiries for select to authenticated using (created_by = auth.uid());
create policy enquiries_insert_own on public.enquiries for insert to authenticated with check (created_by = auth.uid());
create policy enquiries_update_own on public.enquiries for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy enquiries_delete_own on public.enquiries for delete to authenticated using (created_by = auth.uid());
create index if not exists enquiries_created_by_created_at_idx on public.enquiries(created_by, created_at desc);
commit;
