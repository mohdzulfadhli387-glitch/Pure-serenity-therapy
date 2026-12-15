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
  mapboxToken: "pk.eyJ1IjoienVsZmFkaGxpMzg3IiwiYSI6ImNtd2VsdmttaDBndDAyem9tdzl1b2JjdjYifQ.Gty4_Er_CbBuaZ9NOfFGcg", // token AWAM (pk.) sahaja; hadkan URL di akaun Mapbox
  roadFactor: 1.3,                   // anggaran jika perkhidmatan laluan tidak tersedia
  // Caj perjalanan ikut km dari lokasi asal. 0-freeKm = percuma; selepas itu perKm bagi setiap blok blockKm km (blok terakhir dikira penuh).
  // coverKm = had kawasan liputan; di luar had, tempahan perlu dimaklumkan melalui telefon.
  travel: { perKm: 2.0, freeKm: 5, blockKm: 5, minCharge: 10, coverKm: 25 },
  services: [
    { id: "p1", name: "Pakej 1: Santai Murni", minutes: 60, price: 70, popular: false, icon: "🌿",
      points: ["Urutan tradisional seluruh badan", "Untuk lenguh harian dan relaksasi"] },
    { id: "p2", name: "Pakej 2: Warisan Sebenar", minutes: 90, price: 120, popular: true, icon: "⭐",
      points: ["Urutan mendalam dan totok wajah"] },
    { id: "p3", name: "Pakej 3: Serenity Premium", minutes: 120, price: 150, popular: false, icon: "💎",
      points: ["Urutan tradisional penuh", "Termasuk totok wajah dan sengkak perut"] }
  ],
  faq: [
    ["Apa yang perlu saya sediakan?", "Kami bawa alas urut, tuala dan minyak. Anda hanya perlu sediakan ruang yang selesa untuk alas urut."],
    ["Adakah harga termasuk caj perjalanan?", "Tidak. 5 km pertama dari Teluk Panglima Garang tanpa caj. Selepas itu RM10 untuk setiap 5 km (maksimum 25 km), dan jumlahnya dipaparkan dalam borang sebelum anda hantar."],
    ["Bagaimana cara menempah?", "Isi borang tempahan dan tekan Hantar. Anda akan nampak rujukan tempahan. Selepas itu bayar deposit RM30 melalui QR DuitNow dan muat naik resit dalam halaman yang sama. Kami akan semak dan sahkan."],
    ["Kawasan mana yang dilitupi?", "Teluk Panglima Garang dan kawasan sekitar dalam lingkungan 25 km. Jika alamat anda di luar had itu, kami akan telefon anda untuk memaklumkan caj perjalanan sebelum tempahan disahkan."],
    ["Adakah slot terhad?", "Ya. Setiap hari ada bilangan slot yang terhad. Tempah awal untuk mendapat masa yang anda mahu."],
    ["Kenapa perlu isi sejarah kesihatan?", "Supaya urutan sesuai dan selamat untuk anda. Contohnya jika anda hamil, ada darah tinggi atau baru cedera. Kami boleh menyesuaikan atau menolak tempahan jika ia tidak selamat."],
    ["Kenapa perlu bayar deposit RM30?", "Deposit menahan slot anda dan ditolak daripada jumlah bayaran. Batal lebih 24 jam sebelum sesi: deposit dipulangkan. Batal kurang 24 jam: deposit tidak dikembalikan."],
    ["Bagaimana pembayaran dibuat?", "Semasa menempah, imbas QR DuitNow dan muat naik resit sebagai bukti. Baki dibayar selepas sesi; kaedahnya akan dimaklumkan semasa kami mengesahkan tempahan anda."],
    ["Adakah urutan ini rawatan perubatan?", "Tidak. Ini urutan tradisional untuk relaksasi dan keselesaan, bukan rawatan atau nasihat perubatan. Jika anda hamil, sedang sakit atau dalam rawatan doktor, dapatkan nasihat doktor dahulu."],
    ["Bolehkah saya batal atau tukar masa?", "Ya. Hubungi kami secepat mungkin melalui telefon. Untuk pertukaran masa, kami akan maklumkan sama ada slot baharu tersedia."],
  ],    // Ulasan pelanggan (nama dipendekkan untuk privasi).
  reviews: [
    { name: "Pelanggan N.", stars: 5, text: "Alhamdulillah, semalam lepas urut saya tidur 3 jam. Bangun-bangun suami ajak jalan pergi makan, badan segar. Hari ini pun sama, buat kerja rumah dah tak rasa berat macam malas-malas sebelum ni. Urutan pun sedap, puas hati sangat. Insya-Allah boleh repeat lagi." },
    { name: "Pelanggan M.", stars: 5, text: "Terima kasih kak urut kita. Best sangat, ringan terus badan. Nanti bila-bila boleh repeat lagi." },
    { name: "Pelanggan L.", stars: 5, text: "Terima kasih urut badan aku semalam. Semoga kau sihat selalu." }
  ]
};
