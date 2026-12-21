-- Return the fields required by the existing Plot Map carousel card.
-- This changes only the marker RPC response; it does not alter table schemas,
-- marker filtering, verification rules, or RLS policies.

drop function if exists public.plotby_properties_markers(jsonb, text);

create function public.plotby_properties_markers(
  p_filters jsonb default '{}'::jsonb,
  p_sort text default 'recommended'
)
returns table(
  id uuid,
  latitude double precision,
  longitude double precision,
  property_type text,
  total_amount numeric,
  total_area numeric,
  city text,
  address text,
  length numeric,
  width numeric,
  rate_per_sqft numeric,
  facing jsonb
)
language sql stable security invoker set search_path = public
as $$
select
  p.id,
  p.latitude,
  p.longitude,
  'plot'::text as property_type,
  p.total_amount,
  p.total_area,
  p.city,
  p.address,
  p.length,
  p.width,
  p.rate_per_sqft,
  p.facing
from public.properties p
where p.latitude between -90 and 90
  and p.longitude between -180 and 180
  and lower(coalesce(p.verification_status, '')) in ('verified', 'approved')
  and lower(coalesce(p.status, 'active')) not in ('sold', 'sold_out', 'unavailable', 'archived', 'deleted', 'inactive', 'draft')
  and (nullif(trim(p_filters->>'query'), '') is null or concat_ws(' ', p.city, p.address, p.pincode) ilike '%' || trim(p_filters->>'query') || '%')
  and (nullif(trim(p_filters->>'city'), '') is null or lower(trim(coalesce(p.city, ''))) = lower(trim(p_filters->>'city')))
  and (nullif(trim(p_filters->>'locality'), '') is null or concat_ws(' ', p.city, p.address) ilike '%' || trim(p_filters->>'locality') || '%')
  and (nullif(p_filters->>'minPrice', '') is null or p.total_amount >= (p_filters->>'minPrice')::numeric)
  and (nullif(p_filters->>'maxPrice', '') is null or p.total_amount <= (p_filters->>'maxPrice')::numeric)
  and (nullif(p_filters->>'minArea', '') is null or p.total_area >= (p_filters->>'minArea')::numeric)
  and (nullif(p_filters->>'maxArea', '') is null or p.total_area <= (p_filters->>'maxArea')::numeric)
  and (jsonb_array_length(coalesce(p_filters->'facing', '[]'::jsonb)) = 0 or exists (
    select 1 from jsonb_array_elements_text(coalesce(p.facing, '[]'::jsonb)) f
    where exists (select 1 from jsonb_array_elements_text(p_filters->'facing') wanted
      where lower(f) like lower(wanted) || '%')
  ))
  and (coalesce(p_filters->>'verification', 'all') = 'all'
    or (p_filters->>'verification' = 'verified' and lower(coalesce(p.verification_status, '')) in ('verified', 'approved'))
    or (p_filters->>'verification' = 'unverified' and lower(coalesce(p.verification_status, '')) not in ('verified', 'approved')))
  and (coalesce((p_filters->>'rera')::boolean, false) is false or p.maha_rera_registered is true)
  and (nullif(trim(p_filters->>'recentlyAdded'), '') is null or p.created_at >= now() - case p_filters->>'recentlyAdded' when '24h' then interval '24 hours' when '7d' then interval '7 days' when '15d' then interval '15 days' when '30d' then interval '30 days' else interval '0 seconds' end)
  and (nullif(trim(p_filters->>'propertyAddedBy'), '') is null or (p_filters->>'propertyAddedBy' = 'agent' and lower(trim(coalesce(p.contact_role, ''))) = 'agent') or (p_filters->>'propertyAddedBy' = 'builder' and lower(trim(coalesce(p.contact_role, ''))) in ('builder', 'developer')))
order by p.created_at desc nulls last, p.id;
$$;

revoke all on function public.plotby_properties_markers(jsonb, text) from public;
grant execute on function public.plotby_properties_markers(jsonb, text) to anon, authenticated;
