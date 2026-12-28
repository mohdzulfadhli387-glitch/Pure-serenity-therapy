(function(){
const C=CONFIG,$=s=>document.querySelector(s);
const STATUS=["Menunggu deposit","Deposit diterima","Selesai","Dibatalkan"];
const sb=supabase.createClient(C.supabase.url,C.supabase.publishableKey,{auth:{persistSession:true,autoRefreshToken:true}});
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
window.PS_SB=sb;
let rows=[];

STATUS.forEach(s=>{const o=el("option",null,s);o.value=s;$("#fStatus").appendChild(o)});

function waLink(phone){let d=String(phone).replace(/\D/g,"");if(d.startsWith("0"))d="6"+d;else if(!d.startsWith("60"))d="60"+d;return"https://wa.me/"+d}
function telLink(phone){return"tel:"+String(phone).replace(/[^\d+]/g,"")}
const rm=n=>"RM"+(Math.round(Number(n)*100)/100);
const fmt=d=>new Date(d).toLocaleString("ms-MY",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kuala_Lumpur"});

const setH=(sel,v)=>{const e=$(sel);if(e)e.hidden=v};
let mfaFactorId=null,enrollFactorId=null,enrollSkipped=false;
function setAuthorized(v){
  window.PS_ADMIN_AUTHORIZED=!!v;
  if(v&&typeof window.PS_ADMIN_PANEL_START==="function")window.PS_ADMIN_PANEL_START();
  if(!v&&typeof window.PS_ADMIN_PANEL_STOP==="function")window.PS_ADMIN_PANEL_STOP();
}

async function show(){
  setAuthorized(false);
  const {data:{session}}=await sb.auth.getSession();
  mfaFactorId=null;
  if(!session){setH("#loginBox",false);setH("#mfaBox",true);setH("#enrollBox",true);setH("#app",true);setH("#logout",true);return}
  let needMfa=false,fid=null,unsupported=false,verifiedCount=0;
  try{
    const [{data:lvl,error:le},{data:fl,error:fe}]=await Promise.all([sb.auth.mfa.getAuthenticatorAssuranceLevel(),sb.auth.mfa.listFactors()]);
    if(le||fe||!lvl)throw new Error("mfa_state");
    const totpVerified=((fl&&fl.totp)||[]).filter(x=>x.status==="verified");
    const allFactors=Array.isArray(fl&&fl.all)?fl.all:((fl&&fl.totp)||[]);
    const allVerified=allFactors.filter(x=>x&&x.status==="verified");verifiedCount=allVerified.length;
    // Peraturan selamat untuk staging: jika tiada faktor disahkan, aal1 dibenarkan.
    // Jika ada faktor disahkan dan sesi masih aal1, TOTP diperlukan sebelum data dimuatkan.
    if(lvl.nextLevel==="aal2"&&lvl.currentLevel!=="aal2"){
      if(totpVerified.length){needMfa=true;fid=totpVerified[0].id}
      else if(allVerified.length)unsupported=true;
    }
  }catch(_){
    setH("#loginBox",false);setH("#mfaBox",true);setH("#enrollBox",true);setH("#app",true);setH("#logout",true);
    $("#loginErr").textContent="Status pengesahan dua langkah tidak dapat disemak. Muat semula halaman.";
    return;
  }
  if(needMfa||unsupported){
    setH("#loginBox",true);setH("#mfaBox",false);setH("#enrollBox",true);setH("#app",true);setH("#logout",false);
    mfaFactorId=needMfa?fid:null;
    const mf=$("#mfaForm");if(mf)mf.hidden=unsupported;
    const mu=$("#mfaUnsupported");
    if(mu){
      mu.hidden=!unsupported;
      mu.textContent=unsupported?"Akaun ini mempunyai faktor MFA yang tidak disokong oleh halaman admin (hanya TOTP). Sila log keluar dan hubungi pemilik.":"";
    }
    const me=$("#mfaErr");if(me)me.textContent="";
    return;
  }
  setH("#loginBox",true);setH("#mfaBox",true);setH("#app",false);setH("#logout",false);
  setH("#enrollBox",!(verifiedCount===0&&!enrollSkipped&&await isAdmin()));
  setAuthorized(true);
  load();
}

// Log masuk melalui Edge Function `admin-login`: had cubaan dikuatkuasakan DI PELAYAN
// (5 kegagalan/emel, 10 kegagalan/IP dalam 15 minit, siling kecemasan global 200/10 minit;
// IP diperoleh pelayan daripada cf-connecting-ip, bukan header pelayar).
// Kaunter localStorage hanya untuk UX (elak butang ditekan berulang), BUKAN kawalan keselamatan.
const LK="pst_admin_login_fail";
const lkRead=()=>{try{const o=JSON.parse(localStorage.getItem(LK)||"{}");return{n:Number(o.n)||0,until:Number(o.until)||0}}catch(_){return{n:0,until:0}}};
const lkWrite=o=>{try{localStorage.setItem(LK,JSON.stringify(o))}catch(_){}};
$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();const errEl=$("#loginErr");errEl.textContent="";
  const f=e.target,lk=lkRead(),now=Date.now();
  if(lk.until>now){errEl.textContent="Terlalu banyak cubaan. Cuba lagi dalam "+Math.ceil((lk.until-now)/1000)+" saat.";return}
  const btn=f.querySelector('button[type="submit"]');if(btn)btn.disabled=true;
  try{
    const email=f.querySelector('input[name="email"]').value.trim();
    const r=await fetch(sb.url.replace(/\/$/,"")+"/functions/v1/admin-login",{method:"POST",
      headers:{apikey:sb.publishableKey,Authorization:"Bearer "+sb.publishableKey,"Content-Type":"application/json"},
      body:JSON.stringify({email,password:f.querySelector('input[name="password"]').value})});
    const j=await r.json().catch(()=>({}));
    if(r.status===429&&j&&j.code==="locked"){const w=Number(j.wait_seconds)||900;lkWrite({n:5,until:Date.now()+w*1000});
      errEl.textContent="Terlalu banyak cubaan log masuk. Cuba lagi dalam "+Math.ceil(w/60)+" minit.";return}
    if(r.status===403&&j&&j.code==="not_admin"){errEl.textContent="Akaun ini bukan akaun admin.";return}
    if(!r.ok||!j||!j.ok||!j.access_token){
      const bad=r.status===401;
      lk.n=bad?lk.n+1:lk.n;if(lk.n>=5)lk.until=Date.now()+Math.min(60*Math.pow(2,lk.n-5),900)*1000;lkWrite(lk);
      errEl.textContent=bad?"Emel atau kata laluan salah.":"Log masuk tidak tersedia buat masa ini. Cuba lagi sebentar lagi.";return}
    lkWrite({n:0,until:0});
    await sb.auth.setSession({access_token:j.access_token,refresh_token:j.refresh_token});
    f.querySelector('input[name="password"]').value="";show();
  } finally { if(btn)btn.disabled=false }
});
$("#mfaForm").addEventListener("submit",async e=>{
  e.preventDefault();const errEl=$("#mfaErr");errEl.textContent="";
  const code=(e.target.querySelector('input[name="code"]').value||"").trim();
  if(!/^\d{6}$/.test(code)||!mfaFactorId){errEl.textContent="Masukkan kod 6 digit yang sah.";return}
  const btn=e.target.querySelector('button[type="submit"]');if(btn)btn.disabled=true;
  try{
    const {data:ch,error:ce}=await sb.auth.mfa.challenge({factorId:mfaFactorId});
    if(ce||!ch){errEl.textContent="Cabaran dua langkah gagal. Cuba lagi.";return}
    const {data:v,error:ve}=await sb.auth.mfa.verify({factorId:mfaFactorId,challengeId:ch.id,code});
    if(ve||!v){errEl.textContent="Kod salah atau sudah tamat tempoh.";return}
    if(v.access_token&&v.refresh_token)await sb.auth.setSession({access_token:v.access_token,refresh_token:v.refresh_token});
    e.target.reset();await show();
  } finally { if(btn)btn.disabled=false }
});

function clearEnrollSecret(){const q=$("#enrollQr"),sec=$("#enrollSecret");if(q){q.removeAttribute("src");q.hidden=true}if(sec)sec.textContent=""}
async function cancelEnroll(){const id=enrollFactorId;enrollFactorId=null;clearEnrollSecret();setH("#enrollDetails",true);setH("#enrollStart",false);if(id)await sb.auth.mfa.unenroll({factorId:id})}
$("#enrollSkipBtn").addEventListener("click",async()=>{await cancelEnroll();enrollSkipped=true;setH("#enrollBox",true)});
$("#enrollCancelBtn").addEventListener("click",async()=>{await cancelEnroll();$("#enrollErr").textContent=""});
$("#enrollStartBtn").addEventListener("click",async e=>{
  const err=$("#enrollErr");err.textContent="";e.target.disabled=true;
  try{
    const {data:fl,error:fe}=await sb.auth.mfa.listFactors();if(fe)throw fe;
    for(const f of ((fl&&fl.all)||[]).filter(x=>x.factor_type==="totp"&&x.status!=="verified"))await sb.auth.mfa.unenroll({factorId:f.id});
    const {data,error}=await sb.auth.mfa.enroll({factorType:"totp",friendlyName:"Pure Serenity Admin"});
    if(error||!data||!data.totp)throw error||new Error("enroll");
    enrollFactorId=data.id;
    const qr=$("#enrollQr");if(data.totp.qr_code){qr.src=data.totp.qr_code;qr.hidden=false}
    $("#enrollSecret").textContent=data.totp.secret||"";
    setH("#enrollStart",true);setH("#enrollDetails",false);
  }catch(_){err.textContent="Pendaftaran dua langkah gagal dimulakan. Cuba lagi."}
  finally{e.target.disabled=false}
});
$("#enrollForm").addEventListener("submit",async e=>{
  e.preventDefault();const err=$("#enrollErr");err.textContent="";
  const code=(e.target.querySelector('input[name="code"]').value||"").trim();
  if(!/^\d{6}$/.test(code)||!enrollFactorId){err.textContent="Masukkan kod 6 digit yang sah.";return}
  const btn=e.target.querySelector('button[type="submit"]');if(btn)btn.disabled=true;
  try{
    const {data:ch,error:ce}=await sb.auth.mfa.challenge({factorId:enrollFactorId});
    if(ce||!ch)throw ce||new Error("challenge");
    const {data:v,error:ve}=await sb.auth.mfa.verify({factorId:enrollFactorId,challengeId:ch.id,code});
    if(ve||!v){err.textContent="Kod salah atau sudah tamat tempoh.";return}
    if(v.access_token&&v.refresh_token)await sb.auth.setSession({access_token:v.access_token,refresh_token:v.refresh_token});
    enrollFactorId=null;e.target.reset();clearEnrollSecret();setH("#enrollBox",true);await show();
  }catch(_){err.textContent="Pengesahan dua langkah gagal. Cuba lagi."}
  finally{if(btn)btn.disabled=false}
});
$("#logout").addEventListener("click",async()=>{await cancelEnroll();enrollSkipped=false;await sb.auth.signOut();rows=[];$("#list").replaceChildren();show()});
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
  if(error){$("#appErr").textContent="Gagal memuatkan tempahan. Cuba muat semula.";return}
  rows=data||[];
  if(!rows.length&&!(await isAdmin()))$("#appErr").textContent="Akaun ini tiada akses admin. Minta pemilik menambah emel anda dalam senarai admin.";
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
      ["Rujukan",r.ref||"-"],["Dihantar",fmt(r.created_at)],["Telefon",r.phone],["Pakej",r.service],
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
      // Kemas kini bersyarat (optimistic concurrency): hanya berjaya jika status di pelayan masih sama seperti yang dimuat.
      const {data:upd,error}=await sb.from("bookings").update({status:sel.value}).eq("id",r.id).eq("status",r.status).select("id");
      if(error){$("#appErr").textContent=/PS403/.test(error.message||"")?"Status ini tidak boleh ditukar dari menu. Guna butang tindakan pada kad tempahan.":"Gagal menukar status. Cuba lagi.";sel.value=r.status}
      else if(!upd||!upd.length){$("#appErr").textContent="Status tempahan ini telah berubah. Senarai dimuat semula, sila semak dan cuba lagi.";sel.value=r.status;await load()}
      else{r.status=sel.value;render()}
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
      }else if(!confirm("Batalkan tempahan "+r.name+"? Rekod dikekalkan dan tidak dipadam."))return;
      cxl.disabled=true;
      // Semak keadaan semasa di pelayan; jika sudah berubah sejak halaman dimuat, berhenti dan muat semula.
      {const {data:cur,error:ce}=await sb.from("bookings").select("status,booking_status").eq("id",r.id).maybeSingle();
        if(ce||!cur||cur.status!==r.status||(cur.booking_status||null)!==(r.booking_status||null)){$("#appErr").textContent="Tempahan ini telah berubah. Senarai dimuat semula, sila semak dan cuba lagi.";cxl.disabled=false;await load();return}}
      if(st){
        const {data,error}=await sb.rpc("admin_cancel",{p_id:r.id,p_by:"admin",p_reason:sebab,p_forfeit:false});
        if(error||(data&&data.ok===false))$("#appErr").textContent="Gagal membatalkan. Cuba lagi."+(data&&data.code?" Kod: "+data.code:"");
        else await load();
      }else{
        const {data,error}=await sb.from("bookings").update({status:"Dibatalkan"}).eq("id",r.id).eq("status",r.status).select("id");
        if(error||!data||!data.length)$("#appErr").textContent="Gagal membatalkan (rekod mungkin sudah berubah). Cuba lagi.";else{r.status="Dibatalkan";render()}
      }
      cxl.disabled=false});
    act.append(w,t,sel,cxl);c.appendChild(act);
    if(window.PS_ADMIN_EXTRA)window.PS_ADMIN_EXTRA(c,act,r,{reload:load,err:m=>{$("#appErr").textContent=m||""}});
    list.appendChild(c)});
}
show();
window.PS_ADMIN_READY=1;
})();
