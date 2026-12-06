// Edge Function: notify-admin. Dipanggil oleh pemicu pangkalan data selepas tempahan baharu.
// Tiada rahsia dikongsi: fungsi hanya bertindak jika claim_admin_notification() mengesahkan tempahan
// benar-benar baharu (<15 minit) dan belum diberitahu, jadi panggilan palsu tidak berbuat apa-apa.
// Rahsia (tetapkan di Supabase > Edge Functions > Secrets): TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
// Mesej TIDAK mengandungi nama, telefon atau alamat pelanggan (PDPA).
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);
  let id: number, kind: "new" | "paid" | "expiring" = "new";
  try { const b = await req.json(); id = Number(b.booking_id); if (b.kind === "paid" || b.kind === "expiring") kind = b.kind; } catch { return json({ ok: false, code: "invalid" }, 400); }
  if (!Number.isSafeInteger(id) || id <= 0) return json({ ok: false, code: "invalid" }, 400);

  const token = Deno.env.get("TELEGRAM_BOT_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!token || !chat) return json({ ok: false, code: "not_configured" }); // belum tuntut: boleh dicuba semula

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const claimFn = { new: "claim_admin_notification", paid: "claim_paid_notification", expiring: "claim_expiring_notification" }[kind]!;
  const releaseFn = { new: "release_admin_notification", paid: "release_paid_notification", expiring: "release_expiring_notification" }[kind]!;
  const { data: d, error } = await sb.rpc(claimFn, { p_id: id });
  if (error) return json({ ok: false, code: "db" }, 500);
  if (!d) return json({ ok: true, ignored: true });

  const text = kind === "expiring"
    ? "⏰ <b>Slot hampir luput</b> (" + esc(d.minutes) + " minit lagi)\nRujukan: <code>" + esc(d.ref) + "</code>\n" + esc(d.service) + "\n" + esc(d.date) + " " + esc(d.time) +
      "\nPelanggan kata dah bayar deposit RM" + esc(d.deposit) + " tetapi belum disahkan.\nSemak resit di WhatsApp dan sahkan di halaman admin sekarang."
    : kind === "paid"
    ? "💰 <b>Pelanggan kata dah bayar deposit</b>\nRujukan: <code>" + esc(d.ref) + "</code>\n" + esc(d.service) + "\n" + esc(d.date) + " " + esc(d.time) +
      "\nDeposit RM" + esc(d.deposit) + (d.status === "expired" ? "\n⚠ Slot sudah luput; semak ketersediaan." : "") +
      "\nSemak bukti di WhatsApp, kemudian sahkan deposit di halaman admin."
    : "🔔 <b>Tempahan baharu</b> (menunggu deposit)\n" +
    "Rujukan: <code>" + esc(d.ref) + "</code>\n" + esc(d.service) + "\n" + esc(d.date) + " " + esc(d.time) +
    "\nJumlah RM" + esc(d.total) + " · deposit RM" + esc(d.deposit) +
    (d.hold_expires_at ? "\nSlot ditahan hingga " + new Date(d.hold_expires_at).toLocaleTimeString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" }) : "") +
    "\nButiran pelanggan: buka halaman admin.";
  try {
    const r = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (!r.ok) {
      let desc = "";
      try { desc = String((await r.json()).description ?? ""); } catch (_) { /* abaikan */ }
      await sb.rpc(releaseFn, { p_id: id });
      console.error("telegram", r.status, desc);
      return json({ ok: false, code: "send_failed", telegram_status: r.status, telegram: desc.slice(0, 120) }, 502);
    }
  } catch (e) {
    await sb.rpc(releaseFn, { p_id: id });
    console.error("telegram fetch gagal", String(e).replace(token, "***"));
    return json({ ok: false, code: "send_failed", telegram: "rangkaian" }, 502);
  }
  return json({ ok: true });
});
