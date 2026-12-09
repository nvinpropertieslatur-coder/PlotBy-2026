-- Agriculture land type used by the Sheti form.
-- Safe to run repeatedly; preserves existing rows and does not alter properties.
begin;

alter table public.agricultural_properties
  add column if not exists land_type text;

notify pgrst, 'reload schema';
commit;

-- Verify:
-- select column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name = 'agricultural_properties'
--   and column_name = 'land_type';
