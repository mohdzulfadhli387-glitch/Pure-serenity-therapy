# Audit penuh (6 Dis 2026)

Kaedah: penasihat keselamatan dan prestasi Supabase, semakan hak (grant) dan polisi RLS terus pada pangkalan data live, imbasan rahsia dalam repo, ujian pelayar (Playwright) pada semua halaman, semakan kod Edge Function.

## Lulus
- **Hak awam:** anon hanya boleh panggil 7 fungsi yang memang untuk pelanggan (`create_booking`, `get_slots`, `get_catalog`, `check_booking_status`, `report_paid`, `request_booking_action`, `legacy_insert_allowed`). Skema `m02_private`: 0 fungsi dan 0 jadual boleh diakses anon.
- **Fungsi admin:** kesemua 15 fungsi `admin_*` menyemak `is_admin()` di dalamnya.
- **RLS:** semua jadual `public` mempunyai RLS (dikuatkuasakan, kecuali `admin_users` tanpa hak langsung). `authenticated` tiada hak DELETE pada `bookings`; data pelanggan tidak boleh dibaca anon.
- **Storan:** baldi `backups` dan `payment-proofs` peribadi. `backups` tiada polisi (hanya service role).
- **Rahsia:** tiada `.env`, kunci rahsia atau token Telegram dalam repo atau sejarah git. Hanya token Mapbox `pk.` (awam, dibenarkan).
- **XSS:** `innerHTML` hanya menerima rentetan tetap, bukan data pelanggan.
- **Pelayar:** `index`, `semak`, `dasar`, `admin`: tiada ralat konsol, tiada fail rosak, tiada skrol mendatar pada 390 px.
- **Edge Function awam** (`health-check`, `notify-admin`, `backup-bookings`, `telegram-bot`): semuanya idempotent atau dihadkan kadar atau berpengepala rahsia; `backup-bookings` hanya memulangkan bilangan baris. Cron: 6 kerja aktif.

## Dibaiki dalam audit ini
- `telegram-bot` kini menuntut `from.id` DAN `chat.id` sama dengan chat admin (pertahanan berlapis jika bot dimasukkan ke kumpulan).

## Terbuka (keutamaan)
1. **Leaked password protection** dimatikan (Supabase Auth). Tindakan pemilik: hidupkan. Risiko rendah (hanya akaun admin).
2. **Token bot Telegram** pernah kelihatan dalam tangkapan skrin. Cadangan `/revoke` di BotFather, kemudian kemas kini rahsia `TELEGRAM_BOT_TOKEN`. Bot kini boleh sahkan deposit dan batal tempahan, jadi risiko kini lebih tinggi daripada sebelum ini. KEUTAMAAN TINGGI.
3. **Polisi storan "admin padam bukti"** membenarkan admin memadam fail resit pembayaran. Bercanggah dengan semangat "jangan padam". Cadangan: gugurkan polisi (perlu kebenaran pemilik, tidak diubah).
4. **`pg_net` dalam skema `public`** (amaran). Memindahkan boleh merosakkan pemicu sedia ada; ditangguh, risiko rendah.
5. Prestasi (INFO, abaikan pada skala ini): indeks untuk 2 kunci asing, polisi permisif berganda pada `blocked_dates`/`opening_hours`, indeks `bookings_slot_idx` tidak digunakan.

## Had audit
Tidak diuji: beban sebenar, peranti sebenar, mesej Telegram untuk batal/refund dan butang Ya/Tidak (hanya logik pangkalan data diuji), ralat pada satu telefon pelanggan, bayaran gagal di bank (deposit manual di luar sistem).
