-- Add the numeric discount field used by the Agriculture/Sheti form.
-- Safe to run repeatedly; preserves existing rows and does not alter properties.
begin;

alter table public.agricultural_properties
  add column if not exists discount_percent numeric;

notify pgrst, 'reload schema';
commit;

-- Verify after execution:
-- select table_schema, table_name, column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name = 'agricultural_properties'
--   and column_name = 'discount_percent';
