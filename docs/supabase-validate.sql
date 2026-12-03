-- ===== Pengesahan harga + semakan slot bertindih (pemicu sebelum INSERT) =====
-- NOTA: harga pakej, deposit dan formula caj perjalanan di sini MESTI sama dengan config.js.
-- Jika anda ubah harga/kadar di config.js, ubah juga nilai dalam fungsi ini.
alter table public.bookings add column if not exists start_at timestamp;
alter table public.bookings add column if not exists end_at timestamp;

update public.bookings set
  start_at = (booking_date || ' ' || booking_time)::timestamp,
  end_at   = (booking_date || ' ' || booking_time)::timestamp
             + make_interval(mins => coalesce(substring(service from '\((\d+) min\)')::int, 60))
where start_at is null
  and booking_date ~ '^\d{4}-\d{2}-\d{2}$' and booking_time ~ '^\d{2}:\d{2}$';

create index if not exists bookings_slot_idx on public.bookings (start_at, end_at) where status <> 'Dibatalkan';

create or replace function public.guard_booking_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p text; m int; exp_price numeric; k numeric; exp_travel text; s timestamp;
  buffer constant interval := interval '30 minutes';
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

  -- harga mesti sepadan dengan pakej
  -- had tempahan belum bayar bagi satu nombor (elak memonopoli slot)
  if (select count(*) from public.bookings
        where phone = new.phone and status = 'Menunggu deposit'
          and created_at > now() - interval '3 hours'
          and start_at > (now() at time zone 'Asia/Kuala_Lumpur')) >= 2 then
    raise exception 'terlalu banyak tempahan belum dibayar' using errcode = '54000';
  end if;

  m := substring(coalesce(new.service,'') from '\((\d+) min\)')::int;
  exp_price := case m when 60 then 70 when 90 then 120 when 120 then 150 end;
  if exp_price is null or new.price is distinct from exp_price or new.deposit is distinct from 30 then
    raise exception 'harga tidak sah' using errcode = '22023';
  end if;

  -- caj perjalanan mesti sepadan dengan km (5 km percuma, RM1/km selepas itu, had 25 km)
  k := coalesce(new.km, 0);
  exp_travel := case when k > 25 then 'Luar kawasan'
                     when k <= 5 then '0'
                     else greatest(1, ceil(k - 5))::int::text end;
  if new.travel is distinct from exp_travel then
    raise exception 'caj perjalanan tidak sah' using errcode = '22023';
  end if;

  -- tarikh dan masa
  if coalesce(new.booking_date,'') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(new.booking_time,'') !~ '^\d{2}:\d{2}$' then
    raise exception 'tarikh atau masa tidak sah' using errcode = '22023';
  end if;
  begin
    s := (new.booking_date || ' ' || new.booking_time)::timestamp;
  exception when others then
    raise exception 'tarikh atau masa tidak sah' using errcode = '22023';
  end;
  if s < (now() at time zone 'Asia/Kuala_Lumpur') then
    raise exception 'masa telah berlalu' using errcode = '22023';
  end if;
  new.start_at := s;
  new.end_at := s + make_interval(mins => m);

  -- slot bertindih (termasuk rehat 30 minit antara tempahan)
  perform pg_advisory_xact_lock(7770001);
  if exists (select 1 from public.bookings
             where status <> 'Dibatalkan' and start_at is not null
               and (status <> 'Menunggu deposit' or created_at > now() - interval '3 hours')
               and start_at < new.end_at + buffer and end_at + buffer > new.start_at) then
    raise exception 'slot sudah ditempah' using errcode = 'PS409';
  end if;

  return new;
end $$;
revoke all on function public.guard_booking_insert() from public, anon, authenticated;

-- Tempahan 'Menunggu deposit' yang melebihi 3 jam tidak lagi menghalang slot (ruang dibuka semula untuk pelanggan lain).

-- ===== Kod rujukan tempahan (PST-XXXXX), dijana di borang, disahkan & unik di pangkalan data =====
alter table public.bookings add column if not exists ref text;
create unique index if not exists bookings_ref_uq on public.bookings (ref) where ref is not null;
create or replace function public.validate_booking_ref() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ref is null or new.ref !~ '^PST-[A-HJ-NP-Z2-9]{5}$' then
    raise exception 'rujukan tidak sah' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.validate_booking_ref() from public, anon, authenticated;
drop trigger if exists trg_validate_booking_ref on public.bookings;
create trigger trg_validate_booking_ref before insert on public.bookings
  for each row execute function public.validate_booking_ref();
