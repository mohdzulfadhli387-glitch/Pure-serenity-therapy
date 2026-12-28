// Edge Function: admin-login. Log masuk admin (emel + kata laluan) melalui pelayan supaya
// cubaan gagal dihadkan DI PELAYAN (pangkalan data), bukan hanya dalam pelayar.
// - Had berbilang dimensi: 5 kegagalan/emel dan 10 kegagalan/IP dalam 15 minit,
//   siling kecemasan global 200 kegagalan/10 minit -> 429 (kunci sementara).
//   Setiap cubaan ditempah secara atomik sebelum semakan kata laluan (anti-burst).
// - IP ialah cf-connecting-ip yang ditetapkan proksi Cloudflare (bukan x-forwarded-for pelanggan).
// - Kata laluan disemak oleh Supabase Auth (GoTrue) menggunakan kunci anon (peranan pengguna biasa).
// - Memulangkan sesi yang sama seperti supabase.auth.signInWithPassword.
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

async function sha256(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "https://mohdzulfadhli387-glitch.github.io")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
function corsFor(req: Request): Record<string, string> {
  const origin = (req.headers.get("origin") ?? "").replace(/\/$/, "");
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (o: unknown, s = 200, cors: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// Siapkan baris reservasi dan laporkan kegagalan RPC (jangan abaikan ralat).
async function finishAttempt(sb: any, eventId: number, ok: boolean): Promise<boolean> {
  try {
    const { error } = await sb.rpc("admin_login_finish", { p_id: eventId, p_ok: ok });
    return !error;
  } catch {
    return false;
  }
}

// Hanya respons kelayakan salah yang dikira sebagai cubaan gagal. Ralat GoTrue lain
// (5xx, 429, badan rosak) dineutralkan dengan menandakan baris ok=true.
function isInvalidCredentials(r: Response, j: any): boolean {
  if (r.ok || !j || (r.status !== 400 && r.status !== 401)) return false;
  const code = String(j.error_code ?? j.error ?? "").toLowerCase();
  const msg = String(j.msg ?? j.error_description ?? j.message ?? "").toLowerCase();
  return code === "invalid_credentials" || code === "invalid_grant" ||
    msg.includes("invalid login credentials") || msg.includes("invalid credentials");
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405, cors);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, code: "invalid" }, 400, cors); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (email.length < 5 || email.length > 200 || password.length < 1 || password.length > 200) return json({ ok: false, code: "invalid" }, 400, cors);

  // Had cubaan pelbagai dimensi: emel (identiti), IP pelayan (cf-connecting-ip, tidak boleh
  // dipalsukan pelanggan) dan siling kecemasan global yang tinggi. Satu IP tidak boleh
  // menghabiskan kuota global untuk mengunci semua admin. Tiada fallback ke x-forwarded-for.
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  const ipHash = await sha256(ip + (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").slice(-16));
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  // Tempah cubaan secara atomik SEBELUM kata laluan disemak. Hanya kelayakan salah
  // mengekalkan ok=false; ralat upstream/DB dan log masuk sah dineutralkan (ok=true).
  // Letusan serentak tidak boleh melepasi had kerana reservasi bersiri di pangkalan data.
  const { data: gate, error: ge } = await sb.rpc("admin_login_reserve", { p_email: email, p_ip_hash: ipHash });
  if (ge) return json({ ok: false, code: "db" }, 500, cors);
  if (!gate?.allowed) return json({ ok: false, code: "locked", wait_seconds: gate?.wait_seconds ?? 900 }, 429, cors);
  const eventId = Number(gate?.event_id);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) return json({ ok: false, code: "db" }, 500, cors);

  let r: Response;
  try {
    r = await fetch(Deno.env.get("SUPABASE_URL")! + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    // gangguan GoTrue bukan cubaan kata laluan: neutralkan baris reservasi
    if (!(await finishAttempt(sb, eventId, true))) return json({ ok: false, code: "db" }, 500, cors);
    return json({ ok: false, code: "unreachable" }, 503, cors);
  }
  const j: any = await r.json().catch(() => null);
  const loggedIn = r.ok && j?.access_token && j?.refresh_token;
  if (!loggedIn) {
    if (!isInvalidCredentials(r, j)) {
      // Ralat upstream lain (5xx/429/badan rosak) bukan kata laluan salah: neutralkan.
      if (!(await finishAttempt(sb, eventId, true))) return json({ ok: false, code: "db" }, 500, cors);
      return json({ ok: false, code: "unreachable" }, 503, cors);
    }
    // Kata laluan salah: baris kekal ok=false (dikira dalam had kadar).
    if (!(await finishAttempt(sb, eventId, false))) return json({ ok: false, code: "db" }, 500, cors);
    return json({ ok: false, code: "invalid" }, 401, cors);
  }
  // PENTING: kata laluan sah BUKAN cukup. Pengguna mesti tersenarai dalam public.admin_users
  // (semakan di pelayan guna service role - jadual itu tiada polisi untuk anon/authenticated).
  // Jika bukan admin: batalkan sesi GoTrue yang baru dibuat dan jangan pulangkan token.
  const uid = j.user?.id;
  const { data: adm, error: ae } = uid
    ? await sb.from("admin_users").select("user_id").eq("user_id", uid).maybeSingle()
    : { data: null, error: null };
  if (ae) {
    // Ralat DB bukan bukti kata laluan salah: neutralkan supaya tidak mengunci akaun.
    if (!(await finishAttempt(sb, eventId, true))) return json({ ok: false, code: "db" }, 500, cors);
    return json({ ok: false, code: "db" }, 500, cors);
  }
  if (!adm) {
    const neutralized = await finishAttempt(sb, eventId, true); // kata laluan sah, bukan admin
    try { await fetch(Deno.env.get("SUPABASE_URL")! + "/auth/v1/logout", { method: "POST", headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: "Bearer " + j.access_token } }); } catch { /* sesi luput sendiri */ }
    if (!neutralized) return json({ ok: false, code: "db" }, 500, cors);
    return json({ ok: false, code: "not_admin" }, 403, cors);
  }
  if (!(await finishAttempt(sb, eventId, true))) {
    try { await fetch(Deno.env.get("SUPABASE_URL")! + "/auth/v1/logout", { method: "POST", headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: "Bearer " + j.access_token } }); } catch { /* sesi luput sendiri */ }
    return json({ ok: false, code: "db" }, 500, cors);
  }
  return json({ ok: true, access_token: j.access_token, refresh_token: j.refresh_token, expires_in: j.expires_in, expires_at: j.expires_at, user: { id: uid, email: j.user?.email } }, 200, cors);
});
