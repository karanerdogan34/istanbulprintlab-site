"""Site içi arama (George & Willy düzeni, Duet dökümü 4.5; Aralık 2026).

Derlemede /arama-dizini.json üretilir: baskı ürünleri (fiyatlı), hazır ürünler, uygulama sayfaları ve rehberler.
Başlıktaki büyüteç üstten açılan arama katmanını açar; yazarken ürün önerileri (satırda 5 kart) çıkar.
Enter ya da "Tümünü gör" /arama/?q=… sonuç sayfasına gider. Sunucu gerekmez; dizin tarayıcıda taranır.
"""
import json
import os
import re
from html import escape as E, unescape

ESANLAM = {
    '/sticker-baski/': 'çıkartma etiket yapıştırma logo sticker',
    '/folyo-baski/': 'vinil cam giydirme vitrin kaplama yapışkanlı',
    '/branda-baski/': 'vinil banner pankart dış mekan',
    '/mesh-baski/': 'delikli branda file banner',
    '/one-way-vision-baski/': 'delikli folyo tek yönlü cam',
    '/afis-baski/': 'poster ilan duyuru',
    '/poster-baski/': 'tablo duvar posteri çerçeve',
    '/foreks-baski/': 'pvc levha dekota tabela',
    '/fotoblok-baski/': 'dekupe ayaklı figür karton maket',
    '/roll-up-baski/': 'rollup roll up banner stand',
    '/kartvizit-baski/': 'kartvizit kart',
    '/davetiye-baski/': 'düğün nişan davetiye',
    '/soguk-dtf-baski/': 'uv dtf transfer etiket bardak',
    '/sicak-dtf-baski/': 'tişört tisort kumaş tekstil baskı transfer',
    '/duvar-kagidi-baski/': 'tapet duvar kaplama',
    '/folyo-yazi-kesim/': 'cam yazısı harf kesim vinil yazı',
}

DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')


def _sayfa_bilgi(dist, adres):
    p = os.path.join(dist, adres.strip('/'), 'index.html')
    if not os.path.exists(p):
        return None
    s = open(p, encoding='utf-8').read()
    h1 = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S)
    ac = re.search(r'<meta name="description" content="([^"]*)"', s)
    og = re.search(r'<meta property="og:image" content="([^"]*)"', s)
    img = re.search(r'<img[^>]+class="[^"]*gal-main[^"]*"[^>]+src="([^"]+)"', s) or re.search(r'<main[^>]*>.*?<img[^>]+src="(/img/[^"]+)"', s, re.S)
    gorsel = img.group(1) if img else (og.group(1).replace('https://www.istanbulprintlab.com', '') if og else '')
    temiz = lambda x: re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', '', x))).strip()
    return {'ad': temiz(h1.group(1)) if h1 else '', 'aciklama': unescape(ac.group(1)) if ac else '', 'gorsel': gorsel}


def dizin_yaz(dist, urunler, menu):
    """urunler: [{ad, adres, gorsel, fiyat}] (baskı koleksiyonundan). menu: content/menu.json."""
    kayit, goruldu = [], set()
    for u in urunler:
        b = _sayfa_bilgi(dist, u['adres']) or {}
        kayit.append({'t': 'urun', 'ad': u['ad'], 'adres': u['adres'], 'gorsel': u['gorsel'], 'fiyat': u['fiyat'], 'aciklama': b.get('aciklama', ''), 'k': ESANLAM.get(u['adres'], '')})
        goruldu.add(u['adres'])
    for bolum, tur in (('Hazır Ürünler', 'urun'), ('Uygulama ve Projeler', 'uygulama')):
        for l in (menu.get('paneller', {}).get(bolum, {}) or {}).get('liste', []):
            a = l.get('adres', '')
            if not a.startswith('/') or a in goruldu:
                continue
            b = _sayfa_bilgi(dist, a)
            if not b:
                continue
            kayit.append({'t': tur, 'ad': l.get('ad') or b['ad'], 'adres': a, 'gorsel': b['gorsel'], 'fiyat': '', 'aciklama': b['aciklama']})
            goruldu.add(a)
    rk = os.path.join(dist, 'rehber')
    if os.path.isdir(rk):
        for ad in sorted(os.listdir(rk)):
            a = '/rehber/%s/' % ad
            if os.path.isfile(os.path.join(rk, ad, 'index.html')) and a not in goruldu:
                b = _sayfa_bilgi(dist, a)
                if b and b['ad']:
                    kayit.append({'t': 'rehber', 'ad': b['ad'], 'adres': a, 'gorsel': '', 'fiyat': '', 'aciklama': b['aciklama']})
    with open(os.path.join(dist, 'arama-dizini.json'), 'w', encoding='utf-8') as f:
        json.dump(kayit, f, ensure_ascii=False, separators=(',', ':'))
    return len(kayit)


SONUC_STIL = """<style id="arama-css">
.ar-sayfa{padding-top:28px;padding-bottom:80px}
.ar-sayfa h1{text-align:center;margin:0 0 22px}
.ar-form{display:flex;max-width:640px;margin:0 auto 28px;gap:0}
.ar-form input{flex:1;min-width:0;font:inherit;font-size:16px;padding:14px 16px;border:1px solid #ACB8AA;border-right:0;border-radius:3px 0 0 3px;background:#fff;color:var(--ink)}
.ar-form button{border-radius:0 3px 3px 0}
.ar-say{text-align:center;color:var(--mute,#5A6E5D);margin:0 0 24px}
.ar-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:28px 20px}
@media (max-width:999.98px){.ar-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:767.98px){.ar-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 12px}}
.ar-kart{display:block;color:var(--ink);text-decoration:none;min-width:0}
.ar-kart .ph{display:block;aspect-ratio:1/1;background:#FAF2E6;overflow:hidden}
.ar-kart img{width:100%;height:100%;object-fit:cover;display:block}
.ar-kart .ad{display:block;margin-top:12px;font-weight:500}
.ar-kart .ac{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;color:var(--mute,#5A6E5D);margin-top:4px}
.ar-kart .fy{display:block;margin-top:4px;font-weight:700;font-size:15px}
.ar-rehber{margin-top:56px;max-width:820px}
.ar-rehber h2{font-size:24px;margin:0 0 12px}
.ar-rehber a{display:block;padding:12px 0;border-bottom:1px solid #ACB8AA;color:var(--ink);text-decoration:none}
.ar-rehber a:hover b{text-decoration:underline;text-underline-offset:3px}
.ar-rehber small{display:block;color:var(--mute,#5A6E5D);margin-top:2px}
.ar-bos{text-align:center;padding:30px 0}
.ar-arac{display:flex;justify-content:flex-end;margin:0 0 20px;padding:10px 0;border-top:1px solid #ACB8AA;border-bottom:1px solid #ACB8AA}
.ar-arac select{font:inherit;font-size:16px;background:transparent;border:0;color:var(--ink)}
.ar-h{font-size:22px;margin:0 0 16px}
.ar-uyg h2{font-size:22px;margin:48px 0 16px}
</style>"""

SONUC_JS = r"""<script id="arama-js">document.addEventListener('DOMContentLoaded',function(){
var q=(new URLSearchParams(location.search).get('q')||'').trim(),inp=document.getElementById('arQ');inp.value=q;
var say=document.getElementById('arSay'),grid=document.getElementById('arGrid'),reh=document.getElementById('arRehber');
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
if(!q){say.textContent='Aramak istediğiniz ürünü yazın.';return}
document.title='"'+q+'" araması | IstanbulPrintLab';
window.IPLAra(q).then(function(r){
 var u=r.filter(function(x){return x.t==='urun'}),y=r.filter(function(x){return x.t==='uygulama'}),g=r.filter(function(x){return x.t==='rehber'});
 var parca=[u.length+' ürün'];if(y.length)parca.push(y.length+' uygulama');if(g.length)parca.push(g.length+' rehber');
 say.textContent='"'+q+'" için '+parca.join(', ')+' bulundu.';
 function kart(x){return '<a class="ar-kart" href="'+esc(x.adres)+'"><span class="ph">'+(x.gorsel?'<img src="'+esc(x.gorsel)+'" alt="" loading="lazy" width="600" height="600">':'')+'</span><span class="ad">'+esc(x.ad)+'</span><span class="ac">'+esc(x.aciklama)+'</span>'+(x.fiyat?'<span class="fy">'+esc(x.fiyat)+'</span>':'')+'</a>'}
 var sec=document.getElementById('arSirala');
 function ciz(){var v=sec.value,l=u.slice();if(v==='az')l.sort(function(a,b){return a.ad.localeCompare(b.ad,'tr')});if(v==='za')l.sort(function(a,b){return b.ad.localeCompare(a.ad,'tr')});grid.innerHTML=l.map(kart).join('')}
 sec.addEventListener('change',ciz);ciz();
 document.getElementById('arArac').hidden=!u.length;document.querySelector('.ar-h').hidden=!u.length;
 if(!u.length&&!y.length&&!g.length)grid.outerHTML='<div class="ar-bos"><p>Sonuç bulunamadı. Başka bir kelimeyle deneyin ya da <a href="https://wa.me/905325237364">WhatsApp\'tan yazın</a>.</p><a class="btn" href="/baski/">Tüm baskı ürünleri</a></div>';
 if(y.length)document.getElementById('arUyg').innerHTML='<h2>Uygulamalar</h2><div class="ar-grid">'+y.map(kart).join('')+'</div>';
 if(g.length)reh.innerHTML='<h2>Rehberler</h2>'+g.map(function(x){return '<a href="'+esc(x.adres)+'"><b>'+esc(x.ad)+'</b><small>'+esc(x.aciklama)+'</small></a>'}).join('');
},function(){say.textContent='Arama şu an yapılamadı. Sayfayı yenileyin.'});
});</script>"""


def sonuc_html():
    return ('%s<section class="wrap ar-sayfa"><h1>Arama</h1><form class="ar-form" action="/arama/" role="search">'
            '<input id="arQ" name="q" type="search" placeholder="Ürün ara, ör. sticker, branda, cam" aria-label="Ara" autocomplete="off">'
            '<button class="btn" type="submit">Ara</button></form><p class="ar-say" id="arSay" aria-live="polite"></p>'
            '<div class="kol-arac ar-arac" id="arArac" hidden><span></span><span class="kol-say"></span><label class="kol-sirala"><span>Sırala</span> <select id="arSirala"><option value="ilgi">En alakalı</option><option value="az">Ada göre, A–Z</option><option value="za">Ada göre, Z–A</option></select></label></div>'
            '<h2 class="ar-h">Ürünler</h2><div class="ar-grid" id="arGrid"></div><div class="ar-uyg" id="arUyg"></div><div class="ar-rehber" id="arRehber"></div></section>%s') % (SONUC_STIL, SONUC_JS)
