-- 035_mfa_aal2.sql (Fasa 1 hardening staging)
-- Pulihkan keperluan MFA/aal2 dalam public.is_admin() seperti 009_mfa_aal.sql.
-- Peraturan peralihan selamat dikekalkan: jika akaun admin belum mempunyai faktor
-- TOTP yang disahkan, aal1 masih dibenarkan supaya staging dummy tidak terkunci.
-- Sebaik sahaja faktor disahkan wujud, semua RPC/polisi admin menuntut sesi aal2.
--
-- Nota: 017_no_mfa_admin_notify.sql pernah memadam faktor dan menggugurkan syarat ini.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()))
     and (
       coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
       or not exists (
         select 1 from auth.mfa_factors f
         where f.user_id = (select auth.uid()) and f.status = 'verified'
       )
     );
$$;

-- Hadkan hak laksana: cabut daripada public/anon, beri hanya peranan yang perlu.
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- Semakan (anon/public ditolak, intended roles dibenarkan)
select 'is_admin wujud' as semakan, (to_regprocedure('public.is_admin()') is not null)::text as nilai
union all
select 'public ditolak', (not has_function_privilege('public','public.is_admin()','execute'))::text
union all
select 'anon ditolak', (not has_function_privilege('anon','public.is_admin()','execute'))::text
union all
select 'authenticated dibenarkan', has_function_privilege('authenticated','public.is_admin()','execute')::text
union all
select 'service_role dibenarkan', has_function_privilege('service_role','public.is_admin()','execute')::text;
