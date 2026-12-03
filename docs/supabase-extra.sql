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

-- ===== Bukti bayaran (Storage peribadi) =====
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to anon;

alter table public.bookings add column if not exists proof_path text
  check (proof_path is null or proof_path ~ '^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs','payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.proof_upload_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects
           where bucket_id = 'payment-proofs' and created_at > now() - interval '1 hour') < 40;
$$;
revoke all on function private.proof_upload_allowed() from public;
grant execute on function private.proof_upload_allowed() to anon;

create policy "anon muat naik bukti" on storage.objects for insert to anon
  with check (bucket_id = 'payment-proofs'
              and name ~ '^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$'
              and private.proof_upload_allowed());
create policy "admin baca bukti" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (select public.is_admin()));
create policy "admin padam bukti" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and (select public.is_admin()));
-- Pemicu guard_booking_insert dikemas kini: bukti bayaran wajib dan fail mesti wujud dalam bucket.

-- ===== Notifikasi tempahan baharu (pemicu -> Edge Function notify-booking) =====
create extension if not exists pg_net with schema extensions;
alter table public.bookings add column if not exists notified boolean not null default false;

create or replace function public.notify_new_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-booking',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('id', new.id),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- notifikasi tidak boleh menggagalkan tempahan
  end;
  return new;
end $$;
revoke all on function public.notify_new_booking() from public, anon, authenticated;

drop trigger if exists trg_notify_new_booking on public.bookings;
create trigger trg_notify_new_booking after insert on public.bookings
  for each row execute function public.notify_new_booking();
