-- M02 (6): Pengetatan keselamatan
-- Jalankan dalam Supabase SQL Editor. Selamat dijalankan berulang kali.
--
-- Isu yang dibaiki di sini:
--   B4. Kebenaran sisa kepada anon untuk fungsi/skema `private` walaupun polisi
--       muat naik bukti bayaran sudah dibuang.
--   B2. Tiada polisi SELECT untuk `authenticated` pada public.bookings. Tanpa polisi
--       ini, RLS (yang diaktifkan dan dipaksa) menyebabkan halaman admin tidak dapat
--       membaca tempahan langsung. Polisi hanya dicipta jika belum ada.

-- ===== B4: cabut kebenaran sisa =====
revoke execute on function private.proof_upload_allowed() from anon;
revoke usage on schema private from anon;

-- ===== B2: polisi baca tempahan untuk admin =====
-- Bergantung pada public.is_admin() yang mesti lulus semakan dalam langkah B1.
do $$
begin
  if to_regprocedure('public.is_admin()') is null then
    raise notice 'LANGKAH DILANGKAU: public.is_admin() tiada. Selesaikan B1 dahulu.';
    return;
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'bookings' and cmd = 'SELECT'
  ) then
    create policy "admin baca tempahan" on public.bookings
      for select to authenticated using (public.is_admin());
    raise notice 'Polisi "admin baca tempahan" dicipta.';
  else
    raise notice 'Polisi SELECT pada public.bookings sudah wujud - tidak diubah.';
  end if;
end $$;

-- ===== Semakan selepas jalan (B1 + B2) =====
-- 1) Adakah fungsi is_admin wujud?
select to_regprocedure('public.is_admin()') is not null as is_admin_wujud;
-- 2) Adakah jadual admin_users wujud, dan siapa di dalamnya?
select to_regclass('public.admin_users') is not null as admin_users_wujud;
-- 3) Semua polisi pada bookings
select policyname, cmd, roles::text, qual
from pg_policies where schemaname = 'public' and tablename = 'bookings'
order by cmd, policyname;
