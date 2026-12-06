-- Fasa 1: selaraskan buffer laluan lama (guard_booking_insert) dengan business_settings.min_buffer_min = 45.
-- Hanya nilai `buffer` diubah (30 -> 45 minit). Selebihnya sama dengan versi live.
create or replace function public.guard_booking_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p text; m int; exp_price numeric; k numeric; exp_travel text; s timestamp;
  buffer constant interval := interval '45 minutes';
begin
  if current_setting('m02.rpc', true) = '1' then return new; end if;
  p := regexp_replace(coalesce(new.phone,''), '[^0-9+]', '', 'g');
  if p !~ '^(\+?60|0)1[0-9]{8,9}$' then raise exception 'nombor telefon tidak sah' using errcode = '22023'; end if;
  new.phone := p;
  if coalesce(new.name,'') || ' ' || coalesce(new.address,'') || ' ' || coalesce(new.notes,'') ~* '(https?://|www\.|<[a-z/])' then
    raise exception 'kandungan tidak dibenarkan' using errcode = '22023'; end if;
  if (select count(*) from public.bookings where phone = new.phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'terlalu banyak tempahan' using errcode = '54000'; end if;
  if (select count(*) from public.bookings where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'terlalu banyak tempahan' using errcode = '54000'; end if;
  if (select count(*) from public.bookings where phone = new.phone and status = 'Menunggu deposit'
          and created_at > now() - interval '3 hours' and start_at > (now() at time zone 'Asia/Kuala_Lumpur')) >= 2 then
    raise exception 'terlalu banyak tempahan belum dibayar' using errcode = '54000'; end if;
  m := substring(coalesce(new.service,'') from '\((\d+) min\)')::int;
  exp_price := case m when 60 then 70 when 90 then 120 when 120 then 150 end;
  if exp_price is null or new.price is distinct from exp_price or new.deposit is distinct from 30 then
    raise exception 'harga tidak sah' using errcode = '22023'; end if;
  k := coalesce(new.km, 0);
  exp_travel := case when k > 25 then 'Luar kawasan' when k <= 5 then '0' else greatest(1, ceil(k - 5))::int::text end;
  if new.travel is distinct from exp_travel then raise exception 'caj perjalanan tidak sah' using errcode = '22023'; end if;
  if coalesce(new.booking_date,'') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(new.booking_time,'') !~ '^\d{2}:\d{2}$' then
    raise exception 'tarikh atau masa tidak sah' using errcode = '22023'; end if;
  begin s := (new.booking_date || ' ' || new.booking_time)::timestamp;
  exception when others then raise exception 'tarikh atau masa tidak sah' using errcode = '22023'; end;
  if s < (now() at time zone 'Asia/Kuala_Lumpur') then raise exception 'masa telah berlalu' using errcode = '22023'; end if;
  new.start_at := s; new.end_at := s + make_interval(mins => m);
  perform pg_advisory_xact_lock(7770001);
  if exists (select 1 from public.bookings where status <> 'Dibatalkan' and start_at is not null
               and (status <> 'Menunggu deposit' or created_at > now() - interval '3 hours')
               and start_at < new.end_at + buffer and end_at + buffer > new.start_at) then
    raise exception 'slot sudah ditempah' using errcode = 'PS409'; end if;
  return new;
end $$;
revoke all on function public.guard_booking_insert() from public, anon, authenticated;
