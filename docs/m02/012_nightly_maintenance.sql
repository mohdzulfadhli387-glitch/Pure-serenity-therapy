-- Dieksport daripada migrasi live `m02_012_nightly_maintenance` (20261204153701).
create extension if not exists pg_cron;

create or replace function m02_private.nightly_maintenance() returns jsonb
language plpgsql set search_path = '' as $$
declare e int; p jsonb; a int;
begin
  perform m02_private.lock_schedule();
  e := m02_private.expire_stale();
  p := m02_private.purge_expired_data();
  a := m02_private.run_audit((now() at time zone 'Asia/Kuala_Lumpur')::date, (now() at time zone 'Asia/Kuala_Lumpur')::date + 60);
  return jsonb_build_object('expired', e, 'purged', p, 'violations', a);
end $$;
revoke all on function m02_private.nightly_maintenance() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'pst-nightly-maintenance';
select cron.schedule('pst-nightly-maintenance', '0 19 * * *', 'select m02_private.nightly_maintenance()');
