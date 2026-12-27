# Pure Serenity Therapy

Repo ini menggunakan Claude Code. Peraturan agen: lihat `CLAUDE.md`.

## Persediaan
1. Pasang Claude GitHub App: https://github.com/apps/claude

## Cara guna
- Buka issue guna templat "Tugasan untuk Claude".

## Simpan tempahan
Guna Supabase: `docs/SETUP-SUPABASE.md`.

## Admin
Halaman `admin.html` (log masuk Supabase Auth). Akses hanya untuk akaun dalam jadual `admin_users`.
Pustaka `lib/supabase.js` ialah supabase-js 2.58.0 (disalin dari npm).

## Nota penyelenggaraan
- Harga pakej, deposit (RM30) dan formula caj perjalanan juga disahkan di pangkalan data (`docs/supabase-validate.sql`). Jika anda ubah di `config.js`, ubah juga fungsi `guard_booking_insert` di Supabase.
- Tempahan "Menunggu deposit" luput selepas 60 minit (enjin M02) dan slot dibuka semula; had 2 tempahan belum bayar bagi satu nombor dan 8 secara global.
- Sandaran harian automatik (`backup-bookings`) ke baldi peribadi `backups` ada dalam repo, tetapi ujian restore dan status sebenar di live belum disahkan. Teruskan muat turun CSV dari halaman admin sekali-sekala sebagai sandaran tambahan.
