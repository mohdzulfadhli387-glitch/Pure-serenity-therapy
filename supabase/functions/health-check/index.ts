// Edge Function: health-check. Dipanggil cron tiap 30 minit. Menyemak Mapbox (geocode + laluan), kerja cron,
// kesegaran sandaran dan tempahan tersangkut. Merekod keadaan melalui health_record() dan menghantar Telegram
// HANYA bila keadaan berubah (rosak / pulih) atau setiap 6 jam selagi masih rosak. Tiada data pelanggan dalam mesej.
// Rahsia: MAPBOX_TOKEN (sedia ada untuk travel-quote), TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
type Check = { key: string; ok: boolean; detail: string };

async function get(url: string): Promise<{ status: number; body: any }> {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 8000);
  try { const r = await fetch(url, { signal: ac.signal }); let b: any = null; try { b = await r.json(); } catch (_) { /* abaikan */ } return { status: r.status, body: b }; }
  catch (_) { return { status: 0, body: null }; } finally { clearTimeout(t); }
}
const mbDetail = (s: number) => s === 0 ? "tiada sambungan/tamat masa" : s === 401 || s === 403 ? "token ditolak (" + s + ")" : s === 429 ? "had kuota dicapai (429)" : "HTTP " + s;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const checks: Check[] = [];

  // Had kadar: fungsi ini awam, jadi langkau jika semakan terakhir kurang 10 minit (melindungi kuota Mapbox).
  const { data: snap, error } = await sb.rpc("health_snapshot");
  if (snap && snap.last_check_min != null && snap.last_check_min < 10) return json({ ok: true, skipped: true });

  // Mapbox: geocode dan laluan (kedua-duanya digunakan oleh travel-quote)
  const token = Deno.env.get("MAPBOX_TOKEN");
  if (!token) checks.push({ key: "mapbox", ok: false, detail: "MAPBOX_TOKEN tiada dalam rahsia fungsi" });
  else {
    const g = await get("https://api.mapbox.com/search/geocode/v6/forward?q=" + encodeURIComponent("Teluk Panglima Garang") + "&country=my&limit=1&access_token=" + encodeURIComponent(token));
    const d = await get("https://api.mapbox.com/directions/v5/mapbox/driving/101.4000,3.0000;101.4100,3.0100?overview=false&access_token=" + encodeURIComponent(token));
    const gOk = g.status === 200 && (g.body?.features?.length ?? 0) > 0, dOk = d.status === 200 && (d.body?.routes?.length ?? 0) > 0;
    checks.push({ key: "mapbox", ok: gOk && dOk, detail: gOk && dOk ? "geocode dan laluan OK" : [!gOk ? "geocode: " + mbDetail(g.status) : "", !dOk ? "laluan: " + mbDetail(d.status) : ""].filter(Boolean).join("; ") });
  }

  // Pangkalan data: cron, sandaran, tempahan tersangkut
  if (error || !snap) checks.push({ key: "database", ok: false, detail: "health_snapshot gagal" });
  else {
    for (const j of snap.cron ?? []) {
      const never = j.age_min == null;
      const ok = never || (j.age_min <= j.limit_min && j.last_status !== "failed");
      checks.push({ key: "cron:" + j.job, ok, detail: never ? "belum berjalan" : "terakhir " + j.age_min + " min lalu (" + j.last_status + ")" + (j.last_status === "failed" ? ": " + j.message : "") });
    }
    const age = snap.backup_age_h;
    checks.push({ key: "sandaran", ok: age == null || age < 36, detail: age == null ? "belum ada sandaran" : "sandaran terakhir " + age + " jam lalu" });
    checks.push({ key: "hold-tersangkut", ok: (snap.stuck_holds ?? 0) === 0, detail: (snap.stuck_holds ?? 0) + " tempahan belum bayar melepasi masa luput (cron luput mungkin gagal)" });
  }

  const bad: string[] = [], good: string[] = [];
  for (const c of checks) {
    const { data: r } = await sb.rpc("health_record", { p_key: c.key, p_ok: c.ok, p_detail: c.detail });
    if (r?.alert) (c.ok ? good : bad).push("• <code>" + esc(c.key) + "</code>: " + esc(c.detail));
  }
  let sent = false;
  const tt = Deno.env.get("TELEGRAM_BOT_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if ((bad.length || good.length) && tt && chat) {
    const text = (bad.length ? "🚨 <b>Masalah sistem</b>\n" + bad.join("\n") + "\n" : "") + (good.length ? (bad.length ? "\n" : "") + "✅ <b>Telah pulih</b>\n" + good.join("\n") : "");
    try { sent = (await fetch("https://api.telegram.org/bot" + tt + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }) })).ok; } catch (_) { /* abaikan */ }
  }
  return json({ ok: true, checks: checks.map((c) => ({ key: c.key, ok: c.ok })), alerts: bad.length + good.length, sent });
});
