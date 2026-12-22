(function(){
const $=s=>document.querySelector(s), C=CONFIG;
const el=(t,cls,txt)=>{const e=document.createElement(t);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
const rm=n=>"RM"+(Math.round(n*100)/100).toFixed(n%1?2:0);
const CONDS=["Darah tinggi","Kencing manis","Penyakit jantung","Hamil","Masalah tulang belakang / saraf","Kecederaan / pembedahan baru","Kulit sensitif / alahan minyak","Tiada"];
const OTHER="Lain-lain";

// Pakej
const box=$("#services"), sel=$("#serviceSelect");
C.services.forEach(s=>{
  const c=el("div","card"+(s.popular?" popular":"")); if(s.popular)c.appendChild(el("span","pop","Paling Popular"));
  c.appendChild(el("h3",null,s.icon+" "+s.name));
  const b=el("div","body"), d=el("div","dur"); d.append(el("span",null,"🕒 "+s.minutes+" Minit"),el("span","price",rm(s.price)));
  const ul=el("ul"); s.points.forEach(p=>ul.appendChild(el("li",null,p)));
  b.append(d,ul); c.appendChild(b); box.appendChild(c);
  const o=el("option",null,s.name+" ("+s.minutes+" min) - "+rm(s.price)); o.value=s.id; sel.appendChild(o);
});
// Kesihatan
CONDS.concat([OTHER]).forEach(t=>{const l=el("label"),i=document.createElement("input");i.type="checkbox";i.value=t;i.name="cond";l.append(i,document.createTextNode(" "+t));$("#conditions").appendChild(l)});
const oi=el("input");oi.type="text";oi.name="otherText";oi.placeholder="Nyatakan lain-lain (contoh: sakit lutut, migrain)";oi.hidden=true;oi.maxLength=200;
$("#conditions").after(oi);
$("#conditions").addEventListener("change",()=>{const on=[...f0().querySelectorAll("[name=cond]")].some(x=>x.value===OTHER&&x.checked);oi.hidden=!on;if(!on)oi.value=""});
function f0(){return $("#bookForm")}
// Ulasan
C.reviews.forEach(r=>{const c=el("div","card"),b=el("div","body");
  b.appendChild(el("div","stars","★".repeat(r.stars)+"☆".repeat(5-r.stars)));
  b.appendChild(el("p",null,"“"+r.text+"”"));
  const n=el("b",null,"— "+r.name); if(r.sample)n.appendChild(el("span","badge","Contoh"));
  b.appendChild(n); c.appendChild(b); $("#reviews").appendChild(c)});
// FAQ
C.faq.forEach(([q,a])=>{const d=el("details");d.append(el("summary",null,q),el("p",null,a));$("#faqList").appendChild(d)});
// WhatsApp
const wa="https://wa.me/"+C.whatsapp;
{const h=wa+"?text="+encodeURIComponent("Salam, saya nak buat tempahan.");["#heroWa","#waFloat","#contactWa"].forEach(s=>{const e=$(s);if(e)e.href=h});const wn=$("#waNum");if(wn)wn.textContent=C.displayPhone}
["#telLink","#telBtn"].forEach(s=>{const e=$(s);if(e)e.href="tel:"+C.phoneTel});{const tn=$("#telNum");if(tn)tn.textContent=C.displayPhone}
$("#yr").textContent=new Date().getFullYear();

// Kiraan
const f=$("#bookForm");
const svc=()=>C.services.find(s=>s.id===f.service.value);
const kmv=()=>Math.min(Math.max(parseFloat(f.km.value)||0,0),1e6);
const outside=()=>kmv()>C.travel.coverKm;
function travel(){const km=kmv();if(km<=0||outside())return 0;if(km<=C.travel.freeKm)return 0;const blk=C.travel.blockKm||5;return Math.max(C.travel.minCharge,Math.ceil((km-C.travel.freeKm)/blk)*blk*C.travel.perKm)}
function calc(){const p=svc().price,t=travel(),o=outside();
  $("#sPrice").textContent=rm(p);
  $("#sTravel").textContent=o?"Luar kawasan (kami akan telefon anda)":rm(t);
  $("#sTotal").textContent=o?rm(p)+" + caj perjalanan":rm(p+t);$("#sDeposit").textContent=rm(C.deposit);$("#sBalance").textContent=o?rm(Math.max(0,p-C.deposit))+" + caj perjalanan":rm(Math.max(0,p+t-C.deposit));return [p,t]}
f.addEventListener("input",calc);calc();
const REFCH="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
let refNow="";
function newRef(){const b=new Uint8Array(5);crypto.getRandomValues(b);refNow="PST-"+[...b].map(x=>REFCH[x%REFCH.length]).join("");$("#refCode").textContent=refNow}
newRef();
{const P=C.payment||{};if(P.accountNo){$("#bank").hidden=false;$("#bankName").textContent=[P.bankName,P.accountName].filter(Boolean).join(" · ");$("#bankAcc").textContent="No. akaun: "+P.accountNo}else{const b=document.querySelector("[data-copy=acc]");if(b)b.remove()}}
document.querySelectorAll(".copy").forEach(b=>b.addEventListener("click",async()=>{
  const t=b.dataset.copy==="ref"?refNow:(C.payment||{}).accountNo||"";const old=b.textContent;
  try{await navigator.clipboard.writeText(t)}catch(_){const x=document.createElement("textarea");x.value=t;document.body.appendChild(x);x.select();try{document.execCommand("copy")}catch(__){}x.remove()}
  b.textContent="✔ Disalin";setTimeout(()=>{b.textContent=old},1800)}));
f.date.min=new Date().toISOString().slice(0,10);
// ===== Kira jarak automatik (OpenStreetMap Nominatim + OSRM) =====
const info=$("#kmInfo");let originCache=null;
const say=(t,bad)=>{info.textContent=t;info.classList.toggle("err",!!bad)};
async function getJSON(url){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),9000);
  try{const r=await fetch(url,{signal:ac.signal,headers:{Accept:"application/json"}});if(!r.ok)throw new Error(r.status);return await r.json()}finally{clearTimeout(t)}}
async function geocode(q){
  const tk=C.mapboxToken;
  if(tk){try{
    const o=C.originLatLon||originCache;const prox=o?"&proximity="+o[1]+","+o[0]:"";
    const j=await getJSON("https://api.mapbox.com/search/geocode/v6/forward?q="+encodeURIComponent(q)+"&country=my&limit=1&language=ms"+prox+"&access_token="+encodeURIComponent(tk));
    const g=j.features&&j.features[0]&&j.features[0].geometry&&j.features[0].geometry.coordinates;
    if(g)return [g[1],g[0]];return null;
  }catch(_){/* guna OpenStreetMap sebagai sandaran */}}
  const j=await getJSON("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=my&viewbox=100.9,3.5,102.3,2.3&q="+encodeURIComponent(q));
  if(!j.length)return null;return [parseFloat(j[0].lat),parseFloat(j[0].lon)]}
async function getOrigin(){if(originCache)return originCache;
  if(C.originLatLon){originCache=C.originLatLon;return originCache}
  originCache=await geocode(C.originQuery);return originCache}
function haversine(a,b){const R=6371,r=x=>x*Math.PI/180,dLa=r(b[0]-a[0]),dLo=r(b[1]-a[1]);
  const h=Math.sin(dLa/2)**2+Math.cos(r(a[0]))*Math.cos(r(b[0]))*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
async function roadKm(a,b){
  const coords=a[1]+","+a[0]+";"+b[1]+","+b[0];
  if(C.mapboxToken){try{
    const j=await getJSON("https://api.mapbox.com/directions/v5/mapbox/driving/"+coords+"?overview=false&access_token="+encodeURIComponent(C.mapboxToken));
    if(j.routes&&j.routes[0])return {km:j.routes[0].distance/1000,exact:true}}catch(_){}}
  try{const j=await getJSON("https://router.project-osrm.org/route/v1/driving/"+coords+"?overview=false");
    if(j.routes&&j.routes[0])return {km:j.routes[0].distance/1000,exact:true}}catch(_){}
  return {km:haversine(a,b)*(C.roadFactor||1.3),exact:false}}
async function applyDest(dest){
  const o=await getOrigin();if(!o){say("Titik asal tidak ditemui. Sila masukkan jarak sendiri atau hubungi kami.",true);return}
  const r=await roadKm(o,dest),km=Math.round(r.km*10)/10;
  f.km.value=km;f.km.dispatchEvent(new Event("input",{bubbles:true}));
  say((r.exact?"Jarak dikira ikut jalan raya: ":"Anggaran jarak: ")+km+" km dari "+C.origin+". Jika tidak tepat, anda boleh ubah jarak di bawah.")}
async function run(btn,fn){const old=btn.textContent;btn.disabled=true;btn.textContent="Mengira...";
  try{await fn()}catch(_){say("Tidak dapat mengira jarak secara automatik. Sila masukkan jarak sendiri atau hubungi kami melalui WhatsApp.",true)}
  btn.disabled=false;btn.textContent=old}
$("#calcKm").addEventListener("click",e=>run(e.target,async()=>{
  const q=f.address.value.trim();if(q.length<6){say("Sila tulis alamat lengkap dahulu.",true);return}
  say("Mencari alamat...");const org=await getOrigin();let d=await geocode(q);
  if(d&&org&&haversine(org,d)>150){const d2=await geocode(q+", Selangor");if(d2&&haversine(org,d2)<haversine(org,d))d=d2}
  if(d&&org&&haversine(org,d)>150){say("Alamat ini dijumpai terlalu jauh ("+Math.round(haversine(org,d))+" km). Sila tambah nama taman/bandar dan poskod, atau guna butang lokasi semasa.",true);return}
  if(!d){say("Alamat tidak ditemui. Cuba tambah nama taman, bandar dan poskod, atau masukkan jarak sendiri.",true);return}
  await applyDest(d)}));
let adT=null,adLast="";const adRun=()=>{clearTimeout(adT);const v=f.address.value.trim();if(v.length<8||v===adLast||!$("#calcKm")||$("#calcKm").disabled)return;adLast=v;$("#calcKm").click()};
f.address.addEventListener("input",()=>{clearTimeout(adT);say("Jarak akan dikira automatik...");adT=setTimeout(adRun,1200)});
f.address.addEventListener("blur",adRun);f.address.addEventListener("change",adRun);
$("#useLoc").addEventListener("click",e=>{const b=e.target;
  if(!navigator.geolocation){say("Peranti anda tidak menyokong lokasi. Sila tulis alamat.",true);return}
  b.disabled=true;say("Meminta kebenaran lokasi...");
  navigator.geolocation.getCurrentPosition(p=>{b.disabled=false;run(b,()=>applyDest([p.coords.latitude,p.coords.longitude]))},
    ()=>{b.disabled=false;say("Lokasi tidak dibenarkan. Sila tulis alamat lengkap.",true)},{timeout:12000,maximumAge:60000})});


function waMsg(p,t,s,conds){return["*TEMPAHAN BARU - "+C.business+"*","Rujukan: "+refNow,"Nama: "+f.name.value,"Telefon: "+f.phone.value,"Alamat: "+f.address.value,
  "Jarak: "+f.km.value+" km","Pakej: "+s.name+" ("+s.minutes+" min)","Tarikh: "+f.date.value+" "+f.time.value,
  "Sejarah kesihatan: "+conds,"Catatan: "+(f.health.value||"-"),"",
  "Harga pakej: "+rm(p),outside()?"Caj perjalanan: LUAR KAWASAN (sila maklumkan harga)":"Caj perjalanan: "+rm(t),
  outside()?"*Jumlah: "+rm(p)+" + caj perjalanan*":"*Jumlah: "+rm(p+t)+"*","","Saya kemukakan resit pembayaran di bawah."].join("\n")}
function finish(fallbackUrl){
  {const dw=$("#doneWa");if(dw)dw.href=fallbackUrl}$("#doneRef").textContent=refNow;
  f.reset();oi.hidden=true;oi.value="";calc();newRef();
  say("Tulis alamat lengkap (jalan, taman, poskod), kemudian tekan Kira jarak. Jarak dikira ikut jalan raya dari Teluk Panglima Garang.");
  const dn=$("#done");dn.hidden=false;dn.scrollIntoView({behavior:"smooth",block:"center"})}

f.addEventListener("submit",async e=>{e.preventDefault();const err=$("#err");err.textContent="";$("#done").hidden=true;
  if(!f.checkValidity()){err.textContent="Sila lengkapkan semua ruangan wajib.";f.reportValidity();return}
  if(!/^(\+?60|0)1\d{8,9}$/.test(f.phone.value.replace(/[\s-]/g,""))){err.textContent="No. telefon tidak sah.";return}
  {const st=new Date(f.date.value+"T"+(f.time.value||"00:00"));if(isNaN(st)||st<new Date()){err.textContent="Tarikh atau masa sudah berlalu. Sila pilih masa akan datang.";return}}
  const [p,t]=calc(),s=svc(),conds=[...f.querySelectorAll("[name=cond]:checked")].map(x=>x.value===OTHER?OTHER+(f.otherText.value?" ("+f.otherText.value.trim()+")":""):x.value).join(", ")||"-";
  const url=wa+"?text="+encodeURIComponent(waMsg(p,t,s,conds)),sb=C.supabase,btn=f.querySelector("button[type=submit]");
  const fallback=wa+"?text="+encodeURIComponent("Hai, saya ada buat tempahan (rujukan "+refNow+") atas nama "+f.name.value.trim()+" ("+s.name+", "+f.date.value+" "+f.time.value+"). Saya kemukakan resit pembayaran di bawah.");
  if(f.website.value){finish(fallback);return}
  // buka tab WhatsApp serta-merta (dalam gerak balas klik) supaya tidak disekat penyemak imbas
  let w=null;try{w=window.open("","_blank")}catch(_){}
  const goWa=()=>{if(w){try{w.opener=null;w.location.href=url;return true}catch(_){}}return false};
  const old=btn.textContent;btn.disabled=true;btn.textContent="Menghantar...";
  try{
    let saved=false;
    if(sb&&sb.url&&sb.publishableKey){
      try{
        const r=await fetch(sb.url.replace(/\/$/,"")+"/rest/v1/bookings",{method:"POST",
          headers:{apikey:sb.publishableKey,Authorization:"Bearer "+sb.publishableKey,"Content-Type":"application/json",Prefer:"return=minimal"},
          body:JSON.stringify({ref:refNow,name:f.name.value.trim(),phone:f.phone.value.trim(),address:f.address.value.trim(),km:parseFloat(f.km.value)||0,
          service:s.name+" ("+s.minutes+" min)",booking_date:f.date.value,booking_time:f.time.value,conditions:conds,notes:f.health.value.trim(),
          price:p,travel:outside()?"Luar kawasan":String(t),deposit:C.deposit})});
        if(r.ok)saved=true;else{let code="",msg="";try{const j=await r.json();code=j.code;msg=j.message||""}catch(_){}
          if(code==="23505"){if(w)w.close();newRef();err.textContent="Rujukan bertindih. Rujukan baharu telah dijana, sila tekan Hantar Tempahan sekali lagi.";return}
          if(code==="PS409"){if(w)w.close();err.textContent="Maaf, masa itu sudah ditempah. Sila pilih masa lain (antara tempahan ada rehat 30 minit).";return}
          if(code==="54000"&&/belum dibayar/.test(msg)){if(w)w.close();err.textContent="Terdapat terlalu banyak tempahan belum dibayar. Sila selesaikan deposit tempahan sedia ada atau hubungi kami melalui WhatsApp.";return}
          if(code==="22023"){if(w)w.close();err.textContent="Maklumat tidak sah. Semak nombor telefon, tarikh dan masa, serta elak memasukkan pautan. Jika masalah berterusan, hubungi kami melalui WhatsApp.";return}}
      }catch(_){}
    }
    // WhatsApp sentiasa dibuka: jika sistem gagal, tempahan tetap sampai melalui WhatsApp
    const opened=goWa();
    if(!saved&&sb&&sb.url){err.textContent="Tempahan dihantar melalui WhatsApp sahaja kerana sistem tidak dapat dihubungi sebentar tadi.";if(!opened){fail2(url);return}finish(fallback);return}
    finish(fallback);
  }finally{btn.disabled=false;btn.textContent=old}
  function fail2(u){const l=document.createElement("a");l.href=u;l.target="_blank";l.rel="noopener";l.textContent=" Tekan di sini untuk menghantar tempahan melalui WhatsApp.";l.style.color="inherit";err.appendChild(l)}
});
})();
