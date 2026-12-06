-- 019: (1) semak status pelanggan, (2) senarai sekat nombor, (3) sandaran berjadual, (4) peringatan hold hampir luput.

-- ===== 1. Semak status (rujukan + telefon mesti sepadan; tiada nama/alamat dipulangkan) =====
create or replace function public.check_booking_status(p_ref text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  if coalesce(p_ref, '') !~ '^PST-[A-HJ-NP-Z2-9]{5}$' or char_length(coalesce(p_phone, '')) not between 6 and 30 then
    return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not (m02_private.rate_hit('status_ref', p_ref, 20, interval '1 hour') and m02_private.rate_hit('status_all', 'all', 300, interval '1 hour')) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into b from public.bookings where ref = p_ref and m02_private.phone_key(phone) = m02_private.phone_key(p_phone);
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'status', b.booking_status, 'payment', b.payment_status, 'disposition', b.deposit_disposition,
    'service', b.service, 'date', b.booking_date, 'time', b.booking_time, 'deposit', coalesce(b.deposit_amount, b.deposit),
    'total', coalesce(b.total_amount, b.price),
    'hold_expires_at', case when b.booking_status = 'pending_payment' then b.hold_expires_at end);
end $$;
revoke all on function public.check_booking_status(text, text) from public;
grant execute on function public.check_booking_status(text, text) to anon, authenticated;

-- ===== 2. Senarai sekat =====
create table if not exists public.blocked_phones (
  phone_key text primary key, phone text, reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(), created_by uuid);
alter table public.blocked_phones enable row level security;
alter table public.blocked_phones force row level security;
revoke all on public.blocked_phones from anon, authenticated;

create or replace function public.admin_block_phone(p_phone text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k text := m02_private.phone_key(p_phone);
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  if char_length(k) < 9 then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  insert into public.blocked_phones(phone_key, phone, reason, created_by) values (k, p_phone, left(coalesce(p_reason, ''), 300), auth.uid())
    on conflict (phone_key) do update set reason = excluded.reason;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.admin_unblock_phone(p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  delete from public.blocked_phones where phone_key = m02_private.phone_key(p_phone);
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.admin_list_blocked() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('phone', phone, 'reason', reason, 'created_at', created_at) order by created_at desc)
                   from public.blocked_phones), '[]'::jsonb);
end $$;
revoke all on function public.admin_block_phone(text, text), public.admin_unblock_phone(text), public.admin_list_blocked() from public, anon;
grant execute on function public.admin_block_phone(text, text), public.admin_unblock_phone(text), public.admin_list_blocked() to authenticated;

do $$
declare d text; a text := 'select * into sv from public.services where code = p->>''service_code'' and active;';
begin
  d := pg_get_functiondef('public.create_booking(jsonb)'::regprocedure);
  if position('public.blocked_phones' in d) = 0 then
    if position(a in d) = 0 then raise exception 'create_booking: titik sisip tidak ditemui'; end if;
    execute replace(d, a,
      'if exists (select 1 from public.blocked_phones where phone_key = m02_private.phone_key(v_phone)) then return jsonb_build_object(''ok'', false, ''code'', ''blocked''); end if;'
      || E'\n  ' || a);
  end if;
end $$;

-- ===== 3. Sandaran: baldi peribadi + kerja cron memanggil fungsi edge `backup-bookings` =====
insert into storage.buckets (id, name, public, file_size_limit)
values ('backups', 'backups', false, 52428800) on conflict (id) do update set public = false;

create or replace function m02_private.nightly_backup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/backup-bookings',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 30000);
exception when others then null;
end $$;
revoke all on function m02_private.nightly_backup() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'pst-nightly-backup';
select cron.schedule('pst-nightly-backup', '30 19 * * *', 'select m02_private.nightly_backup()');

-- ===== 4. Peringatan: pelanggan kata dah bayar tetapi belum disahkan dan hold hampir luput =====
alter table m02_private.payment_claims add column if not exists reminded_at timestamptz;

create or replace function public.claim_expiring_notification(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; c m02_private.payment_claims;
begin
  select * into b from public.bookings where id = p_id and booking_status = 'pending_payment' and hold_expires_at > now()
     and hold_expires_at <= now() + interval '15 minutes';
  if b.id is null then return null; end if;
  update m02_private.payment_claims set reminded_at = now() where booking_id = p_id and reminded_at is null returning * into c;
  if c.booking_id is null then return null; end if;
  return jsonb_build_object('ref', b.ref, 'service', b.service, 'date', b.booking_date, 'time', b.booking_time,
    'deposit', coalesce(b.deposit_amount, b.deposit), 'minutes', greatest(1, ceil(extract(epoch from (b.hold_expires_at - now())) / 60)::int));
end $$;
create or replace function public.release_expiring_notification(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update m02_private.payment_claims set reminded_at = null where booking_id = p_id $$;
revoke all on function public.claim_expiring_notification(bigint), public.release_expiring_notification(bigint) from public, anon, authenticated;
grant execute on function public.claim_expiring_notification(bigint), public.release_expiring_notification(bigint) to service_role;

create or replace function m02_private.remind_expiring() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select c.booking_id from m02_private.payment_claims c join public.bookings b on b.id = c.booking_id
            where c.reminded_at is null and b.booking_status = 'pending_payment'
              and b.hold_expires_at > now() and b.hold_expires_at <= now() + interval '12 minutes' loop
    begin
      perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
        headers := '{"Content-Type":"application/json"}'::jsonb,
        body := jsonb_build_object('booking_id', r.booking_id, 'kind', 'expiring'), timeout_milliseconds := 15000);
      n := n + 1;
    exception when others then null;
    end;
  end loop;
  return n;
end $$;
revoke all on function m02_private.remind_expiring() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'pst-expiring-reminder';
select cron.schedule('pst-expiring-reminder', '*/5 * * * *', 'select m02_private.remind_expiring()');
