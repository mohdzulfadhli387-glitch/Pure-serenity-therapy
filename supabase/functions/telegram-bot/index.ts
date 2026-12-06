// Edge Function: telegram-bot. Webhook Telegram: arahan tetap untuk admin (bukan AI).
// Keselamatan: (1) pengepala X-Telegram-Bot-Api-Secret-Token mesti sepadan (diterbitkan daripada token bot, tiada rahsia baharu);
// (2) hanya chat.id = TELEGRAM_CHAT_ID dilayan, selain itu diabaikan senyap; (3) hasil tiada nama/telefon/alamat (PDPA).
// Tetapan webhook: POST ?setup=1 (idempotent; hanya menuding ke fungsi ini).
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
const hex = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const STATUS: Record<string, string> = { pending_payment: "Menunggu deposit", confirmed: "Disahkan", completed: "Selesai", cancelled: "Dibatalkan", expired: "Luput", no_show: "Tidak hadir" };
const myr = (n: unknown) => "RM" + Math.round(Number(n) * 100) / 100;
const klTime = (t: string) => new Date(t).toLocaleTimeString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });

const HELP = "🤖 <b>Arahan</b>\n/hari_ini: tempahan hari ini\n/esok: tempahan esok\n/belum_bayar: menunggu deposit\n/refund: deposit perlu dipulangkan\n/status PST-XXXXX: semak satu tempahan\n/kesihatan: keadaan sistem\n\nButiran pelanggan: buka halaman admin.";

function line(b: any): string {
  return "• <code>" + esc(b.ref) + "</code> " + esc(b.date) + " " + esc(b.time) + " · " + esc(b.service) + " · " + esc(STATUS[b.status] ?? b.status) +
    (b.hold_expires_at ? " (hingga " + klTime(b.hold_expires_at) + ")" : "");
}

async function reply(token: string, chat: string, text: string) {
  await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!token || !chat) return json({ ok: false, code: "not_configured" });
  const secret = (await hex(token + ":pst-webhook")).slice(0, 64);
  const url = new URL(req.url);

  if (url.searchParams.get("info") === "1") { // baca sahaja: keadaan webhook (tiada rahsia)
    const i = (await (await fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo")).json().catch(() => null))?.result;
    const me = (await (await fetch("https://api.telegram.org/bot" + token + "/getMe")).json().catch(() => null))?.result;
    return json({ bot: me?.username ?? null, url_ok: i?.url === Deno.env.get("SUPABASE_URL")! + "/functions/v1/telegram-bot", pending: i?.pending_update_count ?? null, last_error: i?.last_error_message ?? null, last_error_date: i?.last_error_date ?? null });
  }

  if (url.searchParams.get("digest") === "1") { // ringkasan harian (cron 8 pagi); had 12 jam di pangkalan data
    const sb0 = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: ok } = await sb0.rpc("bot_digest_claim");
    if (!ok) return json({ ok: true, skipped: true });
    const get = async (sc: string) => (await sb0.rpc("bot_list", { p_scope: sc })).data ?? [];
    const [t, e, un, rf] = [await get("today"), await get("tomorrow"), await get("unpaid"), await get("refund")];
    const h = (await sb0.rpc("bot_health")).data ?? [];
    const bad = h.filter((x: any) => !x.ok);
    const sec = (title: string, a: any[]) => "\n<b>" + title + "</b> (" + a.length + ")" + (a.length ? "\n" + a.map(line).join("\n") : "");
    await reply(token, String(chat), "☀️ <b>Ringkasan pagi</b>" + sec("Hari ini", t) + sec("Esok", e) + sec("Menunggu deposit", un) + sec("Deposit perlu dipulangkan", rf) +
      "\n\n" + (bad.length ? "🚨 " + bad.length + " masalah sistem: /kesihatan" : "✅ Sistem OK"));
    return json({ ok: true });
  }

  if (url.searchParams.get("setup") === "1") {
    const hook = Deno.env.get("SUPABASE_URL")! + "/functions/v1/telegram-bot";
    const r = await fetch("https://api.telegram.org/bot" + token + "/setWebhook", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: hook, secret_token: secret, allowed_updates: ["message"], drop_pending_updates: true }),
    });
    await fetch("https://api.telegram.org/bot" + token + "/setMyCommands", { // menu butang di Telegram
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands: [
        { command: "hari_ini", description: "Tempahan hari ini" }, { command: "esok", description: "Tempahan esok" },
        { command: "belum_bayar", description: "Menunggu deposit" }, { command: "refund", description: "Deposit perlu dipulangkan" },
        { command: "kesihatan", description: "Keadaan sistem" }, { command: "bantuan", description: "Senarai arahan" } ] }),
    });
    const info = await (await fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo")).json().catch(() => null);
    return json({ ok: r.ok, set: r.ok, pending: info?.result?.pending_update_count ?? null, last_error: info?.result?.last_error_message ?? null });
  }

  if (req.headers.get("x-telegram-bot-api-secret-token") !== secret) return json({ ok: false }, 401);
  let u: any; try { u = await req.json(); } catch { return json({ ok: true }); }
  const m = u?.message;
  if (!m || String(m.chat?.id) !== String(chat) || typeof m.text !== "string") return json({ ok: true }); // abaikan senyap

  const [cmdRaw, ...rest] = m.text.trim().split(/\s+/);
  const cmd = cmdRaw.toLowerCase().replace(/@.*$/, "").replace(/-/g, "_");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let text = "";
  try {
    if (cmd === "/start" || cmd === "/bantuan" || cmd === "/help") text = HELP;
    else if (cmd === "/hari_ini" || cmd === "/esok" || cmd === "/belum_bayar" || cmd === "/refund") {
      const scope = { "/hari_ini": "today", "/esok": "tomorrow", "/belum_bayar": "unpaid", "/refund": "refund" }[cmd]!;
      const title = { today: "Hari ini", tomorrow: "Esok", unpaid: "Menunggu deposit", refund: "Deposit perlu dipulangkan" }[scope]!;
      const { data, error } = await sb.rpc("bot_list", { p_scope: scope });
      if (error) throw error;
      text = "📅 <b>" + title + "</b> (" + data.length + ")\n" + (data.length ? data.map(line).join("\n") : "Tiada.");
    } else if (cmd === "/status") {
      const ref = (rest[0] ?? "").toUpperCase();
      if (!/^PST-[A-HJ-NP-Z2-9]{5}$/.test(ref)) text = "Guna: /status PST-XXXXX";
      else {
        const { data, error } = await sb.rpc("bot_status", { p_ref: ref });
        if (error) throw error;
        text = !data ? "Tempahan tidak ditemui." : line(data) + "\nBayaran: " + esc(data.payment) + " · deposit " + myr(data.deposit) + " · jumlah " + myr(data.total) + (data.disposition && data.disposition !== "none" ? "\nDeposit: " + esc(data.disposition) : "");
      }
    } else if (cmd === "/kesihatan") {
      const { data, error } = await sb.rpc("bot_health");
      if (error) throw error;
      const bad = data.filter((h: any) => !h.ok);
      text = (bad.length ? "🚨 <b>" + bad.length + " masalah</b>\n" + bad.map((h: any) => "⚠ <code>" + esc(h.key) + "</code>: " + esc(h.detail)).join("\n") : "✅ <b>Semua OK</b> (" + data.length + " semakan)") +
        (data.length ? "\nSemakan terakhir: " + klTime(data.map((h: any) => h.checked_at).sort().pop()) : "\nBelum ada semakan.");
    } else text = "Arahan tidak dikenali.\n\n" + HELP;
  } catch (_) { text = "Maaf, ada ralat semasa mengambil data. Cuba lagi sebentar."; }
  await reply(token, String(chat), text);
  return json({ ok: true });
});
