// Edge Function: upload-proof (VS-02).
// Semua pengesahan muat naik resit berlaku DI PELAYAN:
//  - token tempahan (ref + telefon + access_token) disemak melalui public.proof_upload_check()
//  - had kadar keseluruhan melalui public.proof_upload_allowed() (<40 fail/jam)
//  - saiz 1..5 MB dan kandungan SEBENAR (magic bytes JPG/PNG/WebP/PDF), bukan hanya Content-Type
// Fail ditulis ke bucket peribadi payment-proofs menggunakan service role; anon TIADA polisi tulis terus.
// Kemudian attach_proof() dipanggil (yang turut mengesahkan objek storan); jika gagal, fail dipadam.
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "https://mohdzulfadhli387-glitch.github.io")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
function corsFor(req: Request): Record<string, string> {
  const origin = (req.headers.get("origin") ?? "").replace(/\/$/, "");
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (o: unknown, s = 200, cors: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// Kenal pasti jenis fail daripada bait pertama kandungan (magic bytes).
function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return { mime: "image/png", ext: "png" };
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { mime: "image/webp", ext: "webp" };
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return { mime: "application/pdf", ext: "pdf" };
  return null;
}

// Baca badan permintaan secara aliran dengan siling bait keras; pulangkan null jika melebihi.
async function readCapped(req: Request, cap: number): Promise<Uint8Array | null> {
  if (!req.body) return null;
  const DRAIN_CAP = 32 * 1024 * 1024; // had keras mutlak; melebihi ini, sambungan diputuskan
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let over = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || !value.byteLength) continue;
      total += value.byteLength;
      if (total > DRAIN_CAP) { reader.cancel().catch(() => {}); return null; }
      if (total > cap) {
        // Melebihi had: jangan simpan bait lagi (memori terhad); longgarkan sisa aliran
        // sehingga DRAIN_CAP supaya respons 413 dapat dihantar dengan bersih.
        over = true;
        chunks.length = 0;
        continue;
      }
      if (!over) chunks.push(value);
    }
  } finally { try { reader.releaseLock(); } catch { /* ignore */ } }
  if (over) return null;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

async function sha256(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405, cors);

  // ---- SEMAKAN MURAH SEBELUM BADAN PERMINTAAN DIBACA/DIPARSE ----
  // ref, telefon dan token dihantar dalam query string supaya ia boleh disemak dahulu.
  const u = new URL(req.url);
  const ref = (u.searchParams.get("ref") ?? "").trim();
  const phone = (u.searchParams.get("phone") ?? "").trim();
  const token = (u.searchParams.get("token") ?? "").trim();
  if (!/^PST-[A-HJ-NP-Z2-9]{5}$/.test(ref) || phone.length < 6 || phone.length > 30 || token.length < 16 || token.length > 128) {
    return json({ ok: false, code: "invalid" }, 400, cors);
  }

  // Had kadar pra-badan ikut IP (hash) + had keseluruhan, SEBELUM membaca badan.
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  const ipHash = await sha256(ip + (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").slice(-16));
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: slotOk, error: se } = await sb.rpc("claim_proof_slot", { p_ip_hash: ipHash });
  if (se) return json({ ok: false, code: "db" }, 500, cors);
  if (slotOk !== true) return json({ ok: false, code: "rate_limited" }, 429, cors);

  // Sahkan tempahan + telefon + token SEBELUM memuatkan badan ke memori.
  const { data: allowedBooking, error: ce } = await sb.rpc("proof_upload_check", { p_ref: ref, p_phone: phone, p_token: token });
  if (ce) return json({ ok: false, code: "db" }, 500, cors);
  if (allowedBooking !== true) return json({ ok: false, code: "not_found" }, 403, cors);

  // ---- HANYA SEKARANG baca badan dengan siling bait keras ----
  // Had saiz TIDAK bergantung pada header Content-Length (boleh dipalsukan/ditipu).
  const MULTIPART_OVERHEAD = 64 * 1024;
  const HARD_CAP = MAX_BYTES + MULTIPART_OVERHEAD;
  const capped = await readCapped(req, HARD_CAP);
  if (capped === null) return json({ ok: false, code: "file_invalid" }, 413, cors);

  let form: FormData;
  try {
    const ct = req.headers.get("content-type") || "";
    if (!ct.toLowerCase().startsWith("multipart/form-data")) return json({ ok: false, code: "invalid" }, 400, cors);
    form = await new Request("https://local.invalid/upload", { method: "POST", headers: { "Content-Type": ct }, body: capped }).formData();
  } catch { return json({ ok: false, code: "invalid" }, 400, cors); }
  const file = form.get("file");
  if (!(file instanceof File)) return json({ ok: false, code: "file_invalid" }, 400, cors);
  if (file.size < 1 || file.size > MAX_BYTES) return json({ ok: false, code: "file_invalid" }, 400, cors);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return json({ ok: false, code: "file_invalid" }, 400, cors);

  // 2. Had kadar keseluruhan muat naik.
  const { data: rateOk } = await sb.rpc("proof_upload_allowed");
  if (rateOk !== true) return json({ ok: false, code: "rate_limited" }, 429, cors);

  // 3. Nama fail rawak UUID + sambungan daripada jenis SEBENAR.
  const fname = crypto.randomUUID() + "." + kind.ext;
  const up = await sb.storage.from("payment-proofs").upload(fname, bytes, { contentType: kind.mime, upsert: false });
  if (up.error) return json({ ok: false, code: "upload_failed" }, 500, cors);

  // 4. Kaitkan dengan tempahan (attach_proof mengesahkan objek storan sekali lagi).
  const { data: att, error: ae } = await sb.rpc("attach_proof", { p_ref: ref, p_phone: phone, p_token: token, p_path: fname });
  if (ae || !att || att.ok !== true) {
    await sb.storage.from("payment-proofs").remove([fname]).catch(() => {});
    const code = (att && att.code) || "upload_failed";
    return json({ ok: false, code }, code === "rate_limited" ? 429 : 400, cors);
  }
  return json({ ok: true, path: fname }, 200, cors);
});
