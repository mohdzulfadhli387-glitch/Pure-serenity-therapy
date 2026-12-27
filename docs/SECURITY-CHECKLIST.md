# Security Checklist — Owner / Akaza

Semua item di bawah adalah **belum disahkan** sehingga bukti verifikasi direkodkan.
Jangan catat token, kata laluan, kunci, atau sebarang rahsia dalam fail ini.

- [ ] **Telegram token rotation verification** — sahkan token lama telah dibatalkan dan token baharu aktif; rekod tarikh, siapa yang mengesahkan, dan kaedah ujian (tanpa mendedahkan token).
- [ ] **Admin MFA decision** — owner/Akaza memutuskan sama ada MFA wajib untuk akaun admin; rekod keputusan dan tarikh.
- [ ] **Leaked-password protection** — sahkan perlindungan kata laluan bocor (contoh: semakan terhadap senarai kebocoran) diaktifkan atau keputusan pengecualian direkodkan.
- [ ] **Live RLS/grants** — sahkan RLS dan grants pada persekitaran sebenar sepadan dengan SQL yang dihasilkan; rekod hasil semakan sahaja, bukan kredensial.
- [ ] **Legacy engine gate** — sahkan enjin lama (legacy engine) berada di belakang gate yang betul dan tidak aktif secara tidak sengaja.
- [ ] **Backup restore test** — jalankan ujian pemulihan backup ke persekitaran selamat dan rekod tarikh, keputusan, serta isu yang ditemui.
- [ ] **Cron/Telegram alert test** — sahkan cron berjalan dan alert Telegram sampai kepada penerima yang betul; rekod masa ujian dan keputusan.

## Status

Tiada item di atas disahkan selesai oleh dokumen ini. Kemas kini hanya selepas bukti verifikasi diperoleh.
