# Simpan tempahan ke Supabase (percuma)

1. Daftar di supabase.com (boleh guna akaun GitHub), tekan **New project**. Pilih region Singapore, letak kata laluan database (simpan).
2. Menu kiri **SQL Editor** > New query. Tampal isi `docs/supabase.sql`, tekan **Run**. Jadual `bookings` siap.
3. **Project Settings > API**. Salin **Project URL** dan kunci **anon public**.
   (Jangan guna `service_role`: itu rahsia penuh.)
4. Letak dalam `config.js`: `supabase: { url: "...", publishableKey: "sb_publishable_..." }` (kunci awam "publishable" Supabase dari Dashboard → Settings → API Keys; kunci legacy `anon` JWT juga berfungsi tetapi tidak lagi digunakan), commit dan push ke `main`.
5. Lihat tempahan: **Table Editor > bookings** (boleh dibuka di telefon).

## Keselamatan
- Kunci anon memang public. Row Level Security membenarkan orang ramai hanya **menambah** baris. Tiada sesiapa boleh membaca data tanpa log masuk akaun anda.
- Jangan matikan RLS pada jadual `bookings`.

## Nota percuma
Projek percuma Supabase **dijeda selepas ~7 hari tiada aktiviti**. Jika dijeda, tekan Restore di dashboard. Tempahan yang masuk semasa dijeda gagal disimpan. Minta pelanggan telefon untuk tempahan manual sementara menunggu Supabase dihidupkan semula.
