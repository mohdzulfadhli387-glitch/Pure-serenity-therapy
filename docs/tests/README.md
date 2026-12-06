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

Had: ujian tempatan menggunakan migrasi dalam repo sahaja. Migrasi live `m02_010` hingga `m02_012` (kunci kutipan, `free_km`, penyelenggaraan malam) TIADA dalam repo, jadi formula caj tempatan tidak sama dengan live (5 km pertama percuma).
