-- 020: pemantauan kesihatan sistem (Mapbox, cron, sandaran, tempahan tersangkut).
-- Fungsi edge `health-check` (cron tiap 30 min) membaca health_snapshot(), menguji Mapbox, merekod keadaan melalui health_record()
-- dan menghantar Telegram HANYA bila keadaan berubah (rosak / pulih) atau setiap 6 jam selagi masih rosak.
create table if not exists m02_private.health_state (
  key text primary key, ok boolean not null, detail text,
  since timestamptz not null default now(), checked_at timestamptz not null default now(), last_alert timestamptz);
alter table m02_private.health_state enable row level security;
revoke all on m02_private.health_state from anon, authenticated;

create or replace function public.health_snapshot() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cr jsonb; bk numeric; st bigint;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
      'job', j.jobname, 'last_status', l.status, 'last_end', l.end_time,
      'age_min', case when l.end_time is null then null else round(extract(epoch from (now() - l.end_time)) / 60) end,
      'limit_min', case j.jobname when 'pst-expire-holds' then 20 when 'pst-expiring-reminder' then 20 when 'pst-health-check' then 90 else 2160 end,
      'message', left(coalesce(l.return_message, ''), 120))), '[]'::jsonb)
    into cr
    from cron.job j left join lateral (select d.status, d.end_time, d.return_message from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1) l on true;
  select round(extract(epoch from (now() - max(created_at))) / 3600, 1) into bk from storage.objects where bucket_id = 'backups';
  select count(*) into st from public.bookings where booking_status = 'pending_payment' and hold_expires_at < now() - interval '20 minutes';
  return jsonb_build_object('cron', cr, 'backup_age_h', bk, 'stuck_holds', st,
    'last_check_min', (select round(extract(epoch from (now() - max(checked_at))) / 60, 1) from m02_private.health_state));
end $$;

create or replace function public.health_record(p_key text, p_ok boolean, p_detail text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o m02_private.health_state; alert boolean := false; recovered boolean := false;
begin
  select * into o from m02_private.health_state where key = p_key for update;
  if o.key is null then
    insert into m02_private.health_state(key, ok, detail, last_alert) values (p_key, p_ok, left(p_detail, 200), case when p_ok then null else now() end);
    alert := not p_ok;
  elsif o.ok is distinct from p_ok then
    update m02_private.health_state set ok = p_ok, detail = left(p_detail, 200), since = now(), checked_at = now(), last_alert = now() where key = p_key;
    alert := true; recovered := p_ok;
  else
    alert := (not p_ok) and (o.last_alert is null or o.last_alert < now() - interval '6 hours');
    update m02_private.health_state set detail = left(p_detail, 200), checked_at = now(), last_alert = case when alert then now() else last_alert end where key = p_key;
  end if;
  return jsonb_build_object('alert', alert, 'recovered', recovered);
end $$;

create or replace function public.admin_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', key, 'ok', ok, 'detail', detail, 'since', since, 'checked_at', checked_at) order by ok, key)
                   from m02_private.health_state), '[]'::jsonb);
end $$;

revoke all on function public.health_snapshot(), public.health_record(text, boolean, text), public.admin_health() from public, anon, authenticated;
grant execute on function public.health_snapshot(), public.health_record(text, boolean, text) to service_role;
grant execute on function public.admin_health() to authenticated;

create or replace function m02_private.run_health_check() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/health-check',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 30000);
exception when others then null;
end $$;
revoke all on function m02_private.run_health_check() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'pst-health-check';
select cron.schedule('pst-health-check', '*/30 * * * *', 'select m02_private.run_health_check()');
