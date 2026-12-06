-- 024: pemantauan aliran pelanggan. health_snapshot menambah: enjin hidup?, jam operasi, kod perkhidmatan untuk ujian slot,
-- tuntutan bayar tidak disemak >2 jam, deposit perlu dipulangkan >72 jam.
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
    'last_check_min', (select round(extract(epoch from (now() - max(checked_at))) / 60, 1) from m02_private.health_state),
    'engine_enabled', (select engine_enabled from public.business_settings limit 1),
    'open_hours', (select count(*) from public.opening_hours),
    'service_code', (select code from public.services where active order by id limit 1),
    'unattended_claims', (select count(*) from m02_private.payment_claims c join public.bookings b on b.id = c.booking_id
                           where c.claimed_at < now() - interval '2 hours' and b.booking_status in ('pending_payment', 'expired')),
    'old_refunds', (select count(*) from public.bookings where deposit_disposition = 'refund_due' and cancelled_at < now() - interval '72 hours'));
end $$;
revoke all on function public.health_snapshot() from public, anon, authenticated;
grant execute on function public.health_snapshot() to service_role;
