-- Caj perjalanan: 0..5 km percuma, selepas itu RM10 bagi setiap blok 5 km (blok terakhir dikira penuh).
-- fee_per_km = 2 bermakna 2 x 5 km = RM10 setiap blok (formula m02_private.travel_fee).
update public.business_settings
   set free_km = 5, travel_block_km = 5, fee_per_km = 2, min_travel_fee = 10, max_radius_km = 25
 where true;
