// ===== Tetapan: ubah di sini, laman dikemas kini automatik =====
const CONFIG = {
  business: "Pure Serenity Therapy",
  whatsapp: "60163696370",          // format antarabangsa, tanpa +
  displayPhone: "016-369 6370",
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
    ["Bagaimana pembayaran dibuat?", "Sila sahkan kaedah pembayaran melalui WhatsApp semasa tempahan."]
  ],
    // Ulasan pelanggan (nama dipendekkan untuk privasi).
  reviews: [
    { name: "Pelanggan N.", stars: 5, text: "Alhamdulillah, semalam lepas urut saya tidur 3 jam. Bangun-bangun suami ajak jalan pergi makan, badan segar. Hari ini pun sama, buat kerja rumah dah tak rasa berat macam malas-malas sebelum ni. Urutan pun sedap, puas hati sangat. Insya-Allah boleh repeat lagi." },
    { name: "Pelanggan M.", stars: 5, text: "Terima kasih kak urut kita. Best sangat, ringan terus badan. Nanti bila-bila boleh repeat lagi." },
    { name: "Pelanggan L.", stars: 5, text: "Terima kasih urut badan aku semalam. Semoga kau sihat selalu." }
  ]
};
