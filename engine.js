// Enjin tempahan pintar (M02). Aktif HANYA jika pelayan melaporkan enabled=true (get_catalog).
// Jika tidak aktif, borang lama (app.js) berfungsi seperti biasa.
(function(){
const C=CONFIG,sb=C.supabase,$=s=>document.querySelector(s),f=$("#bookForm");
if(!f||!sb||!sb.url)return;
const base=sb.url.replace(/\/$/,""),H={apikey:sb.publishableKey,Authorization:"Bearer "+sb.publishableKey,"Content-Type":"application/json"};
const rpc=(n,b)=>fetch(base+"/rest/v1/rpc/"+n,{method:"POST",headers:H,body:JSON.stringify(b||{})}).then(r=>r.json().then(j=>({ok:r.ok,j})));
const rm=n=>"RM"+(Math.round(Number(n)*100)/100);
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const MSG={invalid:"Maklumat tidak sah. Semak nama, nombor telefon dan alamat serta elak memasukkan pautan.",
 terms_required:"Sila setuju dengan terma deposit.",blocked:"Maaf, tempahan dalam talian tidak dapat diproses. Sila hubungi kami melalui telefon.",too_many_unpaid:"Anda sudah ada 2 tempahan belum dibayar. Sila bayar deposit atau tunggu ia luput dahulu.",busy:"Terlalu ramai sedang menempah. Sila cuba lagi dalam beberapa minit atau hubungi kami melalui telefon.",rate_limited:"Terlalu banyak percubaan. Sila cuba lagi sebentar lagi atau hubungi kami melalui telefon.",
 quote_invalid:"Jarak perlu dikira semula. Ubah sedikit alamat atau tunggu sebentar, kemudian pilih masa semula.",
 quote_mismatch:"Alamat telah diubah selepas jarak dikira. Sila tunggu jarak dikira semula.",out_of_radius:"Alamat berada di luar kawasan perkhidmatan.",
 closed:"Kami tidak beroperasi pada masa itu. Sila pilih masa lain.",blocked:"Tarikh atau masa itu tidak tersedia.",too_soon:"Masa itu terlalu hampir. Sila pilih masa yang lebih lewat.",
 too_far:"Tarikh itu terlalu jauh. Sila pilih tarikh yang lebih awal.",unavailable:"Maaf, masa itu tidak lagi tersedia. Sila pilih masa lain.",
 duplicate:"Rujukan bertindih. Sila tekan Hantar Tempahan sekali lagi.",idem_conflict:"Maklumat telah berubah. Sila tekan Hantar Tempahan sekali lagi.",
 engine_disabled:"Tempahan dalam talian tidak tersedia buat masa ini. Sila hubungi kami melalui telefon."};
const QMSG={address_not_found:"Alamat tidak ditemui. Tambah nama taman, bandar dan poskod, atau guna lokasi anda.",address_unclear:"Alamat kurang jelas. Tambah nama taman, bandar dan poskod, atau guna lokasi anda.",
 address_gps_mismatch:"Lokasi GPS tidak sepadan dengan alamat yang ditulis. Sila betulkan alamat atau matikan lokasi, kemudian cuba lagi.",no_route:"Laluan tidak ditemui. Sila semak alamat.",rate_limited:"Terlalu banyak percubaan. Sila cuba lagi sebentar lagi.",not_configured:"Pengiraan jarak belum tersedia. Sila hubungi kami melalui telefon.",
 routing_unavailable:"Pengiraan jarak tidak tersedia buat masa ini. Sila hubungi kami melalui telefon.",invalid:"Sila tulis alamat lengkap."};

let cat=null,quote=null,gps=null,slot=null,idem=null,busy=false,qSeq=0,sSeq=0,adT=null,lastAddr="";
const REFCH="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const genRef=()=>{const b=new Uint8Array(5);crypto.getRandomValues(b);return"PST-"+[...b].map(x=>REFCH[x%REFCH.length]).join("")};
let nextRef=null;
const setRef=r=>{nextRef=r};
const curRef=()=>nextRef||(nextRef=genRef());

async function init(){
  try{const r=await rpc("get_catalog");if(!r.ok||!r.j||!r.j.enabled)return;cat=r.j}catch(_){return}
  document.body.classList.add("engine-on");
  // Bayaran selepas hantar: kotak bayaran disembunyi dan dipaparkan dalam skrin siap bersama rujukan tempahan sebenar.
  const payBox=document.querySelector(".pay");
  if(payBox){payBox.hidden=true;const n=el("p","small","Tekan Hantar Tempahan untuk dapatkan rujukan dan arahan bayaran deposit RM30. Sila bayar selepas tempahan dihantar supaya bayaran boleh dipadankan.");n.id="payNote";payBox.before(n)}
  setRef(genRef());
  // sembunyi medan lama
  f.km.required=false;f.date.required=false;f.time.required=false;
  // buang medan lama dari paparan: simpan input kosong dalam bekas tersembunyi supaya app.js tidak ralat
  const stash=el("div");stash.hidden=true;stash.style.display="none";stash.setAttribute("aria-hidden","true");f.appendChild(stash);
  const gone=[f.km.closest("label"),f.date.closest(".row"),$("#calcKm")];
  [f.km,f.date,f.time].forEach(i=>stash.appendChild(i));
  gone.forEach(n=>n&&n.remove());
  const ub=$("#useLoc"),nb=ub.cloneNode(true);ub.replaceWith(nb);nb.textContent="📍 Guna lokasi saya (lebih tepat)";
  nb.addEventListener("click",useLoc);
  $("#kmInfo").textContent="Tulis alamat lengkap (jalan, taman, bandar, poskod). Jarak dikira automatik ikut jalan raya.";
  // kotak enjin
  const box=el("div","engine");box.id="engineBox";
  box.innerHTML='<label>Tarikh<input type="date" id="eDate"></label><div class="slots" id="eSlots" role="radiogroup" aria-label="Pilih masa"></div><p class="small" id="eInfo" aria-live="polite"></p>';
  f.service.closest("label").after(box);
  const d=$("#eDate"),today=new Date(Date.now()+8*3600e3).toISOString().slice(0,10);d.min=today;
  d.max=new Date(Date.now()+8*3600e3+(cat.max_advance_days||60)*864e5).toISOString().slice(0,10);
  d.disabled=true;
  d.addEventListener("change",loadSlots);f.service.addEventListener("change",()=>{slot=null;loadSlots();paint()});
  f.address.addEventListener("input",()=>{quote=null;slot=null;gps=null;clearTimeout(adT);$("#eSlots").replaceChildren();d.disabled=true;paint();
    adT=setTimeout(getQuote,1400)});
  f.address.addEventListener("blur",()=>{clearTimeout(adT);getQuote()});
  // terma
  const t=el("div","terms");t.innerHTML="<b>Terma deposit</b>";const tp=el("p",null,cat.policy&&cat.policy.body||"");t.appendChild(tp);
  document.querySelector("label.consent").before(t);
  const cl=f.consent.closest("label");
  cl.lastChild.textContent=" Saya telah membaca dan bersetuju dengan terma deposit di atas, dan maklumat ini direkodkan untuk tempahan saya.";
  f.addEventListener("input",paint);paint();
}
function paint(){
  const s=(cat.services||[]).find(x=>x.code===f.service.value);if(!s)return;
  const fee=quote&&quote.within_radius?quote.fee:null;
  $("#sPrice").textContent=rm(s.price);
  $("#sTravel").textContent=fee!=null?rm(fee):"Dikira selepas alamat";
  $("#sTotal").textContent=fee!=null?rm(s.price+fee):rm(s.price)+" + caj perjalanan";
  $("#sDeposit").textContent=rm(s.deposit);
  $("#sBalance").textContent=fee!=null?rm(Math.max(0,s.price+fee-s.deposit)):"-";
}
const say=(t,bad)=>{const i=$("#kmInfo");i.textContent=t;i.classList.toggle("err",!!bad)};
function useLoc(e){
  const b=e.target;if(!navigator.geolocation){say("Peranti anda tidak menyokong lokasi.",true);return}
  if(f.address.value.trim().length<6){say("Sila tulis alamat lengkap dahulu, kemudian tekan butang lokasi.",true);return}
  b.disabled=true;say("Meminta kebenaran lokasi...");
  navigator.geolocation.getCurrentPosition(p=>{b.disabled=false;gps={lat:p.coords.latitude,lon:p.coords.longitude};getQuote()},
    ()=>{b.disabled=false;say("Lokasi tidak dibenarkan. Sila tulis alamat lengkap.",true)},{timeout:12000,maximumAge:60000});
}
async function getQuote(){
  const a=f.address.value.trim();if(a.length<6||(a===lastAddr&&quote&&!gps))return;
  const seq=++qSeq;lastAddr=a;quote=null;slot=null;$("#eDate").disabled=true;$("#eSlots").replaceChildren();paint();say("Mengira jarak...");
  try{
    const r=await fetch(base+"/functions/v1/travel-quote",{method:"POST",headers:H,body:JSON.stringify({address:a,lat:gps&&gps.lat,lon:gps&&gps.lon})});
    const j=await r.json();if(seq!==qSeq)return;
    if(!j.ok){say(QMSG[j.code]||"Tidak dapat mengira jarak. Sila hubungi kami melalui telefon.",true);return}
    quote=j;
    if(!j.within_radius){say("Alamat anda berjarak "+j.road_km+" km dan berada di luar kawasan perkhidmatan ("+cat.max_radius_km+" km). Jika alamat betul, sila hubungi kami melalui telefon. Jika tidak, tambah nama taman, bandar dan poskod.",true);paint();return}
    say("Jarak ikut jalan raya: "+j.road_km+" km. Caj perjalanan: "+rm(j.fee)+".");
    $("#eDate").disabled=false;paint();if($("#eDate").value)loadSlots();
  }catch(_){if(seq===qSeq)say("Tidak dapat mengira jarak. Sila cuba lagi atau hubungi kami melalui telefon.",true)}
}
async function loadSlots(){
  const box=$("#eSlots"),info=$("#eInfo");slot=null;box.replaceChildren();info.textContent="";
  const date=$("#eDate").value;if(!date||!quote||!quote.within_radius)return;
  const seq=++sSeq;info.textContent="Memuatkan masa yang tersedia...";
  const r=await rpc("get_slots",{p_service:f.service.value,p_date:date,p_quote:quote.quote_id}).catch(()=>null);
  if(seq!==sSeq)return;
  if(!r||!r.ok||!r.j||!r.j.ok){const c=r&&r.j&&r.j.code;info.textContent=c==="quote_invalid"?"Jarak perlu dikira semula. Ubah sedikit alamat atau tunggu sebentar.":"Tidak dapat memuatkan masa. Sila cuba lagi.";return}
  const s=r.j.slots||[];
  if(!s.length){info.textContent="Tiada slot pada tarikh ini. Mencari tarikh terdekat yang ada...";
    const found=[],base=new Date(date+"T00:00:00Z");
    for(let i=1;i<=14&&found.length<3;i++){
      const d=new Date(base.getTime()+i*864e5).toISOString().slice(0,10);
      const x=await rpc("get_slots",{p_service:f.service.value,p_date:d,p_quote:quote.quote_id}).catch(()=>null);
      if(seq!==sSeq)return;
      if(x&&x.ok&&x.j&&x.j.ok&&(x.j.slots||[]).length)found.push(d)}
    info.textContent=found.length?"Tiada slot pada tarikh ini. Tarikh terdekat yang ada:":"Tiada slot pada tarikh ini. Sila pilih tarikh lain.";
    found.forEach(d=>{const b=el("button","slot",new Date(d+"T00:00:00Z").toLocaleDateString("ms-MY",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}));b.type="button";
      b.addEventListener("click",()=>{$("#eDate").value=d;loadSlots()});box.appendChild(b)});
    return}
  info.textContent="Pilih masa mula:";
  s.forEach(t=>{const b=el("button","slot",t);b.type="button";b.setAttribute("role","radio");b.setAttribute("aria-checked","false");
    b.addEventListener("click",()=>{slot=date+" "+t;[...box.children].forEach(x=>{x.classList.toggle("on",x===b);x.setAttribute("aria-checked",x===b?"true":"false")})});box.appendChild(b)});
}
function waMsg(res,s,conds,ref){
  return["*TEMPAHAN BARU - "+C.business+"*","Rujukan: "+ref,"Nama: "+f.name.value,"Telefon: "+f.phone.value,"Alamat: "+f.address.value,
  "Jarak: "+quote.road_km+" km","Pakej: "+s.name+" ("+s.minutes+" min)","Tarikh: "+slot,"Sejarah kesihatan: "+conds,"Catatan: "+(f.health.value||"-"),"",
  "Harga pakej: "+rm(s.price),"Caj perjalanan: "+rm(res.fee),"*Jumlah: "+rm(res.total)+"*","Deposit: "+rm(res.deposit),"",
  "Tempahan sudah disimpan dalam sistem. Saya kemukakan resit pembayaran di bawah."].join("\n")}
function hold(res){const t=res.hold_expires_at&&new Date(res.hold_expires_at);return t?t.toLocaleTimeString("ms-MY",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kuala_Lumpur"}):""}

document.addEventListener("submit",async e=>{
  if(!cat||e.target!==f)return;
  e.preventDefault();e.stopImmediatePropagation();
  const err=$("#err");err.textContent="";$("#done").hidden=true;if(busy)return;
  const s=cat.services.find(x=>x.code===f.service.value);
  if(f.website.value){return}
  if(!f.name.value.trim()||f.address.value.trim().length<6){err.textContent="Sila lengkapkan nama dan alamat.";return}
  if(!/^(\+?60|0)1\d{8,9}$/.test(f.phone.value.replace(/[\s-]/g,""))){err.textContent="No. telefon tidak sah.";return}
  if(!quote||!quote.within_radius){err.textContent="Sila tunggu jarak dikira dan pastikan alamat berada dalam kawasan perkhidmatan.";return}
  if(!slot){err.textContent="Sila pilih tarikh dan masa.";return}
  if(f.women&&!f.women.checked){err.textContent="Perkhidmatan ini khas untuk pelanggan wanita. Sila sahkan untuk meneruskan.";return}
  if(!f.consent.checked){err.textContent="Sila setuju dengan terma untuk meneruskan.";return}
  const conds=[...f.querySelectorAll("[name=cond]:checked")].map(x=>x.value==="Lain-lain"?"Lain-lain"+(f.otherText.value?" ("+f.otherText.value.trim()+")":""):x.value).join(", ")||"-";
  const ref=curRef();idem=idem||crypto.randomUUID();
  let w=null; // tiada tab WhatsApp dibuka; tempahan selesai dalam halaman
  const btn=f.querySelector("button[type=submit]"),old=btn.textContent;busy=true;btn.disabled=true;btn.textContent="Menghantar...";
  try{
    const r=await rpc("create_booking",{p:{service_code:s.code,quote_id:quote.quote_id,start_local:slot,name:f.name.value.trim(),phone:f.phone.value.trim(),address:f.address.value.trim(),
      conditions:conds,notes:f.health.value.trim(),ref,idempotency_key:idem,terms_version:cat.policy&&cat.policy.version,website:""}}).catch(()=>null);
    if(!r||!r.j){ // sistem tidak dapat dihubungi: tempahan tidak disimpan
      if(w)w.close();err.textContent="Sistem tidak dapat dihubungi. Tempahan belum disimpan. Sila cuba lagi atau hubungi kami melalui telefon.";return}
    let res=r.j;
    if(!r.ok||res.ok===false){
      if(w)w.close();const c=res.code||(res.message&&/sibuk/.test(res.message)?"busy":"");
      if(c==="duplicate"){setRef(genRef());idem=null}
      if(c==="unavailable"||c==="quote_invalid"||c==="closed"||c==="blocked"||c==="too_soon"){loadSlots()}
      err.textContent=c==="busy"?"Sistem sibuk. Sila cuba lagi sebentar lagi.":(MSG[c]||"Tempahan tidak dapat diproses. Sila cuba lagi atau hubungi kami melalui telefon.");return}
    const paidPhone=f.phone.value.trim();
    // Token tempahan (rahsia pendek): diperlukan untuk muat naik resit, maklum bayar dan permohonan batal.
    const tok=String(res.token||"");try{localStorage.removeItem("pst_tok_"+ref);if(tok)sessionStorage.setItem("pst_tok_"+ref,tok)}catch(_){}
    $("#doneRef").textContent=ref;
    {let tk=document.getElementById("doneTok");if(!tk){tk=el("p");tk.id="doneTok";tk.className="small";$("#doneRef").closest("p").after(tk)}
      tk.textContent="Kod tempahan: "+tok+" — simpan kod ini untuk semakan atau permohonan batal di halaman Semak Status.";}
    let h=document.getElementById("doneHold");if(!h){h=el("p");h.id="doneHold";$("#doneRef").closest("p").after(h)}
    h.textContent="Slot ditahan sehingga "+hold(res)+". Bayar deposit "+rm(res.deposit)+" dan muat naik resit di bawah sebelum waktu itu. Tempahan yang belum dibayar akan dilepaskan.";
    const pay=document.querySelector(".pay");
    if(pay){$("#refCode").textContent=ref;pay.hidden=false;$("#done").appendChild(pay)}
    // kotak muat naik resit bayaran
    let box=document.getElementById("proofBox");
    if(!box){
      box=el("div","proof");box.id="proofBox";
      box.appendChild(el("b",null,"Muat naik resit bayaran"));
      box.appendChild(el("p","small","Format JPG, PNG, WebP atau PDF, saiz maksimum 5 MB. Resit akan disemak oleh pihak kami."));
      const fi=document.createElement("input");fi.type="file";fi.id="proofFile";fi.accept="image/jpeg,image/png,image/webp,application/pdf";
      box.appendChild(fi);
      const fb=el("button","btn gold","⬆️ Hantar resit");fb.type="button";fb.id="proofBtn";box.appendChild(fb);
      const fm=el("p","small");fm.id="proofMsg";fm.setAttribute("aria-live","polite");box.appendChild(fm);
      const ps=document.querySelector(".pay");
      if(ps&&ps.parentNode===document.getElementById("done"))ps.after(box);else $("#done").appendChild(box);
    }
    const fin=document.getElementById("proofFile"),fbt=document.getElementById("proofBtn"),fms=document.getElementById("proofMsg");
    fin.value="";fbt.disabled=false;fbt.textContent="⬆️ Hantar resit";fms.textContent="";
    fbt.onclick=async()=>{
      const file=fin.files&&fin.files[0];
      if(!file){fms.textContent="Sila pilih gambar atau fail resit dahulu.";return}
      if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)){fms.textContent="Format tidak disokong. Sila pilih JPG, PNG, WebP atau PDF.";return}
      if(file.size>5*1024*1024){fms.textContent="Saiz fail melebihi 5 MB. Sila pilih fail yang lebih kecil.";return}
      fbt.disabled=true;fbt.textContent="Memuat naik...";
      try{
        const base=sb.url.replace(/\/$/,"");
        // Muat naik melalui Edge Function upload-proof: had saiz, jenis sebenar fail (magic bytes)
        // dan token tempahan disemak DI PELAYAN. Pelanggan tiada kebenaran tulis terus ke bucket.
        // ref/telefon/token dihantar dalam HEADER (bukan URL) supaya tidak tercatat dalam log/proxy/history.
        const fd=new FormData();fd.append("file",file,file.name||"resit");
        const up=await fetch(base+"/functions/v1/upload-proof",{method:"POST",headers:{apikey:sb.publishableKey,Authorization:"Bearer "+sb.publishableKey,"x-proof-ref":ref,"x-proof-phone":paidPhone,"x-proof-token":tok},body:fd});
        const j=await up.json().catch(()=>({}));
        if(!up.ok||!j||!j.ok){
          const code=j&&j.code;
          fms.textContent=code==="rate_limited"?"Terlalu banyak percubaan. Sila cuba lagi sebentar lagi."
            :code==="not_found"?"Tempahan tidak dijumpai. Semak pautan halaman ini."
            :code==="file_invalid"?"Fail tidak sah. Sila pilih JPG, PNG, WebP atau PDF di bawah 5 MB."
            :"Muat naik gagal. Sila cuba lagi.";
          fbt.disabled=false;fbt.textContent="⬆️ Cuba lagi";return}
        fbt.textContent="✔ Resit diterima";fms.textContent="Resit diterima dan akan disemak. Anda boleh semak status tempahan di halaman Semak Status Tempahan bila-bila masa.";
      }catch(_){fms.textContent="Tidak dapat memuat naik. Semak sambungan internet dan cuba lagi.";fbt.disabled=false;fbt.textContent="⬆️ Cuba lagi"}
    };
    let pb=document.getElementById("donePaid");
    if(!pb){pb=el("button","btn ghost","✅ Saya dah bayar deposit");pb.id="donePaid";pb.type="button";(document.getElementById("proofBox")||pay).after(pb);
      const pm=el("p","small");pm.id="donePaidMsg";pb.after(pm)}
    pb.disabled=false;pb.textContent="✅ Saya dah bayar deposit";
    document.getElementById("donePaidMsg").textContent="Sudah bayar tetapi belum muat naik resit? Tekan ini untuk maklumkan kami.";
    pb.onclick=async()=>{pb.disabled=true;const m=document.getElementById("donePaidMsg");
      const r2=await rpc("report_paid",{p_ref:ref,p_phone:paidPhone,p_token:tok}).catch(()=>null);
      if(r2&&r2.ok&&r2.j&&r2.j.ok){pb.textContent="✔ Kami telah dimaklumkan";m.textContent="Kami telah dimaklumkan. Muat naik resit di atas supaya semakan lebih cepat."}
      else{pb.disabled=false;m.textContent=r2&&r2.j&&r2.j.code==="rate_limited"?"Terlalu banyak percubaan. Sila cuba lagi sebentar lagi.":"Tidak berjaya dimaklumkan. Sila muat naik resit di atas."}};
    f.reset();quote=null;slot=null;gps=null;idem=null;lastAddr="";$("#eSlots").replaceChildren();$("#eDate").value="";$("#eDate").disabled=true;
    setRef(genRef());say("Tulis alamat lengkap (jalan, taman, bandar, poskod). Jarak dikira automatik ikut jalan raya.");paint();
    $("#done").hidden=false;$("#done").scrollIntoView({behavior:"smooth",block:"center"});
  }finally{busy=false;btn.disabled=false;btn.textContent=old}
},true);
init();
})();
