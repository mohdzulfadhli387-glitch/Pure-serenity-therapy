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

-- ===== Kebenaran diketatkan (selepas admin ditambah) =====
-- anon hanya INSERT; authenticated hanya SELECT/UPDATE/DELETE (dikawal RLS is_admin()).
revoke all on public.bookings from anon, authenticated;
grant insert on public.bookings to anon;
grant select, update, delete on public.bookings to authenticated;
revoke all on public.tempahan_ringkas from anon, authenticated;
revoke all on public.admin_users from anon, authenticated;
alter table public.bookings force row level security;

-- ===== Perlindungan spam (pemicu sebelum INSERT) =====
create or replace function public.guard_booking_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p text;
begin
  p := regexp_replace(coalesce(new.phone,''), '[^0-9+]', '', 'g');
  if p !~ '^(\+?60|0)1[0-9]{8,9}$' then
    raise exception 'nombor telefon tidak sah' using errcode = '22023';
  end if;
  new.phone := p;

  if coalesce(new.name,'') || ' ' || coalesce(new.address,'') || ' ' || coalesce(new.notes,'')
       ~* '(https?://|www\.|<[a-z/])' then
    raise exception 'kandungan tidak dibenarkan' using errcode = '22023';
  end if;

  if (select count(*) from public.bookings
        where phone = new.phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'terlalu banyak tempahan' using errcode = '54000';
  end if;

  if (select count(*) from public.bookings where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'terlalu banyak tempahan' using errcode = '54000';
  end if;

  return new;
end $$;

revoke all on function public.guard_booking_insert() from public, anon, authenticated;

drop trigger if exists trg_guard_booking_insert on public.bookings;
create trigger trg_guard_booking_insert before insert on public.bookings
  for each row execute function public.guard_booking_insert();

create index if not exists bookings_phone_created_idx on public.bookings (phone, created_at desc);
create index if not exists bookings_created_idx on public.bookings (created_at desc);
