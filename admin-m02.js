// Panel enjin tempahan (M02) + tindakan admin. Semua perubahan keadaan melalui RPC admin (disahkan di pelayan).
(function(){
const sb=window.PS_SB;if(!sb)return;
const $=s=>document.querySelector(s),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const rm=n=>"RM"+(Math.round(Number(n)*100)/100);
const fmt=d=>new Date(d).toLocaleString("ms-MY",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kuala_Lumpur"});
const DAYS=["Ahad","Isnin","Selasa","Rabu","Khamis","Jumaat","Sabtu"];
const MSG={reason_required:"Sebab diperlukan.",reference_required:"Rujukan bank diperlukan.",amount_mismatch:"Jumlah tidak sepadan dengan deposit.",reference_used:"Rujukan ini sudah digunakan.",
 invalid_state:"Tindakan ini tidak dibenarkan untuk keadaan tempahan semasa.",unavailable:"Masa itu tidak tersedia.",stale:"Data telah berubah. Muat semula halaman ini dahulu.",no_location:"Lokasi tidak lagi tersedia.",
 no_opening_hours:"Tetapkan jam operasi dahulu.",no_origin:"Titik asal belum ditetapkan.",no_services:"Tiada perkhidmatan aktif.",invalid:"Input tidak sah.",not_found:"Tidak ditemui."};
async function call(fn,args,ctx){
  const {data,error}=await sb.rpc(fn,args);
  if(error){ctx.err("Ralat sistem: "+(error.message||""));return null}
  if(data&&data.ok===false){ctx.err(MSG[data.code]||("Tidak berjaya. Kod: "+data.code));return null}
  ctx.err("");return data||{ok:true}}
const ask=(m,d)=>{const v=window.prompt(m,d||"");return v==null?null:v.trim()};

window.PS_ADMIN_EXTRA=(card,act,r,ctx)=>{
  if(!r.booking_status||r.engine_version==null&&r.booking_status==="pending_payment"&&!r.start_ts&&!r.hold_expires_at&&r.status!=="x"){/* tempahan lama: tindakan asas melalui pilihan status */}
  const kv=(k,v)=>{const p=el("div","kv");p.append(el("span","k",k),el("span","v",v));card.insertBefore(p,act)};
  if(r.booking_status)kv("Keadaan",[r.booking_status,r.payment_status,r.deposit_disposition].join(" · "));
  if(r.hold_expires_at&&r.booking_status==="pending_payment")kv("Ditahan hingga",fmt(r.hold_expires_at));
  if(r.total_amount!=null)kv("Jumlah (pelayan)",rm(r.total_amount)+" (caj perjalanan "+rm(r.travel_fee)+")");
  const B=(txt,fn,cls)=>{const b=el("button",cls||"lnk",txt);b.type="button";b.addEventListener("click",async()=>{b.disabled=true;try{await fn()}finally{b.disabled=false}});act.appendChild(b)};
  const done=async(fn,args,msg)=>{const d=await call(fn,args,ctx);if(d){if(msg)ctx.err("");await ctx.reload();if(d.result&&d.result!=="confirmed")ctx.err("Keputusan: "+d.result)}};
  const st=r.booking_status,pay=r.payment_status,disp=r.deposit_disposition;
  if(r.proof_path)B("Lihat bukti bayaran",async()=>{const {data,error}=await sb.storage.from("payment-proofs").createSignedUrl(r.proof_path,300);if(error||!data||!data.signedUrl){ctx.err("Gagal membuka bukti bayaran: "+(error?error.message:""));return}window.open(data.signedUrl,"_blank","noopener")},"lnk gold");
  if(r.phone)B("Sekat nombor",async()=>{const why=ask("Sebab sekatan (wajib, ringkas; jangan tulis butiran peribadi tambahan):","");if(why&&confirm("Sekat nombor ini daripada menempah dalam talian?"))await done("admin_block_phone",{p_phone:r.phone,p_reason:why})},"lnk danger");
  if(st==="pending_payment"||(st==="expired"&&pay==="unpaid"))B("Sahkan deposit",async()=>{
    const amt=ask("Jumlah deposit diterima (RM):",String(r.deposit_amount||r.deposit||30));if(amt==null)return;
    const m=ask("Kaedah bayaran (contoh: DuitNow, Tunai):","DuitNow");if(m==null)return;
    const ref=ask("Rujukan bank / no. resit (kosongkan jika tunai):","");if(ref==null)return;
    await done("admin_confirm_deposit",{p_id:r.id,p_amount:Number(amt),p_method:m,p_reference:ref,p_received_at:new Date().toISOString(),p_note:""})},"btn gold");
  if(st==="pending_payment")B("Batal tempahan",async()=>{const why=ask("Sebab (pilihan):","")||"";if(!confirm("Batalkan tempahan ini? Rekod dikekalkan dan tidak dipadam."))return;await done("admin_cancel",{p_id:r.id,p_by:"admin",p_reason:why,p_forfeit:false})},"lnk danger");
  if(st==="confirmed"){
    B("Selesai",async()=>{if(confirm("Tandakan sesi selesai? Deposit ditolak daripada jumlah bayaran."))await done("admin_set_state",{p_id:r.id,p_event:"service_completed",p_reason:""})},"btn gold");
    B("Tidak hadir",async()=>{const why=ask("Sebab:","Pelanggan tidak hadir");if(why)await done("admin_set_state",{p_id:r.id,p_event:"no_show_recorded",p_reason:why})},"lnk danger");
    B("Pelanggan batal",async()=>{const why=ask("Sebab pembatalan (wajib):","");if(!why)return;
      if(!confirm("Polisi 24 jam dikira automatik oleh sistem:\n24 jam atau lebih sebelum sesi = deposit dipulangkan\nKurang 24 jam = deposit tidak dikembalikan\nTeruskan?"))return;
      await done("admin_cancel",{p_id:r.id,p_by:"customer",p_reason:why,p_forfeit:true})},"lnk danger");
    B("Kami batal",async()=>{const why=ask("Sebab pembatalan (wajib):","");if(why&&confirm("Deposit akan dipulangkan kepada pelanggan. Teruskan?"))await done("admin_cancel",{p_id:r.id,p_by:"business",p_reason:why,p_forfeit:false})},"lnk danger");
    if(r.row_version!=null)B("Ubah masa",async()=>{const t=ask("Masa baharu (YYYY-MM-DD HH:MM):",(r.booking_date||"")+" "+(r.booking_time||""));if(!t)return;const why=ask("Sebab (persetujuan pelanggan):","");if(why)await done("admin_reschedule",{p_id:r.id,p_new_start_local:t,p_reason:why,p_expected_version:r.row_version})});
  }
  if(st==="expired"&&pay==="paid"&&disp==="held"){
    B("Pulihkan tempahan",async()=>{await done("admin_recover_expired",{p_id:r.id})},"btn gold");
    B("Putuskan bayaran balik",async()=>{const why=ask("Sebab bayaran balik:","Slot tidak lagi tersedia");if(why)await done("admin_refund",{p_id:r.id,p_action:"decide",p_ref:"",p_reason:why})},"lnk danger")}
  if(st==="cancelled"&&pay==="paid"&&disp==="forfeited")B("Pulangkan deposit (budi bicara)",async()=>{const why=ask("Sebab (wajib):","");if(why)await done("admin_refund",{p_id:r.id,p_action:"decide",p_ref:"",p_reason:why})});
  if(pay==="paid"&&disp==="refund_due")B("Mulakan bayaran balik",async()=>{await done("admin_refund",{p_id:r.id,p_action:"initiate",p_ref:"",p_reason:"Bayaran balik dimulakan"})},"btn gold");
  if(pay==="refund_pending"){
    B("Sahkan bayaran balik",async()=>{const ref=ask("Rujukan bank bayaran balik:","");if(ref)await done("admin_refund",{p_id:r.id,p_action:"confirm",p_ref:ref,p_reason:"Disahkan"})},"btn gold");
    B("Bayaran balik gagal",async()=>{const why=ask("Sebab:","");if(why)await done("admin_refund",{p_id:r.id,p_action:"fail",p_ref:"",p_reason:why})},"lnk danger")}
};

// ===== Panel tetapan =====
const P=$("#m02Panel");if(!P)return;
const sec=(t)=>{const d=el("div","adm-card");d.appendChild(el("h3",null,t));P.appendChild(d);return d};
let seq=0;
async function panel(){
  const my=++seq;P.replaceChildren();const ctx={err:m=>{err.textContent=m||""},reload:panel};
  const head=sec("Enjin tempahan");const err=el("p","err");err.setAttribute("role","alert");head.appendChild(err);
  const {data:s}=await sb.from("business_settings").select("*").maybeSingle();
  if(my!==seq)return;
  if(!s){head.appendChild(el("p","muted","Tetapan sistem tidak dapat dimuatkan."));return}
  head.appendChild(el("p",null,"Status: "+(s.engine_enabled?"Hidup. Pelanggan memilih slot kosong semasa menempah.":"Mati. Borang lama digunakan.")));
  head.appendChild(el("p","small","Jeda antara sesi: "+s.min_buffer_min+" min · Tahan slot: "+s.hold_minutes+" min · Radius: "+s.max_radius_km+" km · Caj perjalanan: kadar blok RM"+s.fee_per_km+" (minimum RM"+s.min_travel_fee+")"));
  const t=el("button","btn gold",s.engine_enabled?"Matikan enjin":"Aktifkan enjin");t.type="button";
  t.addEventListener("click",async()=>{if(!confirm(s.engine_enabled?"Matikan enjin tempahan? Pelanggan akan kembali guna borang lama.":"Hidupkan enjin tempahan? Borang lama akan dihentikan."))return;
    const d=await call("admin_set_engine",{p_enabled:!s.engine_enabled},ctx);if(d){if(d.conflicts&&d.conflicts.length)alert("Tempahan lama bertindih (tidak dimigrasi): "+d.conflicts.join(", "));panel()}});
  const m=el("button","btn","Jalankan penyelenggaraan");m.type="button";
  m.addEventListener("click",async()=>{const d=await call("admin_run_maintenance",{},ctx);if(d){err.textContent="Selesai. Tempahan luput: "+d.expired+". Pelanggaran jadual: "+d.violations+".";panel()}});
  head.append(t," ",m);
  // peringatan H-1 (manual melalui WhatsApp)
  const rem=sec("Peringatan untuk tempahan 36 jam akan datang");
  const {data:due,error:dueErr}=await sb.rpc("admin_due_reminders");
  if(my!==seq)return;
  if(dueErr)rem.appendChild(el("p","muted","Senarai peringatan tidak dapat dimuatkan."));
  else if(!due||!due.length)rem.appendChild(el("p","muted","Tiada tempahan disahkan dalam tempoh 36 jam akan datang."));
  (due||[]).forEach(d=>{
    const row=el("div","kv");row.append(el("span","k",fmt(d.start_ts)+" · "+(d.ref||d.id)),el("span","v",d.name+(d.reminded?" · sudah dihantar":"")));
    let n=String(d.phone||"").replace(/[^0-9]/g,"");if(n.startsWith("0"))n="60"+n.slice(1);
    // Buka chat WhatsApp tanpa teks dalam URL (elak nama/butiran tempahan dalam URL).
    const a=el("a","lnk",d.reminded?"Hantar semula":"Hantar WhatsApp");a.href="https://wa.me/"+n;a.target="_blank";a.rel="noopener";
    a.addEventListener("click",async()=>{await call("admin_mark_reminded",{p_id:d.id},ctx);setTimeout(panel,500)});
    row.appendChild(a);rem.appendChild(row)});
  // kesihatan sistem
  const hl=sec("Status sistem");
  const {data:hs}=await sb.rpc("admin_health");
  if(my!==seq)return;
  if(!hs||!hs.length)hl.appendChild(el("p","muted","Belum ada rekod semakan. Semakan berjalan setiap 30 minit."));
  else{
    const last=Math.max.apply(null,hs.map(h=>new Date(h.checked_at).getTime()));
    const old=(Date.now()-last)/60000;
    if(old>90)hl.appendChild(el("p","muted","⚠ Semakan terakhir "+Math.round(old)+" minit lalu. Pemantau automatik mungkin berhenti."));
    hs.forEach(h=>{const row=el("div","kv");row.append(el("span","k",(h.ok?"✔ ":"⚠ ")+h.key),el("span","v",(h.detail||"")+" · "+fmt(h.checked_at)));hl.appendChild(row)});
  }
  // nombor disekat
  const blk=sec("Nombor disekat");
  const {data:blocked}=await sb.rpc("admin_list_blocked");
  if(my!==seq)return;
  if(!blocked||!blocked.length)blk.appendChild(el("p","muted","Tiada nombor disekat."));
  (blocked||[]).forEach(b=>{const row=el("div","kv");row.append(el("span","k",b.phone),el("span","v",(b.reason||"")+" · "+fmt(b.created_at)));
    const x=el("button","lnk","Buang sekatan");x.type="button";
    x.addEventListener("click",async()=>{if(!confirm("Buang sekatan untuk nombor ini?"))return;const d=await call("admin_unblock_phone",{p_phone:b.phone},ctx);if(d)panel()});
    row.appendChild(x);blk.appendChild(row)});
  // jam operasi
  const oh=sec("Jam operasi");
  const {data:hrs}=await sb.from("opening_hours").select("*").order("weekday").order("open_time");
  const {data:bl}=await sb.from("blocked_dates").select("*").order("starts_at");
  const {data:na}=await sb.from("v_needs_attention").select("*");
  const {data:sa}=await sb.from("v_schedule_alerts").select("*");
  if(my!==seq)return;
  if(!hrs||!hrs.length)oh.appendChild(el("p","muted","Belum ditetapkan. Tanpa jam operasi, sistem tidak menawarkan slot."));
  (hrs||[]).forEach(h=>{const row=el("div","kv");row.append(el("span","k",DAYS[h.weekday]),el("span","v",h.open_time.slice(0,5)+" - "+h.close_time.slice(0,5)));
    const x=el("button","lnk danger","Buang");x.type="button";x.addEventListener("click",async()=>{if(!confirm("Buang waktu ini?"))return;const {error}=await sb.from("opening_hours").delete().eq("id",h.id);if(error)ctx.err("Gagal membuang waktu.");else panel()});row.appendChild(x);oh.appendChild(row)});
  const f=el("form","m02f");
  f.innerHTML='<div class="days">'+DAYS.map((d,i)=>'<label><input type="checkbox" name="d" value="'+i+'"> '+d+'</label>').join(" ")+'</div><button type="button" class="lnk" data-all>Pilih semua hari</button><div>Buka <input type="time" name="o" required> hingga <input type="time" name="c" required></div><button class="btn gold" type="submit">Tambah untuk hari dipilih</button>';
  f.querySelector("[data-all]").addEventListener("click",()=>f.querySelectorAll("[name=d]").forEach(c=>c.checked=true));
  f.addEventListener("submit",async e=>{e.preventDefault();
    const ds=[...f.querySelectorAll("[name=d]:checked")].map(c=>+c.value);
    if(!ds.length){ctx.err("Pilih sekurang-kurangnya satu hari.");return}
    const {error}=await sb.from("opening_hours").insert(ds.map(w=>({weekday:w,open_time:f.o.value,close_time:f.c.value})));
    if(error)ctx.err("Gagal menambah. Pastikan waktu tutup selepas waktu buka dan tidak bertindih dengan waktu lain.");else panel()});
  oh.appendChild(f);
  // tarikh disekat
  const bd=sec("Tarikh disekat (cuti / tidak tersedia)");
  (bl||[]).forEach(b=>{const row=el("div","kv");row.append(el("span","k",fmt(b.starts_at)+" - "+fmt(b.ends_at)),el("span","v",b.reason||""));
    const x=el("button","lnk danger","Buang");x.type="button";x.addEventListener("click",async()=>{const {error}=await sb.from("blocked_dates").delete().eq("id",b.id);if(error)ctx.err("Gagal membuang tarikh disekat.");else panel()});row.appendChild(x);bd.appendChild(row)});
  const g=el("form","m02f");g.innerHTML='<input type="datetime-local" name="s" required> hingga <input type="datetime-local" name="e" required> <input name="r" placeholder="Sebab" maxlength="200"> <button class="btn gold" type="submit">Sekat</button>';
  g.addEventListener("submit",async e=>{e.preventDefault();const {error}=await sb.from("blocked_dates").insert({starts_at:new Date(g.s.value).toISOString(),ends_at:new Date(g.e.value).toISOString(),reason:g.r.value||null});if(error)ctx.err("Gagal menyekat tarikh.");else panel()});
  bd.appendChild(g);
  // perhatian
  if((na&&na.length)||(sa&&sa.length)){
    const al=sec("Perlu perhatian");
    (na||[]).forEach(n=>al.appendChild(el("p",null,"💰 "+(n.ref||n.id)+" · "+n.name+" · "+n.booking_status+"/"+n.payment_status+"/"+n.deposit_disposition)));
    (sa||[]).forEach(f=>{const row=el("div","kv");row.append(el("span","k","⚠ "+f.local_date+" "+f.kind),el("span","v","perlu "+Math.round(f.required_min||0)+" min, ada "+Math.round(f.actual_min||0)+" min (tempahan "+f.booking_a+(f.booking_b?" & "+f.booking_b:"")+")"));
      const k=el("button","lnk","Tandakan diketahui");k.type="button";k.addEventListener("click",async()=>{const n=ask("Nota (cara ia ditangani):","");if(n){await call("admin_ack_finding",{p_id:f.id,p_note:n},ctx);panel()}});row.appendChild(k);al.appendChild(row)})}
}
// Notifikasi dalam halaman: semak tempahan belum bayar tiap 30 saat; bunyi + tajuk tab bila bertambah.
let known=null,timer=null;const baseTitle=document.title;
function beep(){try{const a=new (window.AudioContext||window.webkitAudioContext)(),o=a.createOscillator(),g=a.createGain();o.connect(g);g.connect(a.destination);o.frequency.value=880;g.gain.value=.08;o.start();setTimeout(()=>{o.stop();a.close()},350)}catch(_){}}
async function watchNew(){
  const {count,error}=await sb.from("bookings").select("id",{count:"exact",head:true}).eq("booking_status","pending_payment");
  if(error||count==null)return;
  if(known!=null&&count>known){beep();document.title="("+count+") Tempahan baharu · "+baseTitle;
    if(window.Notification&&Notification.permission==="granted")try{new Notification("Tempahan baharu menunggu deposit")}catch(_){}
    panel()}
  else if(count===0)document.title=baseTitle;
  known=count}
function startWatch(){if(timer)return;watchNew();timer=setInterval(watchNew,30000);
  if(window.Notification&&Notification.permission==="default")document.addEventListener("click",()=>Notification.requestPermission(),{once:true})}
function stopWatch(){clearInterval(timer);timer=null;known=null;document.title=baseTitle}
let active=false;
window.PS_ADMIN_PANEL_START=function(){if(!window.PS_ADMIN_AUTHORIZED||active)return;active=true;panel();startWatch()};
window.PS_ADMIN_PANEL_STOP=function(){if(!active)return;active=false;P.replaceChildren();stopWatch()};
sb.auth.onAuthStateChange((ev,sess)=>{
  if(sess&&window.PS_ADMIN_AUTHORIZED)window.PS_ADMIN_PANEL_START();
  else window.PS_ADMIN_PANEL_STOP();
});
})();
