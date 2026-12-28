// Edge Function: health-check. Dipanggil cron tiap 30 minit. Menyemak Mapbox (geocode + laluan), kerja cron,
// kesegaran sandaran dan tempahan tersangkut. Merekod keadaan melalui health_record() dan menghantar Telegram
// HANYA bila keadaan berubah (rosak / pulih) atau setiap 6 jam selagi masih rosak. Tiada data pelanggan dalam mesej.
// Rahsia: MAPBOX_TOKEN (sedia ada untuk travel-quote), TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
type Check = { key: string; ok: boolean; detail: string };

async function get(url: string): Promise<{ status: number; body: any }> {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 8000);
  try { const r = await fetch(url, { signal: ac.signal }); let b: any = null; try { b = await r.json(); } catch (_) { /* abaikan */ } return { status: r.status, body: b }; }
  catch (_) { return { status: 0, body: null }; } finally { clearTimeout(t); }
}
const mbDetail = (s: number) => s === 0 ? "tiada sambungan/tamat masa" : s === 401 || s === 403 ? "token ditolak (" + s + ")" : s === 429 ? "had kuota dicapai (429)" : "HTTP " + s;
const BACKUP_GRACE_H = 36;
function ageMin(iso: unknown): number | null {
  if (!iso) return null;
  const t = new Date(String(iso)).getTime();
  return Number.isFinite(t) ? (Date.now() - t) / 60000 : null;
}

// Rahsia kongsi untuk pemanggil dipercayai (pemicu DB / cron). Jika CRON_SECRET ditetapkan, header x-cron-secret mesti sepadan.
function authorized(req: Request): boolean {
  const want = Deno.env.get("CRON_SECRET");
  if (!want) return false; // gagal-tutup: jika CRON_SECRET tiada, semua permintaan ditolak
  const got = req.headers.get("x-cron-secret") ?? "";
  const a = new TextEncoder().encode(got), b = new TextEncoder().encode(want);
  let d = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) d |= (a[i] ?? 0) ^ b[i];
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);
  if (!Deno.env.get("CRON_SECRET")) return json({ ok: false, code: "not_configured" }, 503); // gagal-tutup
  if (!authorized(req)) return json({ ok: false, code: "unauthorized" }, 401);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const checks: Check[] = [];

  // Had kadar: fungsi ini awam, jadi langkau jika semakan terakhir kurang 10 minit (melindungi kuota Mapbox).
  const { data: snap, error } = await sb.rpc("health_snapshot");
  if (error || !snap) return json({ ok: false, code: "snapshot_unavailable" }, 503); // gagal tutup: jangan panggil Mapbox tanpa had
  if (snap.last_check_min != null && snap.last_check_min < 10) return json({ ok: true, skipped: true });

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
  // Aliran pelanggan: laman awam hidup, dan laluan tempahan (sebut harga -> slot) berfungsi melalui API awam (kunci anon)
  const site = await fetch("https://mohdzulfadhli387-glitch.github.io/Pure-serenity-therapy/", { signal: AbortSignal.timeout(8000) }).then(async (r) => ({ s: r.status, t: r.ok ? await r.text() : "" })).catch(() => ({ s: 0, t: "" }));
  checks.push({ key: "laman", ok: site.s === 200 && site.t.includes("engine.js"), detail: site.s === 200 ? (site.t.includes("engine.js") ? "laman awam OK" : "laman dimuat tetapi kandungan tidak lengkap") : "laman awam tidak dapat dibuka (" + (site.s || "tiada sambungan") + ")" });
  if (snap) {
    const base = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const H = { apikey: anon, Authorization: "Bearer " + anon, "Content-Type": "application/json" };
    let flow = "";
    if (!snap.engine_enabled) flow = "enjin tempahan dimatikan (pelanggan guna borang lama)";
    else if (!snap.open_hours) flow = "tiada jam operasi ditetapkan: tiada slot ditawarkan";
    else {
      try {
        const q = await (await fetch(base + "/functions/v1/travel-quote", { method: "POST", headers: H, body: JSON.stringify({ address: "Teluk Panglima Garang, Selangor" }), signal: AbortSignal.timeout(15000) })).json();
        if (!q?.ok || !q.quote_id) flow = "sebut harga perjalanan gagal (" + (q?.code ?? "tiada respons") + ")";
        else {
          const d = new Date(Date.now() + 8 * 3600e3 + 86400e3 * 2).toISOString().slice(0, 10);
          const sl = await (await fetch(base + "/rest/v1/rpc/get_slots", { method: "POST", headers: H, body: JSON.stringify({ p_service: snap.service_code, p_date: d, p_quote: q.quote_id }), signal: AbortSignal.timeout(15000) })).json();
          if (!sl?.ok) flow = "pemilih slot gagal (" + (sl?.code ?? sl?.message ?? "tiada respons") + ")";
        }
      } catch (_) { flow = "aliran tempahan tamat masa atau tiada sambungan"; }
    }
    checks.push({ key: "tempahan-online", ok: !flow, detail: flow || "sebut harga dan pemilih slot OK" });
    const un = snap.unattended_claims ?? 0, rf = snap.old_refunds ?? 0;
    checks.push({ key: "bayaran-tertunggak", ok: un === 0 && rf === 0, detail: un === 0 && rf === 0 ? "tiada bayaran tertunggak" : (un ? un + " tuntutan 'dah bayar' belum disemak lebih 2 jam" : "") + (un && rf ? "; " : "") + (rf ? rf + " deposit belum dipulangkan lebih 72 jam" : "") });
  }

  if (error || !snap) checks.push({ key: "database", ok: false, detail: "health_snapshot gagal" });
  else {
    const health = (snap.health && typeof snap.health === "object") ? snap.health : {};
    const firstSeenAgeMin = (key: string) => ageMin(health[key]?.first_seen);
    for (const j of snap.cron ?? []) {
      const never = j.age_min == null;
      const graceMin = Number(j.limit_min) > 0 ? Number(j.limit_min) : 60;
      const seenMin = firstSeenAgeMin("cron:" + j.job);
      if (never) {
        // Belum pernah berjalan: beri tempoh tangguh, kemudian jadikan tidak sihat.
        const inGrace = seenMin == null || seenMin < graceMin;
        checks.push({
          key: "cron:" + j.job, ok: inGrace,
          detail: inGrace ? "belum berjalan (tempoh tangguh " + graceMin + " min)" : "belum pernah berjalan selepas " + Math.round(seenMin!) + " min (had " + graceMin + " min)",
        });
      } else {
        const ok = j.age_min <= j.limit_min && j.last_status !== "failed";
        checks.push({ key: "cron:" + j.job, ok, detail: "terakhir " + j.age_min + " min lalu (" + j.last_status + ")" + (j.last_status === "failed" ? ": " + j.message : "") });
      }
    }
    const age = snap.backup_age_h;
    if (age == null) {
      // Belum ada sandaran: beri tempoh tangguh, kemudian tidak sihat supaya tidak senyap.
      const seenH = (firstSeenAgeMin("sandaran") ?? 0) / 60;
      const inGrace = seenH < BACKUP_GRACE_H;
      checks.push({
        key: "sandaran", ok: inGrace,
        detail: inGrace ? "belum ada sandaran (tempoh tangguh " + BACKUP_GRACE_H + " jam)" : "belum ada sandaran selepas " + Math.round(seenH) + " jam (had " + BACKUP_GRACE_H + " jam)",
      });
    } else {
      checks.push({ key: "sandaran", ok: age < BACKUP_GRACE_H, detail: "sandaran terakhir " + age + " jam lalu" });
    }
    checks.push({ key: "hold-tersangkut", ok: (snap.stuck_holds ?? 0) === 0, detail: (snap.stuck_holds ?? 0) + " tempahan belum bayar melepasi masa luput (cron luput mungkin gagal)" });
  }

  const bad: string[] = [], good: string[] = [];
  let recordErrors = 0;
  for (const c of checks) {
    const { data: r, error: re } = await sb.rpc("health_record", { p_key: c.key, p_ok: c.ok, p_detail: c.detail });
    if (re) { recordErrors++; continue; }
    if (r?.alert) (c.ok ? good : bad).push("• <code>" + esc(c.key) + "</code>: " + esc(c.detail));
  }
  let sent = false;
  const tt = Deno.env.get("TELEGRAM_BOT_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if ((bad.length || good.length) && tt && chat) {
    const text = (bad.length ? "🚨 <b>Masalah sistem</b>\n" + bad.join("\n") + "\n" : "") + (good.length ? (bad.length ? "\n" : "") + "✅ <b>Telah pulih</b>\n" + good.join("\n") : "");
    try { sent = (await fetch("https://api.telegram.org/bot" + tt + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }) })).ok; } catch (_) { /* abaikan */ }
  }
  return json({ ok: recordErrors === 0, record_errors: recordErrors, checks: checks.map((c) => ({ key: c.key, ok: c.ok })), alerts: bad.length + good.length, sent }, recordErrors > 0 ? 503 : 200);
});
