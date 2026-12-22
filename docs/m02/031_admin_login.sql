-- 031_admin_login.sql (22 Dis 2026) - VS-05: had cubaan log masuk admin DI PELAYAN
-- Digunakan oleh Edge Function admin-login (supabase/functions/admin-login).
-- 5 kegagalan per emel atau 20 kegagalan per IP dalam 15 minit -> kunci sementara (429).
create schema if not exists m02_private;
create table if not exists m02_private.admin_login_events (
  id bigint generated always as identity primary key,
  email_hash text not null,
  ip_hash text not null,
  at timestamptz not null default now(),
  ok boolean not null default false
);
create index if not exists admin_login_events_at_idx on m02_private.admin_login_events(at desc);
revoke all on table m02_private.admin_login_events from anon, authenticated, public;

create or replace function public.admin_login_check(p_email text, p_ip text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare eh text; ih text; fe int; fi int; fg int; wait int; wg int;
begin
  eh := encode(sha256(convert_to(lower(btrim(coalesce(p_email,''))), 'UTF8')), 'hex');
  ih := encode(sha256(convert_to(coalesce(p_ip,''), 'UTF8')), 'hex');
  select count(*), coalesce(ceil(extract(epoch from (min(at) + interval '15 minutes' - now()))), 0)::int
    into fe, wait from m02_private.admin_login_events
   where not ok and email_hash = eh and at > now() - interval '15 minutes';
  select count(*) into fi from m02_private.admin_login_events
   where not ok and ip_hash = ih and at > now() - interval '15 minutes';
  -- Had GLOBAL bebas-IP (pertahanan berlapis jika header IP dipalsukan / IP berputar).
  select count(*), coalesce(ceil(extract(epoch from (min(at) + interval '10 minutes' - now()))), 0)::int
    into fg, wg from m02_private.admin_login_events
   where not ok and at > now() - interval '10 minutes';
  if fe >= 5 or fi >= 20 or fg >= 50 then
    return jsonb_build_object('allowed', false, 'wait_seconds', greatest(wait, wg, 60));
  end if;
  return jsonb_build_object('allowed', true);
end $$;

create or replace function public.admin_login_record(p_email text, p_ip text, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if random() < 0.02 then delete from m02_private.admin_login_events where at < now() - interval '7 days'; end if;
  insert into m02_private.admin_login_events(email_hash, ip_hash, ok)
  values (encode(sha256(convert_to(lower(btrim(coalesce(p_email,''))), 'UTF8')), 'hex'),
          encode(sha256(convert_to(coalesce(p_ip,''), 'UTF8')), 'hex'), coalesce(p_ok, false));
end $$;

revoke all on function public.admin_login_check(text, text) from anon, authenticated, public;
revoke all on function public.admin_login_record(text, text, boolean) from anon, authenticated, public;
grant execute on function public.admin_login_check(text, text) to service_role;
grant execute on function public.admin_login_record(text, text, boolean) to service_role;
