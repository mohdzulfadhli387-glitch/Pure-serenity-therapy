(function(){
const C=CONFIG,$=s=>document.querySelector(s);
const STATUS=["Menunggu deposit","Deposit diterima","Selesai","Dibatalkan"];
const sb=supabase.createClient(C.supabase.url,C.supabase.anonKey,{auth:{persistSession:true,autoRefreshToken:true}});
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
window.PS_SB=sb;
let rows=[];

STATUS.forEach(s=>{const o=el("option",null,s);o.value=s;$("#fStatus").appendChild(o)});

function waLink(phone){let d=String(phone).replace(/\D/g,"");if(d.startsWith("0"))d="6"+d;else if(!d.startsWith("60"))d="60"+d;return"https://wa.me/"+d}
function telLink(phone){return"tel:"+String(phone).replace(/[^\d+]/g,"")}
const rm=n=>"RM"+(Math.round(Number(n)*100)/100);
const fmt=d=>new Date(d).toLocaleString("ms-MY",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kuala_Lumpur"});

let enrollId=null;

// Semua elemen 2FA diakses dengan pagar. Jika HTML lama masih dalam cache
// pelayar (tiada #mfaBox), skrip ini mesti tetap berfungsi untuk log masuk.
const say=(sel,txt)=>{const e=$(sel);if(e)e.textContent=txt};
const setH=(sel,v)=>{const e=$(sel);if(e)e.hidden=v};
const on=(sel,ev,fn)=>{const e=$(sel);if(e)e.addEventListener(ev,fn)};
const field=(f,name)=>{const e=f.querySelector('input[name="'+name+'"]');return e?e:null};

async function show(){
  const {data:{session}}=await sb.auth.getSession();
  let needMfa=false;
  if(session){
    try{
      const {data:aal}=await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      needMfa=!!aal&&aal.nextLevel==="aal2"&&aal.currentLevel!=="aal2";
    }catch(_){needMfa=false}
  }
  setH("#loginBox",!!session);setH("#mfaBox",!needMfa);setH("#app",!session||needMfa);setH("#logout",!session);
  if(needMfa){const c=$("#mfaCode");if(c)c.focus();return}
  if(session){load();security()}
}

async function security(){
  if(!$("#mfaStatus"))return;
  let totp=[];
  try{const {data}=await sb.auth.mfa.listFactors();totp=(data&&data.totp)||[]}catch(_){return}
  const aktif=totp.filter(f=>f.status==="verified");
  say("#mfaStatus",aktif.length
    ? "Pengesahan dua langkah aktif ("+aktif.length+" pengesah). Polisi pangkalan data menolak sesi yang belum melalui kod."
    : "Pengesahan dua langkah belum aktif. Akaun ini hanya dilindungi kata laluan, sedangkan satu akaun ini boleh membaca semua tempahan pelanggan.");
  setH("#mfaStart",aktif.length>0);
  setH("#mfaDisable",aktif.length===0);
}

on("#mfaForm","submit",async e=>{e.preventDefault();say("#mfaErr","");
  const f=e.target,cf=field(f,"code");if(!cf)return;
  const code=cf.value.trim();
  const {data:lf}=await sb.auth.mfa.listFactors();
  const factor=((lf&&lf.totp)||[]).find(x=>x.status==="verified");
  if(!factor){say("#mfaErr","Tiada pengesah berdaftar untuk akaun ini.");return}
  const ch=await sb.auth.mfa.challenge({factorId:factor.id});
  if(ch.error){say("#mfaErr","Cabaran gagal. Cuba lagi.");return}
  const v=await sb.auth.mfa.verify({factorId:factor.id,challengeId:ch.data.id,code});
  if(v.error){say("#mfaErr","Kod salah atau sudah tamat tempoh.");return}
  cf.value="";show()});

on("#mfaStart","click",async()=>{
  say("#secErr","");setH("#mfaEnroll",false);setH("#mfaStart",true);
  const {data:lf}=await sb.auth.mfa.listFactors();
  for(const f of ((lf&&lf.all)||[])) if(f.status!=="verified") await sb.auth.mfa.unenroll({factorId:f.id});
  const {data,error}=await sb.auth.mfa.enroll({factorType:"totp",friendlyName:"Pure Serenity Admin"});
  if(error){say("#secErr","Gagal mendaftar pengesah: "+(error.message||"ralat tidak diketahui"));setH("#mfaStart",false);setH("#mfaEnroll",true);return}
  enrollId=data.id;
  const qr=(data.totp&&data.totp.qr_code)||"";
  const box=$("#mfaQr");
  if(box){
    box.replaceChildren();
    if(qr){const img=document.createElement("img");img.alt="Kod QR pengesah dua langkah";img.style.maxWidth="200px";
      img.src=qr.charAt(0)==="<"?"data:image/svg+xml;utf-8,"+encodeURIComponent(qr):qr;box.appendChild(img)}
  }
  say("#mfaSecret",(data.totp&&data.totp.secret)||"");
  const c=$("#mfaVerifyCode");if(c)c.focus()});

on("#mfaVerify","submit",async e=>{e.preventDefault();say("#secErr","");
  const f=e.target,cf=field(f,"code");if(!cf)return;
  const code=cf.value.trim();
  if(!enrollId){say("#secErr","Sesi pendaftaran tamat. Tekan \"Daftar pengesah\" semula.");return}
  const ch=await sb.auth.mfa.challenge({factorId:enrollId});
  if(ch.error){say("#secErr","Cabaran gagal. Cuba lagi.");return}
  const v=await sb.auth.mfa.verify({factorId:enrollId,challengeId:ch.data.id,code});
  if(v.error){say("#secErr","Kod salah. Pastikan jam telefon tepat dan cuba kod terbaharu.");return}
  enrollId=null;cf.value="";setH("#mfaEnroll",true);
  await security();load()});

on("#mfaDisable","click",async()=>{
  if(!confirm("Nyahaktifkan pengesahan dua langkah? Akaun ini akan kembali dilindungi kata laluan sahaja."))return;
  const {data:lf}=await sb.auth.mfa.listFactors();
  for(const f of ((lf&&lf.totp)||[])) if(f.status==="verified") await sb.auth.mfa.unenroll({factorId:f.id});
  setH("#mfaEnroll",true);await security()});

$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();$("#loginErr").textContent="";
  const f=e.target,{error}=await sb.auth.signInWithPassword({email:f.querySelector('input[name="email"]').value.trim(),password:f.querySelector('input[name="password"]').value});
  if(error){$("#loginErr").textContent="Emel atau kata laluan salah.";return}
  f.querySelector('input[name="password"]').value="";show()});
$("#logout").addEventListener("click",async()=>{await sb.auth.signOut();rows=[];$("#list").replaceChildren();show()});
$("#reload").addEventListener("click",load);
$("#exportCsv").addEventListener("click",()=>{
  const cols=["ref","created_at","name","phone","address","km","service","booking_date","booking_time","conditions","notes","price","travel","deposit","status"];
  const cell=v=>{let s=v==null?"":String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  const csv="\ufeff"+[cols.join(",")].concat(rows.map(r=>cols.map(c=>cell(r[c])).join(","))).join("\r\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  a.download="tempahan-"+new Date().toISOString().slice(0,10)+".csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)});
$("#fStatus").addEventListener("change",render);$("#fSearch").addEventListener("input",render);

async function load(){
  $("#appErr").textContent="";
  const {data,error}=await sb.from("bookings").select("*").order("created_at",{ascending:false}).limit(500);
  if(error){$("#appErr").textContent="Gagal memuatkan tempahan.";return}
  rows=data||[];
  if(!rows.length&&!(await isAdmin()))$("#appErr").textContent="Akaun ini belum didaftarkan sebagai admin.";
  render();
}
async function isAdmin(){const {data}=await sb.rpc("is_admin");return data===true}

function render(){
  const fs=$("#fStatus").value,q=$("#fSearch").value.trim().toLowerCase();
  const out=rows.filter(r=>(!fs||r.status===fs)&&(!q||(r.name+" "+r.phone+" "+(r.ref||"")).toLowerCase().includes(q)));
  const cnt=s=>rows.filter(r=>r.status===s).length;
  $("#stats").replaceChildren(...STATUS.map(s=>{const d=el("div","stat");d.append(el("b",null,cnt(s)),el("span",null,s));return d}));
  const list=$("#list");list.replaceChildren();
  if(!out.length){list.appendChild(el("p","muted","Tiada tempahan."));return}
  out.forEach(r=>{
    const c=el("div","bk st-"+STATUS.indexOf(r.status));
    const h=el("div","bk-h");h.append(el("b",null,r.name),el("span","pill",r.status));c.appendChild(h);
    const rowsInfo=[
      ["Rujukan",r.ref||"-"],["Masuk",fmt(r.created_at)],["Telefon",r.phone],["Pakej",r.service],
      ["Tarikh",(r.booking_date||"-")+" "+(r.booking_time||"")],
      ["Alamat",(r.address||"-")+(r.km!=null?" ("+r.km+" km)":"")],
      ["Harga",rm(r.price)+" · Caj perjalanan: "+(isNaN(Number(r.travel))?r.travel:rm(r.travel))],
      ["Deposit",rm(r.deposit)],["Kesihatan",r.conditions||"-"],["Catatan",r.notes||"-"]];
    rowsInfo.forEach(([k,v])=>{const p=el("div","kv");p.append(el("span","k",k),el("span","v",v));c.appendChild(p)});
    const act=el("div","acts");
    const w=el("a","btn wa-btn","WhatsApp");w.href=waLink(r.phone);w.target="_blank";w.rel="noopener";
    const t=el("a","btn gold","Telefon");t.href=telLink(r.phone);
    const sel=el("select");STATUS.forEach(s=>{const o=el("option",null,s);o.value=s;if(s===r.status)o.selected=true;sel.appendChild(o)});
    sel.addEventListener("change",async()=>{sel.disabled=true;
      const {error}=await sb.from("bookings").update({status:sel.value}).eq("id",r.id);
      if(error){$("#appErr").textContent=/PS403/.test(error.message||"")?"Peralihan ini perlu dibuat melalui butang tindakan di bawah tempahan.":"Gagal menukar status.";sel.value=r.status}else{r.status=sel.value;render()}
      sel.disabled=false});
    // Pembatalan, bukan padam: baris asal dan sejarahnya dikekalkan.
    const cxl=el("button","lnk danger","Batal");
    cxl.addEventListener("click",async()=>{
      const st=r.booking_status||null;
      if(st&&st!=="pending_payment"&&st!=="confirmed"){
        $("#appErr").textContent="Tempahan ini ("+st+") tidak boleh dibatalkan lagi.";return}
      let sebab="";
      if(st==="confirmed"){
        sebab=(prompt("Sebab pembatalan (sekurang-kurangnya 3 aksara):","")||"").trim();
        if(sebab.length<3){$("#appErr").textContent="Sebab diperlukan untuk tempahan yang sudah disahkan.";return}
      }else if(!confirm("Batalkan tempahan "+r.name+"? Rekod asal dikekalkan."))return;
      cxl.disabled=true;
      if(st){
        const {data,error}=await sb.rpc("admin_cancel",{p_id:r.id,p_by:"admin",p_reason:sebab,p_forfeit:false});
        if(error||(data&&data.ok===false))$("#appErr").textContent="Gagal membatalkan."+(data&&data.code?" ("+data.code+")":"");
        else await load();
      }else{
        const {error}=await sb.from("bookings").update({status:"Dibatalkan"}).eq("id",r.id);
        if(error)$("#appErr").textContent="Gagal membatalkan.";else{r.status="Dibatalkan";render()}
      }
      cxl.disabled=false});
    act.append(w,t,sel,cxl);c.appendChild(act);
    if(window.PS_ADMIN_EXTRA)window.PS_ADMIN_EXTRA(c,act,r,{reload:load,err:m=>{$("#appErr").textContent=m||""}});
    list.appendChild(c)});
}
show();
window.PS_ADMIN_READY=1;
})();
