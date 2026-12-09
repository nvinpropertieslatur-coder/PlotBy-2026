-- Agriculture facing is stored as text (for example: 'East: Main road, North').
-- Safe for a database where the column is currently absent.
begin;

alter table public.agricultural_properties
  add column if not exists facing text;

notify pgrst, 'reload schema';
commit;

-- Verify:
-- select column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name = 'agricultural_properties'
--   and column_name = 'facing';
