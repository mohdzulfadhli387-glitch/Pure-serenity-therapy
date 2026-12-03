# Simpan tempahan ke Google Sheets (percuma)

1. Buka sheets.new, namakan "Tempahan Pure Serenity Therapy".
2. Menu **Extensions > Apps Script**. Padam kod sedia ada, tampal isi `docs/apps-script.gs`, tekan Save.
3. **Deploy > New deployment** > jenis **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Tekan Deploy, benarkan akses Google bila diminta, kemudian salin **Web app URL** (berakhir dengan `/exec`).
5. Dalam `config.js`, letak URL itu pada `sheetUrl`, commit dan push ke `main`.
6. Uji: hantar satu tempahan di laman. Satu baris baharu patut muncul dalam Sheet.

Jika anda ubah kod Apps Script, buat **New deployment** (atau Manage deployments > Edit > New version) supaya URL aktif menggunakan kod terbaharu.

## Keselamatan
- Hanya anda boleh melihat Sheet. URL `/exec` hanya boleh **menambah baris**, tidak boleh membaca data.
- URL itu terdedah dalam `config.js` (public). Ini normal, tetapi sesiapa yang tahu URL boleh menghantar tempahan palsu. Pelanggan sebenar sentiasa disahkan melalui WhatsApp dan bukti deposit.
- Sheet mengandungi data kesihatan pelanggan. Jangan kongsi Sheet dengan orang lain.
