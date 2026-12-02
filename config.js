// ===== Tetapan: ubah di sini, laman dikemas kini automatik =====
const CONFIG = {
  business: "Pure Serenity Therapy",
  whatsapp: "60163696370",          // format antarabangsa, tanpa +
  displayPhone: "016-369 6370",
  // Caj perjalanan: RM per km selepas km percuma. UBAH ikut kadar sebenar.
  travel: { perKm: 1.0, freeKm: 0, minCharge: 0, maxKm: 50 },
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
    ["Adakah harga termasuk caj perjalanan?", "Tidak. Caj perjalanan dikira berasingan berdasarkan jarak dan dipaparkan dalam borang tempahan."],
    ["Bagaimana untuk menempah?", "Isi borang tempahan, kemudian tekan hantar. Anda akan dibawa ke WhatsApp dengan maklumat tempahan sedia terisi."],
    ["Adakah slot terhad?", "Ya, slot terhad setiap hari. Tempah awal untuk elak kecewa."],
    ["Kenapa perlu isi sejarah kesihatan?", "Supaya urutan sesuai dan selamat untuk anda, contohnya jika ada darah tinggi, hamil, atau kecederaan."],
    ["Bagaimana pembayaran dibuat?", "Sila sahkan kaedah pembayaran melalui WhatsApp semasa tempahan."]
  ],
  // GANTIKAN dengan ulasan sebenar pelanggan. "sample: true" memaparkan lencana "Contoh".
  reviews: [
    { name: "Nama Pelanggan", stars: 5, text: "Gantikan teks ini dengan ulasan sebenar pelanggan anda.", sample: true },
    { name: "Nama Pelanggan", stars: 5, text: "Tambah seberapa banyak ulasan yang perlu dalam config.js.", sample: true }
  ]
};
