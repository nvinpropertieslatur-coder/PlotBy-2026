begin;

create or replace function public.plotby_validate_facing_road_widths()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  facing_entry text;
begin
  if new.facing is null then
    return new;
  end if;

  if jsonb_typeof(new.facing) <> 'array' then
    raise exception 'Facing road details must be a JSON array.'
      using errcode = '23514';
  end if;

  for facing_entry in
    select value from jsonb_array_elements_text(new.facing) as entries(value)
  loop
    if facing_entry is null
      or facing_entry !~ '^(East|West|North|South):[[:space:]]*[1-9][0-9]*$' then
      raise exception 'Please enter a positive whole-number road width in feet for every selected facing direction.'
        using errcode = '23514';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists properties_validate_facing_road_widths on public.properties;
create trigger properties_validate_facing_road_widths
before insert or update of facing on public.properties
for each row execute function public.plotby_validate_facing_road_widths();

commit;
