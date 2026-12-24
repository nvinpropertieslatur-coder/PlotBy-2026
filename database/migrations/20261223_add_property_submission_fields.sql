-- Fields required by current Add Property payloads.
-- NA/layout fields belong only to regular properties. Both tables collect
-- contact_role, with the agricultural table retaining its own schema.
alter table public.properties
  add column if not exists contact_role text not null default 'Owner',
  add column if not exists na_layout text,
  add column if not exists sanctioned_under text;

alter table public.agricultural_properties
  add column if not exists contact_role text;

notify pgrst, 'reload schema';
