-- PlotBy shared authenticated listings and separate Agriculture/Sheti storage.
-- Run this entire file once in the Supabase SQL Editor while connected to the
-- same project configured by EXPO_PUBLIC_SUPABASE_URL.
begin;

create extension if not exists pgcrypto;

-- Columns used by the current regular Add Property form. Existing compatible
-- columns are preserved; review any same-named columns with incompatible types.
alter table public.properties
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists property_type text default 'plot',
  add column if not exists length numeric,
  add column if not exists width numeric,
  add column if not exists total_area numeric,
  add column if not exists rate_per_sqft numeric,
  add column if not exists discount boolean not null default false,
  add column if not exists total_amount numeric,
  add column if not exists facing jsonb not null default '[]'::jsonb,
  add column if not exists social_media_link text,
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists pincode text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists agent_full_name text,
  add column if not exists agent_contact_number text,
  add column if not exists contact_role text not null default 'Owner',
  add column if not exists maha_rera_registered boolean not null default false,
  add column if not exists qr_code_number text,
  add column if not exists qr_code_image_url text,
  add column if not exists status text not null default 'active',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.properties alter column user_id set default auth.uid();
create index if not exists properties_user_id_idx on public.properties(user_id);
create index if not exists properties_city_idx on public.properties(lower(city));
create index if not exists properties_coordinates_idx on public.properties(latitude, longitude);

create table if not exists public.agricultural_properties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  property_type text not null default 'agriculturalLand' check (property_type = 'agriculturalLand'),
  title text,
  description text,
  length numeric check (length is null or length >= 0),
  width numeric check (width is null or width >= 0),
  total_area numeric not null check (total_area > 0),
  area_unit text not null default 'acre' check (area_unit in ('acre', 'guntha')),
  rate_per_unit numeric not null check (rate_per_unit >= 0),
  rate_per_sqft numeric not null default 0 check (rate_per_sqft >= 0),
  discount boolean not null default false,
  discount_percent numeric not null default 0 check (discount_percent between 0 and 100),
  total_amount numeric not null check (total_amount >= 0),
  facing jsonb not null default '[]'::jsonb,
  agriculture_details jsonb not null default '{}'::jsonb,
  land_details jsonb not null default '{}'::jsonb,
  social_media_link text,
  address text,
  city text not null,
  pincode text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  agent_full_name text not null,
  agent_contact_number text not null,
  contact_role text not null default 'Owner',
  maha_rera_registered boolean not null default false,
  qr_code_number text,
  qr_code_image_url text,
  status text not null default 'active'
);

create index if not exists agricultural_properties_user_id_idx on public.agricultural_properties(user_id);
create index if not exists agricultural_properties_city_idx on public.agricultural_properties(lower(city));
create index if not exists agricultural_properties_coordinates_idx on public.agricultural_properties(latitude, longitude);
create index if not exists agricultural_properties_created_at_idx on public.agricultural_properties(created_at desc);

create or replace function public.plotby_is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin' $$;
revoke all on function public.plotby_is_admin() from public;
grant execute on function public.plotby_is_admin() to authenticated;

alter table public.properties enable row level security;
alter table public.agricultural_properties enable row level security;

drop policy if exists "Authenticated members read shared properties" on public.properties;
drop policy if exists "Authenticated members insert properties" on public.properties;
drop policy if exists "Creators or admins update properties" on public.properties;
drop policy if exists "Creators or admins delete properties" on public.properties;
create policy "Authenticated members read shared properties" on public.properties for select to authenticated using (true);
create policy "Authenticated members insert properties" on public.properties for insert to authenticated with check (user_id = auth.uid());
create policy "Creators or admins update properties" on public.properties for update to authenticated
  using (user_id = auth.uid() or public.plotby_is_admin())
  with check (user_id = auth.uid() or public.plotby_is_admin());
create policy "Creators or admins delete properties" on public.properties for delete to authenticated
  using (user_id = auth.uid() or public.plotby_is_admin());

drop policy if exists "Authenticated members read shared agriculture" on public.agricultural_properties;
drop policy if exists "Authenticated members insert agriculture" on public.agricultural_properties;
drop policy if exists "Creators or admins update agriculture" on public.agricultural_properties;
drop policy if exists "Creators or admins delete agriculture" on public.agricultural_properties;
create policy "Authenticated members read shared agriculture" on public.agricultural_properties for select to authenticated using (true);
create policy "Authenticated members insert agriculture" on public.agricultural_properties for insert to authenticated with check (user_id = auth.uid());
create policy "Creators or admins update agriculture" on public.agricultural_properties for update to authenticated
  using (user_id = auth.uid() or public.plotby_is_admin())
  with check (user_id = auth.uid() or public.plotby_is_admin());
create policy "Creators or admins delete agriculture" on public.agricultural_properties for delete to authenticated
  using (user_id = auth.uid() or public.plotby_is_admin());

revoke all on public.properties from anon;
revoke all on public.agricultural_properties from anon;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.agricultural_properties to authenticated;

-- Realtime is an enhancement only; normal focus/restart refresh still queries both tables.
do $$ begin
  alter publication supabase_realtime add table public.properties;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.agricultural_properties;
exception when duplicate_object then null; end $$;

commit;
