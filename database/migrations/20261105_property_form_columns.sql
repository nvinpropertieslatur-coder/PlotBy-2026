-- Adds every column submitted by the current regular PlotBy property form.
-- Safe to run repeatedly. Existing columns and data are preserved.
begin;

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

alter table public.properties alter column user_id drop not null;
alter table public.properties alter column user_id set default auth.uid();

create index if not exists properties_user_id_idx on public.properties(user_id);
create index if not exists properties_city_idx on public.properties(lower(city));
create index if not exists properties_coordinates_idx on public.properties(latitude, longitude);

-- Ask PostgREST to refresh immediately; it also refreshes automatically shortly after DDL.
notify pgrst, 'reload schema';

commit;
