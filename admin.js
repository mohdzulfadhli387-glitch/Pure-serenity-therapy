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

async function show(){
  const {data:{session}}=await sb.auth.getSession();
  $("#loginBox").hidden=!!session;$("#app").hidden=!session;$("#logout").hidden=!session;
  if(session)load();
}

$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();$("#loginErr").textContent="";
  const f=e.target,{error}=await sb.auth.signInWithPassword({email:f.email.value.trim(),password:f.password.value});
  if(error){$("#loginErr").textContent="Emel atau kata laluan salah.";return}
  f.password.value="";show()});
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
    const del=el("button","lnk danger","Padam");
    del.addEventListener("click",async()=>{
      if(!confirm("Padam tempahan "+r.name+"? Tindakan ini tidak boleh dibatalkan."))return;
      const {error}=await sb.from("bookings").delete().eq("id",r.id);
      if(error)$("#appErr").textContent="Gagal memadam.";else{rows=rows.filter(x=>x.id!==r.id);render()}});
    act.append(w,t,sel,del);c.appendChild(act);
    if(window.PS_ADMIN_EXTRA)window.PS_ADMIN_EXTRA(c,act,r,{reload:load,err:m=>{$("#appErr").textContent=m||""}});
    list.appendChild(c)});
}
show();
})();
