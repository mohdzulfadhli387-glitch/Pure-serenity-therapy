-- 023: ringkasan harian Telegram jam 8:00 pagi (waktu Malaysia). Satu kali sehari sahaja (had 12 jam) supaya panggilan palsu tidak membanjiri chat.
create table if not exists m02_private.bot_state (key text primary key, at timestamptz not null default now());
alter table m02_private.bot_state enable row level security;
revoke all on m02_private.bot_state from anon, authenticated;

create or replace function public.bot_digest_claim() returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into m02_private.bot_state(key, at) values ('digest', now())
    on conflict (key) do update set at = now() where m02_private.bot_state.at < now() - interval '12 hours';
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.bot_digest_claim() from public, anon, authenticated;
grant execute on function public.bot_digest_claim() to service_role;

create or replace function m02_private.run_digest() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/telegram-bot?digest=1',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 30000);
exception when others then null;
end $$;
revoke all on function m02_private.run_digest() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'pst-daily-digest';
select cron.schedule('pst-daily-digest', '0 0 * * *', 'select m02_private.run_digest()');
