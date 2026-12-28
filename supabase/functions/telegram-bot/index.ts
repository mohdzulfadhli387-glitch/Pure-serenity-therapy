// Edge Function: telegram-bot. Webhook Telegram: arahan tetap untuk admin (bukan AI).
// Keselamatan: (1) pengepala X-Telegram-Bot-Api-Secret-Token mesti sepadan (diterbitkan daripada token bot, tiada rahsia baharu);
// (2) hanya chat.id DAN from.id = TELEGRAM_CHAT_ID (chat peribadi admin) dilayan, selain itu diabaikan senyap; (3) hasil tiada nama/telefon/alamat (PDPA).
// Tetapan webhook: POST ?setup=1 dengan header x-cron-secret (idempotent; hanya menuding ke fungsi ini).
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
const hex = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const STATUS: Record<string, string> = { pending_payment: "Menunggu deposit", confirmed: "Disahkan", completed: "Selesai", cancelled: "Dibatalkan", expired: "Luput", no_show: "Tidak hadir" };
const myr = (n: unknown) => "RM" + Math.round(Number(n) * 100) / 100;
const klTime = (t: string) => new Date(t).toLocaleTimeString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });

const ACTIONS: Record<string, string> = { "/sahkan": "sahkan", "/batal": "batal", "/kamibatal": "kamibatal", "/selesai": "selesai", "/tidakhadir": "tidakhadir" };
const ACT_TITLE: Record<string, string> = { sahkan: "Sahkan deposit", batal: "Batal (pelanggan minta)", kamibatal: "Batal (kami batal)", selesai: "Tandakan selesai", tidakhadir: "Tandakan tidak hadir" };
function describeResult(r: any): string {
  if (!r?.ok) return "❌ Tidak berjaya: " + esc(r?.code ?? "ralat") + (r?.status ? " (status: " + esc(STATUS[r.status] ?? r.status) + ")" : "");
  if (r.action === "sahkan") return r.result === "confirmed" ? "✅ Deposit disahkan." : "⚠ Keputusan: " + esc(r.result);
  if (r.action === "batal" || r.action === "kamibatal") return "✅ Dibatalkan. " + (r.event === "cancelled_before_payment" ? "Tiada deposit." : r.forfeited ? "Deposit hangus (kurang 24 jam)." : "Deposit perlu dipulangkan: /refund");
  if (r.action === "selesai") return "✅ Ditandakan selesai.";
  return "✅ Ditandakan tidak hadir (deposit hangus).";
}
function timingSafe(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) d |= (x[i] ?? 0) ^ y[i];
  return d === 0;
}
const tg = (token: string, method: string, body: unknown) => fetch("https://api.telegram.org/bot" + token + "/" + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const HELP = "🤖 <b>Arahan</b>\n/hari_ini: tempahan hari ini\n/esok: tempahan esok\n/belum_bayar: menunggu deposit\n/refund: deposit perlu dipulangkan\n/status PST-XXXXX: semak satu tempahan\n/kesihatan: keadaan sistem\n\n<b>Tindakan</b> (minta pengesahan Ya/Tidak dahulu)\n/sahkan PST-XXXXX: sahkan deposit (semak resit dahulu!)\n/batal PST-XXXXX: pelanggan minta batal (polisi 24 jam)\n/kamibatal PST-XXXXX [sebab]: kami batalkan\n/selesai PST-XXXXX: tandakan selesai\n/tidakhadir PST-XXXXX [sebab]: pelanggan tak hadir\n\nButiran pelanggan: buka halaman admin.";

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

  // Cabang penyelenggaraan (?info/?digest/?setup) menggunakan service_role: wajib x-cron-secret (gagal-tutup).
  const maint = ["info", "digest", "setup"].some((k) => url.searchParams.get(k) === "1");
  if (maint) {
    const wantCron = Deno.env.get("CRON_SECRET");
    if (!wantCron) return json({ ok: false, code: "not_configured" }, 503);
    const got = req.headers.get("x-cron-secret") ?? "";
    if (got.length !== wantCron.length || !timingSafe(got, wantCron)) return json({ ok: false }, 401);
  }

  if (url.searchParams.get("info") === "1") { // baca sahaja: keadaan webhook (perlu x-cron-secret)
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
      body: JSON.stringify({ url: hook, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: true }),
    });
    await fetch("https://api.telegram.org/bot" + token + "/setMyCommands", { // menu butang di Telegram
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands: [
        { command: "hari_ini", description: "Tempahan hari ini" }, { command: "esok", description: "Tempahan esok" },
        { command: "belum_bayar", description: "Menunggu deposit" }, { command: "refund", description: "Deposit perlu dipulangkan" },
        { command: "kesihatan", description: "Keadaan sistem" }, { command: "sahkan", description: "Sahkan deposit" }, { command: "batal", description: "Batal tempahan" }, { command: "selesai", description: "Tandakan selesai" }, { command: "bantuan", description: "Senarai arahan" } ] }),
    });
    const info = await (await fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo")).json().catch(() => null);
    return json({ ok: r.ok, set: r.ok, pending: info?.result?.pending_update_count ?? null, last_error: info?.result?.last_error_message ?? null });
  }

  // Banding dalam masa tetap (constant-time) untuk elak serangan sisi-masa.
  if (!timingSafe(req.headers.get("x-telegram-bot-api-secret-token") ?? "", secret)) return json({ ok: false }, 401);
  let u: any; try { u = await req.json(); } catch { return json({ ok: true }); }
  const cq = u?.callback_query;
  if (cq) { // tekan butang Ya/Tidak
    if (String(cq.message?.chat?.id) !== String(chat) || String(cq.from?.id) !== String(chat) || typeof cq.data !== "string") return json({ ok: true });
    const sbc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const [yn, aid] = cq.data.split(":");
    let out = "Dibatalkan, tiada tindakan.";
    if (yn === "y" && /^[0-9a-f-]{36}$/.test(aid ?? "")) {
      const { data, error } = await sbc.rpc("bot_action_execute", { p_id: aid });
      out = error ? "❌ Ralat sistem. Cuba di halaman admin." : describeResult(data) + (data?.ref ? "\nRujukan: <code>" + esc(data.ref) + "</code>" : "");
    }
    await tg(token, "answerCallbackQuery", { callback_query_id: cq.id });
    await tg(token, "editMessageText", { chat_id: chat, message_id: cq.message.message_id, text: out, parse_mode: "HTML" });
    return json({ ok: true });
  }
  const m = u?.message;
  if (!m || String(m.chat?.id) !== String(chat) || String(m.from?.id) !== String(chat) || typeof m.text !== "string") return json({ ok: true }); // abaikan senyap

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
    } else if (ACTIONS[cmd]) {
      const action = ACTIONS[cmd], ref = (rest[0] ?? "").toUpperCase(), arg = rest.slice(1).join(" ");
      if (!/^PST-[A-HJ-NP-Z2-9]{5}$/.test(ref)) text = "Guna: " + cmd + " PST-XXXXX" + (action === "kamibatal" || action === "tidakhadir" ? " [sebab]" : "");
      else {
        const { data, error } = await sb.rpc("bot_action_prepare", { p_action: action, p_ref: ref, p_arg: arg });
        if (error) throw error;
        if (!data?.ok) text = data?.code === "not_found" ? "Tempahan tidak ditemui." : "❌ Tidak boleh: tempahan berstatus <b>" + esc(STATUS[data?.status] ?? data?.status ?? "?") + "</b>.";
        else {
          const hint = action === "sahkan" ? "\n⚠ Pastikan resit RM" + esc(data.deposit) + " sudah disemak di WhatsApp."
            : action === "batal" ? (data.status === "confirmed" ? "\n" + (data.hours_to_start != null && data.hours_to_start < 24 ? "Kurang 24 jam: deposit HANGUS." : "24 jam atau lebih: deposit dipulangkan.") : "\nBelum bayar: tiada deposit.")
            : action === "kamibatal" ? "\nDeposit akan dipulangkan." : action === "tidakhadir" ? "\nDeposit hangus." : "";
          await tg(token, "sendMessage", { chat_id: chat, parse_mode: "HTML", text: "❓ <b>" + ACT_TITLE[action] + "</b>\n" + line(data) + hint + (arg ? "\nSebab: " + esc(arg) : "") + "\n\nTeruskan?",
            reply_markup: { inline_keyboard: [[{ text: "✅ Ya, teruskan", callback_data: "y:" + data.id }, { text: "❌ Tidak", callback_data: "n:" + data.id }]] } });
          return json({ ok: true });
        }
      }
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
