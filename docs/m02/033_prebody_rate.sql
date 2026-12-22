-- 033_prebody_rate.sql (22 Dis 2026) - pusingan 5
-- VS-01: had kadar PRA-BADAN untuk upload-proof (sebelum badan multipart dibaca/diparse).
create or replace function public.claim_proof_slot(p_ip_hash text)
returns boolean language sql volatile security definer set search_path = '' as $$
  -- 30/jam per IP, 60/jam keseluruhan.
  select m02_private.rate_hit('proof_pre_ip', coalesce(p_ip_hash, '?'), 30, interval '1 hour')
     and m02_private.rate_hit('proof_pre_all', 'all', 60, interval '1 hour');
$$;
revoke all on function public.claim_proof_slot(text) from anon, authenticated, public;
grant execute on function public.claim_proof_slot(text) to service_role;

-- VS-02: had log masuk admin TIDAK lagi bergantung pada header IP (tiada input pelanggan).
drop function if exists public.admin_login_check(text, text);
drop function if exists public.admin_login_record(text, text, boolean);
alter table m02_private.admin_login_events alter column ip_hash set default '';
alter table m02_private.admin_login_events alter column ip_hash drop not null;
create or replace function public.admin_login_check(p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare eh text; fe int; fg int; wait int; wg int;
begin
  eh := encode(sha256(convert_to(lower(btrim(coalesce(p_email,''))), 'UTF8')), 'hex');
  select count(*), coalesce(ceil(extract(epoch from (min(at) + interval '15 minutes' - now()))), 0)::int
    into fe, wait from m02_private.admin_login_events
   where not ok and email_hash = eh and at > now() - interval '15 minutes';
  select count(*), coalesce(ceil(extract(epoch from (min(at) + interval '10 minutes' - now()))), 0)::int
    into fg, wg from m02_private.admin_login_events
   where not ok and at > now() - interval '10 minutes';
  if fe >= 5 or fg >= 50 then
    return jsonb_build_object('allowed', false, 'wait_seconds', greatest(wait, wg, 60));
  end if;
  return jsonb_build_object('allowed', true);
end $$;
revoke all on function public.admin_login_check(text) from anon, authenticated, public;
grant execute on function public.admin_login_check(text) to service_role;
create or replace function public.admin_login_record(p_email text, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if random() < 0.02 then delete from m02_private.admin_login_events where at < now() - interval '7 days'; end if;
  insert into m02_private.admin_login_events(email_hash, ip_hash, ok)
  values (encode(sha256(convert_to(lower(btrim(coalesce(p_email,''))), 'UTF8')), 'hex'), '', coalesce(p_ok, false));
end $$;
revoke all on function public.admin_login_record(text, boolean) from anon, authenticated, public;
grant execute on function public.admin_login_record(text, boolean) to service_role;
