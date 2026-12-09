-- Additive migration for every value collected by the existing Sheti form.
-- Run after creating public.agricultural_properties. Safe to run repeatedly.
begin;

alter table public.agricultural_properties
  add column if not exists length numeric check (length is null or length >= 0),
  add column if not exists width numeric check (width is null or width >= 0),
  add column if not exists discount_percent numeric not null default 0 check (discount_percent between 0 and 100),
  add column if not exists facing jsonb not null default '[]'::jsonb,
  add column if not exists contact_name text,
  add column if not exists contact_role text not null default 'Owner',
  add column if not exists land_type text,
  add column if not exists road_access text,
  add column if not exists water_sources jsonb not null default '[]'::jsonb,
  add column if not exists agriculture_details jsonb not null default '{}'::jsonb,
  add column if not exists social_media_link text,
  add column if not exists maha_rera_registered boolean not null default false,
  add column if not exists qr_code_number text,
  add column if not exists qr_code_image_url text;

create or replace function public.set_agricultural_properties_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists agricultural_properties_set_updated_at on public.agricultural_properties;
create trigger agricultural_properties_set_updated_at
  before update on public.agricultural_properties
  for each row execute function public.set_agricultural_properties_updated_at();

create index if not exists agricultural_properties_city_idx on public.agricultural_properties(lower(city));
create index if not exists agricultural_properties_created_by_idx on public.agricultural_properties(created_by);
create index if not exists agricultural_properties_coordinates_idx on public.agricultural_properties(latitude, longitude);

notify pgrst, 'reload schema';
commit;
