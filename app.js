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
$("#heroWa").href=wa+"?text="+encodeURIComponent("Salam, saya nak buat tempahan.");$("#waFloat").href=wa+"?text="+encodeURIComponent("Salam, saya nak buat tempahan.");$("#waNum").textContent=C.displayPhone;
$("#contactWa").href=wa+"?text="+encodeURIComponent("Salam, saya nak buat tempahan.");
["#telLink","#telBtn"].forEach(s=>$(s).href="tel:"+C.phoneTel);$("#telNum").textContent=C.displayPhone;
$("#yr").textContent=new Date().getFullYear();

// Kiraan
const f=$("#bookForm");
const svc=()=>C.services.find(s=>s.id===f.service.value);
const kmv=()=>Math.min(Math.max(parseFloat(f.km.value)||0,0),1e6);
const outside=()=>kmv()>C.travel.coverKm;
function travel(){const km=kmv();if(km<=0||outside())return 0;return Math.max(C.travel.minCharge,Math.max(0,km-C.travel.freeKm)*C.travel.perKm)}
function calc(){const p=svc().price,t=travel(),o=outside();
  $("#sPrice").textContent=rm(p);
  $("#sTravel").textContent=o?"Luar kawasan (dimaklumkan melalui WhatsApp)":rm(t);
  $("#sTotal").textContent=o?rm(p)+" + caj perjalanan":rm(p+t);$("#sDeposit").textContent=rm(C.deposit);$("#sBalance").textContent=o?rm(Math.max(0,p-C.deposit))+" + caj perjalanan":rm(Math.max(0,p+t-C.deposit));return [p,t]}
f.addEventListener("input",calc);calc();
f.date.min=new Date().toISOString().slice(0,10);

f.addEventListener("submit",e=>{e.preventDefault();const err=$("#err");err.textContent="";
  if(!f.checkValidity()){err.textContent="Sila lengkapkan semua ruangan wajib.";f.reportValidity();return}
  if(!/^(\+?60|0)1\d{8,9}$/.test(f.phone.value.replace(/[\s-]/g,""))){err.textContent="No. telefon tidak sah.";return}
  const [p,t]=calc(),s=svc(),conds=[...f.querySelectorAll("[name=cond]:checked")].map(x=>x.value===OTHER?OTHER+(f.otherText.value?" ("+f.otherText.value.trim()+")":""):x.value).join(", ")||"-";
  const msg=["*TEMPAHAN BARU - "+C.business+"*","Nama: "+f.name.value,"Telefon: "+f.phone.value,"Alamat: "+f.address.value,
   "Jarak: "+f.km.value+" km","Pakej: "+s.name+" ("+s.minutes+" min)","Tarikh: "+f.date.value+" "+f.time.value,
   "Sejarah kesihatan: "+conds,"Catatan: "+(f.health.value||"-"),"",
   "Harga pakej: "+rm(p),outside()?"Caj perjalanan: LUAR KAWASAN (sila maklumkan harga)":"Caj perjalanan: "+rm(t),outside()?"*Jumlah: "+rm(p)+" + caj perjalanan*":"*Jumlah: "+rm(p+t)+"*","Deposit RM"+C.deposit+": dibayar melalui QR (bukti pembayaran akan dihantar)","Baki selepas urutan: "+(outside()?rm(Math.max(0,p-C.deposit))+" + caj perjalanan":rm(Math.max(0,p+t-C.deposit)))].join("\n");
  if(C.sheetUrl&&!f.website.value){try{fetch(C.sheetUrl,{method:"POST",mode:"no-cors",keepalive:true,headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({
    name:f.name.value.trim(),phone:f.phone.value.trim(),address:f.address.value.trim(),km:f.km.value,service:s.name+" ("+s.minutes+" min)",
    date:f.date.value,time:f.time.value,conditions:conds,notes:f.health.value.trim(),price:p,
    travel:outside()?"Luar kawasan":t,deposit:C.deposit,website:f.website.value})}).catch(()=>{})}catch(_){}}
  const sb=C.supabase;if(sb&&sb.url&&sb.anonKey&&!f.website.value){try{fetch(sb.url.replace(/\/$/,"")+"/rest/v1/bookings",{method:"POST",keepalive:true,
    headers:{"Content-Type":"application/json",apikey:sb.anonKey,Authorization:"Bearer "+sb.anonKey,Prefer:"return=minimal"},
    body:JSON.stringify({name:f.name.value.trim(),phone:f.phone.value.trim(),address:f.address.value.trim(),km:parseFloat(f.km.value)||0,
    service:s.name+" ("+s.minutes+" min)",booking_date:f.date.value,booking_time:f.time.value,conditions:conds,notes:f.health.value.trim(),
    price:p,travel:outside()?"Luar kawasan":String(t),deposit:C.deposit})}).catch(()=>{})}catch(_){}}
  window.open(wa+"?text="+encodeURIComponent(msg),"_blank","noopener");
});
})();
