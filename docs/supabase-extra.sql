-- Status tempahan yang dibenarkan
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('Menunggu deposit','Deposit diterima','Selesai','Dibatalkan'));

-- Paparan mudah dibaca untuk pemilik (baru dahulu). security_invoker supaya RLS terpakai
-- dan orang ramai (anon) TIDAK boleh membacanya.
create or replace view public.tempahan_ringkas with (security_invoker = true) as
select id,
       to_char(created_at at time zone 'Asia/Kuala_Lumpur','DD/MM/YYYY HH24:MI') as masuk,
       status,
       name as nama, phone as telefon,
       booking_date as tarikh, booking_time as masa,
       service as pakej, price as harga, travel as caj_perjalanan, deposit,
       address as alamat, km, conditions as kesihatan, notes as catatan
from public.bookings
order by created_at desc;

revoke all on public.tempahan_ringkas from anon, authenticated;
