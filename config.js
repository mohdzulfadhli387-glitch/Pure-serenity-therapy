// ===== Tetapan: ubah di sini, laman dikemas kini automatik =====
const CONFIG = {
  business: "Pure Serenity Therapy",
  whatsapp: "60163696370",          // format antarabangsa, tanpa +
  displayPhone: "016-369 6370",
  phoneTel: "+60163696370",
  sheetUrl: "",                     // URL Web App Google Apps Script (lihat docs/SETUP-SHEETS.md); kosong = tidak simpan
  supabase: { url: "https://qrftnqmxclkhqossmtxs.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFyZnRucW14Y2xraHFvc3NtdHhzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNDA3MzUsImV4cCI6MjExMTgxNjczNX0.f8KybnCA1NfV480iHPrqdpbLtUDoF8kkvq48zN7ZQCI" }, // lihat docs/SETUP-SUPABASE.md; kosong = tidak simpan
  deposit: 30,                      // RM, jaminan tempahan
  origin: "Telok Panglima Garang",
  // Caj perjalanan ikut km dari lokasi asal. UBAH ikut kadar sebenar.
  // coverKm = had kawasan liputan; di luar had, harga berbeza dan dimaklumkan melalui WhatsApp.
  travel: { perKm: 1.0, freeKm: 5, minCharge: 5, coverKm: 25 },
  services: [
    { id: "p1", name: "Pakej 1: Santai Murni", minutes: 60, price: 70, popular: false, icon: "🌿",
      points: ["Urutan tradisional", "Sesuai untuk menghilangkan lenguh harian"] },
    { id: "p2", name: "Pakej 2: Warisan Sebenar", minutes: 90, price: 120, popular: true, icon: "⭐",
      points: ["Urutan mendalam + Totok Wajah"] },
    { id: "p3", name: "Pakej 3: Serenity Premium", minutes: 120, price: 150, popular: false, icon: "💎",
      points: ["Urutan penuh", "Urut Tradisional + Totok Wajah + Sengkak Perut"] }
  ],
  faq: [
    ["Apa yang Ana bawa?", "Kami bawa alas urut, tuala dan minyak. Anda cuma sediakan ruang yang selesa."],
    ["Adakah harga termasuk caj perjalanan?", "Tidak. Caj perjalanan dikira berdasarkan jarak (km) dari Telok Panglima Garang dan dipaparkan dalam borang tempahan."],
    ["Bagaimana untuk menempah?", "Isi borang tempahan, kemudian tekan hantar. Anda akan dibawa ke WhatsApp dengan maklumat tempahan sedia terisi."],
    ["Kawasan mana yang dilitupi?", "Kami melitupi Telok Panglima Garang dan kawasan sekitarnya. Di luar kawasan, caj perjalanan berbeza dan akan dimaklumkan melalui WhatsApp."],
    ["Adakah slot terhad?", "Ya, slot terhad setiap hari. Tempah awal untuk elak kecewa."],
    ["Kenapa perlu isi sejarah kesihatan?", "Supaya urutan sesuai dan selamat untuk anda, contohnya jika ada darah tinggi, hamil, atau kecederaan."],
    ["Kenapa perlu bayar deposit RM30?", "Deposit RM30 ialah jaminan tempahan. Jika pelanggan tidak jadi urut, Ana boleh melayan pelanggan seterusnya. Deposit ditolak daripada jumlah bayaran jika urutan diteruskan, dan tidak dikembalikan jika pelanggan membatalkan tanpa memaklumkan awal. Bayar melalui QR dalam borang tempahan dan hantar bukti melalui WhatsApp."],
    ["Bagaimana pembayaran dibuat?", "Deposit RM30 dibayar melalui QR semasa tempahan. Baki dan kaedah bayaran selebihnya disahkan melalui WhatsApp."]
  ],
    // Ulasan pelanggan (nama dipendekkan untuk privasi).
  reviews: [
    { name: "Pelanggan N.", stars: 5, text: "Alhamdulillah, semalam lepas urut saya tidur 3 jam. Bangun-bangun suami ajak jalan pergi makan, badan segar. Hari ini pun sama, buat kerja rumah dah tak rasa berat macam malas-malas sebelum ni. Urutan pun sedap, puas hati sangat. Insya-Allah boleh repeat lagi." },
    { name: "Pelanggan M.", stars: 5, text: "Terima kasih kak urut kita. Best sangat, ringan terus badan. Nanti bila-bila boleh repeat lagi." },
    { name: "Pelanggan L.", stars: 5, text: "Terima kasih urut badan aku semalam. Semoga kau sihat selalu." }
  ]
};
