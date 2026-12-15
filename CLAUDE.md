# Pure Serenity Therapy

## Projek
Laman tempahan urutan tradisional ke rumah (Teluk Panglima Garang, Selangor). HTML, CSS dan JavaScript biasa, tanpa framework dan tanpa langkah build. Backend ialah Supabase.

Laman awam yang pelanggan buka: https://mohdzulfadhli387-glitch.github.io/Pure-serenity-therapy/ — GitHub Pages, dibina automatik daripada `main` setiap kali push (ambil masa ~1 minit). Ada juga projek Vercel dalam akaun (`az-family-legacy`), tetapi laman awam bukan di sana; jangan andaikan perubahan hanya sampai melalui Vercel.

## Peraturan agen
- Commit dan push terus ke `main`. Jangan buat branch atau PR.
- Tiada `npm run build`. Sebelum push, semak fail yang diubah dengan membukanya (cth. `python3 -m http.server`) dan pastikan tiada ralat. Kalau rosak, betulkan dulu.
- Jangan commit rahsia (.env, kunci rahsia, service role key). Kunci anon Supabase dan token Mapbox `pk.` dalam `config.js` memang awam, itu dibenarkan.
- Jangan tambah GitHub Actions atau workflow.
- Jangan tambah dependency atau framework baharu tanpa sebab.
- **Jangan padam tempahan.** Tiada hak DELETE pada `public.bookings` dan butang "Padam" sudah ditukar kepada "Batal". Pembatalan mesti melalui `public.admin_cancel()`. `TRUNCATE` disekat oleh trigger pada `bookings` dan `booking_events`.
- Kalau arahan kurang jelas, pilih pilihan yang paling munasabah dan teruskan. Nyatakan andaian dalam mesej commit.

## Struktur
- `index.html`, `dasar.html`: laman pelanggan dan dasar privasi
- `style.css`: gaya laman pelanggan
- `config.js`: tetapan (WhatsApp, pakej, harga, deposit, caj perjalanan, FAQ, Supabase, Mapbox)
- `app.js`: logik borang tempahan lama
- `engine.js`: enjin tempahan pintar (M02), aktif hanya jika pelayan melaporkan `enabled=true`
- `admin.html`, `admin.css`, `admin.js`, `admin-m02.js`: halaman admin (log masuk Supabase Auth)
- `lib/supabase.js`: supabase-js 2.58.0 (salinan setempat, jangan edit)
- `supabase/functions`: Edge Functions
- `docs/`: panduan persediaan dan SQL (`supabase.sql`, `supabase-validate.sql`, `supabase-extra.sql`, `SETUP-SUPABASE.md`)

## Peraturan perniagaan
- Pakej: Santai Murni RM70 (60 min), Warisan Sebenar RM120 (90 min, popular), Serenity Premium RM150 (120 min).
- Deposit RM30 setiap tempahan.
- Caj perjalanan: 5 km pertama percuma, selepas itu RM10 bagi setiap 5 km (blok terakhir dikira penuh). Had kawasan 25 km.
- Tempahan "Menunggu deposit" luput selepas 60 minit (enjin M02; laluan lama 3 jam). Maksimum 2 tempahan belum bayar bagi satu nombor telefon dan 8 secara global. Pembatalan pelanggan: >=24 jam sebelum mula deposit dipulangkan, kurang 24 jam hangus.
- Harga, deposit dan formula caj juga disahkan di pangkalan data. Jika ubah di `config.js`, ubah juga fungsi `guard_booking_insert` (lihat `docs/supabase-validate.sql`).

## Data peribadi
Tempahan mengandungi nama, telefon, alamat dan nota pelanggan. Ini data peribadi di bawah PDPA. Jangan log, salin atau commit data sebenar pelanggan.

## Gaya
- Bahasa paparan: Bahasa Melayu.
- Reka bentuk responsif, mesra telefon.
- Komit ringkas dan deskriptif.
