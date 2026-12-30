"""George & Willy teması: ortak iskelet (Aralık 2026).

Değerler Duet'in "George & Willy sitesi: IPL için ince döküm" belgesinden
(Yeni'nin Symmetry 7.4.0 teması): renkler, yazı tipleri, başlık ölçüleri,
duyuru şeridi, başlık düzeni, menü hareketleri, butonlar.
Türkçe sayfalara (body.uf) en sonda bir stil dosyası olarak eklenir; böylece
eski kuralları ezer, sayfaların kendisine dokunmaz.
"""
import os
import re

FONT = ('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
        '<link id="gw-font" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:ital,wght@0,400;0,500;0,700;1,400&family=Petrona:wght@600;700&display=swap">')

CSS = """<style id="gw-tema">
/* ---- Ortak iskelet: döküm bölüm 3 ve 9 ---- */
body.uf{--ink:#3E5843;--paper:#FEFBF4;--stone:#FAF2E6;--line:#CED2C8;--cizgi:#ACB8AA;--gw-kirmizi:#B61D0F;--gw-hover:#B0272A;
  font-family:Archivo,"Helvetica Neue",Arial,sans-serif;font-size:16px;line-height:1.6}
body.uf h1,body.uf h2,body.uf h3,body.uf h4,body.uf h5,body.uf h6,body.uf .h1,body.uf .h2{font-family:Petrona,Georgia,serif;font-weight:700;line-height:1.2;letter-spacing:0;color:var(--ink)}
body.uf h1{font-size:30px}body.uf h2{font-size:27.2px}body.uf h3{font-size:24.96px}body.uf h4{font-size:22.72px}body.uf h5{font-size:20.48px}body.uf h6{font-size:18.24px}
@media (max-width:767.98px){body.uf h1{font-size:24px}body.uf h2{font-size:22.4px}body.uf h3{font-size:21.12px}body.uf h4{font-size:19.84px}body.uf h5{font-size:18.56px}body.uf h6{font-size:17.28px}}
body.uf input,body.uf select,body.uf textarea{font-size:16px}
/* duyuru şeridi: kırmızı, ortada tek satır, 15 px, iki mesaj dönüşümlü */
body.uf .topbar{background:var(--gw-kirmizi);color:#FEFBF4;font-size:15px;font-family:Archivo,sans-serif}
body.uf .topbar>.wrap{position:relative;display:flex;align-items:center;justify-content:center;min-height:40px;padding-top:6px;padding-bottom:6px}
body.uf .topbar .gw-duyuru{display:flex;align-items:center;justify-content:center;gap:12px;text-align:center;min-width:0}
body.uf .topbar .gw-msj{align-items:center;position:relative;display:grid;min-width:0;flex:1 1 auto;max-width:900px}
body.uf .topbar .gw-msj>span{display:block!important;grid-area:1/1;opacity:0;transform:translateY(8px);transition:opacity .5s ease,transform .7s ease;pointer-events:none}
body.uf .topbar .gw-msj>span.on{opacity:1;transform:none;pointer-events:auto;transition-delay:.5s}
body.uf .topbar .gw-msj a{text-decoration:underline;text-underline-offset:3px}
body.uf .topbar .gw-ok{background:none;border:0;color:#FEFBF4;cursor:pointer;padding:7px;display:flex;opacity:.85}
body.uf .topbar .gw-ok:hover{opacity:1}
body.uf .topbar .gw-sag a{display:inline-block;padding:4px 0}
body.uf .topbar .gw-sag{position:absolute;right:max(16px,calc((100% - 1600px)/2 + 16px));top:50%;transform:translateY(-50%);display:flex;align-items:center;gap:20px;font-size:13px}
@media (max-width:999.98px){body.uf .topbar .gw-sag{display:none}}
@media (max-width:767.98px){body.uf .topbar{font-size:13px}body.uf .topbar>.wrap{padding-left:8px;padding-right:8px}}
body.uf .topbar .eski{display:none!important}
body.uf .topbar .dilsec>summary,body.uf .topbar .dilsec .ad{font-size:13px;font-family:inherit;font-weight:400}
@media (min-width:1000px) and (max-width:1439.98px){body.uf .topbar>.wrap{justify-content:space-between;gap:24px}body.uf .topbar .gw-duyuru{justify-content:flex-start;text-align:left;flex:1 1 auto}body.uf .topbar .gw-msj{flex:0 1 auto}
 body.uf .topbar .gw-sag{position:static;transform:none;flex:0 0 auto;gap:16px;white-space:nowrap}}
/* başlık: sabit değil, krem zemin, altında 1 px çizgi; logo sol, menü orta, simgeler sağ */
body.uf header.site{position:relative;top:auto;padding:0;background:var(--paper);border-bottom:1px solid var(--cizgi);transition:background-color .175s ease-in}
body.uf header.site>.wrap{max-width:1600px;height:auto;min-height:90px;border-radius:0;background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none;border:0;box-shadow:none;
  display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:20px 60px}
@media (max-width:1449.98px){body.uf header.site>.wrap{padding-left:50px;padding-right:50px}}
@media (max-width:999.98px){body.uf header.site>.wrap{padding-left:30px;padding-right:30px}}
body.uf header.site .logo{justify-self:start}
body.uf header.site .logo img{height:50px;width:auto}
body.uf header.site .nav{justify-self:center;gap:4px}
body.uf header.site>.wrap>.row{justify-self:end}
body.uf .nav>a,body.uf .nav .mm-top{position:relative;font-family:Petrona,Georgia,serif;font-weight:700;font-size:17px;color:var(--ink);padding:10px 18px;transition:color .1s}
body.uf .nav>a::after,body.uf .nav .mm-top::after{content:"";position:absolute;left:18px;right:18px;bottom:4px;height:2px;background:currentColor;transform:scaleX(0);transition:transform .3s}
@media (hover:hover){body.uf .nav>a:hover,body.uf .nav .mm-item:hover .mm-top{color:var(--gw-hover)}
  body.uf .nav>a:hover::after,body.uf .nav .mm-item:hover .mm-top::after{transform:scaleX(1)}}
body.uf .nav .mm-item.acik .mm-top{color:var(--gw-hover)}body.uf .nav .mm-item.acik .mm-top::after{transform:scaleX(1)}
body.uf .nav .mm-top svg{display:none}
/* mega menü: başlığın altında tam genişlik, 175 ms solarak */
body.uf .mm-panel{display:block;visibility:hidden;opacity:0;left:0;right:0;top:100%;max-width:none;border-radius:0;border:0;border-top:1px solid var(--cizgi);border-bottom:1px solid var(--cizgi);box-shadow:0 5px 10px rgba(0,0,0,.15);transition:opacity .175s ease-in,visibility 0s linear .175s}
body.uf .mm-item.acik .mm-panel{visibility:visible;opacity:1;transition:opacity .175s ease-in,visibility 0s}
body.uf .mm-panel::before{top:-1px;height:1px}
body.uf .mm-in{max-width:1600px;margin:0 auto;padding:30px 60px 40px}
body.uf .mm-card .mm-ph{border-radius:0}
body.uf .mm-card span.mm-ad{font-family:Petrona,Georgia,serif;font-weight:700;font-size:17px}
body.uf .mm-list{font-size:16px}
/* telefon: hamburger + logo ortada */
@media (max-width:767.98px){body.uf header.site>.wrap{min-height:70px;padding:10px 16px;grid-template-columns:auto 1fr auto}
  body.uf header.site .logo{justify-self:center;grid-column:2;grid-row:1}body.uf header.site .logo img{height:40px}
  body.uf header.site>.wrap>.row{grid-column:1;grid-row:1;justify-self:start}}
/* mobil menü: soldan kayan çekmece, ekranın %88'i, 0.34 sn */
@media (max-width:999.98px){
  body.uf #mobileNav{position:fixed;inset:0 auto 0 0;width:88vw;max-width:420px;z-index:90;background:var(--paper);overflow-y:auto;padding:64px 24px 32px;display:block!important;transform:translateX(-100%);transition:transform .34s ease,visibility 0s linear .34s;visibility:hidden;border:0;border-radius:0;box-shadow:none}
  body.uf #mobileNav:not([hidden]){transform:none;visibility:visible;transition:transform .34s ease}
  body.uf .gw-karart{position:fixed;inset:0;background:rgba(0,0,0,.3);z-index:55;opacity:0;visibility:hidden;transition:opacity .34s,visibility 0s linear .34s}
  body.uf .gw-karart.on{opacity:1;visibility:visible;transition:opacity .34s}
  body.uf #mobileNav>a,body.uf #mobileNav summary{font-family:Petrona,Georgia,serif;font-weight:600;font-size:20px}
  body.uf .gw-kapat{position:absolute;top:16px;right:16px;background:none;border:0;color:var(--ink);padding:8px;cursor:pointer}}
/* butonlar: 3 px köşe, 1.5 px kenar, 14 px büyük harf, 0.08em */
body.uf .btn{border-radius:3px;border-width:1.5px;font-family:Archivo,sans-serif;font-size:14px;font-weight:500;text-transform:uppercase;letter-spacing:.08em;padding:1.2em 25px;transition:background-color .1s,color .1s,border-color .1s}
body.uf .btn.sm{padding:.9em 18px}
body.uf a{transition:color .1s}
@media (prefers-reduced-motion:reduce){body.uf *{transition:none!important}}
body.uf .gw-sepet{position:relative}
body.uf .gw-sepet-n{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#3E5843;color:#FEFBF4;font-size:11px;line-height:18px;text-align:center;font-weight:600}
@media (max-width:999.98px){body.uf header.site>.wrap{position:relative}body.uf .gw-sepet{position:absolute;right:16px;top:50%;transform:translateY(-50%)}}
body.uf footer{background:#2E4737;color:#FEFBF4;border-top:0;margin-top:0}
body.uf footer .wrap{padding-top:60px;padding-bottom:40px;gap:40px}
body.uf footer nav b,body.uf footer .gw-ft-bas{font-family:Petrona,Georgia,serif;font-weight:700;font-size:19px;color:#FEFBF4}
body.uf footer nav a,body.uf footer p,body.uf footer .muted{color:rgba(254,251,244,.85)!important}
body.uf footer nav a:hover,body.uf footer .base a:hover{color:#FEFBF4!important;text-decoration:underline;text-underline-offset:3px}
body.uf footer img[src*="logo-ipl-black"]{filter:invert(1)}
body.uf footer .base{border-top:1px solid rgba(254,251,244,.25);color:rgba(254,251,244,.75)}
body.uf footer .base a{color:rgba(254,251,244,.75)!important}
body.uf .gw-sosyal{display:flex;gap:10px;margin-top:4px}
body.uf .gw-sosyal a{width:40px;height:40px;display:grid;place-items:center;border:1px solid rgba(254,251,244,.4);border-radius:3px;color:#FEFBF4}
body.uf .gw-sosyal a:hover{background:rgba(254,251,244,.1)}
body.uf .gw-sosyal a:focus-visible,body.uf footer a:focus-visible{outline:2px solid #FEFBF4;outline-offset:2px}
body.uf .dark h1,body.uf .dark h2,body.uf .dark h3,body.uf .dark h4{color:#FEFBF4}
body.uf .gw-404{text-align:center;padding:90px 0 110px}
body.uf .gw-404 h1{margin:0 0 14px}
body.uf .gw-404 p{margin:0 0 18px}
body.uf .gw-404 a{color:#3E5843;text-decoration:underline;text-underline-offset:3px}
body.uf .gw-ara-btn{position:relative}
/* telefon ve tablet: menü + arama solda yan yana (akışta, sabit konum yok; biri diğerinin altında kalamaz), logo ortada, sepet sağda */
@media (max-width:999.98px){body.uf header.site>.wrap{grid-template-columns:96px minmax(0,1fr) 96px;padding-left:16px;padding-right:16px}
  body.uf header.site>.wrap>.row{grid-column:1;grid-row:1;justify-self:start;gap:8px!important;flex-wrap:nowrap}
  body.uf header.site #menuBtn{order:-1}body.uf header.site .row>.iconbtn{flex:none}
  body.uf header.site .logo{grid-column:2;grid-row:1;justify-self:center;min-width:0}body.uf header.site .logo img{max-width:100%;object-fit:contain}}
@media (max-width:359.98px){body.uf header.site>.wrap{grid-template-columns:92px minmax(0,1fr) 92px;padding-left:10px;padding-right:10px}body.uf header.site>.wrap>.row{gap:4px!important}body.uf header.site .gw-sepet{right:10px}}
body.uf .gw-ara{position:fixed;inset:0;z-index:120;display:none}
body.uf .gw-ara.acik{display:block}
body.uf .gw-ara-kar{position:absolute;inset:0;background:rgba(0,0,0,.3)}
body.uf .gw-ara-pan{position:relative;background:#FEFBF4;padding:28px 0 32px;max-height:88vh;overflow-y:auto;animation:gwAraIn .25s ease}
@keyframes gwAraIn{from{transform:translateY(-16px);opacity:0}to{transform:none;opacity:1}}
body.uf .gw-ara-ic{max-width:1200px;margin:0 auto;padding:0 30px}
body.uf .gw-ara-sat{display:flex;gap:12px;align-items:center}
body.uf .gw-ara-sat input{flex:1;min-width:0;font:inherit;font-size:16px;padding:14px 18px;border:0;border-radius:3px;background:#EFEDE6;color:#3E5843}
body.uf .gw-ara-sat input:focus-visible{outline:2px solid #3E5843;outline-offset:0}
body.uf .gw-ara-kapat{width:44px;height:44px;display:grid;place-items:center;border:0;background:none;color:#3E5843;cursor:pointer}
body.uf .gw-ara-bas{display:flex;justify-content:space-between;align-items:baseline;margin:24px 0 14px;font-size:14px;letter-spacing:.08em;text-transform:uppercase}
body.uf .gw-ara-bas a{color:#3E5843;text-decoration:underline;text-underline-offset:3px;letter-spacing:0;text-transform:none;font-size:15px}
body.uf .gw-ara-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:20px}
@media (max-width:767.98px){body.uf .gw-ara-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}body.uf .gw-ara-ic{padding:0 16px}}
body.uf .gw-ara-grid a{display:block;color:#3E5843;text-decoration:none;min-width:0}
body.uf .gw-ara-grid .ph{display:block;aspect-ratio:1/1;background:#FAF2E6;overflow:hidden}
body.uf .gw-ara-grid img{width:100%;height:100%;object-fit:cover;display:block}
body.uf .gw-ara-grid .ad{display:block;margin-top:8px;font-size:15px}
body.uf .gw-ara-grid .ac{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:13px;color:#5A6E5D;margin-top:2px}
body.uf .gw-ara-grid .fy{display:block;font-weight:700;font-size:14px;margin-top:4px}
body.uf .gw-ara-yok{margin:20px 0 0;font-size:15px}
body.uf .gw-ara-nok{display:flex;gap:6px;justify-content:center;margin:26px 0}
body.uf .gw-ara-nok i{width:7px;height:7px;border-radius:50%;background:#3E5843;animation:gwNok 1s infinite ease-in-out}
body.uf .gw-ara-nok i:nth-child(2){animation-delay:.15s}body.uf .gw-ara-nok i:nth-child(3){animation-delay:.3s}
@keyframes gwNok{0%,80%,100%{opacity:.2}40%{opacity:1}}
@media (prefers-reduced-motion:reduce){body.uf .gw-ara-pan,body.uf .gw-ara-nok i{animation:none}}
body.uf .gw-msj i{font-style:normal}
@media (max-width:767.98px){body.uf .gw-msj .gw-d{display:none}}
@media (min-width:1000px) and (max-width:1060px){body.uf header.site nav.nav.hide-sm{display:flex!important}body.uf header.site .row .hide-sm{display:inline-flex!important}body.uf header.site .show-sm{display:none!important}body.uf .nav .mm-top,body.uf .nav>a{padding-left:10px;padding-right:10px}}
@media (min-width:1000px){body.uf .wrap{max-width:1600px;padding-left:50px;padding-right:50px}}
@media (min-width:1000px) and (max-width:1365.98px){body.uf header.site>.wrap{grid-template-columns:auto minmax(0,1fr) auto}body.uf header.site nav.nav{white-space:nowrap;gap:2px}body.uf header.site .nav>a,body.uf header.site .nav .mm-top{padding-left:9px;padding-right:9px;font-size:16px}
 body.uf .topbar{font-size:14px}body.uf .topbar .gw-sag>a:not([href^="tel:"]),body.uf .topbar .gw-sag .row>a:not([href^="tel:"]){display:none}body.uf .wrap,body.uf header.site>.wrap,body.uf .topbar>.wrap{padding-left:28px;padding-right:28px}body.uf header.site .logo img{width:140px;height:auto;max-width:none}
 body.uf header.site>.wrap>.row{flex-wrap:nowrap;gap:8px}body.uf header.site>.wrap>.row .btn{padding-left:12px;padding-right:12px;white-space:nowrap;letter-spacing:.02em}}
@media (min-width:1400px){body.uf .wrap{padding-left:60px;padding-right:60px}}
body.uf .gw-odeme{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
body.uf .gw-odeme b{display:inline-block;padding:3px 8px;border:1px solid rgba(254,251,244,.45);border-radius:3px;font-size:12px;font-weight:600;letter-spacing:.04em;color:#FEFBF4}
body.uf .gw-odeme span{font-size:13px;color:rgba(254,251,244,.75)}
body.uf section.pdp .hs-btn{display:flex;justify-content:flex-start}
body.uf .gw-alt{display:none}body.uf summary .plus{flex:none;align-self:flex-start}
html[dir=rtl] a[href="#icerik"]:not(:focus){left:auto!important;right:-9999px!important}html[dir=rtl],html[dir=rtl] body.uf{overflow-x:clip}body.uf table td{overflow-wrap:anywhere}
@media (max-width:999.98px){body.uf #mobileNav{overflow-x:hidden}
 body.uf .gw-altac{display:flex;justify-content:space-between;align-items:center;width:100%;font:inherit;font-family:Petrona,Georgia,serif;font-weight:600;font-size:20px;color:var(--ink);background:none;border:0;border-bottom:1px solid #ACB8AA;padding:14px 0;cursor:pointer;text-align:left}
 body.uf .gw-alt{display:block;position:fixed;top:0;bottom:0;left:0;width:88vw;max-width:420px;z-index:91;background:#FEFBF4;overflow-y:auto;padding:20px 24px 32px;transform:translateX(100%);visibility:hidden;transition:transform .3s ease,visibility 0s linear .3s}
 body.uf .gw-alt.acik{transform:none;visibility:visible;transition:transform .3s ease}
 body.uf .gw-alt-ust{display:flex;justify-content:space-between;align-items:center}
 body.uf .gw-alt-kapat{width:40px;height:40px;display:grid;place-items:center;border:0;background:none;color:var(--ink);cursor:pointer}
 body.uf .gw-alt .gw-geri{display:flex;align-items:center;gap:8px;font:inherit;font-size:15px;background:none;border:0;padding:8px 0;color:var(--ink);cursor:pointer}
 body.uf .gw-alt b{display:block;font-family:Petrona,Georgia,serif;font-size:24px;margin:10px 0 8px}
 body.uf .gw-alt a{display:block;padding:12px 0;border-bottom:1px solid #ACB8AA;color:var(--ink);text-decoration:none;font-size:17px}
 body.uf .gw-oc{margin-top:26px}
 body.uf .gw-oc b{display:block;font-family:Petrona,Georgia,serif;font-size:19px;margin-bottom:12px}
 body.uf .gw-oc-ray{display:grid;grid-auto-flow:column;grid-auto-columns:42%;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}
 body.uf .gw-oc-ray a{scroll-snap-align:start;color:var(--ink);text-decoration:none;font-size:14px}
 body.uf .gw-oc-ray img{width:100%;aspect-ratio:1/1;object-fit:cover;display:block;background:#FAF2E6;margin-bottom:6px}
 body.uf .gw-oc-ray small{display:block;font-weight:700;font-size:13px}}
@media (prefers-reduced-motion:reduce){body.uf .gw-alt,body.uf .gw-alt.acik{transition:none}}
</style>"""

JS = """<script id="gw-js">(function(){
var tb=document.querySelector('body.uf .topbar>.wrap');
if(tb&&!tb.querySelector('.gw-duyuru')){
 var eski=[].slice.call(tb.children);eski.forEach(function(e){e.classList.add('eski')});
 var sag=tb.querySelector('.row');
 var M=MESAJLAR;
 var d=document.createElement('div');d.className='gw-duyuru';
 d.innerHTML='<button type="button" class="gw-ok" aria-label="Önceki duyuru"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 2.5L4.5 7 9 11.5"/></svg></button><div class="gw-msj" aria-live="polite">'+M.map(function(m,i){return '<span'+(i?'':' class="on"')+'>'+m+'</span>'}).join('')+'</div><button type="button" class="gw-ok" aria-label="Sonraki duyuru"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 2.5L9.5 7 5 11.5"/></svg></button>';
 tb.appendChild(d);
 if(sag){var s=document.createElement('div');s.className='gw-sag';var c=sag.cloneNode(true);c.classList.remove('eski');s.appendChild(c);tb.appendChild(s);}
 var sp=[].slice.call(d.querySelectorAll('.gw-msj>span')),i=0,t;
 function git(n){sp[i].classList.remove('on');i=(n+sp.length)%sp.length;sp[i].classList.add('on');basla()}
 function basla(){clearTimeout(t);if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)t=setTimeout(function(){git(i+1)},6000)}
 var ok=d.querySelectorAll('.gw-ok');ok[0].onclick=function(){git(i-1)};ok[1].onclick=function(){git(i+1)};basla();
}
var mn=document.getElementById('mobileNav'),mb=document.getElementById('menuBtn');
if(mn&&mb&&!document.querySelector('.gw-karart')){
 var k=document.createElement('div');k.className='gw-karart';document.body.appendChild(k);
 var x=document.createElement('button');x.type='button';x.className='gw-kapat';x.setAttribute('aria-label','Menüyü kapat');x.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';mn.insertBefore(x,mn.firstChild);
 function senk(){k.classList.toggle('on',!mn.hidden)}
 new MutationObserver(senk).observe(mn,{attributes:true,attributeFilter:['hidden']});
 function kapat(){if(!mn.hidden)mb.click()}
 k.onclick=kapat;x.onclick=kapat;
}
function sepetSay(){var n=0;try{var v=JSON.parse(localStorage.getItem('ipl_sepet')||'[]');n=Array.isArray(v)?v.length:0}catch(e){}
 document.querySelectorAll('.gw-sepet').forEach(function(a){var b=a.querySelector('.gw-sepet-n');if(b){b.textContent=n;b.hidden=!n}a.setAttribute('aria-label',n?'Sepet, '+n+' ürün':'Sepet')})}
sepetSay();window.addEventListener('storage',sepetSay);window.addEventListener('ipl-sepet',sepetSay);
window.addEventListener('message',function(e){if(e.origin===location.origin&&e.data&&e.data.ipl==='sepet')sepetSay()});
var DZ=null;function norm(x){return String(x||'').toLocaleLowerCase('tr-TR').replace(/ı/g,'i').replace(/ğ/g,'g').replace(/ü/g,'u').replace(/ş/g,'s').replace(/ö/g,'o').replace(/ç/g,'c').replace(/â/g,'a').replace(/î/g,'i').replace(/û/g,'u')}
function dizin(){if(!DZ)DZ=fetch('/arama-dizini.json').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){return d.map(function(x){x._a=norm(x.ad);x._m=norm(x.ad+' '+x.aciklama+' '+(x.k||''));return x})},function(e){DZ=null;throw e});return DZ}
window.IPLAra=function(q){var t=norm(q).split(/[^\p{L}\p{N}]+/u).filter(function(w){return w.length>1});
 return dizin().then(function(d){if(!t.length)return[];var tr={urun:0,uygulama:1,rehber:2};
  return d.map(function(x){var p=0;for(var i=0;i<t.length;i++){var w=t[i],k=w.length>5?w.slice(0,w.length-2):w;
   if(x._a.indexOf(w)>=0)p+=3;else if(x._a.indexOf(k)>=0)p+=2;else if(x._m.indexOf(w)>=0||x._m.indexOf(k)>=0)p+=1;else return null}return {x:x,p:p}})
  .filter(Boolean).sort(function(a,b){return (tr[a.x.t]-tr[b.x.t])||(b.p-a.p)}).map(function(o){return o.x})})};
function escA(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
var ara=null,araInp=null,araSon=null,araZ=null,araOnce=null;
function araKur(){if(ara)return;ara=document.createElement('div');ara.className='gw-ara';ara.setAttribute('role','dialog');ara.setAttribute('aria-modal','true');ara.setAttribute('aria-label','Arama');
 ara.innerHTML='<div class="gw-ara-kar"></div><div class="gw-ara-pan"><div class="gw-ara-ic"><form class="gw-ara-sat" action="/arama/" role="search"><input type="search" name="q" placeholder="Ne arıyorsunuz?" aria-label="Ara" autocomplete="off"><button type="button" class="gw-ara-kapat" aria-label="Aramayı kapat"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 4l12 12M16 4L4 16"/></svg></button></form><div class="gw-ara-son" aria-live="polite"></div></div></div>';
 document.body.appendChild(ara);araInp=ara.querySelector('input');araSon=ara.querySelector('.gw-ara-son');
 ara.querySelector('.gw-ara-kar').addEventListener('click',araKapat);ara.querySelector('.gw-ara-kapat').addEventListener('click',araKapat);
 ara.addEventListener('keydown',function(e){if(e.key==='Escape')araKapat()});
 araInp.addEventListener('input',function(){clearTimeout(araZ);var q=araInp.value.trim();if(q.length<2){araSon.innerHTML='';return}
  araSon.innerHTML='<div class="gw-ara-nok" aria-label="Aranıyor"><i></i><i></i><i></i></div>';
  araZ=setTimeout(function(){window.IPLAra(q).then(function(r){if(araInp.value.trim()!==q)return;var u=r.filter(function(x){return x.t==='urun'}).slice(0,5);
   if(!r.length){araSon.innerHTML='<p class="gw-ara-yok">Sonuç bulunamadı. Başka bir kelime deneyin.</p>';return}
   araSon.innerHTML='<div class="gw-ara-bas"><span>Ürünler</span><a href="/arama/?q='+encodeURIComponent(q)+'">Tümünü gör ('+r.length+')</a></div><div class="gw-ara-grid">'+u.map(function(x){return '<a href="'+escA(x.adres)+'"><span class="ph">'+(x.gorsel?'<img src="'+escA(x.gorsel)+'" alt="" loading="lazy">':'')+'</span><span class="ad">'+escA(x.ad)+'</span><span class="ac">'+escA(x.aciklama)+'</span>'+(x.fiyat?'<span class="fy">'+escA(x.fiyat)+'</span>':'')+'</a>'}).join('')+'</div>'+(u.length?'':'<p class="gw-ara-yok">Bu kelimeyle rehber bulundu; tümünü görmek için Enter tuşuna basın.</p>')
  },function(){araSon.innerHTML='<p class="gw-ara-yok">Arama şu an yapılamadı.</p>'})},250)})}
function araAc(){araKur();araOnce=document.activeElement;ara.classList.add('acik');document.body.style.overflow='hidden';dizin().catch(function(){});setTimeout(function(){araInp.focus()},30)}
function araKapat(){if(!ara)return;ara.classList.remove('acik');document.body.style.overflow='';if(araOnce&&araOnce.focus)araOnce.focus()}
document.querySelectorAll('.gw-ara-btn').forEach(function(b){b.addEventListener('click',function(e){e.preventDefault();araAc()})});
if(mn&&!mn.querySelector('.gw-altac')){
 var OKS='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6l6 6-6 6"/></svg>',OKG='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6l-6 6 6 6"/></svg>';
 var altlar=[];
 mn.querySelectorAll('details.mm-acc').forEach(function(d){var bas=d.querySelector('summary').textContent.trim(),ic=d.querySelector('div');
  var b=document.createElement('button');b.type='button';b.className='gw-altac';b.setAttribute('aria-expanded','false');b.innerHTML='<span>'+bas+'</span>'+OKS;
  var p=document.createElement('div');p.className='gw-alt';p.setAttribute('role','group');p.setAttribute('aria-label',bas);
  p.innerHTML='<div class="gw-alt-ust"><button type="button" class="gw-geri">'+OKG+' Geri</button><button type="button" class="gw-alt-kapat" aria-label="Menüyü kapat"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><b>'+bas+'</b>';if(ic)[].slice.call(ic.children).forEach(function(a){p.appendChild(a)});
  document.body.appendChild(p);altlar.push(p);
  b.addEventListener('click',function(){p.classList.add('acik');b.setAttribute('aria-expanded','true');var g=p.querySelector('.gw-geri');setTimeout(function(){g.focus()},50)});
  p.querySelector('.gw-geri').addEventListener('click',function(){p.classList.remove('acik');b.setAttribute('aria-expanded','false');b.focus()});
  p.querySelector('.gw-alt-kapat').addEventListener('click',function(){p.classList.remove('acik');b.setAttribute('aria-expanded','false');if(!mn.hidden)mb.click()});
  d.parentNode.replaceChild(b,d)});
 new MutationObserver(function(){if(mn.hidden)altlar.forEach(function(p){p.classList.remove('acik')})}).observe(mn,{attributes:true,attributeFilter:['hidden']});
 var oc=null;new MutationObserver(function(){if(mn.hidden||oc)return;oc=document.createElement('div');oc.className='gw-oc';mn.appendChild(oc);
  dizin().then(function(d){var u=d.filter(function(x){return x.t==='urun'&&x.fiyat&&x.gorsel}).slice(0,8);if(!u.length){oc.remove();return}
   oc.innerHTML='<b>Çok satanlar</b><div class="gw-oc-ray">'+u.map(function(x){return '<a href="'+escA(x.adres)+'"><img src="'+escA(x.gorsel)+'" alt="" loading="lazy">'+escA(x.ad)+'<small>'+escA(x.fiyat)+'</small></a>'}).join('')+'</div>'},function(){oc.remove()})}).observe(mn,{attributes:true,attributeFilter:['hidden']});
}
})();</script>"""

MESAJLAR = [
    "Kadıköy'deki atölyemizde üretim<i class=\"gw-d\"> · Standart işler 1–2 iş gününde kargoda</i>",
    "<i class=\"gw-d\">Kargoyla gönderilen siparişlerde KDV dahil </i>3.000 ₺ ve üzeri kargo ücretsiz · <a href=\"/baski/\">Alışverişe başla</a>",
    "Türkiye'ye ve dünyaya kargo · <a href=\"https://wa.me/905325237364\">WhatsApp'tan yazın</a>",
]


ARA_LINK = ('<a href="/arama/" class="iconbtn gw-ara-btn" aria-label="Ara"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg></a>')
SEPET_LINK = ('<a href="/sepet/" class="iconbtn gw-sepet" aria-label="Sepet"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" '
              'stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8" stroke-linecap="round"/></svg>'
              '<span class="gw-sepet-n" hidden></span></a>')


SOSYAL = ('<div class="gw-sosyal">'
          '<a href="https://www.instagram.com/istanbulprintlab" target="_blank" rel="noopener" aria-label="Instagram"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg></a>'
          '<a href="https://wa.me/905325237364" target="_blank" rel="noopener" aria-label="WhatsApp"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 20l1.3-4A8 8 0 1 1 8.4 19z"/><path d="M9 9.5c.3 1.7 1.8 3.4 3.6 4.2l1.2-1 1.7.8c-.2 1-1 1.6-2 1.5-2.6-.3-5-2.7-5.3-5.3-.1-1 .5-1.8 1.5-2l.8 1.7z" stroke-width="1.2"/></svg></a>'
          '<a href="mailto:info@istanbulprintlab.com" aria-label="E-posta"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3.5 6l8.5 7 8.5-7"/></svg></a>'
          '</div>')
YENI_404 = ('<main id="icerik"><section class="wrap gw-404"><h1>Sayfa bulunamadı</h1>'
            '<p>Aradığınız sayfa taşınmış ya da kaldırılmış olabilir.</p><a href="/">Ana sayfaya dön</a></section>')


def uygula(dist):
    import json
    js = JS.replace('MESAJLAR', json.dumps(MESAJLAR, ensure_ascii=False))
    n = 0
    for kok, _, dosyalar in os.walk(dist):
        for ad in dosyalar:
            if not ad.endswith('.html'):
                continue
            yol = os.path.join(kok, ad)
            ust = os.path.relpath(yol, dist).split(os.sep)[0]
            if ust in ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur'):
                continue
            s = open(yol, encoding='utf-8').read()
            if not re.search(r'<body[^>]*class="[^"]*\buf\b', s):
                continue
            s2 = re.sub(r'<link id="gw-font"[^>]*>|<style id="gw-tema">.*?</style>|<script id="gw-js">.*?</script>', '', s, flags=re.S)
            s2 = s2.replace('</head>', FONT + CSS + '\n</head>', 1).replace('</body>', js + '\n</body>', 1)
            if 'class="gw-odeme"' not in s2:
                s2 = s2.replace('<div class="wrap base">', '<div class="wrap base"><span class="gw-odeme"><b>VISA</b><b>Mastercard</b><b>TROY</b><span>PayTR ile güvenli ödeme</span></span>', 1)
            if 'class="gw-sosyal"' not in s2:
                s2 = re.sub(r'(<footer>.*?<p class="muted">\+90 532 523 73 64<br>info@istanbulprintlab\.com</p>)', lambda m: m.group(1) + SOSYAL, s2, count=1, flags=re.S)
            if os.path.relpath(yol, dist) == '404.html' and 'class="wrap gw-404"' not in s2:
                s2 = re.sub(r'<main id="icerik"><section class="wrap sec" style="min-height:50vh">.*?</section>', YENI_404.replace('\\', '\\\\'), s2, count=1, flags=re.S)
            if 'class="iconbtn gw-sepet"' not in s2:
                s2 = re.sub(r'<a href="(/?#teklif)" class="btn sm hide-sm"', lambda m: ARA_LINK + '\n' + SEPET_LINK + '\n<a href="' + m.group(1) + '" class="btn sm hide-sm"', s2, count=1)
            if s2 != s:
                open(yol, 'w', encoding='utf-8').write(s2)
                n += 1
    return n
