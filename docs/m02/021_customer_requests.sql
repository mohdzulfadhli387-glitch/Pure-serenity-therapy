-- 021: pelanggan boleh mohon batal / tanya refund daripada semak.html -> mesej Telegram kepada admin.
-- Ia hanya PERMOHONAN. Tiada tempahan dibatalkan automatik; admin batal melalui admin_cancel (polisi 24 jam dikuatkuasakan di sana).
-- Pengesahan ringan: rujukan + telefon mesti sepadan. Had kadar. Satu mesej bagi setiap tempahan bagi setiap jenis.
create table if not exists m02_private.customer_requests (
  booking_id bigint not null references public.bookings(id),
  kind text not null check (kind in ('cancel', 'refund')),
  requested_at timestamptz not null default now(),
  notified_at timestamptz,
  primary key (booking_id, kind)
);
alter table m02_private.customer_requests enable row level security;
revoke all on m02_private.customer_requests from anon, authenticated;

create or replace function public.request_booking_action(p_ref text, p_phone text, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; n int;
begin
  if p_kind not in ('cancel', 'refund') or coalesce(p_ref, '') !~ '^PST-[A-HJ-NP-Z2-9]{5}$' or char_length(coalesce(p_phone, '')) not between 6 and 30 then
    return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not (m02_private.rate_hit('req_ref', p_ref, 6, interval '1 hour') and m02_private.rate_hit('req_all', 'all', 100, interval '1 hour')) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into b from public.bookings where ref = p_ref and m02_private.phone_key(phone) = m02_private.phone_key(p_phone);
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if p_kind = 'cancel' and not (b.booking_status in ('pending_payment', 'confirmed') and (b.start_ts is null or b.start_ts > now())) then
    return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  if p_kind = 'refund' and not (b.booking_status = 'cancelled' and (b.deposit_disposition = 'refund_due' or b.payment_status = 'refund_pending')) then
    return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  insert into m02_private.customer_requests(booking_id, kind) values (b.id, p_kind) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    begin
      perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
        headers := '{"Content-Type":"application/json"}'::jsonb,
        body := jsonb_build_object('booking_id', b.id, 'kind', p_kind || '_req'), timeout_milliseconds := 15000);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.request_booking_action(text, text, text) from public;
grant execute on function public.request_booking_action(text, text, text) to anon, authenticated;

create or replace function public.claim_request_notification(p_id bigint, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; c m02_private.customer_requests;
begin
  update m02_private.customer_requests set notified_at = now()
   where booking_id = p_id and kind = p_kind and notified_at is null and requested_at > now() - interval '15 minutes' returning * into c;
  if c.booking_id is null then return null; end if;
  select * into b from public.bookings where id = p_id;
  return jsonb_build_object('ref', b.ref, 'service', b.service, 'date', b.booking_date, 'time', b.booking_time,
    'deposit', coalesce(b.deposit_amount, b.deposit), 'status', b.booking_status, 'payment', b.payment_status,
    'hours_to_start', case when b.start_ts is null then null else round(extract(epoch from (b.start_ts - now())) / 3600, 1) end);
end $$;
create or replace function public.release_request_notification(p_id bigint, p_kind text) returns void
language sql security definer set search_path = '' as $$
  update m02_private.customer_requests set notified_at = null where booking_id = p_id and kind = p_kind $$;
revoke all on function public.claim_request_notification(bigint, text), public.release_request_notification(bigint, text) from public, anon, authenticated;
grant execute on function public.claim_request_notification(bigint, text), public.release_request_notification(bigint, text) to service_role;
