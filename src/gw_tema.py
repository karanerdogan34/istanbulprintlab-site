"""George & Willy teması: ortak iskelet (Aralık 2026).

Değerler Duet'in "George & Willy sitesi: IPL için ince döküm" belgesinden
(G&W'nin Symmetry 7.4.0 teması): renkler, yazı tipleri, başlık ölçüleri,
duyuru şeridi, başlık düzeni, menü hareketleri, butonlar.
Türkçe sayfalara (body.uf) en sonda bir stil dosyası olarak eklenir; böylece
eski kuralları ezer, sayfaların kendisine dokunmaz.
"""
import os
import re

FONT = ('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
        '<link id="gw-font" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:ital,wght@0,400;0,500;0,700;1,400&family=Petrona:wght@600;700&display=swap">')

CSS = """<style id="gw-tema">
/* ---- G&W ortak iskelet: döküm bölüm 3 ve 9 ---- */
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
body.uf .topbar .gw-msj{position:relative;display:grid;min-width:0;flex:1 1 auto;max-width:900px}
body.uf .topbar .gw-msj>span{display:block!important;grid-area:1/1;opacity:0;transform:translateY(8px);transition:opacity .5s ease,transform .7s ease;pointer-events:none}
body.uf .topbar .gw-msj>span.on{opacity:1;transform:none;pointer-events:auto;transition-delay:.5s}
body.uf .topbar .gw-msj a{text-decoration:underline;text-underline-offset:3px}
body.uf .topbar .gw-ok{background:none;border:0;color:#FEFBF4;cursor:pointer;padding:4px;display:flex;opacity:.85}
body.uf .topbar .gw-ok:hover{opacity:1}
body.uf .topbar .gw-sag{position:absolute;right:max(16px,calc((100% - 1600px)/2 + 16px));top:50%;transform:translateY(-50%);display:flex;align-items:center;gap:20px;font-size:13px}
@media (max-width:999.98px){body.uf .topbar .gw-sag{display:none}}
@media (max-width:767.98px){body.uf .topbar{font-size:13px}body.uf .topbar>.wrap{padding-left:8px;padding-right:8px}}
body.uf .topbar .eski{display:none!important}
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
})();</script>"""

MESAJLAR = [
    "Kadıköy'deki atölyemizde üretim · Standart işler 1–2 iş gününde kargoda",
    "Türkiye'ye ve dünyaya kargo · <a href=\"https://wa.me/905325237364\">WhatsApp'tan yazın</a>",
]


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
            if 'class="gw-sosyal"' not in s2:
                s2 = re.sub(r'(<footer>.*?<p class="muted">\+90 532 523 73 64<br>info@istanbulprintlab\.com</p>)', lambda m: m.group(1) + SOSYAL, s2, count=1, flags=re.S)
            if os.path.relpath(yol, dist) == '404.html' and 'class="wrap gw-404"' not in s2:
                s2 = re.sub(r'<main id="icerik"><section class="wrap sec" style="min-height:50vh">.*?</section>', YENI_404.replace('\\', '\\\\'), s2, count=1, flags=re.S)
            if 'class="iconbtn gw-sepet"' not in s2:
                s2 = s2.replace('<a href="#teklif" class="btn sm hide-sm"', SEPET_LINK + '\n<a href="#teklif" class="btn sm hide-sm"', 1)
            if s2 != s:
                open(yol, 'w', encoding='utf-8').write(s2)
                n += 1
    return n
