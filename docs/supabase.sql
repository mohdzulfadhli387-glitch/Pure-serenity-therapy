-- Pure Serenity Therapy: jadual tempahan (jalankan dalam Supabase > SQL Editor)
create table if not exists public.bookings (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 100),
  phone text not null check (char_length(phone) between 6 and 30),
  address text check (char_length(address) <= 300),
  km numeric check (km >= 0 and km <= 1000),
  service text check (char_length(service) <= 100),
  booking_date text check (char_length(booking_date) <= 20),
  booking_time text check (char_length(booking_time) <= 10),
  conditions text check (char_length(conditions) <= 300),
  notes text check (char_length(notes) <= 500),
  price numeric check (price >= 0 and price <= 100000),
  travel text check (char_length(travel) <= 60),
  deposit numeric check (deposit >= 0 and deposit <= 100000),
  status text not null default 'Menunggu deposit'
);

alter table public.bookings enable row level security;

-- Orang ramai (anon key) hanya boleh MENAMBAH. Tiada baca/ubah/padam.
drop policy if exists "anon boleh tambah tempahan" on public.bookings;
create policy "anon boleh tambah tempahan" on public.bookings
  for insert to anon
  with check (status = 'Menunggu deposit');
