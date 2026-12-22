// Edge Function: travel-quote (M02). Berjalan di pelayan sahaja.
// - Membaca titik asal PERIBADI melalui get_origin_for_quote() (service_role sahaja).
// - Memanggil Mapbox (token pelayan dalam rahsia MAPBOX_TOKEN), menyimpan sebut harga melalui record_travel_quote().
// - Tidak memulangkan koordinat asal atau laluan. Gagal = tiada sebut harga (fail-closed).
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "https://mohdzulfadhli387-glitch.github.io")
  .split(",")
  .map((s) => s.trim().replace(/\/$/, ""))
  .filter(Boolean);

function corsFor(req: Request): Record<string, string> {
  const origin = (req.headers.get("origin") ?? "").replace(/\/$/, "");
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

async function sha256(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371, rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function getJSON(url: string) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ac.signal });
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}
const inMY = (lat: number, lon: number) => lat > 0.8 && lat < 7.6 && lon > 98.9 && lon < 119.5;

Deno.serve(async (req) => {
  const cors = corsFor(req);
  const json = (o: unknown, s = 200) =>
    new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, code: "invalid" }, 400); }

  const address = typeof body.address === "string" ? body.address.trim() : "";
  if (address.length < 6 || address.length > 300) return json({ ok: false, code: "invalid" }, 400);
  const gLat = Number(body.lat), gLon = Number(body.lon);
  const useGps = body.lat != null && body.lon != null && Number.isFinite(gLat) && Number.isFinite(gLon) && inMY(gLat, gLon);

  const token = Deno.env.get("MAPBOX_TOKEN");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  if (!token) return json({ ok: false, code: "not_configured" }, 503);

  const { data: origin, error: oe } = await sb.rpc("get_origin_for_quote");
  if (oe || !origin || origin.lat == null) return json({ ok: false, code: "not_configured" }, 503);

  // Semak bajet SEBELUM memanggil Mapbox. Setiap panggilan Mapbox berbayar,
  // jadi had kadar mesti dipakai dahulu, bukan selepas rangkaian dipanggil.
  // Supabase Edge berada di belakang Cloudflare: cf-connecting-ip ditetapkan oleh proksi (tidak boleh dipalsukan;
  // pelanggan yang cuba menghantar header ini ditolak 403 oleh Cloudflare). TIADA fallback ke x-forwarded-for.
  const ip = req.headers.get("cf-connecting-ip") || "";
  if (!ip) return json({ ok: false, code: "invalid" }, 400);
  const ipHash = await sha256(ip + (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").slice(-16));
  // Had keseluruhan (BUKAN ikut IP): bajet harian dikongsi untuk semua pelawat, jadi
  // putaran IP/proksi tidak dapat melepasi siling kos Mapbox. Disemak di pangkalan data
  // (m02_private.rate_events) SEBELUM sebarang panggilan berbayar.
  const { data: budgetOk } = await sb.rpc("claim_quote_budget");
  if (budgetOk !== true) return json({ ok: false, code: "rate_limited" }, 429);
  const { data: allowed } = await sb.rpc("claim_quote_slot", { p_ip_hash: ipHash });
  if (allowed !== true) return json({ ok: false, code: "rate_limited" }, 429);

  try {
    // Geokod alamat SENTIASA (termasuk bila pelanggan hantar GPS): GPS tidak dipercayai begitu sahaja.
    const g = await getJSON(
      "https://api.mapbox.com/search/geocode/v6/forward?q=" + encodeURIComponent(address) +
        "&country=my&limit=1&language=ms&proximity=" + origin.lon + "," + origin.lat +
        "&access_token=" + encodeURIComponent(token),
    );
    const f = g.features && g.features[0];
    if (!f) return json({ ok: false, code: "address_not_found" });
    const conf = f.properties?.match_code?.confidence;
    let dLon = f.geometry.coordinates[0], dLat = f.geometry.coordinates[1]; // titik daripada alamat
    // Semakan keyakinan alamat BERLAKU SENTIASA, termasuk bila GPS dihantar.
    if (conf === "low") return json({ ok: false, code: "address_unclear" });
    if (useGps) {
      // Terima GPS hanya jika ia dekat dengan lokasi alamat yang digeokod (<= 2 km).
      if (haversineKm(dLat, dLon, gLat, gLon) > 2) return json({ ok: false, code: "address_gps_mismatch" });
      dLat = gLat; dLon = gLon;
    }
    const d = await getJSON(
      "https://api.mapbox.com/directions/v5/mapbox/driving/" + origin.lon + "," + origin.lat + ";" + dLon + "," + dLat +
        "?overview=false&access_token=" + encodeURIComponent(token),
    );
    const route = d.routes && d.routes[0];
    if (!route) return json({ ok: false, code: "no_route" });

    const norm = address.toLowerCase().replace(/\s+/g, " ").trim();
    const { data, error } = await sb.rpc("record_travel_quote", {
      p_address_hash: await sha256(norm),
      p_lat: dLat, p_lon: dLon,
      p_road_km: route.distance / 1000, p_drive_min: route.duration / 60,
      p_quality: "exact", p_ip_hash: ipHash,
    });
    if (error || !data) return json({ ok: false, code: "routing_unavailable" }, 503);
    return json(data, data.ok ? 200 : 429);
  } catch (_e) {
    return json({ ok: false, code: "routing_unavailable" }, 503);
  }
});
