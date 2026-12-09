-- PlotBy Add/Edit Property schema synchronization.
-- Additive and idempotent: does not delete/recreate tables, rows, policies,
-- grants, relationships, or existing constraints.
begin;

-- Fields submitted by regular Plot/Flat/Apartment/Row House/House/Shop/Office.
alter table public.properties
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists length numeric,
  add column if not exists width numeric,
  add column if not exists total_area numeric,
  add column if not exists rate_per_sqft numeric,
  add column if not exists discount boolean,
  add column if not exists total_amount numeric,
  add column if not exists facing jsonb,
  add column if not exists social_media_link text,
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists pincode text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists agent_full_name text,
  add column if not exists agent_contact_number text,
  add column if not exists maha_rera_registered boolean,
  add column if not exists qr_code_number text,
  add column if not exists qr_code_image_url text,
  add column if not exists status text,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

-- Base Agriculture columns supplied by the live schema plus every additional
-- field submitted by the existing Sheti Add/Edit form.
alter table public.agricultural_properties
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists title text,
  add column if not exists length numeric,
  add column if not exists width numeric,
  add column if not exists total_area numeric,
  add column if not exists area_unit text,
  add column if not exists rate_per_unit numeric,
  add column if not exists discount_percent numeric,
  add column if not exists total_amount numeric,
  add column if not exists facing text,
  add column if not exists land_type text,
  add column if not exists road_access text,
  add column if not exists water_sources jsonb,
  add column if not exists agriculture_details jsonb,
  add column if not exists social_media_link text,
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists pincode text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists contact_number text,
  add column if not exists contact_name text,
  add column if not exists contact_role text,
  add column if not exists maha_rera_registered boolean,
  add column if not exists qr_code_number text,
  add column if not exists qr_code_image_url text,
  add column if not exists verification_status text;

-- These application values are arrays/objects. Preserve any existing array or
-- scalar JSON-compatible values while standardizing their PostgreSQL type.
alter table public.properties
  alter column facing type jsonb using to_jsonb(facing);
alter table public.agricultural_properties
  alter column water_sources type jsonb using to_jsonb(water_sources),
  alter column agriculture_details type jsonb using to_jsonb(agriculture_details);

-- Safe defaults for newly inserted rows. Existing data remains unchanged.
alter table public.properties
  alter column discount set default false,
  alter column facing set default '[]'::jsonb,
  alter column maha_rera_registered set default false,
  alter column status set default 'active',
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.agricultural_properties
  alter column area_unit set default 'acre',
  alter column discount_percent set default 0,
  alter column facing set default ''::text,
  alter column water_sources set default '[]'::jsonb,
  alter column agriculture_details set default '{}'::jsonb,
  alter column contact_role set default 'Owner',
  alter column maha_rera_registered set default false,
  alter column verification_status set default 'pending',
  alter column created_at set default now(),
  alter column updated_at set default now();

-- Maintain updated_at without changing application payloads.
create or replace function public.plotby_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists properties_set_updated_at on public.properties;
create trigger properties_set_updated_at before update on public.properties
  for each row execute function public.plotby_set_updated_at();
drop trigger if exists agricultural_properties_set_updated_at on public.agricultural_properties;
create trigger agricultural_properties_set_updated_at before update on public.agricultural_properties
  for each row execute function public.plotby_set_updated_at();

create index if not exists properties_user_id_idx on public.properties(user_id);
create index if not exists properties_city_idx on public.properties(lower(city));
create index if not exists properties_coordinates_idx on public.properties(latitude, longitude);
create index if not exists agricultural_properties_created_by_idx on public.agricultural_properties(created_by);
create index if not exists agricultural_properties_city_idx on public.agricultural_properties(lower(city));
create index if not exists agricultural_properties_coordinates_idx on public.agricultural_properties(latitude, longitude);

notify pgrst, 'reload schema';
commit;

-- Post-run verification (read-only). Execute after the migration to confirm
-- every Agriculture write column is visible to PostgREST's source schema:
-- select column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name = 'agricultural_properties'
--   and column_name in (
--     'created_at', 'updated_at', 'created_by', 'title', 'length', 'width',
--     'total_area', 'area_unit', 'rate_per_unit', 'discount_percent',
--     'total_amount', 'facing', 'land_type', 'road_access', 'water_sources',
--     'agriculture_details', 'social_media_link', 'address', 'city', 'pincode',
--     'latitude', 'longitude', 'contact_number', 'contact_name', 'contact_role',
--     'maha_rera_registered', 'qr_code_number', 'qr_code_image_url',
--     'verification_status'
--   )
-- order by ordinal_position;
--
-- The migration intentionally does not add property_type to either write table.
-- select table_name, column_name, data_type, udt_name
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name in ('properties', 'agricultural_properties')
-- order by table_name, ordinal_position;
