-- PlotBy server-side listing pagination and lightweight marker queries.
-- Apply manually in Supabase SQL Editor after the existing table/RLS migrations.
-- SECURITY INVOKER is intentional: table RLS remains authoritative.

begin;

create or replace function public.plotby_properties_page(
  p_filters jsonb default '{}'::jsonb,
  p_page integer default 0,
  p_page_size integer default 10,
  p_sort text default 'recommended'
)
returns table(data jsonb, total_count bigint)
language sql stable security invoker set search_path = public
as $$
with filtered as (
  select p.*
  from public.properties p
  where lower(coalesce(p.verification_status, '')) in ('verified', 'approved')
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
), counted as (
  select filtered.*, count(*) over() as n from filtered
), page as (
  select * from counted
  order by
    case when p_sort = 'price-asc' then total_amount end asc nulls last,
    case when p_sort = 'price-desc' then total_amount end desc nulls last,
    case when p_sort = 'area-asc' then total_area end asc nulls last,
    case when p_sort = 'area-desc' then total_area end desc nulls last,
    created_at desc nulls last, id
  offset greatest(coalesce(p_page, 0), 0) * least(greatest(coalesce(p_page_size, 10), 1), 100)
  limit least(greatest(coalesce(p_page_size, 10), 1), 100)
)
select coalesce((select jsonb_agg(to_jsonb(page) - 'n') from page), '[]'::jsonb),
       (select count(*) from filtered);
$$;

create or replace function public.plotby_properties_markers(
  p_filters jsonb default '{}'::jsonb,
  p_sort text default 'recommended'
)
returns table(id uuid, latitude double precision, longitude double precision, property_type text, total_amount numeric, total_area numeric, city text)
language sql stable security invoker set search_path = public
as $$
select p.id, p.latitude, p.longitude, 'plot'::text as property_type, p.total_amount, p.total_area, p.city
from public.properties p
where p.latitude between -90 and 90 and p.longitude between -180 and 180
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

create or replace function public.plotby_agricultural_properties_page(
  p_filters jsonb default '{}'::jsonb,
  p_page integer default 0,
  p_page_size integer default 10,
  p_sort text default 'recommended'
)
returns table(data jsonb, total_count bigint)
language sql stable security invoker set search_path = public
as $$
with base as (
  select a.*,
    case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.total_area * 43560
         when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.total_area * 1089
         else a.total_area end as area_sqft,
    case
      when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent
      when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes')
        and a.total_area * a.rate_per_sqft > 0
        and a.total_amount >= 0
        and a.total_amount <= a.total_area * a.rate_per_sqft
        then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100
      else 0
    end as discount_value,
    case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.rate_per_unit
         when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.rate_per_unit * 40
         else a.rate_per_unit end as rate_per_acre
  from (select source.*, (to_jsonb(source)->>'rate_per_sqft')::numeric as rate_per_sqft,
               to_jsonb(source)->>'discount' as discount
        from public.agricultural_properties source) a
), filtered as (
  select b.*
  from base b
  where lower(coalesce(b.verification_status, '')) in ('verified', 'approved')
    and lower(coalesce(b.listing_status, '')) = 'active'
    and (nullif(trim(p_filters->>'query'), '') is null or concat_ws(' ', b.title, b.address, b.city, b.pincode) ilike '%' || trim(p_filters->>'query') || '%')
    and (nullif(trim(p_filters->>'city'), '') is null or lower(trim(coalesce(b.city, ''))) = lower(trim(p_filters->>'city')))
    and (nullif(trim(p_filters->>'state'), '') is null or b.agriculture_details->>'state' ilike '%' || trim(p_filters->>'state') || '%')
    and (nullif(trim(p_filters->>'town'), '') is null or b.agriculture_details->>'town' ilike '%' || trim(p_filters->>'town') || '%')
    and (nullif(p_filters->'area'->>'min', '') is null or b.area_sqft >= (p_filters->'area'->>'min')::numeric * 43560)
    and (nullif(p_filters->'area'->>'max', '') is null or b.area_sqft <= (p_filters->'area'->>'max')::numeric * 43560)
    and (nullif(p_filters->'guntha'->>'min', '') is null or b.area_sqft >= (p_filters->'guntha'->>'min')::numeric * 1089)
    and (nullif(p_filters->'guntha'->>'max', '') is null or b.area_sqft <= (p_filters->'guntha'->>'max')::numeric * 1089)
    and (nullif(p_filters->'perAcre'->>'min', '') is null or b.rate_per_acre >= (p_filters->'perAcre'->>'min')::numeric)
    and (nullif(p_filters->'perAcre'->>'max', '') is null or b.rate_per_acre <= (p_filters->'perAcre'->>'max')::numeric)
    and (nullif(p_filters->'total'->>'min', '') is null or b.total_amount >= (p_filters->'total'->>'min')::numeric)
    and (nullif(p_filters->'total'->>'max', '') is null or b.total_amount <= (p_filters->'total'->>'max')::numeric)
    and (nullif(trim(p_filters->>'facing'), '') is null or lower(coalesce(b.facing, '')) like '%' || lower(trim(p_filters->>'facing')) || '%')
    and (coalesce((p_filters->>'discountAvailable')::boolean, false) is false or b.discount_value > 0)
    and (jsonb_array_length(coalesce(p_filters->'options'->'landType', '[]'::jsonb)) = 0 or lower(nullif(b.land_type, '')) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'landType') value)) or exists (select 1 from jsonb_array_elements_text(coalesce(b.agriculture_details->'landType', '[]'::jsonb)) stored where lower(stored) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'landType') value))))
    and (jsonb_array_length(coalesce(p_filters->'options'->'roadAccess', '[]'::jsonb)) = 0 or lower(nullif(b.road_access, '')) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'roadAccess') value)) or exists (select 1 from jsonb_array_elements_text(coalesce(b.agriculture_details->'roadAccess', '[]'::jsonb)) stored where lower(stored) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'roadAccess') value))))
    and (jsonb_array_length(coalesce(p_filters->'options'->'waterSource', '[]'::jsonb)) = 0 or coalesce(nullif(b.water_sources, '[]'::jsonb), b.agriculture_details->'waterSource') @> (p_filters->'options'->'waterSource'))
    and ((nullif(p_filters->>'latitude', '') is null or nullif(p_filters->>'longitude', '') is null)
      and (nullif(p_filters->'nearby'->>'latitude', '') is null or nullif(p_filters->'nearby'->>'longitude', '') is null)
      or (b.latitude is not null and b.longitude is not null and b.latitude between -90 and 90 and b.longitude between -180 and 180
        and 12742 * asin(sqrt(least(1, sin(radians(b.latitude - case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then (p_filters->>'latitude')::double precision else (p_filters->'nearby'->>'latitude')::double precision end) / 2)^2 + cos(radians(case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then (p_filters->>'latitude')::double precision else (p_filters->'nearby'->>'latitude')::double precision end)) * cos(radians(b.latitude)) * sin(radians(b.longitude - case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then (p_filters->>'longitude')::double precision else (p_filters->'nearby'->>'longitude')::double precision end) / 2)^2))) <= case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then coalesce((p_filters->>'radiusKm')::double precision, 10) else coalesce((p_filters->'nearby'->>'radiusKm')::double precision, 10) end))
    and (jsonb_array_length(coalesce(p_filters->'discount', '[]'::jsonb)) = 0 or exists (
      select 1 where ('20plus' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and b.discount_value >= 20)
        or ('10to20' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and b.discount_value >= 10 and b.discount_value < 20)
        or ('under10' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and b.discount_value > 0 and b.discount_value < 10)
        or ('none' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and b.discount_value = 0)
    ))
), counted as (select filtered.*, count(*) over() as n from filtered), page as (
  select * from counted
  order by
    case when p_sort = 'price-asc' then total_amount end asc nulls last,
    case when p_sort = 'price-desc' then total_amount end desc nulls last,
    created_at desc nulls last, id
  offset greatest(coalesce(p_page, 0), 0) * least(greatest(coalesce(p_page_size, 10), 1), 100)
  limit least(greatest(coalesce(p_page_size, 10), 1), 100)
)
select coalesce((select jsonb_agg(to_jsonb(page) - 'n') from page), '[]'::jsonb),
       (select count(*) from filtered);
$$;

create or replace function public.plotby_agricultural_properties_markers(p_filters jsonb default '{}'::jsonb)
returns table(id uuid, latitude double precision, longitude double precision, property_type text, total_amount numeric, total_area numeric, area_unit text, city text)
language sql stable security invoker set search_path = public
as $$
select a.id, a.latitude, a.longitude, 'agriculture'::text as property_type, a.total_amount, a.total_area, a.area_unit, a.city
from (select source.*, (to_jsonb(source)->>'rate_per_sqft')::numeric as rate_per_sqft,
             to_jsonb(source)->>'discount' as discount
      from public.agricultural_properties source) a
where a.latitude between -90 and 90 and a.longitude between -180 and 180
  and lower(coalesce(a.verification_status, '')) in ('verified', 'approved')
  and lower(coalesce(a.listing_status, '')) = 'active'
  and (nullif(trim(p_filters->>'query'), '') is null or concat_ws(' ', a.title, a.address, a.city, a.pincode) ilike '%' || trim(p_filters->>'query') || '%')
  and (nullif(trim(p_filters->>'city'), '') is null or lower(trim(coalesce(a.city, ''))) = lower(trim(p_filters->>'city')))
  and (nullif(trim(p_filters->>'state'), '') is null or a.agriculture_details->>'state' ilike '%' || trim(p_filters->>'state') || '%')
  and (nullif(trim(p_filters->>'town'), '') is null or a.agriculture_details->>'town' ilike '%' || trim(p_filters->>'town') || '%')
  and (nullif(p_filters->'total'->>'min', '') is null or a.total_amount >= (p_filters->'total'->>'min')::numeric)
  and (nullif(p_filters->'total'->>'max', '') is null or a.total_amount <= (p_filters->'total'->>'max')::numeric)
  and (nullif(p_filters->'area'->>'min', '') is null or (case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.total_area * 43560 when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.total_area * 1089 else a.total_area end) >= (p_filters->'area'->>'min')::numeric * 43560)
  and (nullif(p_filters->'area'->>'max', '') is null or (case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.total_area * 43560 when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.total_area * 1089 else a.total_area end) <= (p_filters->'area'->>'max')::numeric * 43560)
  and (nullif(p_filters->'guntha'->>'min', '') is null or (case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.total_area * 43560 when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.total_area * 1089 else a.total_area end) >= (p_filters->'guntha'->>'min')::numeric * 1089)
  and (nullif(p_filters->'guntha'->>'max', '') is null or (case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.total_area * 43560 when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.total_area * 1089 else a.total_area end) <= (p_filters->'guntha'->>'max')::numeric * 1089)
  and (nullif(p_filters->'perAcre'->>'min', '') is null or (case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.rate_per_unit when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.rate_per_unit * 40 else a.rate_per_unit end) >= (p_filters->'perAcre'->>'min')::numeric)
  and (nullif(p_filters->'perAcre'->>'max', '') is null or (case when lower(coalesce(a.area_unit, 'acre')) = 'acre' then a.rate_per_unit when lower(coalesce(a.area_unit, 'acre')) in ('guntha', 'gunta') then a.rate_per_unit * 40 else a.rate_per_unit end) <= (p_filters->'perAcre'->>'max')::numeric)
  and (coalesce((p_filters->>'discountAvailable')::boolean, false) is false or (case when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes') and a.total_area * a.rate_per_sqft > 0 and a.total_amount >= 0 and a.total_amount <= a.total_area * a.rate_per_sqft then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100 else 0 end) > 0)
  and (jsonb_array_length(coalesce(p_filters->'options'->'landType', '[]'::jsonb)) = 0 or lower(nullif(a.land_type, '')) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'landType') value)) or exists (select 1 from jsonb_array_elements_text(coalesce(a.agriculture_details->'landType', '[]'::jsonb)) stored where lower(stored) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'landType') value))))
  and (jsonb_array_length(coalesce(p_filters->'options'->'roadAccess', '[]'::jsonb)) = 0 or lower(nullif(a.road_access, '')) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'roadAccess') value)) or exists (select 1 from jsonb_array_elements_text(coalesce(a.agriculture_details->'roadAccess', '[]'::jsonb)) stored where lower(stored) = any(array(select lower(value) from jsonb_array_elements_text(p_filters->'options'->'roadAccess') value))))
  and (jsonb_array_length(coalesce(p_filters->'options'->'waterSource', '[]'::jsonb)) = 0 or coalesce(nullif(a.water_sources, '[]'::jsonb), a.agriculture_details->'waterSource') @> (p_filters->'options'->'waterSource'))
  and (jsonb_array_length(coalesce(p_filters->'discount', '[]'::jsonb)) = 0 or exists (
    select 1 where ('20plus' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and (case when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes') and a.total_area * a.rate_per_sqft > 0 and a.total_amount >= 0 and a.total_amount <= a.total_area * a.rate_per_sqft then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100 else 0 end) >= 20)
      or ('10to20' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and (case when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes') and a.total_area * a.rate_per_sqft > 0 and a.total_amount >= 0 and a.total_amount <= a.total_area * a.rate_per_sqft then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100 else 0 end) >= 10 and (case when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes') and a.total_area * a.rate_per_sqft > 0 and a.total_amount >= 0 and a.total_amount <= a.total_area * a.rate_per_sqft then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100 else 0 end) < 20)
      or ('under10' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and (case when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes') and a.total_area * a.rate_per_sqft > 0 and a.total_amount >= 0 and a.total_amount <= a.total_area * a.rate_per_sqft then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100 else 0 end) > 0 and (case when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes') and a.total_area * a.rate_per_sqft > 0 and a.total_amount >= 0 and a.total_amount <= a.total_area * a.rate_per_sqft then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100 else 0 end) < 10)
      or ('none' = any(array(select jsonb_array_elements_text(p_filters->'discount'))) and (case when a.discount_percent is not null and a.discount_percent between 0 and 100 then a.discount_percent when lower(trim(coalesce(to_jsonb(a)->>'discount', ''))) in ('true', '1', 'yes') and a.total_area * a.rate_per_sqft > 0 and a.total_amount >= 0 and a.total_amount <= a.total_area * a.rate_per_sqft then round((1 - a.total_amount / (a.total_area * a.rate_per_sqft)) * 10000) / 100 else 0 end) = 0)
  ))
  and (nullif(trim(p_filters->>'facing'), '') is null or lower(coalesce(a.facing, '')) like '%' || lower(trim(p_filters->>'facing')) || '%')
  and ((nullif(p_filters->>'latitude', '') is null or nullif(p_filters->>'longitude', '') is null)
    and (nullif(p_filters->'nearby'->>'latitude', '') is null or nullif(p_filters->'nearby'->>'longitude', '') is null)
    or (a.latitude is not null and a.longitude is not null and a.latitude between -90 and 90 and a.longitude between -180 and 180
      and 12742 * asin(sqrt(least(1, sin(radians(a.latitude - case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then (p_filters->>'latitude')::double precision else (p_filters->'nearby'->>'latitude')::double precision end) / 2)^2 + cos(radians(case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then (p_filters->>'latitude')::double precision else (p_filters->'nearby'->>'latitude')::double precision end)) * cos(radians(a.latitude)) * sin(radians(a.longitude - case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then (p_filters->>'longitude')::double precision else (p_filters->'nearby'->>'longitude')::double precision end) / 2)^2))) <= case when nullif(p_filters->>'latitude', '') is not null and nullif(p_filters->>'longitude', '') is not null then coalesce((p_filters->>'radiusKm')::double precision, 10) else coalesce((p_filters->'nearby'->>'radiusKm')::double precision, 10) end))
order by a.created_at desc nulls last, a.id;
$$;

revoke all on function public.plotby_properties_page(jsonb, integer, integer, text) from public;
revoke all on function public.plotby_properties_markers(jsonb, text) from public;
revoke all on function public.plotby_agricultural_properties_page(jsonb, integer, integer, text) from public;
revoke all on function public.plotby_agricultural_properties_markers(jsonb) from public;
grant execute on function public.plotby_properties_page(jsonb, integer, integer, text) to anon, authenticated;
grant execute on function public.plotby_properties_markers(jsonb, text) to anon, authenticated;
grant execute on function public.plotby_agricultural_properties_page(jsonb, integer, integer, text) to anon, authenticated;
grant execute on function public.plotby_agricultural_properties_markers(jsonb) to anon, authenticated;

commit;
