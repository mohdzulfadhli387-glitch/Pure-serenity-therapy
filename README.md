# Pure Serenity Therapy

Repo ini menggunakan Claude Code. Peraturan agen: lihat `CLAUDE.md`.

## Persediaan
1. Pasang Claude GitHub App: https://github.com/apps/claude

## Cara guna
- Buka issue guna templat "Tugasan untuk Claude".

## Simpan tempahan (Google Sheets)
Lihat `docs/SETUP-SHEETS.md`. Letak URL Web App dalam `sheetUrl` di `config.js`.

Atau guna Supabase: `docs/SETUP-SUPABASE.md`.

## Admin
Halaman `admin.html` (log masuk Supabase Auth). Akses hanya untuk akaun dalam jadual `admin_users`.
Pustaka `lib/supabase.js` ialah supabase-js 2.58.0 (disalin dari npm).
