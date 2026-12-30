"""Ürün sayfası, George & Willy düzeni (Duet dökümü 4.4, Aralık 2026).

Yalnız Türkçe sayfalar (body.uf + section.pdp). Sunucu tarafında:
  - Sıra: başlık → fiyat → çizgi → seçenekler/adet/sepet (sipariş çerçevesi) →
    teslim tahmini → açıklama → açılır bölümler (Özellikler, Nasıl çalışıyoruz).
  - "Fiyatı hesapla" atlama düğmesi kalkar (seçenekler hemen altta).
Tarayıcı tarafında: ana görselde önceki/sonraki okları, küçük görseller 65 px + 3 px çizgi,
teslim tahmini tarihleri (yalnız "1–2 iş günü" yazan ürünlerde).
Yıldız / yorum sayısı yok: sitede doğrulanmış yorum verisi yok, uydurulmaz.
"""
import glob
import json
import os
import re
from html import escape as _E

GENEL = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'siparis', 'src', 'fiyatlar.json'), encoding='utf-8'))['genel']
DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')

ARTI = '<span class="gwu-arti" aria-hidden="true"></span>'
CETVEL = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="8" width="20" height="8" rx="1"/><path d="M6 8v3M10 8v4M14 8v3M18 8v4"/></svg>'
ATOLYE = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/></svg>'
KALITE = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/></svg>'
SORU = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 16.6v.1"/></svg>'
KAMYON = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M2 6h12v10H2zM14 9h4l4 4v3h-8z"/><circle cx="6" cy="17.5" r="1.8" fill="#FEFBF4"/><circle cx="17.5" cy="17.5" r="1.8" fill="#FEFBF4"/></svg>'

CSS = """<style id="gwu-css">
@media (min-width:1000px){
 body.uf section.pdp{display:grid;grid-template-columns:57fr 43fr;gap:0 50px;align-items:start}
 body.uf section.pdp>div{position:sticky;top:var(--ust,20px)}}  /* sütunlar birlikte kayar; kısa olan sonuna gelince bekler (--ust: betik, sütun ekrandan uzunsa eksi) */
body.uf section.pdp .crop,body.uf section.pdp .crop img,body.uf section.pdp .gal-main{border-radius:0}
body.uf section.pdp .crop,body.uf section.pdp .gwu-gal{position:relative}
body.uf .gwu-ok{position:absolute;top:50%;transform:translateY(-50%);z-index:3;width:40px;height:40px;display:grid;place-items:center;border:0;background:#FEFBF4;color:#3E5843;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.12)}
body.uf .gwu-ok.sol{left:0;border-radius:0 3px 3px 0}body.uf .gwu-ok.sag{right:0;border-radius:3px 0 0 3px}
body.uf .gwu-ok:hover{background:#fff}
body.uf .gwu-ok:focus-visible{outline:2px solid #3E5843;outline-offset:-2px}
body.uf section.pdp .thumbs{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
body.uf section.pdp .thumbs button{width:65px;flex:0 0 65px;padding:0 0 8px;border:0;border-radius:0;background:none;position:relative;cursor:pointer;opacity:1;aspect-ratio:auto;overflow:visible;height:auto}
body.uf section.pdp .thumbs button img{display:block;width:65px;height:65px;object-fit:cover;border-radius:0}
body.uf section.pdp .thumbs button::after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;background:transparent}
body.uf section.pdp .thumbs button[aria-pressed=true]::after{background:#3E5843}
body.uf section.pdp .thumbs button[aria-pressed=true]{outline:0;box-shadow:none}
body.uf section.pdp .tag{display:none}
body.uf section.pdp .conf h1{margin-top:0!important}
body.uf section.pdp .hs-fiyat b{font-size:22.72px}
body.uf section.pdp .hs-btn .ana{display:none}
body.uf section.pdp .hs-btn .ikinci{background:none!important;border:0!important;padding:0!important;margin:0!important;display:inline!important;min-height:0;color:#3E5843;text-decoration:underline;text-underline-offset:3px;font-size:15px;box-shadow:none}
body.uf .gwu-cizgi{border:0;border-top:1px solid #ACB8AA;margin:0}
body.uf .sp-cerceve{margin-top:0!important}
body.uf .gwu-teslim{display:flex;gap:12px;align-items:flex-start;margin:18px 0 6px;font-size:15px;line-height:1.5}
body.uf .gwu-teslim svg{flex:0 0 auto;margin-top:1px}
body.uf .gwu-acik{margin-top:22px;border-top:1px solid #ACB8AA}
body.uf .gwu-acik details{border-bottom:1px solid #ACB8AA}
body.uf .gwu-acik summary{list-style:none;display:flex;align-items:center;gap:12px;padding:16px 0;cursor:pointer;font-family:Petrona,Georgia,serif;font-weight:700;font-size:17px}
body.uf .gwu-acik summary::-webkit-details-marker{display:none}
body.uf .gwu-arti{margin-left:auto;position:relative;width:14px;height:14px}
body.uf .gwu-arti::before,body.uf .gwu-arti::after{content:"";position:absolute;left:0;right:0;top:6.25px;height:1.5px;background:currentColor;transition:transform .3s}
body.uf .gwu-arti::after{transform:rotate(90deg)}
body.uf .gwu-acik details[open] .gwu-arti::after{transform:rotate(0)}
body.uf .gwu-acik .icerik{padding:0 0 18px}
body.uf .gwu-acik table.spec{margin:0 0 12px;width:100%}
body.uf .gwu-acik table.spec caption{text-align:left;font-weight:600;padding:4px 0 6px}
body.uf .gwu-acik .checks{margin:0;padding:0}
body.uf .gwu-bilgi h3{font-size:16px;font-family:Archivo,sans-serif;font-weight:600;margin:14px 0 4px}body.uf .gwu-bilgi h3:first-child{margin-top:0}body.uf .gwu-bilgi p{margin:0;font-size:15px;line-height:1.6}body.uf .gwu-bilgi a{color:#3E5843;text-decoration:underline;text-underline-offset:3px}
@media (max-width:999.98px){body.uf .crumbs{display:none}
 body.uf section.pdp .gwu-sol{display:contents}
 body.uf section.pdp[data-siparisli] .gwu-sol>div:first-child{order:-2;margin-bottom:18px}
 body.uf section.pdp[data-siparisli] .gwu-sonra{order:3}body.uf section.pdp[data-siparisli] .gwu-wa{order:2;margin:0}body.uf section.pdp[data-siparisli] .ic-bag{order:4;margin:0!important}
 body.uf section.pdp[data-siparisli] .gwu-cizgi{order:0}}
@media (max-width:767.98px){body.uf section.pdp[data-siparisli]{padding-top:0;gap:20px}
 body.uf section.pdp[data-siparisli] .gwu-sol>div:first-child{margin-left:-20px;margin-right:-20px}
 body.uf section.pdp .thumbs{padding:0 20px}
 body.uf section.pdp[data-siparisli] .gwu-sol>div:first-child{margin-bottom:8px}}
body.uf section.pdp .hs-btn{margin-top:10px}
@media (min-width:1000px){body.uf .gwu-sol>.gwu-sonra{margin-top:28px}}
body.uf .gwu-kardes{margin:18px 0 4px}body.uf .gwu-kardes p{margin:0 0 8px;font-size:15px}body.uf .gwu-kardes div{display:flex;flex-wrap:wrap;gap:8px}
body.uf .gwu-kardes a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border:1px solid #ACB8AA;border-radius:3px;color:#3E5843;text-decoration:none;font-size:15px}
body.uf .gwu-kardes a:hover{border-color:#3E5843}body.uf .gwu-kardes a[aria-current]{border-color:#3E5843;box-shadow:inset 0 0 0 1px #3E5843;font-weight:600}
body.uf .gwu-kardes a:focus-visible{outline:2px solid #3E5843;outline-offset:2px}
body.uf .gwu-wa{margin:14px 0 0;text-align:center;font-size:14px}body.uf .gwu-wa a{color:#3E5843;text-decoration:underline;text-underline-offset:3px}
body.uf .conf>.gwu-sonra{margin-top:26px}
body.uf .gwu-sss .icerik>details{border-bottom:1px solid #DDE1D8;padding:0}body.uf .gwu-sss .icerik>details:last-child{border-bottom:0}
body.uf .gwu-sss .icerik>details>summary{font-family:Archivo,sans-serif;font-weight:500;font-size:15px;padding:11px 0;justify-content:space-between}
body.uf .gwu-sss .icerik>details>summary .plus{margin-left:auto}body.uf .gwu-sss .icerik>details>p{margin:0;padding:0 0 12px;font-size:15px;line-height:1.6}
body.uf section.pdp .gwu-acik details{padding:0}
body.uf section#teklif.gwu-kapali .sec{padding-top:44px;padding-bottom:44px;gap:20px}body.uf section#teklif.gwu-kapali h2{font-size:28px!important}body.uf section#teklif.gwu-kapali .lead,body.uf section#teklif.gwu-kapali form{display:none!important}
body.uf .gwu-teklif-ac{justify-self:start;align-self:end;border:1px solid #FEFBF4;background:none;color:#FEFBF4;border-radius:3px;min-height:48px;padding:0 22px;font:600 14px Archivo,Arial,sans-serif;cursor:pointer}body.uf section#teklif:not(.gwu-kapali) .gwu-teklif-ac{display:none}
body.uf .gwu-kural{margin:8px 0 0;font-size:15px;line-height:1.5}
@media (max-width:767.98px){body.uf section.pdp .thumbs{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;overscroll-behavior-x:contain}
 body.uf section.pdp .thumbs::-webkit-scrollbar{display:none}}
body.uf .quickbar.canli{grid-template-columns:minmax(0,1fr) auto;align-items:center}
body.uf .quickbar.canli .ic{display:none}
body.uf .quickbar .qb-f{display:none}
body.uf .quickbar.canli .qb-f{display:block;line-height:1.25;font-size:13px;color:#3E5843;min-width:0}
body.uf .quickbar.canli .qb-f b{display:block;font-size:19px;font-weight:700}
body.uf .quickbar.canli .main{padding:0 20px;white-space:nowrap}
@media (prefers-reduced-motion:reduce){body.uf .gwu-arti::before,body.uf .gwu-arti::after{transition:none}}
</style>"""

JS = r"""<script id="gwu-js">(function(){
var sec=document.querySelector('section.pdp');if(!sec)return;
var ana=sec.querySelector('.gal-main'),crop=sec.querySelector('.crop')||(ana&&ana.parentElement),tb=[].slice.call(sec.querySelectorAll('.thumbs button'));
if(crop&&ana&&tb.length>1){crop.classList.add('gwu-gal');
 function git(d){var i=tb.findIndex(function(b){return b.getAttribute('aria-pressed')==='true'});if(i<0)i=0;tb[(i+d+tb.length)%tb.length].click()}
 ['sol','sag'].forEach(function(y){var b=document.createElement('button');b.type='button';b.className='gwu-ok '+y;b.setAttribute('aria-label',y==='sol'?'Önceki fotoğraf':'Sonraki fotoğraf');
  b.innerHTML='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="'+(y==='sol'?'M14.5 6l-6 6 6 6':'M9.5 6l6 6-6 6')+'"/></svg>';
  b.addEventListener('click',function(e){e.preventDefault();git(y==='sol'?-1:1)});crop.appendChild(b)});
 var x0=null;crop.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});
 crop.addEventListener('touchend',function(e){if(x0===null)return;var d=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(d)>40)git(d<0?1:-1)});
}
// Sütunlar birlikte kayar. Boyları yakınsa hiç beklemez; form çok uzunsa (baskı ürünleri) sol sütun sonuna gelince bekler ki yanı boş kalmasın
if(window.ResizeObserver){var sut=[].slice.call(sec.children).filter(function(e){return e.tagName==='DIV'}),olc=function(){var by=sut.map(function(e){return e.offsetHeight}),uz=Math.max.apply(0,by);sut.forEach(function(e,i){e.style.setProperty('--ust',(uz-by[i]<1100?-9999:Math.min(20,innerHeight-by[i]-20))+'px')})},ro=new ResizeObserver(olc);sut.forEach(function(e){ro.observe(e)});addEventListener('resize',olc);olc()}
// Sipariş formu (iframe) ile konuşma: telefonda sabit şeritte canlı fiyat, eksik alana kaydırma
var fr=sec.querySelector('iframe[data-sp]'),qb=document.querySelector('.quickbar'),qm=qb&&qb.querySelector('.main'),cl=null;
if(fr){
 var ust=function(){var h=document.querySelector('header.site'),r=h&&getComputedStyle(h).position;return h&&/sticky|fixed/.test(r)?h.offsetHeight:0};
 var git2=function(y,ort){var t=fr.getBoundingClientRect().top+scrollY+y-ust()-(ort?innerHeight*.28:16);scrollTo({top:Math.max(0,t),behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})};
 if(typeof gtag==='function')try{var hk=/siparis\/([a-z0-9-]+)\//.exec(fr.getAttribute('src')||''),h1=sec.querySelector('h1');gtag('event','view_item',{currency:'TRY',items:[{item_id:hk?hk[1]:location.pathname,item_name:sec.getAttribute('data-urun-ad')||(h1?h1.textContent.trim():''),quantity:1}]})}catch(x){}
 var qf=null;if(qb&&qm){qf=document.createElement('div');qf.className='qb-f';qf.setAttribute('aria-live','polite');qb.insertBefore(qf,qm)}
 var ozetGor=function(){if(!cl)return false;var y=fr.getBoundingClientRect().top+(cl.dugme||cl.ozet);return y<innerHeight-60&&y>-200};
 var serit=function(){if(!qf)return;var v=cl&&cl.urun&&cl.satilir;qb.classList.toggle('canli',!!v);if(!v){if(cl)qm.textContent=cl.tur==='hazir'?'Sipariş ver':'Fiyatı hesapla';return}
  var h='<b>'+cl.urun+'</b>'+(cl.tek||'KDV dahil');if(qf.getAttribute('data-h')!==h){qf.setAttribute('data-h',h);qf.innerHTML=h}
  var y=ozetGor()?'Sepete ekle':(cl.tur==='hazir'&&fr.getBoundingClientRect().top>innerHeight*.6?'Sipariş ver':'Özeti gör');if(qm.textContent!==y)qm.textContent=y};
 addEventListener('message',function(e){if(e.origin!==location.origin||e.source!==fr.contentWindow||!e.data)return;
  if(e.data.ipl==='sepet'&&typeof gtag==='function'&&e.data.tutar)try{var ad=+e.data.adet||1,tt=Math.round(e.data.tutar/1.2*100)/100;gtag('event','add_to_cart',{currency:'TRY',value:tt,items:[{item_id:e.data.kod,item_name:e.data.ad,quantity:ad,price:Math.round(tt/ad*100)/100}]})}catch(x){}
  if(e.data.ipl==='canli'){cl=e.data;serit()}else if(e.data.ipl==='git')git2(+e.data.y||0,true)});
 addEventListener('scroll',serit,{passive:true});addEventListener('resize',serit);
 var sor=function(){try{fr.contentWindow.postMessage({ipl:'canliSor'},location.origin)}catch(x){}};fr.addEventListener('load',function(){setTimeout(sor,300)});setTimeout(sor,1500);
 if(qm)qm.addEventListener('click',function(e){if(!cl||!cl.urun||!cl.satilir)return;var y=qm.textContent;if(y==='Sipariş ver')return;e.preventDefault();e.stopPropagation();
  if(y==='Sepete ekle')fr.contentWindow.postMessage({ipl:'sepeteEkle'},location.origin);else git2(cl.ozet,false)},true)}
// Alttaki teklif formu ürün sayfasında kapalı gelir: sayfa kısa kalsın; "Teklif al" düğmesi ya da buradaki düğme açar
var tk=document.getElementById('teklif'),tf=tk&&tk.querySelector('form');if(fr&&tf){var tac=function(){tk.classList.remove('gwu-kapali')},tb2=document.createElement('button');tb2.type='button';tb2.className='gwu-teklif-ac';tb2.textContent='Teklif formunu aç';tb2.addEventListener('click',tac);tf.parentNode.insertBefore(tb2,tf);
 if(location.hash!=='#teklif')tk.classList.add('gwu-kapali');addEventListener('hashchange',function(){if(location.hash==='#teklif')tac()});document.addEventListener('click',function(e){var l=e.target.closest&&e.target.closest('a[href$="#teklif"]');if(l)tac()},true)}
var t=document.querySelector('.gwu-teslim [data-tarih]');if(t){
 var tatil=['01-01','04-23','05-01','05-19','07-15','08-30','10-29'];
 function isg(d){var g=d.getDay(),k=('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);return g!==0&&g!==6&&tatil.indexOf(k)<0}
 function ekle(n){var d=new Date();d.setHours(12,0,0,0);var s=0;while(s<n){d.setDate(d.getDate()+1);if(isg(d))s++}return d}
 var a=ekle(1),b=ekle(2),f=function(d,ay){return d.toLocaleDateString('tr-TR',ay?{day:'numeric',month:'long'}:{day:'numeric'})};
 t.textContent=(a.getMonth()===b.getMonth()?f(a)+'–'+f(b,1):f(a,1)+' – '+f(b,1));
 t.closest('.gwu-teslim').hidden=false}
})();</script>"""


def _kes(s, bas, son, bas_idx=0):
    a = s.find(bas, bas_idx)
    if a < 0:
        return s, ''
    b = s.find(son, a)
    if b < 0:
        return s, ''
    b += len(son)
    return s[:a] + s[b:], s[a:b]


def _donustur(s, F=None):
    # Ürünün hemen altındaki sık sorulanlar bölümü açılır satıra taşınır
    sss, s0 = [], s
    for m in reversed(list(re.finditer(r'<section class="wrap"[^>]*>\s*<h2[^>]*>([^<]*(?:Sık sorulanlar|hakkında)[^<]*)</h2>\s*((?:<details>(?:(?!</?section|<h2).)*?</details>\s*)+)</section>\s*', s, re.S))):
        if '<section class="wrap pdp' in s[:m.start()] and 'sp-cerceve' in s[:m.start()]:
            sss.insert(0, (m.group(1).strip(), m.group(2)))
            s = s[:m.start()] + s[m.end():]
    # Sekmeli bilgi bölümü (sticker) de aynı açılır satırlara girer
    a = s.find('<div class="tabs" role="tablist"')
    if a > 0 and 'sp-cerceve' in s[:a]:
        a = s.rfind('<section', 0, a)
        b = s.find('</section>', a) + len('</section>')
        bol = s[a:b]
        adlar = re.findall(r'<button role="tab"[^>]*>(.*?)</button>', bol, re.S)
        ic = re.split(r'<div class="tabpanel"[^>]*>', bol)[1:]
        if adlar and len(adlar) == len(ic):
            sss += [(ad.strip(), x[:x.rfind('</div>')]) for ad, x in zip(adlar, ic)]
            s = s[:a] + s[b:]
    s, oldu = _donustur2(s, F, sss)
    return (s, oldu) if oldu or not sss else (s0, False)


def _donustur2(s, F, sss):
    a = s.find('<section class="wrap pdp')
    b = s.find('</section>', a)
    if a < 0 or b < 0:
        return s, False
    pdp = s[a:b]
    if 'gwu-acik' in pdp or 'sp-cerceve' not in pdp:
        return s, False
    # Sol sütundaki "Nasıl çalışıyoruz" kutusu
    pdp, kutu = _kes(pdp, '<div class="sum uretim"', '</ul>\n</div>')
    ul = ''
    m = re.search(r'<ul class="checks">.*?</ul>', kutu, re.S)
    if m:
        ul = m.group(0)
    kutu_bas = re.search(r'<b[^>]*>(.*?)</b>', kutu)
    kutu_bas = kutu_bas.group(1) if kutu_bas else 'Nasıl çalışıyoruz'
    # Sağ sütun: açıklama, kalite satırı, tablolar
    c = pdp.find('<div class="conf">')
    on, conf = pdp[:c], pdp[c:]
    conf, aciklama = _kes(conf, '<p class="lead"', '</p>')
    conf, kalite = _kes(conf, '<p class="hs-kalite">', '</p>')
    tablolar = ''
    while True:
        conf, t = _kes(conf, '<table class="spec', '</table>')
        if not t:
            break
        tablolar += t
    teslim = ''
    if re.search(r'1[–-]2 iş gün', tablolar):
        lam = ' (laminasyonsuz işlerde)' if 'Laminasyonlu' in tablolar else ''
        ne = 'atölyemizde tahmini hazır olma' if re.search(r'gönderilmez|teslim ya da nakliye', tablolar) else 'tahmini kargoya veriliş'
        teslim = ('<p class="gwu-teslim" hidden>%s<span>Dosyanız ve ödemeniz bugün onaylanırsa %s: '
                  '<b data-tarih></b>%s</span></p>' % (KAMYON, ne, lam))
    acik = '<div class="gwu-acik">'
    if tablolar:
        acik += '<details><summary>%s Özellikler%s</summary><div class="icerik">%s</div></details>' % (CETVEL, ARTI, tablolar)
    if ul:
        acik += '<details><summary>%s %s%s</summary><div class="icerik">%s</div></details>' % (ATOLYE, kutu_bas, ARTI, ul)
    km = re.search(r'<iframe data-sp src="/siparis/([a-z0-9-]+)/\?gomulu=1', conf)
    bilgi = ((F or {}).get(km.group(1)) or {}).get('bilgi') if km else None
    if bilgi:
        U = (F or {}).get(km.group(1)) or {}
        def tok(m):  # bilgi metnindeki {{metre_fiyat}}, {{tabaka.fiyat}} gibi kısaltmalar ürünün fiyatıyla yazılır
            v = U
            for p in m.group(1).split('.'):
                v = v.get(p) if isinstance(v, dict) else None
            return ('{:,}'.format(v).replace(',', '.') if isinstance(v, int) else str(v).replace('.', ',')) if isinstance(v, (int, float)) else m.group(0)
        ic = ''.join('<h3>%s</h3><p>%s</p>' % (_E(b['b']), re.sub(r'\{\{([a-z_.]+)\}\}', tok, b['m'])) for b in bilgi)
        acik += '<details><summary>%s Baskı kalitesi ve dosya%s</summary><div class="icerik gwu-bilgi">%s</div></details>' % (KALITE, ARTI, kalite + ic)
        kalite = ''  # malzeme ve makine satırı da bu açılır satırın içinde
    for sad, sic in sss:  # sık sorulanlar da G&W'deki gibi açılır tek satır
        acik += '<details class="gwu-sss"><summary>%s %s%s</summary><div class="icerik">%s</div></details>' % (SORU, sad, ARTI, sic)
    acik += '</div>'
    ek = '<div class="gwu-sonra">' + aciklama + kalite + acik + '</div>'
    kural = _kural(km.group(1), (F or {}).get(km.group(1)), GENEL) if km else ''
    if kural:
        conf = re.sub(r' ?Asgari sipariş tutarı [\d.,]+ ₺(?: \+ KDV)?(?: ?· ?| <span class="ayrk"><span class="ayr" aria-hidden="true"></span></span>)?(?=[^"]*</small>)', '', conf, 1)
        conf = re.sub(r'(<p class="hs-fiyat">.*?</p>)', lambda x: x.group(1) + '<p class="gwu-kural">%s</p>' % kural, conf, 1, re.S)
    conf, wa = _kes(conf, '<div class="hs-btn">', '</div>')
    wa = re.sub(r'<a class="ana".*?</a>', '', wa, flags=re.S).replace(">WhatsApp'tan sor</a>", ">Sorunuz mu var? WhatsApp'tan yazın</a>")
    conf = re.sub(r"(<small[^>]*>)(.*?)(</small></p>)", lambda x: x.group(1) + _kisalt(x.group(2)) + x.group(3), conf, 1, re.S)
    # Fiyat bloğundan sonra çizgi, sipariş çerçevesinden sonra kalan bilgiler
    conf = conf.replace('<div class="sp-cerceve"', teslim + '<hr class="gwu-cizgi"><div class="sp-cerceve"', 1)  # tahmini tarih fiyatın hemen altında
    if bilgi:
        conf = re.sub(r'(<iframe data-sp src="[^"?]+\?gomulu=1)(")', r'\1&amp;gw=1\2', conf, 1)
    k = conf.find('<div class="sp-cerceve"')
    k2 = conf.find('</div>', conf.find('</noscript>', k)) + len('</div>') if '</noscript>' in conf[k:] else conf.find('</iframe>', k)
    # Açıklama ve özellikler fotoğrafın altında durur: iki sütunun boyu yaklaşır, sayfa kayarken ikisi birlikte iner (Karan Bey, 28 Ara 2026)
    # Hazır üründe form kısa: açıklama G&W'deki gibi sağda, düğmenin altında. Baskı ürününde form uzun: fotoğrafın altında.
    U2 = ((F or {}).get(km.group(1)) or {}) if km else {}
    conf = conf[:k2] + '<p class="gwu-wa">' + re.sub(r'</?div[^>]*>', '', wa) + '</p>' + (ek if U2.get('tur') == 'hazir' else '') + conf[k2:]
    f = on.find('<div', on.find('>') + 1)
    on = on[:f] + '<div class="gwu-sol">' + on[f:].rstrip() + ('' if U2.get('tur') == 'hazir' else ek) + '</div>\n'
    return s[:a] + on + conf + s[b:], True


# Aynı ürünün boyu/şekli: G&W'de ayrı kart, ürün sayfasında birbirine bağlı seçim düğmeleri ("Shape: Tall / Short"). Bizde de aynı.
KARDES = [
    ('Şekil', [('yuvarlak-yonlendirme-levhasi', 'Yuvarlak'), ('yarim-yuvarlak-yonlendirme-levhasi', 'Yarım yuvarlak'), ('dikdortgen-yonlendirme-levhasi', 'Dikdörtgen'), ('kare-yonlendirme-levhasi-kucuk', 'Kare'), ('dikey-yonlendirme-levhasi', 'Dikey')]),
    ('Boy', [('uzun-afis-standi', 'Uzun'), ('afis-standi', 'Kısa')]),
    ('Çerçeve', [('buyuk-cam-vitrin', 'Alüminyum'), ('ahsap-teshir-vitrini', 'Ahşap')]),
    # Karan Bey, 28 Ara 2026: bu çiftler de ayrı kart kalsın, sayfanın içinden birbirine bağlansın
    ('Boy', [('a-tipi-kaldirim-tabelasi', 'Standart'), ('buyuk-a-tipi-kaldirim-tabelasi', 'Büyük')]),
    ('Boy', [('masaustu-bilgi-tenti', 'Küçük ve orta, 6’lı'), ('buyuk-masaustu-bilgi-tenti', 'Büyük, 2’li')]),
    ('Genişlik', [('kucuk-kagit-rulo-askisi', '21,8 cm'), ('kagit-rulo-askisi', '45, 60 ve 90 cm')]),
    ('Oturma yüksekliği', [('alcak-tabure', '45 cm'), ('bar-taburesi', '65 cm')]),
]


def _kardes(s, slug, dist):
    for ad, L in KARDES:
        if slug not in [x[0] for x in L]:
            continue
        L = [x for x in L if os.path.exists(os.path.join(dist, x[0], 'index.html'))]  # panelden kapatılan ürüne bağlantı verilmez
        if len(L) < 2:
            return s
        h = '<nav class="gwu-kardes" aria-label="%s seçin"><p><b>%s:</b> %s</p><div>%s</div></nav>' % (ad, ad, dict(L)[slug], ''.join(
            '<a href="/%s/"%s>%s</a>' % (k, ' aria-current="page"' if k == slug else '', a) for k, a in L))
        return s.replace('<hr class="gwu-cizgi"><div class="sp-cerceve"', '<hr class="gwu-cizgi">' + h + '<div class="sp-cerceve"', 1)
    return s


def _kisalt(h):
    """Fiyatın altındaki satır: 'KDV dahil · 3 iş günü içinde kargoda · Türkiye içi kargo ücretsiz'. Formda ya da kural satırında geçen söz tekrarlanmaz."""
    t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h)).strip()
    t = re.sub(r'^Fiyatlarımıza KDV dahildir ?', '', t)
    t = re.sub(r"(?: · )?Dosyanız yoksa tasarım desteği WhatsApp'ta", '', t).strip(' ·')
    t = {'Montaj ve kargo hariç': 'Montaj hariç'}.get(t, t)
    return t  # 'KDV dahil' notunu kdv_dahil.py başa ekler


def _kural(kod, u, G):
    """Fiyatın yanındaki tek cümle: en az sipariş (sepet toplamına) ve kargo kuralı. Karan Bey, 28 Ara 2026."""
    if not u or u.get('kargo_hep_ucretsiz') or u.get('asgari_yok'):
        return ''
    tl = lambda x: '{:,}'.format(int(round(x))).replace(',', '.') + ' ₺'
    asg = 'En az sipariş %s (sepet toplamı).' % tl(G['asgari_baski'] * (1 + G['kdv_orani']))
    kar = 'Kargo %s, %s ve üzeri ücretsiz.' % (tl(G['kargo_ucreti']), tl(G['kargo_ucretsiz_esik']))
    if u['tur'] == 'hazir':
        f = min([o['birim'] for o in u.get('olculer') or []] or [u.get('birim') or 0]) * (1 + G['kdv_orani'])
        L = ([asg] if f < G['asgari_baski'] * (1 + G['kdv_orani']) else []) + ([kar] if f < G['kargo_ucretsiz_esik'] and not u.get('kargo_yok') else [])
    else:
        L = [asg] + ([] if u.get('kargo_yok') else [kar])
        if kod == 'foreks-baski':  # müşteri ne alacağını sipariş vermeden önce görür
            L.insert(0, 'Baskı fotoblok levhaya yapılır; sert PVC levha istiyorsanız sipariş vermeden önce WhatsApp\'tan yazın.')
    return ' '.join(L)


def uygula(dist, F=None, adlar=None):
    n = 0
    for p in glob.glob(os.path.join(dist, '**', 'index.html'), recursive=True):
        rel = os.path.relpath(p, dist).split(os.sep)
        if rel[0] in DILLER:
            continue
        s = open(p, encoding='utf-8').read()
        if '<body class="uf"' not in s or 'class="wrap pdp' not in s or 'id="gwu-css"' in s:
            continue
        s, _ = _donustur(s, F)
        s = _kardes(s, rel[0], dist) if len(rel) == 2 else s
        s = re.sub(r'href="/#hizmetler"( data-ipl="[^"]*")?>Baskı hizmetleri</a>', lambda m: 'href="/baski/"' + (m.group(1) or '') + '>Baskı hizmetleri</a>', s)
        adres = '/' + '/'.join(rel[:-1]) + '/'
        if adlar and adres in adlar:
            s = s.replace('<section class="wrap pdp', '<section data-urun-ad="%s" class="wrap pdp' % _E(adlar[adres]), 1)
        s = s.replace('</head>', CSS + '\n</head>', 1).replace('</body>', JS + '\n</body>', 1)
        open(p, 'w', encoding='utf-8').write(s)
        n += 1
    return n
