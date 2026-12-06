-- Penutupan loophole 1 dan 2 (lihat docs/AUDIT-GAP.md).
-- 1) Laluan tempahan lama (INSERT terus oleh anon) hanya dibenarkan bila enjin MATI.
-- 2) Hold 180 -> 60 minit; had 2 tempahan belum bayar bagi satu telefon dan 8 secara global dalam create_booking.
-- Andaian: 60 minit dan had global 8 ialah cadangan saya; ubah nilai di bawah jika perlu.

create or replace function public.legacy_insert_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select not coalesce((select engine_enabled from public.business_settings limit 1), false) $$;
revoke all on function public.legacy_insert_allowed() from public;
grant execute on function public.legacy_insert_allowed() to anon;

drop policy if exists "anon boleh tambah tempahan" on public.bookings;
create policy "anon boleh tambah tempahan" on public.bookings for insert to anon
  with check (status = 'Menunggu deposit' and engine_version is null and (select public.legacy_insert_allowed()));

do $$
declare d text; a text := 'select * into sv from public.services where code = p->>''service_code'' and active;';
begin
  d := pg_get_functiondef('public.create_booking(jsonb)'::regprocedure);
  if position('too_many_unpaid' in d) = 0 then
    if position(a in d) = 0 then raise exception 'create_booking: titik sisip tidak ditemui'; end if;
    execute replace(d, a,
      'if (select count(*) from public.bookings where booking_status = ''pending_payment'' and hold_expires_at > now() and phone = v_phone) >= 2 then return jsonb_build_object(''ok'', false, ''code'', ''too_many_unpaid''); end if;'
      || E'\n  ' ||
      'if (select count(*) from public.bookings where booking_status = ''pending_payment'' and hold_expires_at > now()) >= 8 then return jsonb_build_object(''ok'', false, ''code'', ''busy''); end if;'
      || E'\n  ' || a);
  end if;
end $$;

update public.business_settings set hold_minutes = 60;

insert into public.policy_versions(version, body) values ('v2',
 'Deposit RM30 diperlukan untuk mengesahkan tempahan dan akan ditolak daripada jumlah bayaran jika sesi diteruskan. Batal 24 jam atau lebih sebelum waktu mula: deposit dipulangkan. Batal kurang 24 jam atau tidak hadir: deposit tidak dikembalikan. Tempahan yang belum dibayar akan dilepaskan selepas 60 minit.')
 on conflict do nothing;
