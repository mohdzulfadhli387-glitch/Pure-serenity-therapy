-- M02 (2/3): fungsi teras, pemicu, penilaian slot, pengesahan jadual.
create or replace function m02_private.cfg() returns public.business_settings
language sql stable set search_path = '' as $$ select * from public.business_settings limit 1 $$;

create or replace function m02_private.lock_schedule() returns void language plpgsql set search_path = '' as $$
begin
  set local lock_timeout = '3s';
  perform pg_advisory_xact_lock(7770001);
exception when lock_not_available then
  raise exception 'sibuk' using errcode = 'PS503';
end $$;

create or replace function m02_private.ip_hash() returns text language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(
    coalesce(split_part(coalesce((nullif(current_setting('request.headers', true), ''))::jsonb ->> 'x-forwarded-for', ''), ',', 1), '?')
    || (select salt from m02_private.site_origin limit 1), 'UTF8')), 'hex') $$;

create or replace function m02_private.rate_hit(p_kind text, p_key text, p_limit int, p_window interval) returns boolean
language plpgsql set search_path = '' as $$
declare n int;
begin
  if random() < 0.02 then delete from m02_private.rate_events where at < now() - interval '7 days'; end if;
  insert into m02_private.rate_events(kind, key) values (p_kind, p_key);
  select count(*) into n from m02_private.rate_events where kind = p_kind and key = p_key and at > now() - p_window;
  return n <= p_limit;
end $$;

create or replace function m02_private.est_min(a_lat numeric, a_lon numeric, b_lat numeric, b_lon numeric) returns numeric
language plpgsql stable set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); d numeric;
begin
  d := 2 * 6371 * asin(least(1, sqrt(sin(radians(b_lat - a_lat) / 2) ^ 2
        + cos(radians(a_lat)) * cos(radians(b_lat)) * sin(radians(b_lon - a_lon) / 2) ^ 2)));
  return ceil((d * s.est_road_factor / s.est_speed_kmh * 60) / 15) * 15 * (1 + s.margin_pct / 100) + s.overhead_min;
end $$;

create or replace function m02_private.gap_min(a_lat numeric, a_lon numeric, b_lat numeric, b_lon numeric) returns numeric
language plpgsql stable set search_path = '' as $$
declare s public.business_settings := m02_private.cfg();
begin
  if a_lat is null or b_lat is null then return greatest(s.min_buffer_min, s.legacy_gap_min); end if;
  return ceil(greatest(s.min_buffer_min, m02_private.est_min(a_lat, a_lon, b_lat, b_lon)));
end $$;

create or replace function m02_private.origin_leg(p_drive numeric) returns numeric
language plpgsql stable set search_path = '' as $$
declare s public.business_settings := m02_private.cfg();
begin return ceil(p_drive * (1 + s.margin_pct / 100) + s.overhead_min); end $$;

create or replace function m02_private.window_of(p_start timestamptz, p_end timestamptz)
returns table(open_ts timestamptz, close_ts timestamptz) language plpgsql stable set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); ld date := (p_start at time zone s.timezone)::date;
begin
  return query select ((ld + h.open_time) at time zone s.timezone), ((ld + h.close_time) at time zone s.timezone)
    from public.opening_hours h
   where h.weekday = extract(dow from ld)::int
     and ((ld + h.open_time) at time zone s.timezone) <= p_start
     and ((ld + h.close_time) at time zone s.timezone) >= p_end
   order by h.open_time limit 1;
end $$;

create or replace function m02_private.is_active(st text, hold timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select st = 'confirmed' or (st = 'pending_payment' and (hold is null or hold > now())) $$;

create or replace function m02_private.evaluate_slot(p_service int, p_start timestamptz, p_lat numeric, p_lon numeric,
  p_origin_drive numeric, p_exclude bigint default null, p_skip_lead boolean default false) returns text
language plpgsql stable set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); mins int; e timestamptz; w record; ld date;
  pr record; nx record; leg numeric; need numeric;
begin
  select sv.minutes into mins from public.services sv where sv.id = p_service and sv.active;
  if mins is null then return 'invalid_service'; end if;
  e := p_start + mins * interval '1 minute';
  if p_start <= now() then return 'too_soon'; end if;
  if not p_skip_lead and p_start < now() + s.min_lead_min * interval '1 minute' then return 'too_soon'; end if;
  if p_start > now() + s.max_advance_days * interval '1 day' then return 'too_far'; end if;
  select * into w from m02_private.window_of(p_start, e);
  if w.open_ts is null then return 'closed'; end if;
  if exists (select 1 from public.blocked_dates d where tstzrange(d.starts_at, d.ends_at) && tstzrange(p_start, e)) then return 'blocked'; end if;
  leg := m02_private.origin_leg(p_origin_drive);
  ld := (p_start at time zone s.timezone)::date;

  select b.id, b.end_ts, l.dest_lat as la, l.dest_lon as lo into pr
    from public.bookings b left join m02_private.booking_locations l on l.booking_id = b.id
   where b.id is distinct from p_exclude and b.start_ts is not null and b.start_ts <= p_start
     and (b.start_ts at time zone s.timezone)::date = ld and m02_private.is_active(b.booking_status, b.hold_expires_at)
   order by b.start_ts desc limit 1;
  if pr.id is not null then
    need := m02_private.gap_min(pr.la, pr.lo, p_lat, p_lon);
    if p_start < pr.end_ts + need * interval '1 minute' then return 'unavailable'; end if;
  else
    if p_start < w.open_ts + leg * interval '1 minute' then return 'unavailable'; end if;
  end if;

  select b.id, b.start_ts, l.dest_lat as la, l.dest_lon as lo into nx
    from public.bookings b left join m02_private.booking_locations l on l.booking_id = b.id
   where b.id is distinct from p_exclude and b.start_ts is not null and b.start_ts > p_start
     and (b.start_ts at time zone s.timezone)::date = ld and m02_private.is_active(b.booking_status, b.hold_expires_at)
   order by b.start_ts asc limit 1;
  if nx.id is not null then
    need := m02_private.gap_min(p_lat, p_lon, nx.la, nx.lo);
    if e + need * interval '1 minute' > nx.start_ts then return 'unavailable'; end if;
  else
    if e + leg * interval '1 minute' > w.close_ts then return 'unavailable'; end if;
  end if;
  return null;
end $$;

create or replace function m02_private.day_violations(ld date)
returns table(kind text, a bigint, b bigint, required numeric, actual numeric) language plpgsql stable set search_path = '' as $$
declare s public.business_settings := m02_private.cfg(); r record; w record; need numeric; act numeric; is_first boolean := true;
  pv_id bigint; pv_start timestamptz; pv_end timestamptz; pv_la numeric; pv_lo numeric; pv_od numeric;
begin
  for r in select bk.id, bk.start_ts, bk.end_ts, l.dest_lat as la, l.dest_lon as lo, l.origin_drive_min as od
             from public.bookings bk left join m02_private.booking_locations l on l.booking_id = bk.id
            where bk.start_ts is not null and (bk.start_ts at time zone s.timezone)::date = ld
              and m02_private.is_active(bk.booking_status, bk.hold_expires_at) order by bk.start_ts loop
    select * into w from m02_private.window_of(r.start_ts, r.end_ts);
    if w.open_ts is null then
      kind := 'outside_hours'; a := r.id; b := null; required := null; actual := null; return next;
    elsif is_first and r.od is not null then
      need := m02_private.origin_leg(r.od); act := extract(epoch from (r.start_ts - w.open_ts)) / 60;
      if act < need then kind := 'origin_first'; a := r.id; b := null; required := need; actual := act; return next; end if;
    end if;
    if pv_id is not null then
      need := m02_private.gap_min(pv_la, pv_lo, r.la, r.lo); act := extract(epoch from (r.start_ts - pv_end)) / 60;
      if act < need then kind := case when act < 0 then 'overlap' else 'adjacent' end; a := pv_id; b := r.id; required := need; actual := act; return next; end if;
    end if;
    if exists (select 1 from public.blocked_dates d where tstzrange(d.starts_at, d.ends_at) && tstzrange(r.start_ts, r.end_ts)) then
      kind := 'blocked'; a := r.id; b := null; required := null; actual := null; return next;
    end if;
    is_first := false; pv_id := r.id; pv_start := r.start_ts; pv_end := r.end_ts; pv_la := r.la; pv_lo := r.lo; pv_od := r.od;
  end loop;
  if pv_id is not null and pv_od is not null then
    select * into w from m02_private.window_of(pv_start, pv_end);
    if w.open_ts is not null then
      need := m02_private.origin_leg(pv_od); act := extract(epoch from (w.close_ts - pv_end)) / 60;
      if act < need then kind := 'origin_last'; a := pv_id; b := null; required := need; actual := act; return next; end if;
    end if;
  end if;
end $$;

create or replace function m02_private.expire_stale() returns int language plpgsql set search_path = '' as $$
declare r record; n int := 0; s public.business_settings := m02_private.cfg();
begin
  for r in select id, hold_expires_at from public.bookings
            where booking_status = 'pending_payment' and hold_expires_at is not null and hold_expires_at <= now() order by id for update loop
    perform set_config('m02.event', 'hold_expired', true); perform set_config('m02.actor_type', 'system', true);
    update public.bookings set booking_status = 'expired', payment_status = 'unpaid', deposit_disposition = 'none',
           recovery_until = r.hold_expires_at + s.recovery_days * interval '1 day' where id = r.id;
    n := n + 1;
  end loop;
  perform set_config('m02.event', '', true); perform set_config('m02.actor_type', '', true);
  return n;
end $$;

-- Pemicu bookings
create or replace function public.trg_m02_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('m02.rpc', true) = '1' then
    if new.engine_version is distinct from 1 then raise exception 'engine_version tidak sah' using errcode = 'PS403'; end if;
    return new;
  end if;
  new.engine_version := null; new.booking_status := 'pending_payment'; new.payment_status := 'unpaid'; new.deposit_disposition := 'none';
  new.start_ts := null; new.end_ts := null; new.block_end_ts := null; new.hold_expires_at := null;
  return new;
end $$;
drop trigger if exists trg_a10_m02_insert on public.bookings;
create trigger trg_a10_m02_insert before insert on public.bookings for each row execute function public.trg_m02_insert();

create or replace function public.trg_m02_update() returns trigger language plpgsql security definer set search_path = '' as $$
declare ev text := nullif(current_setting('m02.event', true), ''); chg boolean; lchg boolean; led bigint; amt numeric; ok int;
begin
  new.row_version := old.row_version + 1;
  chg := (new.booking_status, new.payment_status, new.deposit_disposition) is distinct from (old.booking_status, old.payment_status, old.deposit_disposition);
  lchg := new.status is distinct from old.status;
  if lchg and not chg then
    if old.status = 'Menunggu deposit' and new.status = 'Deposit diterima' and old.booking_status = 'pending_payment' then
      ev := 'deposit_verified'; new.booking_status := 'confirmed'; new.payment_status := 'paid'; new.deposit_disposition := 'held'; new.confirmed_at := now();
      amt := coalesce(old.deposit_amount, old.deposit, 0);
      if amt > 0 then
        insert into public.payment_ledger(booking_id, entry_type, source, method, amount, status, received_at, verified_by, note)
        values (old.id, 'deposit', 'manual', 'status-lama', amt, 'valid', now(), auth.uid(), 'melalui pertukaran status lama') returning id into led;
      end if;
    elsif old.status = 'Menunggu deposit' and new.status = 'Dibatalkan' and old.booking_status = 'pending_payment' then
      ev := 'cancelled_before_payment'; new.booking_status := 'cancelled'; new.payment_status := 'unpaid'; new.deposit_disposition := 'none';
      new.cancelled_at := now(); new.cancelled_by := 'admin';
    elsif old.status = 'Deposit diterima' and new.status = 'Selesai' and old.booking_status = 'confirmed' then
      ev := 'service_completed'; new.booking_status := 'completed'; new.payment_status := 'paid'; new.deposit_disposition := 'applied';
    else
      raise exception 'peralihan status tidak dibenarkan: gunakan butang tindakan admin' using errcode = 'PS403';
    end if;
    chg := true;
  elsif chg then
    if ev is null then raise exception 'ubah status melalui fungsi admin sahaja' using errcode = 'PS403'; end if;
    new.status := case new.booking_status when 'pending_payment' then 'Menunggu deposit' when 'confirmed' then 'Deposit diterima'
                       when 'completed' then 'Selesai' else 'Dibatalkan' end;
  end if;
  if chg then
    select count(*) into ok from m02_private.allowed_transitions t
     where t.event_type = ev and t.from_b = old.booking_status and t.from_p = old.payment_status and t.from_d = old.deposit_disposition
       and t.to_b = new.booking_status and t.to_p = new.payment_status and t.to_d = new.deposit_disposition;
    if ok = 0 then raise exception 'peralihan keadaan tidak sah' using errcode = 'PS403'; end if;
    insert into public.booking_events(booking_id, actor_type, actor_id, event_type, from_state, to_state, ledger_id, reason)
    values (old.id, coalesce(nullif(current_setting('m02.actor_type', true), ''), case when auth.uid() is not null then 'admin' else 'system' end),
      auth.uid(), ev,
      jsonb_build_object('b', old.booking_status, 'p', old.payment_status, 'd', old.deposit_disposition),
      jsonb_build_object('b', new.booking_status, 'p', new.payment_status, 'd', new.deposit_disposition),
      coalesce(led, nullif(current_setting('m02.ledger_id', true), '')::bigint), nullif(current_setting('m02.reason', true), ''));
  end if;
  return new;
end $$;
drop trigger if exists trg_a20_m02_update on public.bookings;
create trigger trg_a20_m02_update before update on public.bookings for each row execute function public.trg_m02_update();

create or replace function public.trg_m02_delete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.booking_events(booking_id, actor_type, actor_id, event_type, from_state)
  values (old.id, case when auth.uid() is not null then 'admin' else 'system' end, auth.uid(), 'deleted',
    jsonb_build_object('b', old.booking_status, 'p', old.payment_status, 'd', old.deposit_disposition));
  return old;
end $$;
drop trigger if exists trg_a30_m02_delete on public.bookings;
create trigger trg_a30_m02_delete before delete on public.bookings for each row execute function public.trg_m02_delete();

-- Pemicu lama: langkau hanya untuk panggilan create_booking (bendera transaksi)
create or replace function public.guard_booking_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p text; m int; exp_price numeric; k numeric; exp_travel text; s timestamp;
  buffer constant interval := interval '30 minutes';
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
revoke all on function public.trg_m02_insert() from public, anon, authenticated;
revoke all on function public.trg_m02_update() from public, anon, authenticated;
revoke all on function public.trg_m02_delete() from public, anon, authenticated;
revoke all on function public.booking_events_immutable() from public, anon, authenticated;
revoke all on all functions in schema m02_private from public, anon, authenticated;
