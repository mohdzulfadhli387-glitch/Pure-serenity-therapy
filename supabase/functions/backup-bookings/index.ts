// Edge Function: backup-bookings. Dipanggil cron harian. Menulis salinan JSON (tempahan, lejar bayaran, peristiwa)
// ke baldi PERIBADI `backups` (tiada polisi awam; hanya service_role). Mengandungi data peribadi (PDPA): jangan kongsi.
// Tidak memulangkan data; hanya bilangan baris. Satu fail bagi setiap hari (ditulis ganti); simpan 30 hari terkini.
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });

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

const MAX_ROWS = 200000; // had baris bagi setiap jadual

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);
  if (!Deno.env.get("CRON_SECRET")) return json({ ok: false, code: "not_configured" }, 503); // gagal-tutup
  if (!authorized(req)) return json({ ok: false, code: "unauthorized" }, 401);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const bucket = sb.storage.from("backups");

  // Elak panggilan berulang: jika fail hari ini ditulis dalam 30 minit lepas, langkau.
  const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const name = `bookings-${day}.json`;
  const { data: existing } = await bucket.list("", { search: name, limit: 5 });
  const hit = (existing ?? []).find((f) => f.name === name);
  if (hit?.updated_at && Date.now() - new Date(hit.updated_at).getTime() < 30 * 60e3) return json({ ok: true, skipped: true });

  const tables = ["bookings", "payment_ledger", "booking_events", "blocked_phones", "booking_reminders"];
  const out: Record<string, unknown[]> = {}; const counts: Record<string, number> = {};
  for (const t of tables) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      if (from >= MAX_ROWS) return json({ ok: false, code: "too_large", table: t }, 500); // had keselamatan
      const { data, error } = await sb.from(t).select("*").range(from, from + 999);
      if (error) return json({ ok: false, code: "db", table: t }, 500);
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    out[t] = rows; counts[t] = rows.length;
  }
  const body = JSON.stringify({ taken_at: new Date().toISOString(), counts, ...out });
  const up = await bucket.upload(name, new Blob([body], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  if (up.error) return json({ ok: false, code: "upload" }, 500);

  // Simpan 30 fail terkini
  const { data: all } = await bucket.list("", { limit: 200, sortBy: { column: "name", order: "desc" } });
  const old = (all ?? []).filter((f) => /^bookings-\d{4}-\d{2}-\d{2}\.json$/.test(f.name)).slice(30).map((f) => f.name);
  if (old.length) await bucket.remove(old);
  return json({ ok: true, counts, bytes: body.length });
});
