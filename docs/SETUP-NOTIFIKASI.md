# Notifikasi tempahan baharu

Setiap tempahan baharu memicu fungsi `notify-booking`. Pilih satu saluran dan tetapkan secret di
Supabase dashboard > Edge Functions > Secrets.

## Telegram (rasmi, disyorkan)
1. Di Telegram, cari **@BotFather**, hantar `/newbot`, dan salin token.
2. Cari bot anda dan tekan Start.
3. Dapatkan chat id: buka `https://api.telegram.org/bot<TOKEN>/getUpdates` dan cari `"chat":{"id":...}`.
4. Secret: `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID`.

## WhatsApp melalui CallMeBot (tak rasmi)
1. Simpan nombor CallMeBot (lihat callmebot.com) dan hantar "I allow callmebot to send me messages".
2. Anda akan menerima API key.
3. Secret: `CALLMEBOT_PHONE` (format antarabangsa, contohnya 60163696370) dan `CALLMEBOT_APIKEY`.

Mesej hanya memuatkan nama, pakej, tarikh, jumlah dan pautan admin. Tiada alamat, telefon atau data kesihatan.
