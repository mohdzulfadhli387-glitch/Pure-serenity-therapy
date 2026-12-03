(function(){
const C=CONFIG,$=s=>document.querySelector(s);
const STATUS=["Menunggu deposit","Deposit diterima","Selesai","Dibatalkan"];
const sb=supabase.createClient(C.supabase.url,C.supabase.anonKey,{auth:{persistSession:true,autoRefreshToken:true}});
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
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
  const out=rows.filter(r=>(!fs||r.status===fs)&&(!q||(r.name+" "+r.phone).toLowerCase().includes(q)));
  const cnt=s=>rows.filter(r=>r.status===s).length;
  $("#stats").replaceChildren(...STATUS.map(s=>{const d=el("div","stat");d.append(el("b",null,cnt(s)),el("span",null,s));return d}));
  const list=$("#list");list.replaceChildren();
  if(!out.length){list.appendChild(el("p","muted","Tiada tempahan."));return}
  out.forEach(r=>{
    const c=el("div","bk st-"+STATUS.indexOf(r.status));
    const h=el("div","bk-h");h.append(el("b",null,r.name),el("span","pill",r.status));c.appendChild(h);
    const rowsInfo=[
      ["Masuk",fmt(r.created_at)],["Telefon",r.phone],["Pakej",r.service],
      ["Tarikh",(r.booking_date||"-")+" "+(r.booking_time||"")],
      ["Alamat",(r.address||"-")+(r.km!=null?" ("+r.km+" km)":"")],
      ["Harga",rm(r.price)+" · Caj perjalanan: "+(isNaN(Number(r.travel))?r.travel:rm(r.travel))],
      ["Deposit",rm(r.deposit)],["Kesihatan",r.conditions||"-"],["Catatan",r.notes||"-"]];
    rowsInfo.forEach(([k,v])=>{const p=el("div","kv");p.append(el("span","k",k),el("span","v",v));c.appendChild(p)});
    if(r.proof_path){const pr=el("div","proof"),pb=el("button","btn gold","Lihat bukti bayaran");pb.type="button";
      pb.addEventListener("click",async()=>{pb.disabled=true;
        const {data,error}=await sb.storage.from("payment-proofs").createSignedUrl(r.proof_path,300);
        pb.disabled=false;if(error||!data){$("#appErr").textContent="Gagal memuatkan bukti bayaran.";return}
        const pv=pr.querySelector(".pv");if(pv)pv.remove();
        if(r.proof_path.endsWith(".pdf")){const l=el("a","pv","Buka PDF");l.href=data.signedUrl;l.target="_blank";l.rel="noopener";pr.appendChild(l)}
        else{const im=document.createElement("img");im.className="pv";im.src=data.signedUrl;im.alt="Bukti bayaran";im.addEventListener("click",()=>window.open(data.signedUrl,"_blank","noopener"));pr.appendChild(im)}});
      pr.appendChild(pb);c.appendChild(pr)}
    else c.appendChild(el("div","kv","Bukti bayaran: tiada"));
    const act=el("div","acts");
    const w=el("a","btn wa-btn","WhatsApp");w.href=waLink(r.phone);w.target="_blank";w.rel="noopener";
    const t=el("a","btn gold","Telefon");t.href=telLink(r.phone);
    const sel=el("select");STATUS.forEach(s=>{const o=el("option",null,s);o.value=s;if(s===r.status)o.selected=true;sel.appendChild(o)});
    sel.addEventListener("change",async()=>{sel.disabled=true;
      const {error}=await sb.from("bookings").update({status:sel.value}).eq("id",r.id);
      if(error){$("#appErr").textContent="Gagal menukar status.";sel.value=r.status}else{r.status=sel.value;render()}
      sel.disabled=false});
    const del=el("button","lnk danger","Padam");
    del.addEventListener("click",async()=>{
      if(!confirm("Padam tempahan "+r.name+"? Tindakan ini tidak boleh dibatalkan."))return;
      if(r.proof_path)await sb.storage.from("payment-proofs").remove([r.proof_path]);
      const {error}=await sb.from("bookings").delete().eq("id",r.id);
      if(error)$("#appErr").textContent="Gagal memadam.";else{rows=rows.filter(x=>x.id!==r.id);render()}});
    act.append(w,t,sel,del);c.appendChild(act);list.appendChild(c)});
}
show();
})();
