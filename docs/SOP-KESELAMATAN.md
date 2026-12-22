# SOP keselamatan dan operasi
Perkhidmatan: urutan tradisional khas wanita di rumah pelanggan.
Kemas kini: 15 Disember 2026 (v2). Dokumen ini untuk kegunaan pemilik dan admin.

## 1. Data pelanggan tidak boleh dipadam

- Panel admin **tiada butang padam** untuk tempahan, dan memang tidak sepatutnya ada.
- Untuk membatalkan tempahan, guna butang **Batal** atau **Batal tempahan**. Status bertukar kepada `cancelled`, tetapi baris tempahan, sebab dan keseluruhannya dikekalkan.
- Jangan padam atau ubah baris `bookings` secara terus di Supabase (SQL / Table Editor). Semua perubahan mesti melalui butang admin supaya jejak audit kekal.
- Jangan cuba kosongkan jadual (`TRUNCATE` atau `DELETE`). Pangkalan data sudah menghalangnya dengan pengawal `guard_no_truncate`, dan hak `DELETE` telah dibuang daripada akaun admin.
- Data peribadi (nama, telefon, alamat, catatan kesihatan) ditukar kepada `[dipadam]` secara automatik 90 hari selepas tempahan selesai atau dibatalkan (fungsi `purge_expired_data`, dijalankan oleh **Jalankan penyelenggaraan** dan cron harian). Rujukan dan jumlah bayaran dikekalkan untuk rekod kewangan.
- Jika pelanggan meminta data peribadi dipadam lebih awal: sahkan identiti melalui telefon, catat permintaan itu, dan rujuk kepada pemilik. Hanya pemilik yang boleh buat pemadaman awal di Supabase, dan hanya pada ruang data peribadi (bukan baris tempahan).
- Jangan muat turun CSV atau tangkap layar data pelanggan ke telefon peribadi. Jika perlu untuk kerja, padam fail itu selepas siap.
- Sandaran harian dalam baldi peribadi `backups` (Supabase Storage) mengandungi data peribadi pelanggan. Jangan muat turun atau kongsi.

## 2. Sebelum tempahan disahkan

- Semak butiran tempahan di admin: nama, telefon, alamat, catatan kesihatan.
- Buka **Lihat bukti bayaran** (pautan sah 5 minit). Pastikan jumlah RM30 diterima dan rujukan pembayaran sepadan dengan rujukan tempahan.
- Jangan tekan **Sahkan deposit** tanpa bukti bayaran. Jika pelanggan menekan "Saya dah bayar deposit" tetapi tiada resit, telefon atau WhatsApp pelanggan untuk minta resit dahulu.
- Pelanggan mesti menandakan tempahan adalah untuk wanita (kotak pada borang). Jika pemesan jelas bukan wanita atau tidak jelas, telefon dahulu sebelum sahkan deposit. Jika tidak sesuai, guna **Kami batal** (deposit dipulangkan).
- Alamat di luar lingkungan 25 km tidak diterima oleh sistem.

## 3. Hari servis

- Beritahu seorang kenalan: nama pelanggan (rujukan), alamat, masa mula dan masa dijangka siap. Kongsi pautan lokasi.
- Hantar mesej "sampai" dan "selesai" kepada kenalan tersebut.
- Pastikan ada sekurang-kurangnya seorang lagi wanita dewasa di rumah semasa sesi, jika boleh.
- Berhenti dan tinggalkan lokasi jika rasa tidak selamat atau diminta perkara di luar perkhidmatan. Tiada sebab diperlukan.

## 4. Tanda amaran

Permintaan di luar perkhidmatan, mesej tidak sopan, alamat berubah di saat akhir, tiada sesiapa di rumah, pelanggan mabuk. Tindakan: batal sesi, catat ringkas dalam admin, **Sekat nombor** pada kad tempahan.

## 5. Sekat nombor

- Di admin, pada kad tempahan, tekan **Sekat nombor**. Nombor itu tidak boleh menempah lagi dalam talian; pelanggan nampak mesej neutral: "Sila hubungi kami melalui telefon."
- Senarai nombor disekat dan butang **Buang sekatan** ada di panel admin.
- Simpan sebab yang ringkas. Jangan simpan butiran peribadi tambahan.

## 6. Pembatalan dan bayaran balik

- Sistem mengira polisi 24 jam secara automatik: batal 24 jam atau lebih sebelum sesi = deposit dipulangkan; kurang 24 jam = deposit tidak dikembalikan.
- Jika kita yang membatalkan (contohnya terapis sakit), pilih **Kami batal** supaya deposit dipulangkan.
- Selepas bayaran balik dibuat dalam aplikasi bank, tekan **Sahkan bayaran balik** dan isi rujukan bank. Rekod ini tidak boleh dipadam; jika tersilap, catat pembetulan dalam nota.

## Pengesahan pemanggil Edge Function (CRON_SECRET)
`backup-bookings`, `health-check` dan `notify-admin` menyemak header `x-cron-secret` terhadap rahsia fungsi `CRON_SECRET`.
STATUS: AKTIF sejak 21 Dis 2026 (rahsia `cron_secret` dalam Vault, `CRON_SECRET` dalam Edge Secrets, 7 fungsi DB menghantar header). Langkah di bawah untuk rujukan / pusingan semula rahsia.
1. Simpan rahsia rawak dalam Vault Supabase (`select vault.create_secret('<rawak>', 'cron_secret')`).
2. Kemas kini fungsi pemanggil (`m02_private.nightly_backup`, `run_health_check`, pemicu/cron yang memanggil `notify-admin`) supaya `headers` menambah `'x-cron-secret'` daripada vault.
3. Tetapkan `CRON_SECRET` yang sama di Edge Functions > Secrets, kemudian deploy ketiga-tiga fungsi.
Jangan tetapkan `CRON_SECRET` sebelum langkah 2, atau notifikasi/sandaran akan ditolak (401).

## Pembaikan imbasan 22 Dis 2026 (030_keamanan.sql)
- `authorized()` dalam backup-bookings/health-check/notify-admin kini GAGAL-TUTUP: jika `CRON_SECRET` tiada, fungsi balas 503 `not_configured`.
- `telegram-bot` `?info/?digest/?setup` wajib `x-cron-secret`; `m02_private.run_digest()` menghantarnya.
- Token tempahan: `bookings.access_token` (32 aksara hex rawak) dipulangkan oleh `create_booking` sebagai `token`. Wajib untuk `attach_proof`, `report_paid`, `request_booking_action` (parameter `p_token`). Pelanggan nampak "Kod tempahan" selepas menempah; pelayar simpan dalam sessionStorage `pst_tok_<ref>` (tamat bila tab ditutup; lihat pusingan 6).
- Resit: bucket `payment-proofs` had 5 MB + jenis (JPG/PNG/WebP/PDF), dan `attach_proof` menyemak semula saiz/jenis metadata objek di pelayan (`file_invalid`).
- `travel-quote`: GPS pelanggan hanya diterima jika dalam 2 km daripada lokasi alamat yang digeokod (`address_gps_mismatch`).
- `admin.js`: had 5 cubaan log masuk (60s, berganda hingga 15 min); tukar status guna `.eq("status", r.status)` (semakan serentak).
- `config.js`: kunci awam ditulis biasa (tiada split/join); dikecualikan dalam `.gitleaks.toml` dengan sebab.

## Pembaikan imbasan 22 Dis 2026 — pusingan 2 (VS-01…VS-07)

- **VS-01 (kunci awam dalam config.js)**: bukan rahsia; audit RLS penuh dalam `docs/AUDIT-RLS-2026-12-22.md`
  (semua jadual public ber-RLS, tiada polisi baca anon, bucket peribadi, laluan insert lama dimatikan oleh `engine_enabled=true`).
- **VS-02 (IP spoof)**: `travel-quote` hanya menerima `cf-connecting-ip` (ditetapkan Cloudflare; pelanggan yang cuba
  menghantar header itu ditolak 403 oleh Cloudflare). Tiada fallback `x-forwarded-for`; tiada header → 400.
- **VS-03 (GPS pintas alamat tidak jelas)**: `conf === "low"` kini ditolak (`address_unclear`) WALAUPUN GPS dihantar.
- **VS-04 (perbandingan masa-tetap token Telegram)**: semakan `x-telegram-bot-api-secret-token` guna `timingSafe()`.
- **VS-05 (had cubaan log masuk di pelayan)**: Edge Function `admin-login` (verify_jwt=false) menyemak
  `public.admin_login_check` (5 gagal/emel atau 20 gagal/IP dalam 15 min → 429 `locked`) sebelum memanggil
  `/auth/v1/token`; kegagalan direkod oleh `admin_login_record`. `admin.js` log masuk melalui fungsi ini sahaja.
  (Supabase Auth Hook `hook_password_verification_attempt` tidak tersedia pada pelan ini - 402 entitlement_required.)
  Migrasi: `docs/m02/031_admin_login.sql`.
- **VS-06/VS-07**: telah dibaiki dalam commit 788281f (token tempahan `p_token` wajib untuk `attach_proof`/`report_paid`/
  `request_booking_action`; `attach_proof` menyemak saiz/mime objek storan di pelayan).

## Pembaikan imbasan 22 Dis 2026 — pusingan 3 (VS-01…VS-04)

- **VS-01 (admin-login tanpa semakan admin)**: `admin-login` kini menyemak `public.admin_users` dengan
  service role selepas kata laluan sah. Bukan admin → 403 `not_admin`, sesi GoTrue dibatalkan (`/auth/v1/logout`),
  token tidak dipulangkan. `admin.js` memaparkan "Akaun ini bukan akaun admin."
- **VS-02 (muat naik resit hanya disemak di JS)**: Edge Function baharu `upload-proof` mengesahkan
  `proof_upload_check` (ref+telefon+token), had kadar `proof_upload_allowed` (<40/jam), saiz 1..5 MB, dan
  **magic bytes** (JPG/PNG/WebP/PDF), kemudian memuat naik dengan service role dan memanggil `attach_proof`.
  Polisi `anon muat naik bukti` dibuang; `attach_proof` boleh dipanggil `service_role` sahaja.
  `engine.js` menghantar FormData ke `upload-proof` (semakan JS kekal untuk UX sahaja). Migrasi: `docs/m02/032_proof_upload_budget.sql`.
- **VS-03 (kunci anon dalam config.js)**: kekal sebagai reka bentuk awam; bukti keselamatan RLS dalam
  `docs/AUDIT-RLS-2026-12-22.md`. Disyorkan ditanda "accepted / false positive" oleh pemilik repo dalam Vuln Scanner.
- **VS-04 (had kos Mapbox ikut IP)**: `travel-quote` kini memanggil `claim_quote_budget()` (global: 30/minit,
  400/hari, bukan ikut IP) SEBELUM `claim_quote_slot` (30/jam per IP, 200/jam global) dan sebelum sebarang panggilan Mapbox.

## Pembaikan imbasan 22 Dis 2026 — pusingan 4 (VS-01…VS-03)

- **VS-02 (had saiz bergantung Content-Length)**: `upload-proof` tidak lagi memanggil `req.formData()` terus.
  Badan dibaca sebagai aliran melalui `readCapped()` dengan siling keras (5 MB + 64 KB); bait lebihan
  tidak disimpan dalam memori dan aliran dihentikan pada 32 MB. Ujian: fail 5.2 MB / 8 MB → 413 pantas.
- **VS-03 (header IP proksi di admin-login)**: wajib ada `cf-connecting-ip` DAN `cf-ray` (Cloudflare menolak
  pelanggan yang membawa CF-Connecting-IP sendiri), tiada fallback x-forwarded-for; ditambah had GLOBAL
  bebas-IP dalam `admin_login_check`: 50 kegagalan / 10 minit untuk semua IP (selain 5/emel, 20/IP per 15 min).
- **VS-01 (kunci awam dalam config.js)**: `config.js` kini guna kunci **publishable** Supabase
  (`sb_publishable_...`, direka untuk pelayar; bukan lagi JWT anon), dan dinamakan `publishableKey`.
  Keselamatan tetap bergantung pada RLS/RPC (rujukan: `docs/AUDIT-RLS-2026-12-22.md`).

## Pembaikan imbasan 22 Dis 2026 — pusingan 5 (VS-01, VS-02)

- **VS-01 (kerja mahal sebelum semakan auth/kadar di upload-proof)**: `ref`/`phone`/`token` dahulu dihantar dalam query string (kini melalui header — lihat pusingan 6) dan disemak SEBELUM badan multipart dibaca: had kadar pra-badan `claim_proof_slot()`
  (30/jam per IP, 60/jam keseluruhan) → kemudian `proof_upload_check()` (token tempahan sah) → BARU
  `readCapped()` + parse multipart. Permintaan dengan token palsu ditolak 403 tanpa membaca badan.
- **VS-02 (had log masuk bergantung header IP)**: `admin-login` tidak lagi membaca `cf-connecting-ip`/`cf-ray`
  sama sekali. Had kadar kini 100% bebas input pelanggan: 5 kegagalan / 15 minit per emel + 50 kegagalan /
  10 minit GLOBAL untuk semua cubaan (`admin_login_check(p_email)`, `admin_login_record(p_email, p_ok)`).
  Migrasi: `docs/m02/033_prebody_rate.sql`.

## Pembaikan imbasan 22 Dis 2026 — pusingan 6 (VS-01…VS-03)

- **VS-01 (token tempahan kekal dalam localStorage)**: token kini disimpan dalam **sessionStorage**
  (`pst_tok_<ref>`) — hilang apabila tab ditutup; kunci localStorage lama dipadam. `semak.html` membaca
  daripada sessionStorage.
- **VS-02 (token/telefon dalam URL)**: `upload-proof` kini membaca `x-proof-ref`, `x-proof-phone`,
  `x-proof-token` daripada **header permintaan** — tiada rahsia dalam query string, log URL, sejarah
  pelayar atau Referer. `engine.js` dikemas kini (header CORS dibenarkan).
- **VS-03 (had kadar ikut header IP)**: `claim_proof_slot(p_ref)` tidak lagi menggunakan sebarang
  header IP; kunci ialah hash rujukan tempahan (10/jam) + had global 150/jam, disemak sebelum badan
  dibaca. Migrasi: `docs/m02/034_token_storage_headers.sql`.
