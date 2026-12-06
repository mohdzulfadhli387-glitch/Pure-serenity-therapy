-- 022: arahan Telegram untuk admin (/hari-ini, /esok, /belum-bayar, /status, /kesihatan).
-- Hanya service_role (Edge Function telegram-bot) boleh memanggil. Tiada nama, telefon atau alamat dalam hasil (PDPA).
create or replace function public.bot_list(p_scope text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d text := (now() at time zone 'Asia/Kuala_Lumpur')::date::text;
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('ref', ref, 'service', service, 'date', booking_date, 'time', booking_time,
             'status', booking_status, 'payment', payment_status, 'deposit', coalesce(deposit_amount, deposit),
             'hold_expires_at', case when booking_status = 'pending_payment' then hold_expires_at end)
           order by booking_date, booking_time)
      from (select * from public.bookings b
             where case p_scope
                     when 'today' then b.booking_date = d and b.booking_status in ('pending_payment', 'confirmed', 'completed')
                     when 'tomorrow' then b.booking_date = ((now() at time zone 'Asia/Kuala_Lumpur')::date + 1)::text and b.booking_status in ('pending_payment', 'confirmed')
                     when 'unpaid' then b.booking_status = 'pending_payment' and (b.hold_expires_at is null or b.hold_expires_at > now())
                     when 'refund' then b.booking_status in ('cancelled', 'expired') and b.deposit_disposition = 'refund_due'
                     else false end
             order by b.booking_date, b.booking_time limit 15) b), '[]'::jsonb);
end $$;

create or replace function public.bot_status(p_ref text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where ref = upper(coalesce(p_ref, ''));
  if b.id is null then return null; end if;
  return jsonb_build_object('ref', b.ref, 'service', b.service, 'date', b.booking_date, 'time', b.booking_time,
    'status', b.booking_status, 'payment', b.payment_status, 'disposition', b.deposit_disposition,
    'total', coalesce(b.total_amount, b.price), 'deposit', coalesce(b.deposit_amount, b.deposit),
    'hold_expires_at', case when b.booking_status = 'pending_payment' then b.hold_expires_at end);
end $$;

create or replace function public.bot_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'ok', ok, 'detail', detail, 'checked_at', checked_at) order by ok, key), '[]'::jsonb)
    from m02_private.health_state $$;

revoke all on function public.bot_list(text), public.bot_status(text), public.bot_health() from public, anon, authenticated;
grant execute on function public.bot_list(text), public.bot_status(text), public.bot_health() to service_role;
