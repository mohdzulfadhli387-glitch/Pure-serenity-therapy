-- Pure Serenity Therapy: asas akses admin (B1)
-- Jalankan dalam Supabase > SQL Editor SEBELUM docs/m02/006_hardening.sql.
-- Selamat dijalankan berulang kali.
--
-- Menyediakan dua perkara yang sebelum ini dirujuk tetapi tiada dalam repo:
--   1. Jadual public.admin_users  - senarai akaun yang dibenarkan jadi admin.
--   2. Fungsi public.is_admin()   - digunakan oleh semua polisi RLS admin.
--
-- Model keselamatan:
--   - admin_users tidak boleh dibaca/ditulis oleh anon atau authenticated.
--     Hanya service_role dan SQL Editor (peranan postgres) boleh mengubahnya.
--     Jadi tiada sesiapa boleh mendaftarkan dirinya sebagai admin dari laman web.
--   - is_admin() ialah SECURITY DEFINER: ia membaca admin_users sebagai pemilik
--     jadual, dan dihadkan kepada auth.uid() pemanggil sahaja.

-- ===== 1. Jadual admin_users =====
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text,
  note       text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);

-- Jika jadual sudah wujud daripada versi lama (user_id + created_at sahaja),
-- tambah lajur rujukan tanpa menyentuh baris sedia ada.
alter table public.admin_users add column if not exists email text;
alter table public.admin_users add column if not exists note text;

comment on table public.admin_users is
  'Akaun Supabase Auth yang dibenarkan mengakses halaman admin. Urus melalui SQL Editor sahaja.';

alter table public.admin_users enable row level security;
-- Sengaja TIDAK guna FORCE ROW LEVEL SECURITY: is_admin() membaca jadual ini sebagai
-- pemilik jadual (security definer). Dengan FORCE, bacaan itu turut disekat RLS.
alter table public.admin_users no force row level security;
revoke all on public.admin_users from public, anon, authenticated;

create index if not exists admin_users_email_idx on public.admin_users (lower(email));

-- Isi emel untuk baris lama daripada auth.users (rujukan sahaja, boleh diabaikan).
update public.admin_users a
   set email = u.email
  from auth.users u
 where u.id = a.user_id and a.email is null;

-- ===== 2. Fungsi is_admin() =====
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ===== 3. Semakan =====
select to_regprocedure('public.is_admin()') is not null as is_admin_wujud,
       to_regclass('public.admin_users') is not null as admin_users_wujud,
       (select count(*) from public.admin_users) as bilangan_admin;

select a.user_id, coalesce(a.email, u.email) as emel, a.created_at
from public.admin_users a left join auth.users u on u.id = a.user_id;

-- ===== 4. Tambah admin (jalankan sekali sahaja, tukar emel) =====
-- Emel mesti sudah mendaftar dalam Supabase Auth terlebih dahulu.
-- Jika 0 baris dimasukkan, akaun itu belum wujud dalam Auth.
--
-- insert into public.admin_users (user_id, email, note)
-- select u.id, u.email, 'pemilik'
-- from auth.users u
-- where lower(u.email) = lower('ana@email-anda.com')
-- on conflict (user_id) do nothing;
--
-- select * from public.admin_users;

-- ===== 5. Buang admin =====
-- delete from public.admin_users where lower(email) = lower('ana@email-anda.com');
