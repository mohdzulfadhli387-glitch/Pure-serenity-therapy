-- 037_rate_multidim.sql (Fasa 1 hardening staging)
-- Had kadar berbilang dimensi (IP + identiti/tindakan + siling global kecemasan)
-- supaya satu pelaku tidak boleh menghabiskan kuota global untuk semua orang.
--
-- 0) m02_private.rate_hit: tambah kunci advisory per (kind,key) supaya semakan
--    kira-lalu-masuk adalah atomik di bawah permintaan serentak.
-- 1) admin_login_reserve/admin_login_finish: emel (5 gagal/15 min) + IP pelayan
--    (10 gagal/15 min) + siling global kecemasan 200 gagal/10 min. Setiap cubaan
--    ditempah (INSERT) secara bersiri SEBELUM kata laluan disemak, jadi letusan
--    serentak tidak boleh memintas had. Sesi berjaya menandakan baris ok=true.
--    Edge admin-login menghantar p_ip_hash daripada cf-connecting-ip.
-- 2) claim_quote_slot: had per-IP (5/min, 20/jam, 60/hari) disemak DAHULU, kemudian
--    siling global (30/min, 200/jam, 400/hari). Satu IP tidak boleh menghabiskan
--    bajet global Mapbox. claim_quote_budget() (global sahaja) dibuang.
--
-- Nota deploy: fungsi admin_login_* dan claim_quote_budget() berubah; deploy Edge
-- admin-login dan travel-quote bersama migrasi ini. create_booking (book_phone 5/j,
-- book_ip 20/j, book_all 200/j) dan fungsi bukti bayaran (had per-rujukan + global)
-- sudah berdimensi berbilang; satu telefon/IP tidak boleh menghabiskan had global.

-- ===== 0. Penghad atomik =====
create or replace function m02_private.rate_hit(p_kind text, p_key text, p_limit int, p_window interval) returns boolean
language plpgsql set search_path = '' as $$
declare n int;
begin
  -- Kunci transaksi per (kind,key): transaksi serentak menunggu giliran, jadi
  -- kiraan selepas INSERT melihat baris yang sudah commit. Kunci dilepaskan pada commit.
  perform pg_advisory_xact_lock(hashtext(p_kind || ':' || p_key));
  if random() < 0.02 then delete from m02_private.rate_events where at < now() - interval '7 days'; end if;
  insert into m02_private.rate_events(kind, key) values (p_kind, p_key);
  select count(*) into n from m02_private.rate_events where kind = p_kind and key = p_key and at > now() - p_window;
  return n <= p_limit;
end $$;

-- ===== 1. Admin login =====
drop function if exists public.admin_login_check(text);
drop function if exists public.admin_login_check(text, text);
drop function if exists public.admin_login_record(text, boolean);
drop function if exists public.admin_login_record(text, text, boolean);

create or replace function public.admin_login_reserve(p_email text, p_ip_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare eh text; ih text; fe int; fi int; fg int; wait int; wi int; wg int; eid bigint;
begin
  eh := encode(sha256(convert_to(lower(btrim(coalesce(p_email,''))), 'UTF8')), 'hex');
  ih := coalesce(nullif(p_ip_hash,''), '?');
  -- Satu kunci global kecil: semua cubaan log masuk admin ditempah bersiri.
  perform pg_advisory_xact_lock(hashtext('admin_login_events'));
  select count(*), coalesce(ceil(extract(epoch from (min(at) + interval '15 minutes' - now()))), 0)::int
    into fe, wait from m02_private.admin_login_events
   where not ok and email_hash = eh and at > now() - interval '15 minutes';
  select count(*), coalesce(ceil(extract(epoch from (min(at) + interval '15 minutes' - now()))), 0)::int
    into fi, wi from m02_private.admin_login_events
   where not ok and ip_hash = ih and at > now() - interval '15 minutes';
  select count(*), coalesce(ceil(extract(epoch from (min(at) + interval '10 minutes' - now()))), 0)::int
    into fg, wg from m02_private.admin_login_events
   where not ok and at > now() - interval '10 minutes';
  if fe >= 5 or fi >= 10 or fg >= 200 then
    return jsonb_build_object('allowed', false, 'wait_seconds', greatest(wait, wi, wg, 60));
  end if;
  if random() < 0.02 then delete from m02_private.admin_login_events where at < now() - interval '7 days'; end if;
  insert into m02_private.admin_login_events(email_hash, ip_hash, ok)
  values (eh, ih, false) returning id into eid;
  return jsonb_build_object('allowed', true, 'event_id', eid);
end $$;

create or replace function public.admin_login_finish(p_id bigint, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update m02_private.admin_login_events set ok = coalesce(p_ok, false) where id = p_id;
end $$;

revoke all on function public.admin_login_reserve(text, text) from anon, authenticated, public;
revoke all on function public.admin_login_finish(bigint, boolean) from anon, authenticated, public;
grant execute on function public.admin_login_reserve(text, text) to service_role;
grant execute on function public.admin_login_finish(bigint, boolean) to service_role;

-- ===== 2. Travel quote / Mapbox budget =====
drop function if exists public.claim_quote_budget();

create or replace function public.claim_quote_slot(p_ip_hash text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare k text := coalesce(nullif(p_ip_hash, ''), '?');
begin
  -- Per-IP dahulu: penolakan di sini tidak menggunakan bajet global.
  if not m02_private.rate_hit('quote_pre_ip_min', k, 5, interval '1 minute') then return false; end if;
  if not m02_private.rate_hit('quote_pre_ip_hour', k, 20, interval '1 hour') then return false; end if;
  if not m02_private.rate_hit('quote_pre_ip_day', k, 60, interval '1 day') then return false; end if;
  -- Siling kos global (semua pelawat) sebagai benteng kecemasan.
  if not m02_private.rate_hit('quote_global_min', 'all', 30, interval '1 minute') then return false; end if;
  if not m02_private.rate_hit('quote_pre_all', 'all', 200, interval '1 hour') then return false; end if;
  if not m02_private.rate_hit('quote_global_day', 'all', 400, interval '1 day') then return false; end if;
  return true;
end $$;

revoke all on function public.claim_quote_slot(text) from public, anon, authenticated;
grant execute on function public.claim_quote_slot(text) to service_role;
