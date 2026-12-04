-- 009: 2FA (TOTP) benar-benar dikuatkuasakan dalam polisi RLS
--
-- Mendaftar pengesah sahaja tidak melindungi apa-apa: selepas log masuk
-- kata laluan, sesi berada pada aras 'aal1' dan polisi is_admin() masih
-- meluluskannya. Fail ini menjadikan is_admin() menuntut 'aal2' apabila
-- akaun itu sudah mempunyai faktor TOTP yang disahkan.
--
-- Peraturan peralihan yang selamat: jika belum ada faktor disahkan, tingkah
-- laku kekal seperti sebelum ini. Jadi tiada risiko terkunci di luar halaman
-- admin semasa proses pendaftaran dijalankan.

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

-- Semakan
select 'is_admin wujud' as semakan, (to_regprocedure('public.is_admin()') is not null)::text as nilai
union all
select 'anon masih ditolak', (not has_function_privilege('anon','public.is_admin()','execute'))::text
union all
select 'authenticated dibenarkan', has_function_privilege('authenticated','public.is_admin()','execute')::text;
