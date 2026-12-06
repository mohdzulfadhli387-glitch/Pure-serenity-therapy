-- 018: butang "Saya dah bayar" -> mesej Telegram kepada admin. Hanya TUNTUTAN pelanggan; admin masih mengesahkan deposit.
-- Pengesahan ringan: rujukan + nombor telefon mesti sepadan. Had kadar. Satu mesej bagi setiap tempahan.
create table if not exists m02_private.payment_claims (
  booking_id bigint primary key references public.bookings(id),
  claimed_at timestamptz not null default now(),
  notified_at timestamptz
);
alter table m02_private.payment_claims enable row level security;
revoke all on m02_private.payment_claims from anon, authenticated;

create or replace function m02_private.phone_key(t text) returns text
language sql immutable set search_path = '' as $$
  select case when d like '60%' then '0' || substr(d, 3) else d end
  from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') as d) x $$;
revoke all on function m02_private.phone_key(text) from public, anon, authenticated;

create or replace function public.report_paid(p_ref text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; n int;
begin
  if coalesce(p_ref, '') !~ '^PST-[A-HJ-NP-Z2-9]{5}$' or char_length(coalesce(p_phone, '')) not between 6 and 30 then
    return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not (m02_private.rate_hit('paid_ref', p_ref, 6, interval '1 hour') and m02_private.rate_hit('paid_all', 'all', 100, interval '1 hour')) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into b from public.bookings where ref = p_ref and booking_status in ('pending_payment', 'expired')
     and m02_private.phone_key(phone) = m02_private.phone_key(p_phone);
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  insert into m02_private.payment_claims(booking_id) values (b.id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    begin
      perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
        headers := '{"Content-Type":"application/json"}'::jsonb,
        body := jsonb_build_object('booking_id', b.id, 'kind', 'paid'), timeout_milliseconds := 15000);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.report_paid(text, text) from public;
grant execute on function public.report_paid(text, text) to anon, authenticated;

create or replace function public.claim_paid_notification(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; c m02_private.payment_claims;
begin
  update m02_private.payment_claims set notified_at = now()
   where booking_id = p_id and notified_at is null and claimed_at > now() - interval '15 minutes' returning * into c;
  if c.booking_id is null then return null; end if;
  select * into b from public.bookings where id = p_id;
  return jsonb_build_object('ref', b.ref, 'service', b.service, 'date', b.booking_date, 'time', b.booking_time,
    'deposit', coalesce(b.deposit_amount, b.deposit), 'status', b.booking_status, 'hold_expires_at', b.hold_expires_at);
end $$;
create or replace function public.release_paid_notification(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update m02_private.payment_claims set notified_at = null where booking_id = p_id $$;
revoke all on function public.claim_paid_notification(bigint), public.release_paid_notification(bigint) from public, anon, authenticated;
grant execute on function public.claim_paid_notification(bigint), public.release_paid_notification(bigint) to service_role;
