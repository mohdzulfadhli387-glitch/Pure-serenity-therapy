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

async function show(){
  const {data:{session}}=await sb.auth.getSession();
  setH("#loginBox",!!session);setH("#app",!session);setH("#logout",!session);
  if(session)load();
}

// Log masuk melalui Edge Function `admin-login`: had cubaan dikuatkuasakan DI PELAYAN
// (5 kegagalan per emel / 20 per IP dalam 15 minit, jadual m02_private.admin_login_events).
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
