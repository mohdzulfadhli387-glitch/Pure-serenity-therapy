# Ujian serentak tempahan (Postgres tempatan, bukan Supabase live)
Disediakan dengan Postgres 16 tempatan: stub `auth`/`storage` + peranan `anon`, kemudian fail SQL dimuat mengikut urutan
`docs/supabase*.sql` → `docs/m02/001..009`, `013`, `015`. Skrip menggunakan data rekaan sahaja; tiada data pelanggan.

| Ujian | Skrip | Keputusan (2026-12-06) |
|---|---|---|
| 15 klik serentak, slot sama | `serentak-biasa.sh` | 1 berjaya, 14 ditolak |
| 15 serentak, slot bertindih separa | `serentak-biasa.sh` | 1 berjaya, 14 ditolak |
| Sempadan buffer 45 min | `sempadan-buffer.sh` | 08:15 & 11:45 diterima; 08:16 & 11:44 ditolak |
| 12 serentak, langkau pemicu | `serentak-constraint.sh` | 1 berjaya, 11 ditolak oleh `bookings_no_overlap` |

Belum diuji: `create_booking` penuh (perlu sebut harga perjalanan Mapbox) dan `admin_cancel` polisi 24 jam.
Skrip memanggil `psql -d t` sebagai pengguna `postgres`; laraskan jika persediaan berbeza.

## Ujian lanjutan (create_booking dan polisi 24 jam)
Persediaan: `persediaan-create-booking.sql` (aktifkan enjin, jam operasi, terma, admin ujian). `create-booking.sh` memanggil `record_travel_quote` kemudian `create_booking`.

| Ujian | Keputusan |
|---|---|
| `create_booking` tunggal | berjaya |
| Slot sama kali kedua | `unavailable` |
| 10 `create_booking` serentak, slot sama | 1 berjaya, 9 `unavailable` |
| `admin_cancel` pelanggan, 23 jam sebelum mula, `p_forfeit=false` | deposit **hangus** (pelayan mengatasi) |
| `admin_cancel` pelanggan, 30 jam sebelum mula, `p_forfeit=true` | deposit **pulang** (`refund_due`) |
| `admin_cancel` business (kami batal), 5 jam sebelum | `refund_due` |

## Diulang dengan migrasi 010 hingga 012 (2026-12-06)
Pangkalan data ujian dibina semula dengan `010`, `011`, `012`; `pg_cron` diganti stub tempatan. Semua keputusan di atas kekal sama.

> **LAPUK / DIGANTIKAN:** Keputusan jadual caj perjalanan di bawah ialah rekod ujian lama dan tidak lagi mewakili formula blok semasa.

| Ujian caj perjalanan (`caj-perjalanan.sh`, pakej RM70) — LAPUK | Caj | Jumlah |
|---|---|---|
| 4 km | 0 | 70 |
| 5 km | 0 | 70 |
| 5.1 km | 1 | 71 |
| 8.2 km | 4 | 74 |
| 25 km | 20 | 90 |
| 26 km | ditolak `out_of_radius` | - |

Selaras dengan CLAUDE.md: 5 km pertama percuma, RM10 bagi setiap 5 km selepas itu (blok terakhir dikira penuh), had 25 km. Dua cron (`pst-nightly-maintenance`, `pst-expire-holds`) berdaftar.

Contoh semasa yang dimaksudkan di bawah formula blok: **5.1 km = RM10** dan **25 km = RM40**. Ini contoh sasaran semasa, bukan keputusan ujian; tiada ujian baharu dijalankan untuk kemas kini ini dan jadual lama di atas tidak diuji semula.
