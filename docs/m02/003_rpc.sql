-- M02/M04 (3/3): RPC pelanggan, RPC admin, kod pemacu bayaran, paparan.
create or replace function public.get_catalog() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.business_settings := m02_private.cfg();
begin
  return jsonb_build_object('enabled', s.engine_enabled,
    'services', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'minutes', minutes, 'price', price, 'deposit', deposit) order by sort) from public.services where active), '[]'::jsonb),
    'policy', (select jsonb_build_object('version', version, 'body', body) from public.policy_versions order by published_at desc limit 1),
    'max_radius_km', s.max_radius_km, 'min_travel_fee', s.min_travel_fee, 'fee_per_km', s.fee_per_km,
    'hold_minutes', s.hold_minutes, 'slot_step_min', s.slot_step_min, 'max_advance_days', s.max_advance_days);
end $$;

create or replace function public.get_origin_for_quote() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('lat', lat, 'lon', lon) from m02_private.site_origin limit 1 $$;

create or replace function public.record_travel_quote(p_address_hash text, p_lat numeric, p_lon numeric, p_road_km numeric,
  p_drive_min numeric, p_quality text, p_ip_hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); q m02_private.travel_quotes; fee numeric;
begin
  if p_road_km is null or p_road_km < 0 or p_road_km > 5000 or p_drive_min is null or p_drive_min < 0 or p_drive_min > 6000
     or p_lat not between -90 and 90 or p_lon not between -180 and 180 or p_quality not in ('exact','estimated') or char_length(coalesce(p_address_hash,'')) <> 64 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if not m02_private.rate_hit('quote_ip', coalesce(p_ip_hash, '?'), 20, interval '1 hour') or not m02_private.rate_hit('quote_all', 'all', 400, interval '1 hour') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  insert into m02_private.travel_quotes(expires_at, address_hash, dest_lat, dest_lon, road_km, drive_min, quality, ip_hash)
  values (now() + s.quote_ttl_min * interval '1 minute', p_address_hash, p_lat, p_lon, p_road_km, p_drive_min, p_quality, p_ip_hash) returning * into q;
  fee := greatest(s.min_travel_fee, ceil(p_road_km * s.fee_per_km));
  return jsonb_build_object('ok', true, 'quote_id', q.id, 'road_km', round(p_road_km, 1), 'drive_min', ceil(p_drive_min),
    'fee', fee, 'within_radius', p_road_km <= s.max_radius_km, 'quality', p_quality, 'expires_at', q.expires_at);
end $$;

create or replace function public.get_slots(p_service text, p_date date, p_quote uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); q m02_private.travel_quotes; sv public.services; h record; t timestamptz; lim timestamptz;
  res jsonb := '[]'::jsonb; dow int;
begin
  if not s.engine_enabled then return jsonb_build_object('ok', false, 'code', 'engine_disabled'); end if;
  if p_date is null or p_quote is null or p_service is null then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if not m02_private.rate_hit('slots_ip', m02_private.ip_hash(), 120, interval '1 hour') then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into q from m02_private.travel_quotes where id = p_quote and expires_at > now() and consumed_by_booking is null;
  if q.id is null or q.quality <> 'exact' then return jsonb_build_object('ok', false, 'code', 'quote_invalid'); end if;
  if q.road_km > s.max_radius_km then return jsonb_build_object('ok', false, 'code', 'out_of_radius'); end if;
  select * into sv from public.services where code = p_service and active;
  if sv.id is null then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if p_date < (now() at time zone s.timezone)::date or p_date > (now() at time zone s.timezone)::date + s.max_advance_days then
    return jsonb_build_object('ok', true, 'slots', '[]'::jsonb); end if;
  dow := extract(dow from p_date)::int;
  for h in select open_time, close_time from public.opening_hours where weekday = dow order by open_time loop
    t := (p_date + h.open_time) at time zone s.timezone; lim := (p_date + h.close_time) at time zone s.timezone;
    while t + sv.minutes * interval '1 minute' <= lim loop
      if m02_private.evaluate_slot(sv.id, t, q.dest_lat, q.dest_lon, q.drive_min) is null then
        res := res || to_jsonb(to_char(t at time zone s.timezone, 'HH24:MI'));
      end if;
      t := t + s.slot_step_min * interval '1 minute';
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'slots', res);
end $$;

create or replace function public.create_booking(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.business_settings := m02_private.cfg();
  v_name text := btrim(coalesce(p->>'name','')); v_addr text := btrim(coalesce(p->>'address','')); v_phone text;
  v_cond text := left(coalesce(p->>'conditions',''), 300); v_notes text := left(coalesce(p->>'notes',''), 500);
  v_ref text := coalesce(p->>'ref',''); v_idem uuid; v_quote uuid; v_terms text := p->>'terms_version';
  sv public.services; q m02_private.travel_quotes; v_ex public.bookings; v_start timestamptz; v_end timestamptz;
  v_reason text; v_fee numeric; v_total numeric; v_hash text; v_id bigint; ld date; v0 text[]; v1 text[]; v_ip text := m02_private.ip_hash();
  v_hold timestamptz; v_norm text; v_sl text := coalesce(p->>'start_local','');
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
      return jsonb_build_object('ok', true, 'duplicate', true, 'ref', v_ex.ref, 'hold_expires_at', v_ex.hold_expires_at, 'total', v_ex.total_amount, 'fee', v_ex.travel_fee, 'deposit', v_ex.deposit_amount);
    end if;
    return jsonb_build_object('ok', false, 'code', 'idem_conflict');
  end if;
  perform m02_private.lock_schedule();
  perform m02_private.expire_stale();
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
  v_fee := greatest(s.min_travel_fee, ceil(q.road_km * s.fee_per_km)); v_total := sv.price + v_fee; v_hold := now() + s.hold_minutes * interval '1 minute';
  begin
    perform set_config('m02.rpc', '1', true);
    insert into public.bookings(name, phone, address, km, service, booking_date, booking_time, conditions, notes, price, travel, deposit, ref,
      service_id, quote_id, start_ts, end_ts, block_end_ts, buffer_min, road_km, drive_min, travel_fee, total_amount, deposit_amount,
      booking_status, payment_status, deposit_disposition, hold_expires_at, terms_version, terms_accepted_at, idempotency_key, payload_hash, quality, engine_version,
      start_at, end_at)
    values (v_name, v_phone, v_addr, round(q.road_km, 1), sv.name || ' (' || sv.minutes || ' min)', to_char(v_start at time zone s.timezone, 'YYYY-MM-DD'),
      to_char(v_start at time zone s.timezone, 'HH24:MI'), v_cond, v_notes, sv.price, v_fee::int::text, sv.deposit, v_ref,
      sv.id, q.id, v_start, v_end, v_end + s.min_buffer_min * interval '1 minute', s.min_buffer_min, q.road_km, q.drive_min, v_fee, v_total, sv.deposit,
      'pending_payment', 'unpaid', 'none', v_hold, v_terms, now(), v_idem, v_hash, q.quality, 1,
      (v_start at time zone s.timezone), (v_end at time zone s.timezone)) returning id into v_id;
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
  return jsonb_build_object('ok', true, 'ref', v_ref, 'hold_expires_at', v_hold, 'total', v_total, 'fee', v_fee, 'deposit', sv.deposit);
end $$;

-- ===== Pembayaran / keadaan =====
create or replace function m02_private.try_recover(p_id bigint) returns text language plpgsql set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); b public.bookings; l m02_private.booking_locations; rec timestamptz; r text;
begin
  select * into b from public.bookings where id = p_id for update;
  if b.id is null or b.booking_status <> 'expired' or b.payment_status <> 'paid' or b.deposit_disposition <> 'held' then return 'invalid_state'; end if;
  if b.recovery_until is null or b.recovery_until < now() then return 'recovery_closed'; end if;
  select * into l from m02_private.booking_locations where booking_id = p_id;
  if l.booking_id is null then return 'no_location'; end if;
  select received_at into rec from public.payment_ledger where booking_id = p_id and entry_type = 'deposit' and status = 'valid';
  if rec is null or rec > b.hold_expires_at + s.late_grace_min * interval '1 minute' then return 'beyond_grace'; end if;
  r := m02_private.evaluate_slot(b.service_id, b.start_ts, l.dest_lat, l.dest_lon, l.origin_drive_min, b.id, true);
  if r is not null then return 'slot_taken'; end if;
  begin
    perform set_config('m02.event', 'recovered', true); perform set_config('m02.actor_type', 'admin', true);
    update public.bookings set booking_status = 'confirmed', confirmed_at = now() where id = p_id;
  exception when sqlstate '23P01' then
    perform set_config('m02.event', '', true); return 'slot_taken';
  end;
  perform set_config('m02.event', '', true); perform set_config('m02.actor_type', '', true);
  return 'recovered';
end $$;

create or replace function m02_private.apply_deposit(p_id bigint, p_amount numeric, p_source text, p_method text, p_ext text,
  p_received timestamptz, p_actor text, p_actor_id uuid, p_note text) returns jsonb language plpgsql set search_path = '' as $$
declare b public.bookings; led bigint; res text;
begin
  perform m02_private.lock_schedule();
  perform m02_private.expire_stale();
  select * into b from public.bookings where id = p_id for update;
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if b.payment_status <> 'unpaid' then
    return jsonb_build_object('ok', true, 'duplicate', true, 'booking_status', b.booking_status, 'payment_status', b.payment_status); end if;
  if b.booking_status not in ('pending_payment', 'expired') then return jsonb_build_object('ok', false, 'code', 'invalid_state'); end if;
  if p_amount is distinct from coalesce(b.deposit_amount, b.deposit) then return jsonb_build_object('ok', false, 'code', 'amount_mismatch'); end if;
  begin
    insert into public.payment_ledger(booking_id, entry_type, source, method, external_ref, amount, status, received_at, verified_by, note)
    values (p_id, 'deposit', p_source, p_method, p_ext, p_amount, 'valid', coalesce(p_received, now()), p_actor_id, p_note) returning id into led;
  exception when unique_violation then return jsonb_build_object('ok', false, 'code', 'reference_used'); end;
  perform set_config('m02.actor_type', p_actor, true); perform set_config('m02.ledger_id', led::text, true);
  if b.booking_status = 'pending_payment' then
    perform set_config('m02.event', 'deposit_verified', true);
    update public.bookings set booking_status = 'confirmed', payment_status = 'paid', deposit_disposition = 'held', confirmed_at = now() where id = p_id;
    res := 'confirmed';
  else
    perform set_config('m02.event', 'late_payment_recorded', true);
    update public.bookings set payment_status = 'paid', deposit_disposition = 'held' where id = p_id;
    res := 'late';
  end if;
  perform set_config('m02.event', '', true); perform set_config('m02.ledger_id', '', true); perform set_config('m02.actor_type', '', true);
  if res = 'late' then res := m02_private.try_recover(p_id); if res <> 'recovered' then res := 'late_' || res; end if; end if;
  return jsonb_build_object('ok', true, 'result', res);
end $$;

create or replace function public.admin_confirm_deposit(p_id bigint, p_amount numeric, p_method text, p_reference text, p_received_at timestamptz, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  return m02_private.apply_deposit(p_id, p_amount, 'manual', left(p_method, 40), nullif(btrim(p_reference), ''), p_received_at, 'admin', auth.uid(), left(p_note, 300));
end $$;

-- Hook M04: dipanggil oleh fungsi webhook pintu masuk (service_role sahaja). Idempoten melalui external_ref.
create or replace function public.record_gateway_payment(p_ref text, p_external_ref text, p_amount numeric, p_received_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if coalesce(p_external_ref, '') = '' then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  select id into v_id from public.bookings where ref = p_ref;
  if v_id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  return m02_private.apply_deposit(v_id, p_amount, 'gateway', 'gateway', p_external_ref, p_received_at, 'gateway', null, null);
end $$;

create or replace function public.admin_recover_expired(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r text;
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  perform m02_private.lock_schedule();
  r := m02_private.try_recover(p_id);
  return jsonb_build_object('ok', r = 'recovered', 'result', r);
end $$;

create or replace function public.admin_cancel(p_id bigint, p_by text, p_reason text, p_forfeit boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; ev text;
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  if p_by not in ('customer', 'admin', 'business') then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  perform m02_private.lock_schedule();
  select * into b from public.bookings where id = p_id for update;
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if b.booking_status = 'pending_payment' then ev := 'cancelled_before_payment';
  elsif b.booking_status = 'confirmed' then
    if char_length(btrim(coalesce(p_reason, ''))) < 3 then return jsonb_build_object('ok', false, 'code', 'reason_required'); end if;
    if p_by = 'customer' and p_forfeit then
      if b.terms_version is null and char_length(btrim(p_reason)) < 10 then return jsonb_build_object('ok', false, 'code', 'reason_required'); end if;
      ev := 'cancelled_by_customer';
    else ev := 'cancelled_by_business'; end if;
  else return jsonb_build_object('ok', false, 'code', 'invalid_state'); end if;
  perform set_config('m02.event', ev, true); perform set_config('m02.reason', left(coalesce(p_reason, ''), 300), true);
  update public.bookings set booking_status = 'cancelled', cancelled_at = now(), cancelled_by = p_by,
    payment_status = case ev when 'cancelled_before_payment' then 'unpaid' else 'paid' end,
    deposit_disposition = case ev when 'cancelled_before_payment' then 'none' when 'cancelled_by_customer' then 'forfeited' else 'refund_due' end
  where id = p_id;
  perform set_config('m02.event', '', true); perform set_config('m02.reason', '', true);
  return jsonb_build_object('ok', true, 'event', ev);
end $$;

create or replace function public.admin_set_state(p_id bigint, p_event text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  if p_event not in ('service_completed', 'no_show_recorded') then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if p_event = 'no_show_recorded' and char_length(btrim(coalesce(p_reason, ''))) < 3 then return jsonb_build_object('ok', false, 'code', 'reason_required'); end if;
  perform m02_private.lock_schedule();
  select * into b from public.bookings where id = p_id for update;
  if b.id is null or b.booking_status <> 'confirmed' then return jsonb_build_object('ok', false, 'code', 'invalid_state'); end if;
  perform set_config('m02.event', p_event, true); perform set_config('m02.reason', left(coalesce(p_reason, ''), 300), true);
  update public.bookings set booking_status = case p_event when 'service_completed' then 'completed' else 'no_show' end,
    deposit_disposition = case p_event when 'service_completed' then 'applied' else 'forfeited' end where id = p_id;
  perform set_config('m02.event', '', true); perform set_config('m02.reason', '', true);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_refund(p_id bigint, p_action text, p_ref text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; ev text; led bigint; amt numeric;
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  perform m02_private.lock_schedule();
  select * into b from public.bookings where id = p_id for update;
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  amt := coalesce(b.deposit_amount, b.deposit);
  perform set_config('m02.reason', left(coalesce(p_reason, ''), 300), true);
  if p_action = 'decide' then
    if char_length(btrim(coalesce(p_reason, ''))) < 3 then return jsonb_build_object('ok', false, 'code', 'reason_required'); end if;
    ev := 'refund_decided'; perform set_config('m02.event', ev, true);
    update public.bookings set deposit_disposition = 'refund_due' where id = p_id;
  elsif p_action = 'initiate' then
    ev := 'refund_initiated';
    insert into public.payment_ledger(booking_id, entry_type, source, amount, status, verified_by, note) values (p_id, 'refund', 'manual', amt, 'pending', auth.uid(), left(p_reason, 300)) returning id into led;
    perform set_config('m02.event', ev, true); perform set_config('m02.ledger_id', led::text, true);
    update public.bookings set payment_status = 'refund_pending' where id = p_id;
  elsif p_action = 'confirm' then
    if char_length(btrim(coalesce(p_ref, ''))) < 3 then return jsonb_build_object('ok', false, 'code', 'reference_required'); end if;
    ev := 'refund_confirmed';
    update public.payment_ledger set status = 'confirmed', external_ref = p_ref, received_at = now() where booking_id = p_id and entry_type = 'refund' and status = 'pending' returning id into led;
    if led is null then return jsonb_build_object('ok', false, 'code', 'invalid_state'); end if;
    perform set_config('m02.event', ev, true); perform set_config('m02.ledger_id', led::text, true);
    update public.bookings set payment_status = 'refunded', deposit_disposition = 'returned' where id = p_id;
  elsif p_action = 'fail' then
    ev := 'refund_failed';
    update public.payment_ledger set status = 'failed' where booking_id = p_id and entry_type = 'refund' and status = 'pending' returning id into led;
    if led is null then return jsonb_build_object('ok', false, 'code', 'invalid_state'); end if;
    perform set_config('m02.event', ev, true); perform set_config('m02.ledger_id', led::text, true);
    update public.bookings set payment_status = 'paid' where id = p_id;
  else return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  perform set_config('m02.event', '', true); perform set_config('m02.reason', '', true); perform set_config('m02.ledger_id', '', true);
  return jsonb_build_object('ok', true, 'event', ev);
end $$;

create or replace function public.admin_reschedule(p_id bigint, p_new_start_local text, p_reason text, p_expected_version int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); b public.bookings; l m02_private.booking_locations; v_start timestamptz; v_end timestamptz; r text; mins int;
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 or p_new_start_local !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  perform m02_private.lock_schedule();
  select * into b from public.bookings where id = p_id for update;
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if b.row_version <> p_expected_version then return jsonb_build_object('ok', false, 'code', 'stale'); end if;
  if b.booking_status not in ('pending_payment', 'confirmed') or b.start_ts is null then return jsonb_build_object('ok', false, 'code', 'invalid_state'); end if;
  select * into l from m02_private.booking_locations where booking_id = p_id;
  if l.booking_id is null then return jsonb_build_object('ok', false, 'code', 'no_location'); end if;
  select minutes into mins from public.services where id = b.service_id;
  v_start := p_new_start_local::timestamp at time zone s.timezone; v_end := v_start + mins * interval '1 minute';
  r := m02_private.evaluate_slot(b.service_id, v_start, l.dest_lat, l.dest_lon, l.origin_drive_min, b.id, true);
  if r is not null then return jsonb_build_object('ok', false, 'code', 'unavailable', 'detail', r); end if;
  begin
    update public.bookings set start_ts = v_start, end_ts = v_end, block_end_ts = v_end + coalesce(buffer_min, s.min_buffer_min) * interval '1 minute',
      booking_date = to_char(v_start at time zone s.timezone, 'YYYY-MM-DD'), booking_time = to_char(v_start at time zone s.timezone, 'HH24:MI'),
      start_at = (v_start at time zone s.timezone), end_at = (v_end at time zone s.timezone) where id = p_id;
  exception when sqlstate '23P01' then return jsonb_build_object('ok', false, 'code', 'unavailable'); end;
  insert into public.booking_events(booking_id, actor_type, actor_id, event_type, reason, detail)
  values (p_id, 'admin', auth.uid(), 'rescheduled', left(p_reason, 300), jsonb_build_object('from', b.start_ts, 'to', v_start));
  perform m02_private.run_audit((v_start at time zone s.timezone)::date, (v_start at time zone s.timezone)::date);
  perform m02_private.run_audit((b.start_ts at time zone s.timezone)::date, (b.start_ts at time zone s.timezone)::date);
  return jsonb_build_object('ok', true);
end $$;

-- ===== Audit jadual, penyelenggaraan, suis enjin =====
create or replace function m02_private.run_audit(p_from date, p_to date) returns int language plpgsql set search_path = '' as $$
declare d date; r record; n int := 0; fp text; seen text[] := '{}';
begin
  for d in select generate_series(p_from, p_to, interval '1 day')::date loop
    for r in select * from m02_private.day_violations(d) loop
      fp := d || ':' || r.kind || ':' || r.a || ':' || coalesce(r.b, 0);
      seen := seen || fp;
      insert into public.schedule_findings(fingerprint, local_date, kind, booking_a, booking_b, required_min, actual_min)
      values (fp, d, r.kind, r.a, r.b, r.required, r.actual)
      on conflict (fingerprint) do update set required_min = excluded.required_min, actual_min = excluded.actual_min,
        status = case when public.schedule_findings.status = 'resolved' then 'open' else public.schedule_findings.status end;
      n := n + 1;
    end loop;
    update public.schedule_findings set status = 'resolved', resolved_at = now(), note = coalesce(note, '') || ' [selesai automatik]'
     where local_date = d and status <> 'resolved' and fingerprint <> all (seen);
  end loop;
  return n;
end $$;

create or replace function m02_private.purge_expired_data() returns jsonb language plpgsql set search_path = '' as $$
declare q int; l int; c int; r int;
begin
  delete from m02_private.travel_quotes where expires_at < now() - interval '24 hours'; get diagnostics q = row_count;
  delete from m02_private.booking_locations x using public.bookings b where b.id = x.booking_id and (
      (b.booking_status in ('completed', 'no_show', 'cancelled') and coalesce(b.end_ts, b.cancelled_at, b.created_at) < now() - interval '7 days')
      or (b.booking_status = 'expired' and b.recovery_until < now() and b.payment_status = 'unpaid')
      or (b.booking_status = 'expired' and b.recovery_until < now() - interval '30 days')); get diagnostics l = row_count;
  update public.bookings set name = '[dipadam]', phone = '[dipadam]', address = null, notes = null, conditions = null
   where booking_status in ('completed', 'no_show', 'cancelled', 'expired') and name <> '[dipadam]'
     and coalesce(end_ts, cancelled_at, created_at) < now() - interval '90 days'; get diagnostics c = row_count;
  delete from m02_private.rate_events where at < now() - interval '7 days'; get diagnostics r = row_count;
  return jsonb_build_object('quotes', q, 'locations', l, 'redacted', c, 'rate_events', r);
end $$;

create or replace function public.admin_run_maintenance() returns jsonb language plpgsql security definer set search_path = '' as $$
declare e int; p jsonb; a int;
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  perform m02_private.lock_schedule();
  e := m02_private.expire_stale(); p := m02_private.purge_expired_data();
  a := m02_private.run_audit((now() at time zone 'Asia/Kuala_Lumpur')::date, (now() at time zone 'Asia/Kuala_Lumpur')::date + 60);
  return jsonb_build_object('ok', true, 'expired', e, 'purged', p, 'violations', a);
end $$;

create or replace function public.admin_set_engine(p_enabled boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); o record; r record; conflicts bigint[] := '{}';
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  perform m02_private.lock_schedule();
  if p_enabled then
    select lat, lon into o from m02_private.site_origin limit 1;
    if not exists (select 1 from public.opening_hours) then return jsonb_build_object('ok', false, 'code', 'no_opening_hours'); end if;
    if o.lat is null then return jsonb_build_object('ok', false, 'code', 'no_origin'); end if;
    if not exists (select 1 from public.services where active) then return jsonb_build_object('ok', false, 'code', 'no_services'); end if;
    for r in select id, created_at, start_at, end_at, status, booking_status from public.bookings
              where start_ts is null and start_at is not null and end_at is not null and booking_status in ('pending_payment', 'confirmed') order by id loop
      begin
        update public.bookings set start_ts = r.start_at at time zone s.timezone, end_ts = r.end_at at time zone s.timezone,
          block_end_ts = (r.end_at at time zone s.timezone) + s.min_buffer_min * interval '1 minute', buffer_min = s.min_buffer_min,
          hold_expires_at = case when booking_status = 'pending_payment' then r.created_at + s.hold_minutes * interval '1 minute' end
         where id = r.id;
      exception when sqlstate '23P01' then conflicts := conflicts || r.id; end;
    end loop;
    perform m02_private.expire_stale();
    revoke insert on public.bookings from anon;
    update public.business_settings set engine_enabled = true where true;
  else
    grant insert (name, phone, address, km, service, booking_date, booking_time, conditions, notes, price, travel, deposit, status, ref) on public.bookings to anon;
    update public.business_settings set engine_enabled = false where true;
  end if;
  return jsonb_build_object('ok', true, 'enabled', p_enabled, 'conflicts', conflicts);
end $$;

create or replace view public.v_needs_attention with (security_invoker = on) as
  select id, ref, name, phone, start_ts, booking_status, payment_status, deposit_disposition, recovery_until
    from public.bookings
   where (booking_status = 'expired' and payment_status = 'paid') or deposit_disposition = 'refund_due' or payment_status = 'refund_pending';
create or replace view public.v_schedule_alerts with (security_invoker = on) as
  select * from public.schedule_findings where status = 'open';
revoke all on public.v_needs_attention, public.v_schedule_alerts from public, anon, authenticated;
grant select on public.v_needs_attention, public.v_schedule_alerts to authenticated;

-- Kebenaran fungsi awam
do $$ declare f text; begin
 foreach f in array array[
  'get_catalog()','get_origin_for_quote()','record_travel_quote(text,numeric,numeric,numeric,numeric,text,text)','get_slots(text,date,uuid)','create_booking(jsonb)',
  'admin_confirm_deposit(bigint,numeric,text,text,timestamptz,text)','record_gateway_payment(text,text,numeric,timestamptz)','admin_recover_expired(bigint)',
  'admin_cancel(bigint,text,text,boolean)','admin_set_state(bigint,text,text)','admin_refund(bigint,text,text,text)',
  'admin_reschedule(bigint,text,text,int)','admin_run_maintenance()','admin_set_engine(boolean)'] loop
  execute format('revoke all on function public.%s from public, anon, authenticated', f);
 end loop; end $$;
grant execute on function public.get_catalog() to anon, authenticated;
grant execute on function public.get_slots(text, date, uuid) to anon, authenticated;
grant execute on function public.create_booking(jsonb) to anon, authenticated;
grant execute on function public.get_origin_for_quote() to service_role;
grant execute on function public.record_travel_quote(text, numeric, numeric, numeric, numeric, text, text) to service_role;
grant execute on function public.record_gateway_payment(text, text, numeric, timestamptz) to service_role;
grant execute on function public.admin_confirm_deposit(bigint, numeric, text, text, timestamptz, text) to authenticated;
grant execute on function public.admin_recover_expired(bigint) to authenticated;
grant execute on function public.admin_cancel(bigint, text, text, boolean) to authenticated;
grant execute on function public.admin_set_state(bigint, text, text) to authenticated;
grant execute on function public.admin_refund(bigint, text, text, text) to authenticated;
grant execute on function public.admin_reschedule(bigint, text, text, int) to authenticated;
grant execute on function public.admin_run_maintenance() to authenticated;
grant execute on function public.admin_set_engine(boolean) to authenticated;
revoke all on all functions in schema m02_private from public, anon, authenticated;
