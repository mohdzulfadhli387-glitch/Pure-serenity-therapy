-- M02 (1/3): skema tambahan. Enjin MATI secara lalai (business_settings.engine_enabled=false).
create schema if not exists m02_private;
revoke all on schema m02_private from public, anon, authenticated;

create table public.business_settings (
  id boolean primary key default true check (id),
  timezone text not null default 'Asia/Kuala_Lumpur',
  min_buffer_min int not null default 45 check (min_buffer_min >= 0),
  hold_minutes int not null default 180 check (hold_minutes > 0),
  max_radius_km numeric not null default 50,
  fee_per_km numeric not null default 1.00,
  min_travel_fee numeric not null default 10,
  slot_step_min int not null default 30 check (slot_step_min between 5 and 240),
  min_lead_min int not null default 120,
  max_advance_days int not null default 60,
  est_road_factor numeric not null default 1.5,
  est_speed_kmh numeric not null default 35 check (est_speed_kmh > 0),
  margin_pct numeric not null default 10,
  overhead_min int not null default 5,
  legacy_gap_min int not null default 60,
  quote_ttl_min int not null default 30,
  recovery_days int not null default 14,
  late_grace_min int not null default 0,
  engine_enabled boolean not null default false
);
insert into public.business_settings default values;

create table public.services (
  id serial primary key, code text unique not null, name text not null,
  minutes int not null check (minutes > 0), price numeric not null check (price >= 0),
  deposit numeric not null check (deposit >= 0), active boolean not null default true, sort int not null default 0);
insert into public.services(code,name,minutes,price,deposit,sort) values
 ('p1','Pakej 1: Santai Murni',60,70,30,1),('p2','Pakej 2: Warisan Sebenar',90,120,30,2),('p3','Pakej 3: Serenity Premium',120,150,30,3);

create table public.opening_hours (
  id serial primary key, weekday smallint not null check (weekday between 0 and 6),
  open_time time not null, close_time time not null, check (close_time > open_time));
create table public.blocked_dates (
  id serial primary key, starts_at timestamptz not null, ends_at timestamptz not null,
  reason text check (char_length(reason) <= 200), check (ends_at > starts_at));
create table public.policy_versions (version text primary key, body text not null, published_at timestamptz not null default now());
insert into public.policy_versions values ('v1',
 'Deposit RM30 diperlukan untuk mengesahkan tempahan dan akan ditolak daripada jumlah bayaran jika sesi diteruskan. Jika pelanggan membatalkan tanpa memaklumkan lebih awal kepada pihak kami, deposit tidak dikembalikan. Tempahan yang belum dibayar akan dilepaskan selepas 3 jam.', now());

alter table public.bookings
  add column service_id int references public.services(id), add column quote_id uuid,
  add column start_ts timestamptz, add column end_ts timestamptz, add column block_end_ts timestamptz,
  add column buffer_min int, add column road_km numeric, add column drive_min numeric,
  add column travel_fee numeric, add column total_amount numeric, add column deposit_amount numeric,
  add column booking_status text, add column payment_status text, add column deposit_disposition text,
  add column hold_expires_at timestamptz, add column recovery_until timestamptz,
  add column confirmed_at timestamptz, add column cancelled_at timestamptz, add column cancelled_by text,
  add column terms_version text, add column terms_accepted_at timestamptz,
  add column idempotency_key uuid, add column payload_hash text, add column quality text,
  add column engine_version smallint, add column row_version int not null default 1;
create unique index bookings_idem_uq on public.bookings (idempotency_key) where idempotency_key is not null;
alter table public.bookings add constraint bookings_state_ck check (booking_status is null or
  (booking_status, payment_status, deposit_disposition) in (
   ('pending_payment','unpaid','none'),('confirmed','paid','held'),('completed','paid','applied'),
   ('cancelled','unpaid','none'),('cancelled','paid','forfeited'),('cancelled','paid','refund_due'),
   ('cancelled','refund_pending','refund_due'),('cancelled','refunded','returned'),
   ('expired','unpaid','none'),('expired','paid','held'),('expired','paid','refund_due'),
   ('expired','refund_pending','refund_due'),('expired','refunded','returned'),('no_show','paid','forfeited')));
alter table public.bookings add constraint bookings_no_overlap
  exclude using gist (tstzrange(start_ts, block_end_ts) with &&)
  where (start_ts is not null and block_end_ts is not null and booking_status in ('pending_payment','confirmed'));

create table public.payment_ledger (
  id bigserial primary key, booking_id bigint not null references public.bookings(id) on delete restrict,
  entry_type text not null check (entry_type in ('deposit','refund')),
  source text not null check (source in ('manual','gateway')),
  external_ref text, method text, amount numeric not null check (amount > 0),
  status text not null check (status in ('valid','pending','confirmed','failed','void')),
  received_at timestamptz, verified_by uuid, note text, created_at timestamptz not null default now());
create unique index ledger_ext_uq on public.payment_ledger (source, external_ref) where external_ref is not null and entry_type='deposit';
create unique index ledger_dep_uq on public.payment_ledger (booking_id) where entry_type='deposit' and status='valid';
create unique index ledger_ref_uq on public.payment_ledger (booking_id) where entry_type='refund' and status in ('pending','confirmed');

create table public.booking_events (
  id bigserial primary key, booking_id bigint not null, at timestamptz not null default now(),
  actor_type text not null, actor_id uuid, event_type text not null,
  from_state jsonb, to_state jsonb, ledger_id bigint, reason text, detail jsonb,
  txid bigint not null default txid_current());
create index booking_events_b_idx on public.booking_events (booking_id, at);
create or replace function public.booking_events_immutable() returns trigger language plpgsql as $$
begin raise exception 'booking_events adalah rekod tambah sahaja' using errcode='PS403'; end $$;
create trigger trg_events_no_update before update or delete on public.booking_events
  for each row execute function public.booking_events_immutable();

create table public.schedule_findings (
  id bigserial primary key, fingerprint text unique not null, detected_at timestamptz not null default now(),
  local_date date, kind text not null, booking_a bigint, booking_b bigint,
  required_min numeric, actual_min numeric, status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  note text, resolved_by uuid, resolved_at timestamptz);

create table m02_private.site_origin (id boolean primary key default true check (id), lat numeric, lon numeric, salt text not null default gen_random_uuid()::text);
insert into m02_private.site_origin(lat,lon) values (null,null);
create table m02_private.travel_quotes (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  expires_at timestamptz not null, address_hash text not null, dest_lat numeric not null, dest_lon numeric not null,
  road_km numeric not null, drive_min numeric not null, quality text not null, ip_hash text, consumed_by_booking bigint);
create unique index quotes_consumed_uq on m02_private.travel_quotes (consumed_by_booking) where consumed_by_booking is not null;
create table m02_private.booking_locations (
  booking_id bigint primary key references public.bookings(id) on delete cascade,
  dest_lat numeric not null, dest_lon numeric not null, origin_drive_min numeric not null, road_km numeric, quality text);
create table m02_private.rate_events (id bigserial primary key, at timestamptz not null default now(), kind text not null, key text not null);
create index rate_events_idx on m02_private.rate_events (kind, key, at desc);
create table m02_private.allowed_transitions (
  event_type text, from_b text, from_p text, from_d text, to_b text, to_p text, to_d text);
insert into m02_private.allowed_transitions values
 ('deposit_verified','pending_payment','unpaid','none','confirmed','paid','held'),
 ('hold_expired','pending_payment','unpaid','none','expired','unpaid','none'),
 ('cancelled_before_payment','pending_payment','unpaid','none','cancelled','unpaid','none'),
 ('late_payment_recorded','expired','unpaid','none','expired','paid','held'),
 ('recovered','expired','paid','held','confirmed','paid','held'),
 ('cancelled_by_customer','confirmed','paid','held','cancelled','paid','forfeited'),
 ('cancelled_by_business','confirmed','paid','held','cancelled','paid','refund_due'),
 ('no_show_recorded','confirmed','paid','held','no_show','paid','forfeited'),
 ('service_completed','confirmed','paid','held','completed','paid','applied'),
 ('refund_decided','expired','paid','held','expired','paid','refund_due'),
 ('refund_decided','cancelled','paid','forfeited','cancelled','paid','refund_due'),
 ('refund_initiated','cancelled','paid','refund_due','cancelled','refund_pending','refund_due'),
 ('refund_initiated','expired','paid','refund_due','expired','refund_pending','refund_due'),
 ('refund_confirmed','cancelled','refund_pending','refund_due','cancelled','refunded','returned'),
 ('refund_confirmed','expired','refund_pending','refund_due','expired','refunded','returned'),
 ('refund_failed','cancelled','refund_pending','refund_due','cancelled','paid','refund_due'),
 ('refund_failed','expired','refund_pending','refund_due','expired','paid','refund_due');

-- RLS + kebenaran
do $$ declare t text; begin
 foreach t in array array['business_settings','services','opening_hours','blocked_dates','policy_versions','payment_ledger','booking_events','schedule_findings'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('alter table public.%I force row level security', t);
  execute format('revoke all on public.%I from anon, authenticated', t);
  execute format('create policy "admin baca" on public.%I for select to authenticated using (public.is_admin())', t);
  execute format('grant select on public.%I to authenticated', t);
 end loop; end $$;
create policy "admin ubah tetapan" on public.business_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant update (hold_minutes, fee_per_km, min_travel_fee, max_radius_km, slot_step_min, min_lead_min, max_advance_days,
  min_buffer_min, est_road_factor, est_speed_kmh, margin_pct, overhead_min, legacy_gap_min, quote_ttl_min, recovery_days, late_grace_min)
  on public.business_settings to authenticated;
create policy "admin ubah perkhidmatan" on public.services for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant update (name, price, deposit, active, sort) on public.services to authenticated;
create policy "admin urus waktu" on public.opening_hours for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin urus sekatan" on public.blocked_dates for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant insert, update, delete on public.opening_hours, public.blocked_dates to authenticated;
grant usage on sequence public.opening_hours_id_seq, public.blocked_dates_id_seq to authenticated;
revoke all on all tables in schema m02_private from public, anon, authenticated;

-- bookings: kebenaran lajur
revoke insert on public.bookings from anon;
grant insert (name, phone, address, km, service, booking_date, booking_time, conditions, notes, price, travel, deposit, status, ref) on public.bookings to anon;
revoke update on public.bookings from authenticated;
grant update (status) on public.bookings to authenticated;
drop policy if exists "anon boleh tambah tempahan" on public.bookings;
create policy "anon boleh tambah tempahan" on public.bookings for insert to anon
  with check (status = 'Menunggu deposit' and engine_version is null);
