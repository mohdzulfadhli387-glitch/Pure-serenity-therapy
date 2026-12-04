-- 007: hapuskan padam keras (hard delete) pada tempahan dan log audit
-- Idempotent: selamat dijalankan berulang kali.
--
-- Latar belakang: 2026-12-03, 48 tempahan dicipta dan jadual menjadi kosong.
-- 10 baris dipadam melalui REST (`delete from bookings where id = $1` daripada
-- butang "Padam" di admin.html) dan bakinya hilang melalui TRUNCATE, yang
-- memintas trigger baris dan tidak dikira dalam statistik padam.
-- `booking_events` yang kononnya "tambah sahaja" juga boleh dikosongkan
-- kerana TRUNCATE tidak mencetuskan trigger UPDATE/DELETE.
--
-- Fail ini menutup tiga perkara:
--   1. TRUNCATE disekat pada public.bookings dan public.booking_events
--   2. Hak DELETE pada public.bookings ditarik balik daripada authenticated/anon
--   3. Polisi "admin padam tempahan" dibuang
--
-- Pembatalan tempahan selepas ini hanya melalui public.admin_cancel(), yang
-- mengekalkan baris asal dan merekod peristiwa dalam booking_events.

begin;

-- 1) Sekat TRUNCATE ----------------------------------------------------------
create or replace function public.guard_no_truncate() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'TRUNCATE tidak dibenarkan pada %. Jadual ini menyimpan rekod penting.', tg_table_name
    using errcode = 'PS403',
          hint = 'Gunakan DELETE bersyarat jika benar-benar perlu, dan simpan salinan dahulu.';
end $$;

revoke all on function public.guard_no_truncate() from public;

drop trigger if exists trg_no_truncate on public.bookings;
create trigger trg_no_truncate before truncate on public.bookings
  for each statement execute function public.guard_no_truncate();

drop trigger if exists trg_no_truncate on public.booking_events;
create trigger trg_no_truncate before truncate on public.booking_events
  for each statement execute function public.guard_no_truncate();

-- 2) Tarik balik hak padam keras pada tempahan ---------------------------------
revoke delete on public.bookings from authenticated;
revoke delete on public.bookings from anon;

-- 3) Buang polisi padam -------------------------------------------------------
drop policy if exists "admin padam tempahan" on public.bookings;

-- 4) Log audit: kekal tambah sahaja -------------------------------------------
revoke delete, truncate on public.booking_events from authenticated;
revoke delete, truncate on public.booking_events from anon;
revoke insert, update on public.booking_events from authenticated;
revoke insert, update on public.booking_events from anon;

commit;

-- Semakan --------------------------------------------------------------------
select 'polisi DELETE pada bookings' as semakan,
       coalesce(string_agg(policyname, ', '), 'tiada') as nilai
from pg_policies where schemaname = 'public' and tablename = 'bookings' and cmd = 'DELETE'
union all
select 'authenticated boleh DELETE bookings',
       has_table_privilege('authenticated', 'public.bookings', 'delete')::text
union all
select 'anon boleh DELETE bookings',
       has_table_privilege('anon', 'public.bookings', 'delete')::text
union all
select 'authenticated boleh TRUNCATE bookings',
       has_table_privilege('authenticated', 'public.bookings', 'truncate')::text
union all
select 'trigger truncate bookings',
       count(*)::text from pg_trigger
where tgrelid = 'public.bookings'::regclass and tgname = 'trg_no_truncate'
union all
select 'trigger truncate booking_events',
       count(*)::text from pg_trigger
where tgrelid = 'public.booking_events'::regclass and tgname = 'trg_no_truncate';
