-- 008: semak had kadar SEBELUM panggilan Mapbox
--
-- Masalah: travel-quote memanggil Mapbox (geocode + directions) dan hanya
-- selepas itu memanggil record_travel_quote(), yang barulah menyemak had
-- kadar. Setiap permintaan yang ditolak tetap menjelaskan dua panggilan
-- Mapbox, jadi sesiapa boleh menaikkan bil Mapbox tanpa had walaupun semua
-- permintaannya berakhir dengan 429.
--
-- Penyelesaian: claim_quote_slot() menyemak dan memakai bajet SEBELUM
-- rangkaian dipanggil. record_travel_quote() dikekalkan seperti sedia ada,
-- jadi tiada regresi jika fungsi Edge belum dideploy semula: had asal masih
-- berkuat kuasa, dan pagar baharu hanya menambah perlindungan.

begin;

create or replace function public.claim_quote_slot(p_ip_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  -- 30 percubaan sejam bagi setiap IP, 200 sejam keseluruhan.
  -- Angka ini lebih longgar daripada had sebenar dalam record_travel_quote
  -- (20/IP dan 400/jam) supaya ia hanya menangkap penyalahgunaan berulang.
  return m02_private.rate_hit('quote_pre_ip', coalesce(p_ip_hash, '?'), 30, interval '1 hour')
     and m02_private.rate_hit('quote_pre_all', 'all', 200, interval '1 hour');
end $$;

revoke all on function public.claim_quote_slot(text) from public;
grant execute on function public.claim_quote_slot(text) to anon, authenticated, service_role;

-- Fungsi trigger tidak perlu dipanggil terus oleh sesiapa.
revoke all on function public.guard_no_truncate() from anon, authenticated;

commit;

-- Semakan
select 'claim_quote_slot wujud' as semakan,
       (to_regprocedure('public.claim_quote_slot(text)') is not null)::text as nilai
union all
select 'service_role boleh panggil',
       has_function_privilege('service_role', 'public.claim_quote_slot(text)', 'execute')::text
union all
select 'anon boleh panggil',
       has_function_privilege('anon', 'public.claim_quote_slot(text)', 'execute')::text;
