-- Optional Plot details collected by Add Property.
-- The registration-number field is not used by the app or submission payload.
-- Existing records remain unchanged because these columns are nullable.
alter table public.properties
  add column if not exists na_layout text,
  add column if not exists sanctioned_under text;

notify pgrst, 'reload schema';
