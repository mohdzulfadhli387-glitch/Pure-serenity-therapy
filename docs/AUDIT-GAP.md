# Audit gap, loophole dan penambahbaikan (2026-12-06)
Berasaskan kod repo, konfigurasi Supabase live (baca sahaja) dan penasihat keselamatan Supabase. Jadual `bookings` live kosong (0 baris), jadi perubahan skema selamat dibuat sekarang. Tiada eksploitasi dijalankan pada sistem live; item bertanda *analisis kod* belum dibuktikan.

## A. Loophole (betulkan sebelum buka kepada pelanggan)
> **Status 2026-12-06:** item 1 dan 2 DITUTUP melalui `docs/m02/016_close_legacy_limit_holds.sql` (migrasi `m02_016`, diuji tempatan dan disahkan live). Item 3 masih terbuka.

1. **Laluan tempahan lama masih terbuka.** Polisi `anon boleh tambah tempahan` (`status='Menunggu deposit' AND engine_version IS NULL`) membenarkan sesiapa POST terus ke `/rest/v1/bookings` walaupun enjin aktif. Di laluan ini: `km` ditentukan penghantar (caj perjalanan boleh dipalsukan, contoh km=0), alamat tidak disahkan, terma tidak direkod. Baris lama tiada `start_ts`, jadi enjin M02 tidak nampak dan boleh menempah slot yang sama (*analisis kod*: `evaluate_slot` dan constraint `bookings_no_overlap` hanya guna `start_ts`). Risiko double-booking silang. **Pembetulan:** hadkan polisi supaya hanya terpakai bila `engine_enabled = false`.
2. **Sabotaj slot (slot hoarding).** Tempahan palsu menahan slot 180 minit. Had 5 per telefon dan 20 per IP sejam tidak menghalang penyerang yang menukar nombor/IP, dan telefon tidak disahkan. Dengan seorang therapist, beberapa tempahan palsu boleh menutup sehari. **Pembetulan:** pendekkan hold (cadangan 45 hingga 60 minit), had global tempahan belum bayar aktif, amaran admin bila banyak hold serentak, kemudian pengesahan telefon jika berlaku.
3. **Akaun admin lemah.** 2FA tidak aktif (pilihan anda), perlindungan kata laluan bocor mati (penasihat Supabase), satu akaun admin. Admin memegang nama, telefon, alamat, kesihatan. **Pembetulan:** hidupkan perlindungan kata laluan bocor, kata laluan panjang unik, sekurang-kurangnya akaun pemulihan kedua.

## B. Gap operasi
> **Status 2026-12-06:** item 4 (notifikasi Telegram), 5 (halaman `semak.html`), 7 (sandaran harian ke baldi peribadi `backups`) dan 10 (senarai sekat + `docs/SOP-KESELAMATAN.md` + kotak pengesahan wanita) DIBUAT. Peringatan hold hampir luput (Telegram) juga ada. Item 6, 8 (pemantauan), 9 dan perlindungan kata laluan bocor masih terbuka.

4. **Tiada notifikasi tempahan baharu kepada admin** (sistem notifikasi dibuang). Deposit dibayar tetapi admin tidak tahu, hold luput dan slot dilepaskan. Ada pemulihan 14 hari, tetapi pelanggan tetap menunggu. Cadangan: Telegram bot atau emel melalui Edge Function ketika tempahan masuk.
5. **Pelanggan tiada cara semak status.** Tiada halaman semak (rujukan + telefon), tiada pembatalan atau tukar jadual sendiri. Cadangan: RPC baca-sahaja berkadar terhad untuk semak status, dan pautan WhatsApp siap mesej untuk batal atau tukar.
6. **Peringatan masih manual** (wa.me). Penghantaran automatik perlu WhatsApp Business API.
7. **Tiada sandaran.** Pelan percuma tiada sandaran. Cadangan: Supabase Pro (PITR) atau eksport berjadual; data mengandungi PII, simpan terenkripsi.
8. **Tiada pemantauan.** Kegagalan cron, Edge Function `travel-quote` atau kuota Mapbox tidak memberi amaran. Fungsi gagal tertutup, jadi pelanggan tidak boleh menempah; tiada jalan balik selain WhatsApp. Cadangan: semakan kesihatan berkala dan mesej "tempah melalui WhatsApp" yang jelas bila sebut harga gagal.
9. **Masa perjalanan antara tempahan** guna buffer tetap 45 minit. Jarak sebenar antara dua alamat boleh lebih lama; M02 ada `evaluate_slot` dengan anggaran pemanduan, tetapi perlu dipastikan ia mencukupi untuk kawasan anda.

## C. Keselamatan pelanggan dan therapist (perniagaan wanita ke rumah)
10. Tiada senarai sekat (`blocked_customers` dalam pelan belum dibina), tiada protokol daftar masuk/keluar, tiada saringan jenis pelanggan. Cadangan: medan "tempahan untuk diri sendiri (wanita)" bersama hak admin menolak dan memulangkan deposit, senarai sekat mengikut telefon, SOP daftar masuk therapist.
11. Tiada pengesahan identiti pelanggan. Cadangan: pengesahan telefon (OTP) hanya jika sabotaj berlaku, kerana kos dan geseran.

## D. PDPA
12. Data kesihatan (`conditions`, `notes`) ialah data sensitif. Persetujuan ada pada borang; semak `dasar.html` sebut tujuan, tempoh simpanan (`purge_expired_data`) dan cara pelanggan minta akses/padam. Tiada log akses admin; cadangan: jadual audit untuk baca data pelanggan.

## E. Kualiti dan ujian
13. Ujian serentak dan polisi hanya skrip tempatan manual; GitHub Actions dilarang oleh CLAUDE.md. Cadangan: ujian hujung-ke-hujung dengan Playwright (pelayar dipasang) sebelum setiap perubahan besar.
14. Edge Function `ALLOWED_ORIGINS` lalai kepada laman GitHub Pages; jika guna domain sendiri, kemas kini secret.
15. Penasihat Supabase: `create_booking`, `get_catalog` dan `get_slots` boleh dipanggil `anon` (disengajakan); fungsi `admin_*` boleh dipanggil `authenticated` tetapi semuanya semak `is_admin()` (selamat).

## Keutamaan cadangan
1. Tutup laluan lama (item 1), kemudian 2 dan 3. 2. Notifikasi admin (4). 3. Halaman semak status (5). 4. Sandaran (7). 5. Senarai sekat dan SOP (10).

## 18. Item 9 disemak: masa perjalanan antara tempahan
Enjin M02 tidak guna buffer tetap sahaja. `gap_min` = maksimum(45 min, anggaran pemanduan antara dua alamat). Anggaran: jarak garis lurus x 1.5 (faktor jalan) / 35 km/j, dibundar ke 15 min, +10% margin, +5 min. Contoh: dua alamat berjarak 25 km = ~88 min; 10 km = ~45 min. Tetapan live disemak (est_road_factor 1.5, est_speed_kmh 35, margin 10%, overhead 5). Tiada perubahan kod. Kalau pengalaman sebenar lebih perlahan, naikkan `est_road_factor` atau turunkan `est_speed_kmh` dalam `business_settings`.

## 19. Baki yang memerlukan tindakan anda
- Aktifkan "Leaked password protection" (Supabase > Authentication > Providers/Password).
- Peringatan automatik kepada pelanggan memerlukan WhatsApp Business API (kini pautan wa.me manual).
- Pertimbang `/revoke` token bot Telegram yang pernah tertera dalam tangkapan skrin, kemudian kemas kini rahsia `TELEGRAM_BOT_TOKEN`.
