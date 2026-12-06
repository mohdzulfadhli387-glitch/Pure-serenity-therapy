-- Dieksport daripada migrasi live `m02_011_free_km` (20261204153546).
alter table public.business_settings add column if not exists free_km numeric not null default 5
  check (free_km >= 0 and free_km <= 100);

create or replace function m02_private.travel_fee(p_km numeric) returns numeric
language sql stable set search_path = '' as $$
  select case when coalesce(p_km, 0) <= s.free_km then 0
              else greatest(s.min_travel_fee, ceil((p_km - s.free_km) * s.fee_per_km)) end
  from public.business_settings s limit 1 $$;
revoke all on function m02_private.travel_fee(numeric) from public, anon, authenticated;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.record_travel_quote(text,numeric,numeric,numeric,numeric,text,text)'::regprocedure);
  if position('greatest(s.min_travel_fee, ceil(p_road_km * s.fee_per_km))' in d) > 0 then
    execute replace(d, 'greatest(s.min_travel_fee, ceil(p_road_km * s.fee_per_km))', 'm02_private.travel_fee(p_road_km)');
  end if;
  d := pg_get_functiondef('public.create_booking(jsonb)'::regprocedure);
  if position('greatest(s.min_travel_fee, ceil(q.road_km * s.fee_per_km))' in d) > 0 then
    execute replace(d, 'greatest(s.min_travel_fee, ceil(q.road_km * s.fee_per_km))', 'm02_private.travel_fee(q.road_km)');
  end if;
  d := pg_get_functiondef('public.get_catalog()'::regprocedure);
  if position('''free_km''' in d) = 0 then
    execute replace(d, '''fee_per_km'', s.fee_per_km,', '''fee_per_km'', s.fee_per_km, ''free_km'', s.free_km,');
  end if;
end $$;

update public.business_settings set free_km = 5, fee_per_km = 1, min_travel_fee = 1, max_radius_km = 25 where true;
