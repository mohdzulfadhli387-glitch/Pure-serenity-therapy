-- 030_keamanan.sql: pembaikan laporan imbasan 22 Dis 2026.
-- 1) Token tempahan (akses_token) untuk tindakan pelanggan: muat naik resit, maklum bayar, permohonan batal/refund.
-- 2) Pengesahan saiz/jenis resit di pelayan (bucket + metadata objek).
-- 3) run_digest menghantar x-cron-secret (telegram-bot ?digest=1 kini wajib rahsia).

alter table public.bookings add column if not exists access_token text;
update public.bookings set access_token = lower(encode(extensions.gen_random_bytes(16), 'hex')) where access_token is null;
alter table public.bookings alter column access_token set default lower(encode(extensions.gen_random_bytes(16), 'hex'));
alter table public.bookings alter column access_token set not null;
create unique index if not exists bookings_access_token_key on public.bookings(access_token);

-- Had saiz/jenis di pelayan Supabase Storage (dikuatkuasakan oleh Storage API, bukan JavaScript pelayar).
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf']
 where id = 'payment-proofs';

CREATE OR REPLACE FUNCTION public.create_booking(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.business_settings := m02_private.cfg();
  v_name text := btrim(coalesce(p->>'name','')); v_addr text := btrim(coalesce(p->>'address','')); v_phone text;
  v_cond text := left(coalesce(p->>'conditions',''), 300); v_notes text := left(coalesce(p->>'notes',''), 500);
  v_ref text := coalesce(p->>'ref',''); v_idem uuid; v_quote uuid; v_terms text := p->>'terms_version';
  sv public.services; q m02_private.travel_quotes; v_ex public.bookings; v_start timestamptz; v_end timestamptz;
  v_reason text; v_fee numeric; v_total numeric; v_hash text; v_id bigint; ld date; v0 text[]; v1 text[]; v_ip text := m02_private.ip_hash();
  v_hold timestamptz; v_norm text; v_sl text := coalesce(p->>'start_local','');
  v_tok text := lower(encode(extensions.gen_random_bytes(16),'hex'));
begin
  if not s.engine_enabled then return jsonb_build_object('ok', false, 'code', 'engine_disabled'); end if;
  if coalesce(p->>'website','') <> '' then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  begin v_idem := (p->>'idempotency_key')::uuid; v_quote := (p->>'quote_id')::uuid;
  exception when others then return jsonb_build_object('ok', false, 'code', 'invalid'); end;
  v_phone := regexp_replace(coalesce(p->>'phone',''), '[^0-9+]', '', 'g');
  if char_length(v_name) not between 1 and 100 or char_length(v_addr) not between 6 and 300 or v_phone !~ '^(\+?60|0)1[0-9]{8,9}$'
     or v_ref !~ '^PST-[A-HJ-NP-Z2-9]{5}$' or v_idem is null or v_quote is null or v_sl !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$'
     or (v_name || ' ' || v_addr || ' ' || v_notes || ' ' || v_cond) ~* '(https?://|www\.|<[a-z/])' then
    return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if not exists (select 1 from public.policy_versions where version = v_terms) then return jsonb_build_object('ok', false, 'code', 'terms_required'); end if;
  if not (m02_private.rate_hit('book_phone', v_phone, 5, interval '1 hour') and m02_private.rate_hit('book_ip', v_ip, 20, interval '1 hour')
          and m02_private.rate_hit('book_all', 'all', 200, interval '1 hour')) then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  v_hash := encode(sha256(convert_to(concat_ws('|', p->>'service_code', v_quote::text, v_sl, v_phone, v_name, v_addr), 'UTF8')), 'hex');
  select * into v_ex from public.bookings where idempotency_key = v_idem;
  if v_ex.id is not null then
    if v_ex.payload_hash = v_hash then
      return jsonb_build_object('ok', true, 'duplicate', true, 'ref', v_ex.ref, 'token', v_ex.access_token, 'hold_expires_at', v_ex.hold_expires_at, 'total', v_ex.total_amount, 'fee', v_ex.travel_fee, 'deposit', v_ex.deposit_amount);
    end if;
    return jsonb_build_object('ok', false, 'code', 'idem_conflict');
  end if;
  perform m02_private.lock_schedule();
  perform m02_private.expire_stale();
  if (select count(*) from public.bookings where booking_status = 'pending_payment' and hold_expires_at > now() and phone = v_phone) >= 2 then return jsonb_build_object('ok', false, 'code', 'too_many_unpaid'); end if;
  if (select count(*) from public.bookings where booking_status = 'pending_payment' and hold_expires_at > now()) >= 8 then return jsonb_build_object('ok', false, 'code', 'busy'); end if;
  if exists (select 1 from public.blocked_phones where phone_key = m02_private.phone_key(v_phone)) then return jsonb_build_object('ok', false, 'code', 'blocked'); end if;
  select * into sv from public.services where code = p->>'service_code' and active;
  if sv.id is null then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  select * into q from m02_private.travel_quotes where id = v_quote and consumed_by_booking is null and expires_at > now() for update;
  if q.id is null or q.quality <> 'exact' then return jsonb_build_object('ok', false, 'code', 'quote_invalid'); end if;
  v_norm := lower(regexp_replace(btrim(v_addr), '\s+', ' ', 'g'));
  if q.address_hash <> encode(sha256(convert_to(v_norm, 'UTF8')), 'hex') then return jsonb_build_object('ok', false, 'code', 'quote_mismatch'); end if;
  if q.road_km > s.max_radius_km then return jsonb_build_object('ok', false, 'code', 'out_of_radius'); end if;
  begin v_start := v_sl::timestamp at time zone s.timezone; exception when others then return jsonb_build_object('ok', false, 'code', 'invalid'); end;
  v_end := v_start + sv.minutes * interval '1 minute';
  v_reason := m02_private.evaluate_slot(sv.id, v_start, q.dest_lat, q.dest_lon, q.drive_min);
  if v_reason is not null then
    return jsonb_build_object('ok', false, 'code', case when v_reason in ('closed','blocked','too_soon','too_far') then v_reason else 'unavailable' end); end if;
  ld := (v_start at time zone s.timezone)::date;
  v0 := array(select d.kind || ':' || d.a || ':' || coalesce(d.b, 0) from m02_private.day_violations(ld) d);
  v_fee := m02_private.travel_fee(q.road_km); v_total := sv.price + v_fee; v_hold := now() + s.hold_minutes * interval '1 minute';
  begin
    perform set_config('m02.rpc', '1', true);
    insert into public.bookings(name, phone, address, km, service, booking_date, booking_time, conditions, notes, price, travel, deposit, ref,
      service_id, quote_id, start_ts, end_ts, block_end_ts, buffer_min, road_km, drive_min, travel_fee, total_amount, deposit_amount,
      booking_status, payment_status, deposit_disposition, hold_expires_at, terms_version, terms_accepted_at, idempotency_key, payload_hash, quality, engine_version,
      start_at, end_at, access_token)
    values (v_name, v_phone, v_addr, round(q.road_km, 1), sv.name || ' (' || sv.minutes || ' min)', to_char(v_start at time zone s.timezone, 'YYYY-MM-DD'),
      to_char(v_start at time zone s.timezone, 'HH24:MI'), v_cond, v_notes, sv.price, v_fee::int::text, sv.deposit, v_ref,
      sv.id, q.id, v_start, v_end, v_end + s.min_buffer_min * interval '1 minute', s.min_buffer_min, q.road_km, q.drive_min, v_fee, v_total, sv.deposit,
      'pending_payment', 'unpaid', 'none', v_hold, v_terms, now(), v_idem, v_hash, q.quality, 1,
      (v_start at time zone s.timezone), (v_end at time zone s.timezone), v_tok) returning id into v_id;
    insert into m02_private.booking_locations(booking_id, dest_lat, dest_lon, origin_drive_min, road_km, quality)
    values (v_id, round(q.dest_lat, 3), round(q.dest_lon, 3), q.drive_min, q.road_km, q.quality);
    update m02_private.travel_quotes set consumed_by_booking = v_id where id = q.id;
    v1 := array(select d.kind || ':' || d.a || ':' || coalesce(d.b, 0) from m02_private.day_violations(ld) d);
    if exists (select 1 from unnest(v1) x where x <> all (v0)) then raise exception 'jadual tidak boleh dilaksanakan' using errcode = 'PS409'; end if;
    insert into public.booking_events(booking_id, actor_type, event_type, to_state, detail)
    values (v_id, 'customer', 'booking_created', jsonb_build_object('b', 'pending_payment', 'p', 'unpaid', 'd', 'none'), jsonb_build_object('ref', v_ref));
  exception when sqlstate '23P01' or sqlstate 'PS409' then
    perform set_config('m02.rpc', '', true); return jsonb_build_object('ok', false, 'code', 'unavailable');
  when unique_violation then
    perform set_config('m02.rpc', '', true); return jsonb_build_object('ok', false, 'code', 'duplicate');
  end;
  perform set_config('m02.rpc', '', true);
  return jsonb_build_object('ok', true, 'ref', v_ref, 'token', v_tok, 'hold_expires_at', v_hold, 'total', v_total, 'fee', v_fee, 'deposit', sv.deposit);
end $function$
;

CREATE OR REPLACE FUNCTION public.attach_proof_new(p_ref text, p_phone text, p_path text, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.bookings; n int;
begin
  if coalesce(p_ref, '') !~ '^PST-[A-HJ-NP-Z2-9]{5}$'
     or char_length(coalesce(p_phone, '')) not between 6 and 30
     or coalesce(p_path, '') !~ '^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$' then
    return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if not (m02_private.rate_hit('proof_ref', p_ref, 6, interval '1 hour') and m02_private.rate_hit('proof_all', 'all', 100, interval '1 hour')) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into b from public.bookings
   where ref = p_ref and booking_status in ('pending_payment', 'expired', 'confirmed')
     and access_token = coalesce(p_token, '')
     and m02_private.phone_key(phone) = m02_private.phone_key(p_phone);
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  -- Pengesahan fail di pelayan (bukan hanya JavaScript pelayar): objek mesti wujud, <= 5 MB, dan jenis dibenarkan.
  if not exists (select 1 from storage.objects o where o.bucket_id = 'payment-proofs' and o.name = p_path) then
    return jsonb_build_object('ok', false, 'code', 'file_missing'); end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'payment-proofs' and o.name = p_path
      and coalesce((o.metadata->>'size')::bigint, 0) between 1 and 5242880
      and o.metadata->>'mimetype' in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')) then
    return jsonb_build_object('ok', false, 'code', 'file_invalid'); end if;
  if b.proof_path is distinct from p_path then
    update public.bookings set proof_path = p_path where id = b.id;
    delete from m02_private.payment_claims where booking_id = b.id;
  end if;
  insert into m02_private.payment_claims(booking_id) values (b.id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    begin
      perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
        headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',coalesce((select decrypted_secret from vault.decrypted_secrets where name='cron_secret'),'')),
        body := jsonb_build_object('booking_id', b.id, 'kind', 'paid'), timeout_milliseconds := 15000);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('ok', true);
end $function$
;

CREATE OR REPLACE FUNCTION public.report_paid_new(p_ref text, p_phone text, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.bookings; n int;
begin
  if coalesce(p_ref, '') !~ '^PST-[A-HJ-NP-Z2-9]{5}$' or char_length(coalesce(p_phone, '')) not between 6 and 30 then
    return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not (m02_private.rate_hit('paid_ref', p_ref, 6, interval '1 hour') and m02_private.rate_hit('paid_all', 'all', 100, interval '1 hour')) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into b from public.bookings where ref = p_ref and booking_status in ('pending_payment', 'expired')
     and access_token = coalesce(p_token, '')
     and m02_private.phone_key(phone) = m02_private.phone_key(p_phone);
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  insert into m02_private.payment_claims(booking_id) values (b.id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    begin
      perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
        headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',coalesce((select decrypted_secret from vault.decrypted_secrets where name='cron_secret'),'')),
        body := jsonb_build_object('booking_id', b.id, 'kind', 'paid'), timeout_milliseconds := 15000);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('ok', true);
end $function$
;

CREATE OR REPLACE FUNCTION public.request_booking_action_new(p_ref text, p_phone text, p_kind text, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.bookings; n int;
begin
  if p_kind not in ('cancel', 'refund') or coalesce(p_ref, '') !~ '^PST-[A-HJ-NP-Z2-9]{5}$' or char_length(coalesce(p_phone, '')) not between 6 and 30 then
    return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not (m02_private.rate_hit('req_ref', p_ref, 6, interval '1 hour') and m02_private.rate_hit('req_all', 'all', 100, interval '1 hour')) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into b from public.bookings where ref = p_ref and access_token = coalesce(p_token, '') and m02_private.phone_key(phone) = m02_private.phone_key(p_phone);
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
        headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',coalesce((select decrypted_secret from vault.decrypted_secrets where name='cron_secret'),'')),
        body := jsonb_build_object('booking_id', b.id, 'kind', p_kind || '_req'), timeout_milliseconds := 15000);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('ok', true);
end $function$
;

drop function if exists public.attach_proof(text, text, text);
drop function if exists public.report_paid(text, text);
drop function if exists public.request_booking_action(text, text, text);
alter function public.attach_proof_new(text, text, text, text) rename to attach_proof;
alter function public.report_paid_new(text, text, text) rename to report_paid;
alter function public.request_booking_action_new(text, text, text, text) rename to request_booking_action;
revoke all on function public.attach_proof(text, text, text, text) from public;
revoke all on function public.report_paid(text, text, text) from public;
revoke all on function public.request_booking_action(text, text, text, text) from public;
grant execute on function public.attach_proof(text, text, text, text) to anon, authenticated;
grant execute on function public.report_paid(text, text, text) to anon, authenticated;
grant execute on function public.request_booking_action(text, text, text, text) to anon, authenticated;

CREATE OR REPLACE FUNCTION m02_private.run_digest()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/telegram-bot?digest=1',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',coalesce((select decrypted_secret from vault.decrypted_secrets where name='cron_secret'),'')), body := '{}'::jsonb, timeout_milliseconds := 30000);
exception when others then null;
end $function$
;
