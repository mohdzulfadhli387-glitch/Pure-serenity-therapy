// Edge Function: admin-login. Log masuk admin (emel + kata laluan) melalui pelayan supaya
// cubaan gagal dihadkan DI PELAYAN (pangkalan data), bukan hanya dalam pelayar.
// - Had: 5 kegagalan per emel atau 20 kegagalan per IP dalam 15 minit -> 429 (kunci sementara).
// - Kata laluan disemak oleh Supabase Auth (GoTrue) menggunakan kunci anon (peranan pengguna biasa).
// - Memulangkan sesi yang sama seperti supabase.auth.signInWithPassword.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "https://mohdzulfadhli387-glitch.github.io")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
function corsFor(req: Request): Record<string, string> {
  const origin = (req.headers.get("origin") ?? "").replace(/\/$/, "");
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (o: unknown, s = 200, cors: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405, cors);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, code: "invalid" }, 400, cors); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (email.length < 5 || email.length > 200 || password.length < 1 || password.length > 200) return json({ ok: false, code: "invalid" }, 400, cors);

  // Supabase Edge berada di belakang Cloudflare: Cloudflare menetapkan cf-connecting-ip + cf-ray
  // dan MENOLAK (403) permintaan pelanggan yang cuba membawa CF-Connecting-IP sendiri (diuji).
  // Kedua-dua header wajib ada; tiada fallback kepada header yang dikawal pelanggan (x-forwarded-for).
  // Sebagai pertahanan berlapis, admin_login_check turut mengenakan had GLOBAL bebas-IP
  // (30 kegagalan / 10 minit untuk semua IP), jadi putaran IP tidak membantu.
  const ip = req.headers.get("cf-connecting-ip") || "";
  const ray = req.headers.get("cf-ray") || "";
  if (!ip || !ray) return json({ ok: false, code: "invalid" }, 400, cors);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: gate, error: ge } = await sb.rpc("admin_login_check", { p_email: email, p_ip: ip });
  if (ge) return json({ ok: false, code: "db" }, 500, cors);
  if (!gate?.allowed) return json({ ok: false, code: "locked", wait_seconds: gate?.wait_seconds ?? 900 }, 429, cors);

  let r: Response;
  try {
    r = await fetch(Deno.env.get("SUPABASE_URL")! + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch { return json({ ok: false, code: "unreachable" }, 503, cors); }
  const j: any = await r.json().catch(() => null);
  const loggedIn = r.ok && j?.access_token && j?.refresh_token;
  if (!loggedIn) {
    await sb.rpc("admin_login_record", { p_email: email, p_ip: ip, p_ok: false });
    return json({ ok: false, code: "invalid" }, 401, cors);
  }
  // PENTING: kata laluan sah BUKAN cukup. Pengguna mesti tersenarai dalam public.admin_users
  // (semakan di pelayan guna service role - jadual itu tiada polisi untuk anon/authenticated).
  // Jika bukan admin: batalkan sesi GoTrue yang baru dibuat dan jangan pulangkan token.
  const uid = j.user?.id;
  const { data: adm, error: ae } = uid
    ? await sb.from("admin_users").select("user_id").eq("user_id", uid).maybeSingle()
    : { data: null, error: null };
  if (ae) return json({ ok: false, code: "db" }, 500, cors);
  if (!adm) {
    try { await fetch(Deno.env.get("SUPABASE_URL")! + "/auth/v1/logout", { method: "POST", headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: "Bearer " + j.access_token } }); } catch { /* sesi luput sendiri */ }
    await sb.rpc("admin_login_record", { p_email: email, p_ip: ip, p_ok: false });
    return json({ ok: false, code: "not_admin" }, 403, cors);
  }
  await sb.rpc("admin_login_record", { p_email: email, p_ip: ip, p_ok: true });
  return json({ ok: true, access_token: j.access_token, refresh_token: j.refresh_token, expires_in: j.expires_in, expires_at: j.expires_at, user: { id: uid, email: j.user?.email } }, 200, cors);
});
