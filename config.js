// ===== Tetapan: ubah di sini, laman dikemas kini automatik =====
const CONFIG = {
  business: "Pure Serenity Therapy",
  whatsapp: "60163696370",          // format antarabangsa, tanpa +
  displayPhone: "016-369 6370",
  phoneTel: "+60163696370",
  supabase: { url: "https://qrftnqmxclkhqossmtxs.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFyZnRucW14Y2xraHFvc3NtdHhzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNDA3MzUsImV4cCI6MjExMTgxNjczNX0.f8KybnCA1NfV480iHPrqdpbLtUDoF8kkvq48zN7ZQCI" }, // lihat docs/SETUP-SUPABASE.md; kosong = tidak simpan
  // Butiran akaun untuk butang "Salin no. akaun". Kosongkan accountNo jika tidak mahu dipaparkan.
  payment: { bankName: "", accountName: "", accountNo: "" },
  deposit: 30,                      // RM, jaminan tempahan
  origin: "Teluk Panglima Garang",
  originQuery: "Teluk Panglima Garang, Kuala Langat, Selangor, Malaysia", // titik mula pengiraan jarak
  originLatLon: [2.923650, 101.442994],                // [lat, lon] jika mahu titik tepat, contohnya [2.9, 101.5]
  mapboxToken: "pk.eyJ1IjoienVsZmFkaGxpMzg3IiwiYSI6ImNtd2VsdmttaDBndDAyem9tdzl1b2JjdjYifQ.Gty4_Er_CbBuaZ9NOfFGcg", // token AWAM (pk.) sahaja; hadkan URL di akaun Mapbox
  roadFactor: 1.3,                   // anggaran jika perkhidmatan laluan tidak tersedia
  // Caj perjalanan ikut km dari lokasi asal. 0-freeKm = percuma; selepas itu perKm x (km - freeKm), dibundarkan ke atas. UBAH ikut kadar sebenar.
  // coverKm = had kawasan liputan; di luar had, harga berbeza dan dimaklumkan melalui WhatsApp.
  travel: { perKm: 1.0, freeKm: 5, minCharge: 1, coverKm: 25 },
  services: [
    { id: "p1", name: "Pakej 1: Santai Murni", minutes: 60, price: 70, popular: false, icon: "🌿",
      points: ["Urutan tradisional", "Sesuai untuk menghilangkan lenguh harian"] },
    { id: "p2", name: "Pakej 2: Warisan Sebenar", minutes: 90, price: 120, popular: true, icon: "⭐",
      points: ["Urutan mendalam + Totok Wajah"] },
    { id: "p3", name: "Pakej 3: Serenity Premium", minutes: 120, price: 150, popular: false, icon: "💎",
      points: ["Urutan penuh", "Urut Tradisional + Totok Wajah + Sengkak Perut"] }
  ],
  faq: [
    ["Apa yang Ana bawa?", "Kami bawa alas urut, tuala dan minyak sendiri. Anda hanya perlu menyediakan ruang yang selesa."],
    ["Adakah harga termasuk caj perjalanan?", "Tidak. Caj perjalanan dikira berdasarkan jarak (km) dari Teluk Panglima Garang. Anda boleh melihat jumlahnya terus dalam borang tempahan."],
    ["Bagaimana untuk menempah?", "Isi borang tempahan dan tekan Hantar. Tempahan anda disimpan dan WhatsApp akan terbuka dengan maklumat tempahan sedia terisi. Selepas membuat pembayaran deposit, sila kemukakan resit sebagai bukti pembayaran."],
    ["Kawasan mana yang dilitupi?", "Kami melitupi Teluk Panglima Garang dan kawasan sekitarnya. Jika anda berada di luar kawasan, caj perjalanan akan berbeza dan akan dimaklumkan melalui WhatsApp."],
    ["Adakah slot terhad?", "Ya, slot terhad setiap hari. Tempah awal untuk mengelakkan kekecewaan."],
    ["Kenapa perlu isi sejarah kesihatan?", "Supaya urutan sesuai dan selamat untuk anda, contohnya jika anda mempunyai darah tinggi, sedang hamil atau mengalami kecederaan."],
    ["Kenapa perlu bayar deposit RM30?", "Deposit RM30 diperlukan untuk mengesahkan tempahan urutan tradisional. Deposit akan ditolak daripada jumlah bayaran jika anda meneruskan sesi urutan. Jika anda membatalkan tanpa memaklumkan lebih awal kepada pihak kami, deposit tidak dikembalikan."],
    ["Bagaimana pembayaran dibuat?", "Deposit RM30 dibayar melalui QR semasa anda menempah, kemudian sila kemukakan resit sebagai bukti pembayaran melalui WhatsApp. Baki dibayar selepas sesi urutan, dan kaedah bayarannya akan disahkan melalui WhatsApp."]
  ],
    // Ulasan pelanggan (nama dipendekkan untuk privasi).
  reviews: [
    { name: "Pelanggan N.", stars: 5, text: "Alhamdulillah, semalam lepas urut saya tidur 3 jam. Bangun-bangun suami ajak jalan pergi makan, badan segar. Hari ini pun sama, buat kerja rumah dah tak rasa berat macam malas-malas sebelum ni. Urutan pun sedap, puas hati sangat. Insya-Allah boleh repeat lagi." },
    { name: "Pelanggan M.", stars: 5, text: "Terima kasih kak urut kita. Best sangat, ringan terus badan. Nanti bila-bila boleh repeat lagi." },
    { name: "Pelanggan L.", stars: 5, text: "Terima kasih urut badan aku semalam. Semoga kau sihat selalu." }
  ]
};
