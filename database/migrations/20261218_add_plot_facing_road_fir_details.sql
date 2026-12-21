begin;

-- Additional regular plot details collected by the Add Plot form.
alter table public.properties
  add column if not exists facing_details text,
  add column if not exists road_details text,
  add column if not exists fir_extension text;

notify pgrst, 'reload schema';
commit;

-- Verify the form fields are available to PostgREST:
-- select column_name, data_type
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name = 'properties'
--   and column_name in ('facing_details', 'road_details', 'fir_extension')
-- order by column_name;
