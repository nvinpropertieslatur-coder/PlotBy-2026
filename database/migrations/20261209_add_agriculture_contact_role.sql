-- Add the optional contact role used by the Agriculture/Sheti form.
-- Safe to run repeatedly; does not alter public.properties or existing rows.
begin;

alter table public.agricultural_properties
  add column if not exists contact_role text;

notify pgrst, 'reload schema';
commit;

-- Verify the column is visible to PostgREST after execution:
-- select table_schema, table_name, column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name = 'agricultural_properties'
--   and column_name = 'contact_role';
