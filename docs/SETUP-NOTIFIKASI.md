# Notifikasi tempahan baharu (Telegram, percuma)

Setiap tempahan baharu di Supabase memicu fungsi `notify-booking` yang menghantar mesej Telegram kepada anda.

1. Di Telegram, cari **@BotFather**, hantar `/newbot`, ikut arahan, dan salin **token** bot.
2. Cari bot anda dan tekan **Start** (hantar satu mesej).
3. Dapatkan **chat id**: buka `https://api.telegram.org/bot<TOKEN>/getUpdates` dalam browser dan cari `"chat":{"id":...}`.
4. Supabase dashboard > Edge Functions > Secrets: tambah `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID`.

Mesej tidak mengandungi sejarah kesihatan pelanggan. Setiap tempahan hanya dimaklumkan sekali.
