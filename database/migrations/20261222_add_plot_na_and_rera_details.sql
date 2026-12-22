-- Optional Plot-only details collected on the first Add Property page.
-- Existing records remain unchanged because all columns are nullable.
alter table public.properties
  add column if not exists na_layout text,
  add column if not exists sanctioned_under text,
  add column if not exists maha_rera_registration_number text;
