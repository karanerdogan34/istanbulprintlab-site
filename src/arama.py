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
    '/sticker-baski/': 'stiker çıkarma çıkartma etiket yapıştırma logo sticker',
    '/folyo-baski/': 'cam giydirme vitrin kaplama yapışkanlı',
    '/branda-baski/': 'vinil banner pankart dış mekan',
    '/mesh-branda/': 'mesh delikli branda file banner',
    '/one-way-vision/': 'onewayvision delikli folyo tek yönlü cam',
    '/afis-baski/': 'poster ilan duyuru',
    '/poster-baski/': 'tablo duvar posteri çerçeve',
    '/foreks-baski/': 'forex pvc levha dekota tabela',
    '/fotoblok-baski/': 'dekupe ayaklı figür karton maket',
    '/roll-up-baski/': 'rolap rollup roll up banner stand',
    '/kartvizit-baski/': 'kartvizit kart',
    '/davetiye-baski/': 'düğün nişan davetiye',
    '/soguk-dtf-baski/': 'uv dtf transfer etiket bardak',
    '/sicak-dtf-baski/': 'tişört tisort kumaş tekstil baskı transfer',
    '/duvar-kagidi-baski/': 'tapet duvar kaplama',
    '/kup-isikli-bayrak-tabela/': 'lightbox ışıklı kutu led tabela', '/kavisli-isikli-bayrak-tabela/': 'lightbox ışıklı kutu led tabela',
    '/dikdortgen-isikli-bayrak-tabela/': 'lightbox ışıklı kutu led tabela', '/yuvarlak-isikli-bayrak-tabela-orta/': 'lightbox ışıklı kutu led tabela',
    '/folyo-yazi-kesim/': 'cam yazısı harf kesim folyo yazı',
}

DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')


# Menü panellerinde ve baskı koleksiyonunda yer almadığı için aramaya hiç girmeyen sayfalar
# ("şeffaf sticker", "rulo etiket" aramaları boş dönüyordu).
EK_SAYFALAR = [
    ('/seffaf-sticker-baski/', 'urun', 'şeffaf sticker transparan çıkartma cam etiketi'),
    ('/logo-sticker-baski/', 'urun', 'logo sticker marka çıkartma kontur kesim'),
    ('/rulo-etiket-baski/', 'urun', 'rulo etiket makaralı etiket ürün etiketi ambalaj'),
    ('/cocuk-odasi-duvar-kagidi/', 'uygulama', 'çocuk odası duvar kağıdı bebek odası'),
    ('/okullar-icin-baski/', 'uygulama', 'okul anaokulu sınıf koridor baskı'),
    ('/otel-tabelalari/', 'uygulama', 'otel tabela oda numarası yönlendirme'),
    ('/kafe-ve-restoranlar-icin-baski/', 'uygulama', 'kafe cafe restoran pastane lokanta menü tabela kahveci'),
    ('/rehber/ucretsiz-baski-sablonlari/', 'bilgi', 'şablon ücretsiz pdf kartvizit etiket roll-up indir'),
    ('/kurumsal/', 'uygulama', 'kurumsal firma toplu sipariş'),
    ('/istanbul/', 'uygulama', 'istanbul kadıköy baskı'),
    ('/baski/', 'uygulama', 'baskı ürünleri tüm baskılar'),
    ('/tum-urunler/', 'uygulama', 'tüm ürünler katalog'),
    ('/hakkimizda/', 'bilgi', 'hakkımızda atölye biz kimiz'),
    ('/teslimat-ve-kargo/', 'bilgi', 'teslimat kargo gönderim süre'),
    ('/iade-ve-degisim/', 'bilgi', 'iade değişim iptal'),
    ('/siparis-durumu/', 'bilgi', 'sipariş durumu takip'),
]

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
        kayit.append({'t': 'urun', 'ad': u['ad'], 'adres': u['adres'], 'gorsel': u['gorsel'], 'fiyat': u['fiyat'], 'aciklama': b.get('aciklama', ''), 'k': ESANLAM.get(u['adres'], ''), 'f': u.get('f', {})})
        goruldu.add(u['adres'])
    for bolum, tur in (('Hazır Ürünler', 'urun'), ('Uygulama ve Projeler', 'uygulama')):
        for l in (menu.get('paneller', {}).get(bolum, {}) or {}).get('liste', []):
            a = l.get('adres', '')
            if not a.startswith('/') or a in goruldu:
                continue
            b = _sayfa_bilgi(dist, a)
            if not b:
                continue
            kayit.append({'t': tur, 'ad': l.get('ad') or b['ad'], 'adres': a, 'gorsel': b['gorsel'], 'fiyat': '', 'aciklama': b['aciklama'], 'f': {'tur': ['hazir' if bolum == 'Hazır Ürünler' else 'uygulama']}})
            goruldu.add(a)
    rk = os.path.join(dist, 'rehber')
    if os.path.isdir(rk):
        for ad in sorted(os.listdir(rk)):
            a = '/rehber/%s/' % ad
            if os.path.isfile(os.path.join(rk, ad, 'index.html')) and a not in goruldu:
                b = _sayfa_bilgi(dist, a)
                if b and b['ad']:
                    kayit.append({'t': 'rehber', 'ad': b['ad'], 'adres': a, 'gorsel': '', 'fiyat': '', 'aciklama': b['aciklama']})
    for a, tur, k in EK_SAYFALAR:
        if a in goruldu:
            continue
        b = _sayfa_bilgi(dist, a)
        if not b or not b['ad']:
            continue
        kayit.append({'t': tur, 'ad': b['ad'], 'adres': a, 'gorsel': b['gorsel'], 'fiyat': '', 'aciklama': b['aciklama'], 'k': k})
        goruldu.add(a)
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
.ar-sayfa .kol-filtre label.sifir{display:none}
.ar-sayfa .kol-fgrup:not(:has(label:not(.sifir))){display:none}
</style>"""

SONUC_JS = r"""<script id="arama-js">document.addEventListener('DOMContentLoaded',function(){
var q=(new URLSearchParams(location.search).get('q')||'').trim(),inp=document.getElementById('arQ');inp.value=q;
var say=document.getElementById('arSay'),grid=document.getElementById('arGrid'),reh=document.getElementById('arRehber'),kab=document.getElementById('arKab');
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
if(!q){say.textContent='Aramak istediğiniz ürünü yazın.';return}
document.title='"'+q+'" araması | IstanbulPrintLab';
window.IPLAra(q).then(function(r){
 var u=r.filter(function(x){return x.t==='urun'||x.t==='uygulama'}),g=r.filter(function(x){return x.t==='rehber'});
 var nu=r.filter(function(x){return x.t==='urun'}).length,ny=u.length-nu,parca=[nu+' ürün'];if(ny)parca.push(ny+' uygulama');if(g.length)parca.push(g.length+' rehber');
 say.textContent='"'+q+'" için '+parca.join(', ')+' bulundu.';
 function veri(f){f=f||{};return Object.keys(f).map(function(k){var v=f[k];return ' data-'+esc(k)+'="'+esc(Array.isArray(v)?v.join(' '):v)+'"'}).join('')}
 function fiyat(x){if(x.fiyat)return esc(x.fiyat).replace(' + KDV',' <small>+ KDV</small>');return x.t==='uygulama'?'Ölçü gönderin, teklif alın':'Fiyat için dokunun'}
 function kart(x,i){return '<a class="kol-kart" href="'+esc(x.adres)+'" data-sira="'+i+'" data-fiyat="0"'+veri(x.f)+'><span class="kol-ph">'+(x.gorsel?'<img class="on" src="'+esc(x.gorsel)+'" alt="" loading="'+(i<4?'eager':'lazy')+'" decoding="async" width="600" height="600">':'')+'</span><span class="kol-ad">'+esc(x.ad)+'</span><span class="kol-fiyat">'+fiyat(x)+'</span></a>'}
 if(u.length){grid.innerHTML=u.map(kart).join('');kab.hidden=false;window.IPLKol&&window.IPLKol()}
 if(!u.length&&!g.length)kab.outerHTML='<div class="ar-bos"><p>Sonuç bulunamadı. Başka bir kelimeyle deneyin ya da <a href="https://wa.me/905325237364">WhatsApp\'tan yazın</a>.</p><a class="btn" href="/baski/">Tüm baskı ürünleri</a></div>';
 if(g.length)reh.innerHTML='<h2>Rehberler</h2>'+g.map(function(x){return '<a href="'+esc(x.adres)+'"><b>'+esc(x.ad)+'</b><small>'+esc(x.aciklama)+'</small></a>'}).join('');
},function(){say.textContent='Arama şu an yapılamadı. Sayfayı yenileyin.'});
});</script>"""


ARAMA_FILTRE_TUR = ('tur', 'Tür', [('baski', 'Baskı'), ('hazir', 'Hazır ürünler'), ('uygulama', 'Uygulama ve projeler')])


def sonuc_html(K, etiketler):
    """Arama sonuçları, koleksiyon sayfasıyla aynı düzende: soldan açılan filtre, sonuç sayısı, sıralama, kart ızgarası."""
    filtre = K.filtre_paneli([ARAMA_FILTRE_TUR] + list(K.BASKI_FILTRE), etiketler)
    sec = ''.join('<option value="%s">%s</option>' % (v, t) for v, t in [('onerilen', 'En alakalı'), ('az', 'Ada göre, A–Z'), ('za', 'Ada göre, Z–A')])
    arac = ('<div class="kol-arac"><button type="button" class="kol-fbtn" aria-expanded="false" aria-controls="kol-filtre">%s Filtre<span class="kol-fsay"></span></button>'
            '<span class="kol-say" id="kol-say" aria-live="polite"></span>'
            '<div class="kol-sag"><label class="kol-sirala"><span>Sırala</span> <select id="kol-sirala">%s</select></label>'
            '<div class="kol-gor" role="group" aria-label="Görünüm"><button type="button" data-gor="izgara" aria-pressed="true" aria-label="Izgara görünümü">%s</button>'
            '<button type="button" data-gor="liste" aria-pressed="false" aria-label="Liste görünümü">%s</button></div></div></div>') % (K.FILTRE_IKON, sec, K.IZGARA_IKON, K.LISTE_IKON)
    return ('%s%s<section class="wrap ar-sayfa"><h1>Arama</h1><form class="ar-form" action="/arama/" role="search">'
            '<input id="arQ" name="q" type="search" placeholder="Ürün ara, ör. sticker, branda, cam" aria-label="Ara" autocomplete="off">'
            '<button class="btn" type="submit">Ara</button></form><p class="ar-say" id="arSay" aria-live="polite"></p>'
            '<div id="arKab" hidden>%s<div class="kol-govde" data-birim="sonuç">%s<div><div class="kol-grid" id="arGrid" data-gec></div>'
            '<p class="kol-bos">Bu seçimlere uyan sonuç yok. <button type="button" class="kol-ftemiz" style="display:inline">Filtreleri temizleyin</button>.</p></div></div></div>'
            '<div class="ar-rehber" id="arRehber"></div></section>%s%s') % (K.STIL, SONUC_STIL, arac, filtre, K.JS, SONUC_JS)


def _koleksiyon_fiyatlari(dist, dil):
    """Dilin koleksiyon sayfalarından adres -> fiyat yazısı (yurt dışı fiyatı, sayfada görünen biçimiyle)."""
    f = {}
    for yol in ('printing', 'ready-made-signs', 'all-products'):
        p = os.path.join(dist, dil, yol, 'index.html')
        if not os.path.exists(p):
            continue
        s = open(p, encoding='utf-8').read()
        for kart in re.findall(r'<a class="kol-kart"[\s\S]*?</a>', s):
            ad = re.search(r'href="(/%s/[a-z0-9-]+/)"' % dil, kart)
            fi = re.search(r'<span class="kol-fiyat"[^>]*>([\s\S]*?)</span>\s*</a>', kart) or re.search(r'<span class="kol-fiyat"[^>]*>([\s\S]*?)</span>', kart)
            if not (ad and fi):
                continue
            fiyat = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', fi.group(1)))).strip()
            if fiyat and ad.group(1) not in f:
                f[ad.group(1)] = fiyat
    return f


def dizin_yaz_yabanci(dist):
    """Her dil için kendi arama dizini: adlar, açıklamalar ve fiyatlar o dilin sayfalarından okunur."""
    import cok_dil as K
    try:
        import yabanci_rehber as Y
        REHBER = Y.AD
    except Exception:
        REHBER = {}
    kaynak_yol = os.path.join(dist, 'arama-dizini.json')
    if not os.path.exists(kaynak_yol):
        return 0
    with open(kaynak_yol, encoding='utf-8') as f:
        kaynak = json.load(f)
    harita = K._tr_en_haritasi(dist)   # '/türkçe-yol/' -> '/en/yol/'
    hazir = K.hazir_yollar()           # türkçe slug -> yabancı slug
    n = 0
    for dil in DILLER:
        if not os.path.isdir(os.path.join(dist, dil)):
            continue
        fiyatlar = _koleksiyon_fiyatlari(dist, dil)
        kayit = []
        for x in kaynak:
            a = x['adres']
            slug = a.strip('/')
            if a in harita:
                yabanci = harita[a].replace('/en/', '/%s/' % dil, 1)
            elif slug in hazir:
                yabanci = '/%s/%s/' % (dil, hazir[slug])
            elif a.startswith('/rehber/') and slug.split('/')[-1] in REHBER:
                yabanci = '/%s/guides/%s/' % (dil, REHBER[slug.split('/')[-1]])
            else:
                continue  # o dilde karşılığı yok (ör. /galeri/)
            b = _sayfa_bilgi(dist, yabanci.strip('/'))
            if not b or not b['ad']:
                continue
            y = {'t': x['t'], 'ad': b['ad'], 'adres': yabanci, 'gorsel': b['gorsel'] or x.get('gorsel', ''),
                 'fiyat': fiyatlar.get(yabanci, ''), 'aciklama': b['aciklama']}
            if x.get('f'):
                y['f'] = x['f']
            kayit.append(y)
        if kayit:
            with open(os.path.join(dist, dil, 'arama-dizini.json'), 'w', encoding='utf-8') as f:
                json.dump(kayit, f, ensure_ascii=False, separators=(',', ':'))
            n += 1
    return n
