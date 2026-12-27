# Pelan Sistem Tempahan (Draf — belum ada kod)

## 1. Keputusan
- **Workflow hibrid**: slot dikunci sementara (hold 60 minit) sebaik tempahan dihantar. Deposit online disahkan webhook → auto-sahkan. Deposit manual (resit dimuat naik dalam halaman tempahan) → admin sahkan.
- **Roles**: Pelanggan (wanita), Admin/pemilik, Therapist.
- **Payment**: deposit RM30 (FPX/DuitNow QR) + fallback resit manual. Baki tunai/QR selepas servis.
- **Edge case utama**: double-booking & therapist bertindih (termasuk masa perjalanan).

## 2. Workflow
1. Pelanggan pilih pakej → tarikh/masa → alamat (Mapbox, semak had 25 km) → caj perjalanan dikira.
2. Sistem cipta tempahan `pending_deposit` + **hold slot** (luput 60 minit).
3. Bayar deposit: (a) gateway → webhook → `confirmed`; (b) upload resit → `pending_review` → admin lulus/tolak.
4. Admin/auto tugaskan therapist yang kosong. Pelanggan terima WhatsApp pengesahan.
5. Hari servis: therapist `on_the_way` → `in_service` → `completed`. Baki dibayar, direkod.
6. Pembatalan melalui `admin_cancel()` sahaja (tiada DELETE).

Status: `pending_deposit → pending_review → confirmed → on_the_way → in_service → completed`; cabang: `expired`, `cancelled`, `no_show`, `rejected`.

## 3. Seni bina
- **Frontend**: HTML/CSS/JS biasa (sedia ada) — `index.html`, `admin.html`, tambah `therapist.html`.
- **Backend**: Supabase (Postgres + Auth + RLS + Edge Functions + pg_cron).
- **Edge Functions**: `create-booking`, `payment-webhook`, `assign-therapist`, `notify-whatsapp`.
- **Cron**: luputkan hold setiap minit; peringatan H-1 dan H-2 jam.
- **Pihak ketiga**: gateway (Billplz/Toyyibpay), Mapbox, WhatsApp (pautan wa.me dulu; API kemudian).
- **Keselamatan**: RLS ketat; therapist hanya nampak tempahan sendiri; alamat penuh dinampakkan ≤ 2 jam sebelum servis (PDPA).

## 4. Skema pangkalan data
| Jadual | Medan utama |
|---|---|
| `profiles` | id (auth), role (`customer/admin/therapist`), nama, telefon |
| `therapists` | id, profile_id, aktif, kawasan_servis, nota |
| `therapist_availability` | therapist_id, hari/tarikh, mula, tamat, jenis (`biasa/cuti`) |
| `packages` | id, nama, harga, minit, aktif |
| `bookings` | id, customer_id, package_id, therapist_id, `slot tstzrange`, alamat, lat, lng, jarak_km, caj_perjalanan, jumlah, deposit, status, hold_expires_at, nota |
| `payments` | id, booking_id, jenis (`deposit/baki`), kaedah (`gateway/manual/tunai`), jumlah, status, rujukan_gateway (unique), resit_url |
| `booking_events` | id, booking_id, aksi, oleh, masa (audit, append-only) |
| `blocked_customers` | telefon, sebab |
| `settings` | harga, deposit, had_km, buffer_minit |

**Anti double-booking (teras):** constraint `EXCLUDE USING gist (therapist_id WITH =, slot WITH &&) WHERE status IN (aktif)` dengan `slot` termasuk **buffer perjalanan** (cth. +30 min selepas servis). Jadi pangkalan data sendiri menolak pertindihan walaupun dua pelanggan klik serentak.

## 5. Edge case
- **Serentak**: dua tempahan slot sama → constraint menolak satu; UI minta pilih slot lain.
- **Therapist bertindih**: buffer perjalanan; jarak antara dua alamat > ambang → jarak masa lebih panjang.
- **Hold luput** tapi bayaran masuk lewat: webhook semak slot; jika masih kosong → sahkan, jika tidak → tandakan untuk refund + hubungi pelanggan.
- **Webhook berulang**: idempotent melalui `rujukan_gateway` unique.
- **Batal**: >24 jam = deposit dipulangkan/dikreditkan; <24 jam atau no-show = deposit hangus (polisi perlu disahkan anda).
- **Therapist sakit/cuti**: tempahan ditanda `needs_reassign`, admin tukar atau jadual semula.
- **Alamat luar 25 km / salah**: ditolak di UI dan pangkalan data; admin boleh override.
- **Spam**: maksimum 2 tempahan belum bayar bagi satu telefon (sedia ada).
- **Keselamatan**: senarai sekat, aduan, nombor dikongsi dengan therapist hanya selepas sahkan.

## 6. Pelan pelaksanaan
1. **Fasa 1 – Asas data**: jadual `therapists`, `availability`, `payments`; constraint EXCLUDE + buffer; migrasi tanpa merosakkan `bookings` sedia ada.
2. **Fasa 2 – Slot & hold**: fungsi `get_available_slots()`, `create_booking()`, cron luput.
3. **Fasa 3 – Payment**: integrasi gateway + webhook idempotent; aliran resit manual + skrin semakan admin.
4. **Fasa 4 – Therapist**: log masuk, jadual sendiri, kemas kini status, tugasan automatik/manual.
5. **Fasa 5 – Notifikasi & polisi**: WhatsApp, peringatan, refund/no-show, laporan.
6. **Fasa 6 – Ujian**: ujian serentak (2 klik sama), webhook ulang, luput hold; semak RLS.

## 7. Keputusan disahkan
- Refund: >24 jam sebelum = deposit dipulangkan; <24 jam atau no-show = hangus.
- **Tiada gateway**: deposit manual sahaja (resit/bukti bayar, admin sahkan). Auto-sahkan webhook ditangguh. Fasa 3 dipermudah.
- **1 therapist** sahaja: tiada tugasan automatik; `therapist_id` tetap satu, constraint anti-bertindih kekal.
- **Tiada akaun pelanggan**: tempahan terus dari landing page, dikenal pasti melalui telefon.
- Buffer perjalanan **45 minit**.

## 8. Status Fasa 1 (disemak pada Supabase live)
- M02 sudah aktif (`engine_enabled=true`): constraint `bookings_no_overlap` (EXCLUDE gist), buffer 45 min, hold 180 min, `payment_ledger`, `booking_events` sedia ada. Tiada jadual baharu diperlukan.
- Dilaksanakan: `docs/m02/013_buffer_45.sql` (migrasi `m02_013_buffer_45`) — buffer laluan lama 30 → 45 min.
- Baki: Fasa 2 hingga 6 perlu disemak semula terhadap M02 sebelum mula; banyak mungkin sudah ada.

## 9. Audit Fasa 2–6 terhadap M02
- **Fasa 2 (slot & hold)**: SIAP. `get_slots`, `create_booking`, `claim_quote_slot`, hold 180 min, `expire_stale`, cron `pst-nightly-maintenance` (19:00 UTC).
- **Fasa 3 (deposit manual)**: SIAP. `admin_confirm_deposit`, `payment_ledger`, `admin_refund` (decide/initiate/confirm/fail), pemulihan tempahan luput.
- **Fasa 4 (therapist)**: TIDAK DIPERLUKAN (1 therapist, tiada tugasan).
- **Fasa 5 (notifikasi & polisi)**: SEBAHAGIAN. `admin_cancel`, no-show, `admin_reschedule` ada. Tiada peringatan H-1/2 jam; WhatsApp hanya pautan `wa.me`.
- **Jurang**: (a) polisi 24 jam tidak automatik: pembatalan pelanggan hangus/pulang ikut pilihan admin (`p_forfeit`); (b) cron hanya sekali sehari, `expire_stale` tidak berjalan tiap minit; (c) tiada peringatan; (d) tiada ujian serentak.

## 10. Fasa 1b dilaksanakan
- `docs/m02/014_policy24_cron5.sql` (migrasi `m02_014_policy24_cron5`): `admin_cancel` kuatkuasa polisi 24 jam untuk pembatalan pelanggan (≥24j = pulang, <24j = hangus; `p_forfeit` diabaikan). Budi bicara admin kekal melalui "Kami batal" dan "Pulangkan deposit".
- Cron `pst-expire-holds` tiap 5 minit melepaskan hold luput. Peringatan H-1/2 jam dan ujian serentak masih belum.

## 11. Peringatan H-1 (Fasa 5a)
- `docs/m02/015_reminders.sql`: jadual `booking_reminders`, RPC `admin_due_reminders()` dan `admin_mark_reminded()`. Alamat tidak dipulangkan.
- Admin: panel "Peringatan pelanggan" senaraikan tempahan disahkan dalam 36 jam; admin tekan pautan WhatsApp, kemudian ia ditanda dihantar. Penghantaran automatik memerlukan WhatsApp API (belum ada).

## 12. Ujian serentak (Fasa 6, separa)
Lulus pada Postgres tempatan: tiada double-booking walaupun 15 permintaan serentak; constraint DB berdiri sendiri; buffer 45 min tepat. Lihat `docs/tests/README.md`. Belum: `create_booking` penuh dan polisi 24 jam.

## 13. Loophole 1 dan 2 ditutup
`016_close_legacy_limit_holds.sql`: INSERT lama oleh anon hanya bila enjin mati; hold 60 minit; had 2 belum bayar bagi satu telefon dan 8 global dalam `create_booking`; terma `v2` (24 jam, 60 minit). Mesej `too_many_unpaid` dan `busy` ditambah dalam `engine.js`.

## 14. 2FA dibuang + notifikasi tempahan baharu
`017_no_mfa_admin_notify.sql`: `is_admin()` tidak lagi menuntut aal2 dan faktor TOTP dipadam; kod 2FA dibuang daripada `admin.html`/`admin.js`. Notifikasi: pemicu `after insert` pada `bookings` → `pg_net` → Edge Function `notify-admin` → Telegram (tanpa nama/telefon/alamat), idempotent melalui `claim_admin_notification`. Tambahan: admin berbunyi dan tajuk tab berubah bila tempahan belum bayar bertambah (semak tiap 30 saat). Telegram aktif selepas `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` ditetapkan.

## 15. Butang "Saya dah bayar" (018)
`018_paid_claim.sql`: RPC `report_paid(ref, phone, token)` (anon, had kadar, ref + telefon + token mesti sepadan) merekod tuntutan bayaran sekali dan memicu mesej Telegram "Pelanggan kata dah bayar". Ia hanya TUNTUTAN; admin masih mengesahkan deposit selepas semak resit yang dimuat naik. Butang berada pada skrin selepas tempahan (`engine.js`).

## 16. Bayar selepas hantar
Kotak bayaran (QR, no. akaun, rujukan) disembunyikan sebelum hantar dan dipaparkan dalam skrin siap dengan rujukan tempahan sebenar (`engine.js`). Sebelum ini kotak bayaran memaparkan rujukan BARU selepas hantar (versi lama sahih menunjukkan rujukan tidak sepadan). Ujian pelayar (Playwright, respons Supabase palsu): rujukan sama pada skrin siap, kotak bayaran, `create_booking` dan `report_paid`; tiada ralat konsol. Ralat `#calcKm` null dalam `app.js` dibetulkan.

## 17. Penambahbaikan audit (019)
`019_status_block_backup_expiring.sql`: `check_booking_status` (semak.html), jadual `blocked_phones` + RPC admin + semakan dalam `create_booking`, cron sandaran harian (`backup-bookings` ke baldi peribadi `backups`, 30 hari), peringatan Telegram bila pelanggan kata dah bayar dan hold tinggal ~12 minit (cron tiap 5 min). Borang: kotak pengesahan wanita (dikuatkuasakan dalam `engine.js`; borang guna `novalidate`). Dokumen: `docs/SOP-KESELAMATAN.md`.

## 18. Pemantauan Mapbox dan cron (020)
`020_health_monitor.sql` + Edge Function `health-check` (cron `pst-health-check` tiap 30 min, had 10 min antara semakan untuk lindungi kuota Mapbox). Menyemak: Mapbox (geocode + laluan), semua kerja cron (lewat/gagal), umur sandaran (<36 jam), hold tersangkut. Telegram hanya bila keadaan berubah (rosak/pulih) atau ulang tiap 6 jam selagi rosak; tiada data pelanggan. Panel admin "Kesihatan sistem" memaparkan keadaan dan amaran jika semakan terakhir >90 min. Titik buta: jika pg_cron sendiri mati, tiada amaran Telegram; hanya cap masa lapuk di panel.

## 20. Permohonan batal / refund pelanggan (021)
`021_customer_requests.sql`: RPC `request_booking_action(ref, telefon, 'cancel'|'refund')` (anon, ref + telefon mesti sepadan, had kadar, satu mesej bagi setiap tempahan bagi setiap jenis). Butang pada `semak.html`: "Mohon batal" (tempahan belum bayar/disahkan) dan "Tanya status pemulangan deposit" (dibatalkan, refund belum selesai). Telegram (`notify-admin` v7) memaparkan rujukan, masa ke servis dan sama ada layak pulang (>=24 jam). Ia hanya PERMOHONAN: admin menghubungi pelanggan dan membatalkan melalui `admin_cancel`. Masalah sistem sudah dilapor oleh `health-check` (bahagian 18).

## 21. Arahan Telegram (022)
`022_telegram_bot.sql` + Edge Function `telegram-bot` (webhook, bukan AI): `/hari_ini`, `/esok`, `/belum_bayar`, `/refund`, `/status PST-XXXXX`, `/kesihatan`, `/bantuan`. Keselamatan: pengepala rahsia webhook diterbitkan daripada token bot (tiada rahsia baharu), hanya `TELEGRAM_CHAT_ID` dilayan (lain diabaikan senyap), fungsi `bot_*` hanya `service_role`, hasil tanpa nama/telefon/alamat. Webhook didaftar dengan `POST /functions/v1/telegram-bot?setup=1` (idempotent). Ujian: panggilan tanpa rahsia = 401. Ujian arahan sebenar bergantung pada mesej daripada chat admin.

## 22. Ringkasan harian + menu arahan (023)
`023_daily_digest.sql`: cron `pst-daily-digest` (00:00 UTC = 8:00 pagi Malaysia) memanggil `telegram-bot?digest=1`, yang menghantar ringkasan (hari ini, esok, menunggu deposit, deposit perlu dipulangkan, status sistem). `bot_digest_claim()` mengehadkan satu ringkasan setiap 12 jam supaya panggilan palsu tidak membanjiri chat. `?setup=1` juga mendaftar menu arahan Telegram (butang `/` di sebelah kotak mesej).

## 23. Pemantauan aliran pelanggan (024)
`health-check` kini juga menyemak: `laman` (GitHub Pages hidup dan memuatkan `engine.js`), `tempahan-online` (ujian sebenar melalui API awam: sebut harga perjalanan kemudian `get_slots`; juga gagal jika enjin dimatikan atau tiada jam operasi), `bayaran-tertunggak` (tuntutan "dah bayar" tidak disemak >2 jam, deposit perlu dipulangkan >72 jam). Semuanya menghantar Telegram bila rosak dan bila pulih, dan muncul di panel "Kesihatan sistem" serta `/kesihatan`. Ujian live: semua OK. Tidak dilindungi: ralat khusus pada satu peranti pelanggan, dan kegagalan pembayaran di bank (bayaran manual di luar sistem).

## 24. Tindakan admin melalui Telegram (025)
`025_bot_actions.sql` + `telegram-bot`: `/sahkan`, `/batal`, `/kamibatal [sebab]`, `/selesai`, `/tidakhadir [sebab]` + `PST-XXXXX`. Dua langkah: bot menunjukkan pratonton dengan butang Ya/Tidak (id sekali guna, luput 10 minit), tindakan hanya dijalankan selepas "Ya". Tindakan menggunakan fungsi admin SEDIA ADA (mesin keadaan, polisi 24 jam, jejak audit) dengan mewakili akaun admin dalam satu transaksi; fungsi `bot_action_*` hanya `service_role`; hanya chat admin dilayan. Tiada padam. Resit deposit tetap disemak manusia melalui butang Lihat bukti bayaran. Diuji (transaksi digulung balik): sahkan, kami batal, guna semula id ditolak, status tak sah ditolak, rujukan salah ditolak.
