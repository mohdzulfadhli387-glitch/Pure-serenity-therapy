-- Caj perjalanan berkadar blok: 0..free_km percuma, selepas itu RM fee_per_km bagi setiap blok travel_block_km km (blok terakhir dikira penuh).
-- Contoh (free_km=5, travel_block_km=5, fee_per_km=1): 5.1 km = RM5, 10 km = RM5, 10.1 km = RM10, 25 km = RM20.
alter table public.business_settings add column if not exists travel_block_km numeric not null default 5
  check (travel_block_km > 0 and travel_block_km <= 100);

create or replace function m02_private.travel_fee(p_km numeric) returns numeric
language sql stable set search_path = '' as $$
  select case when coalesce(p_km, 0) <= s.free_km then 0
              else greatest(s.min_travel_fee,
                ceil((p_km - s.free_km) / s.travel_block_km) * s.travel_block_km * s.fee_per_km) end
  from public.business_settings s limit 1 $$;
revoke all on function m02_private.travel_fee(numeric) from public, anon, authenticated;

update public.business_settings
   set free_km = 5, travel_block_km = 5, fee_per_km = 1, min_travel_fee = 1, max_radius_km = 25
 where true;
