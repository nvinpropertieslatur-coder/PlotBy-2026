-- Safe PostgREST cache refresh. Does not alter tables, rows, RLS, or grants.
notify pgrst, 'reload schema';

-- Verify the exact public columns after PostgREST reload.
select table_schema, table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'agricultural_properties'
  and column_name in ('contact_name', 'agriculture_details')
order by column_name;
