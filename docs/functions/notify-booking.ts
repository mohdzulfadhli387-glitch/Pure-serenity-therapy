import { createClient } from "jsr:@supabase/supabase-js@2";

// Dipanggil oleh pemicu pangkalan data selepas tempahan baharu. Hanya menerima {id}.
// Data diambil dari pangkalan data (kandungan panggilan tidak dipercayai) dan setiap
// tempahan dimaklumkan sekali sahaja. Mesej sengaja ringkas: tiada alamat, telefon atau data kesihatan.
const SITE = Deno.env.get("SITE_URL") ?? "https://mohdzulfadhli387-glitch.github.io/Pure-serenity-therapy";

async function send(text: string): Promise<boolean> {
  const tgToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const tgChat = Deno.env.get("TELEGRAM_CHAT_ID");
  const cmPhone = Deno.env.get("CALLMEBOT_PHONE");
  const cmKey = Deno.env.get("CALLMEBOT_APIKEY");
  let tried = false, ok = false;
  if (tgToken && tgChat) {
    tried = true;
    const r = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: tgChat, text, disable_web_page_preview: true }),
    });
    ok = ok || r.ok;
  }
  if (cmPhone && cmKey) {
    tried = true;
    const u = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(cmPhone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(cmKey)}`;
    const r = await fetch(u);
    ok = ok || r.ok;
  }
  if (!tried) throw new Error("tiada_saluran");
  return ok;
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let id: number | undefined;
  let claimed = false;
  try {
    id = (await req.json())?.id;
    if (!Number.isInteger(id)) return new Response("bad request", { status: 400 });

    const hasChannel = (Deno.env.get("TELEGRAM_BOT_TOKEN") && Deno.env.get("TELEGRAM_CHAT_ID")) ||
      (Deno.env.get("CALLMEBOT_PHONE") && Deno.env.get("CALLMEBOT_APIKEY"));
    if (!hasChannel) return new Response("saluran belum disetkan", { status: 503 });

    // tuntut secara atomik supaya tiada notifikasi berganda
    const { data: b, error } = await sb.from("bookings").update({ notified: true })
      .eq("id", id).eq("notified", false)
      .select("name,service,booking_date,booking_time,price,travel,deposit,proof_path")
      .maybeSingle();
    if (error) throw error;
    if (!b) return new Response("sudah dimaklumkan", { status: 200 });
    claimed = true;

    const jumlah = b.travel === "Luar kawasan" ? `RM${b.price} + caj perjalanan (luar kawasan)` : `RM${Number(b.price) + Number(b.travel || 0)}`;
    const text = [
      "TEMPAHAN BARU - Pure Serenity Therapy",
      `Nama: ${b.name}`,
      `Pakej: ${b.service}`,
      `Tarikh: ${b.booking_date} ${b.booking_time}`,
      `Jumlah: ${jumlah}`,
      `Deposit RM${b.deposit}: ${b.proof_path ? "bukti bayaran dimuat naik" : "tiada bukti"}`,
      `Semak di admin: ${SITE}/admin.html`,
    ].join("\n");

    if (!(await send(text))) throw new Error("hantar_gagal");
    return new Response("ok");
  } catch (_e) {
    if (claimed && id !== undefined) await sb.from("bookings").update({ notified: false }).eq("id", id);
    return new Response("ralat", { status: 500 });
  }
});
