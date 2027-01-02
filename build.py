# -*- coding: utf-8 -*-
"""IstanbulPrintLab site derlemesi.
Kaynak: site/ (fiyatlar {{anahtar}} işaretli) + content/*.json (yönetim panelinden düzenlenir)
Çıktı: dist/ — Netlify yalnızca dist/ klasörünü yayınlar.
Çalıştırma: python3 build.py
"""
import glob, html, json, os, re, shutil, sys, urllib.parse, urllib.request
from decimal import Decimal, ROUND_HALF_UP

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
sys.path.insert(0, os.path.join(ROOT, 'src'))
import sayfalar as S  # noqa: E402
import hizmetler  # noqa: E402
import yayin_bildirim as YB  # noqa: E402

E = html.escape
DIST = 'dist'


def oku(p):
    return open(p, encoding='utf-8').read()


def yaz(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w', encoding='utf-8').write(s)


def js(p):
    d = json.load(open(p, encoding='utf-8'))
    if p == 'siparis/src/fiyatlar.json':  # takvim fiyatı telefondaki KDV dahil fiyattan gelir (siparis/build.py ile aynı kural)
        for k in hizmetler.kapali_hazir(d['urunler']):  # panelden kapatılan hazır ürün hiçbir listede, aramada görünmez
            del d['urunler'][k]
        for u in d['urunler'].values():
            ol = u.get('olculer') or []
            for o in ol:
                if o.get('fiyat_dahil'):
                    o['birim'] = round(js('content/fiyatlar.json')[o['fiyat_dahil']] / (1 + d['genel']['kdv_orani']), 2)
            if ol and ol[0].get('fiyat_dahil'):
                u['birim'] = min(o['birim'] for o in ol)
    return d


# ---------- anasayfa proje kartları ----------
KART = '''<a href="{href}"><div class="clip"><img class="ph" src="{src}" alt="{alt}" loading="lazy" style="height:420px"></div><div><span class="tag">{tag}</span><h3>{t}</h3><p>{d}{oku}</p></div></a>'''


def projeler_html():
    out = []
    for p in js('content/projeler.json').get('projeler', []):
        if p.get('gizle') or not p.get('gorsel'):
            continue
        link = (p.get('baglanti') or '').strip()
        out.append(KART.format(
            href=S.guvenli_url(link or '#teklif'), src=S.gorsel(p['gorsel']),
            alt=E(p.get('alt') or '%s — %s' % (p.get('baslik', ''), p.get('aciklama', ''))),
            tag=E(p.get('etiket', '')), t=E(p.get('baslik', '')), d=E(p.get('aciklama', '')),
            oku=' <b>Vaka çalışmasını oku →</b>' if link else ''))
    return '\n' + '\n'.join(out) + '\n'


# ---------- anasayfa ürün düğmeleri (sipariş sayfalarının fiyat dosyasından) ----------
DUGMELER = [  # (sipariş ürün kodu, sitedeki sayfa, düğme adı)
    ('folyo-baski', '/folyo-baski/', 'Folyo baskı'), ('branda-baski', '/branda-baski/', 'Branda baskı'),
    ('sticker-etiket-baski', '/sticker-baski/', 'Sticker / etiket'), ('one-way-vision-baski', '/one-way-vision/', 'One way vision'),
    ('folyo-yazi-kesim', '/folyo-yazi-kesim/', 'Folyo yazı kesim'), ('foreks-baski', '/foreks-baski/', 'Foreks baskı'),
    ('fotoblok-baski', '/fotoblok-baski/', 'Fotoblok baskı'), ('afis-baski', '/afis-baski/', 'Afiş baskı'),
    ('kartvizit-baski', '/kartvizit-baski/', 'Kartvizit'), ('poster-baski', '/poster-baski/', 'Poster baskı'),
    ('mesh-baski', '/mesh-branda/', 'Mesh baskı'), ('soguk-dtf-baski', '/soguk-dtf-baski/', 'UV DTF'),
    ('sicak-dtf-baski', '/sicak-dtf-baski/', 'Sıcak DTF'), ('duvar-kagidi-baski', '/duvar-kagidi-baski/', 'Duvar kağıdı'),
    ('davetiye-baski', '/davetiye-baski/', 'Davetiye')]


def _tl(n):
    return '{:,}'.format(int(n)).replace(',', '.') + ' ₺'


def _tl_k(n):
    # kuruşlu tutar: 832.5 → "832,50 ₺" (tam sayıysa kuruşsuz)
    if float(n) == int(n): return _tl(n)
    t = '{:,.2f}'.format(float(n)).replace(',', 'X').replace('.', ',').replace('X', '.')
    return t + ' ₺'


def baslangic_fiyati(u):
    t = u['tur']
    if t in ('rulo', 'duvar'):
        f = [m['m2'] for m in u.get('malzemeler', []) if isinstance(m.get('m2'), (int, float)) and m['m2'] > 0]
        birim = '/ m²'
        if not f:
            return ''
        return '%s + KDV %s%s' % (_tl(min(f)), birim, "'den" if len(set(f)) > 1 else '')
    if t == 'yazi':
        return '%s + KDV / m²\'den' % _tl(min(k['m2'] for k in u['kademeler']))
    if t == 'dtf':
        return ('%s + KDV / metre' % _tl(u['metre_fiyat'])) if u.get('metre_fiyat') else ('%s + KDV / tabaka' % _tl(u['tabaka']['fiyat']))
    if t in ('kartvizit', 'davetiye'):
        p = u['paketler'][0]
        return '%s + KDV\'den' % _tl(min(v for k, v in p.items() if k in ('tek', 'cift')))
    if t == 'hazir':  # hazır ürün (yönlendirme levhası, bayrak tabela): adet fiyatı
        ol = [o.get('birim') for o in (u.get('olculer') or []) if o.get('birim')]
        if ol:  # tek sayfada birden çok ölçü: en küçük fiyattan başlar
            return "%s%s + KDV / adet" % (_tl_k(min(ol)), "'den" if len(set(ol)) > 1 else '')  # boyların fiyatı aynıysa "'den" yazılmaz
        return '%s + KDV / adet' % _tl_k(u.get('birim') or 0)
    if t == 'sabit':  # roll-up: birim fiyat content/fiyatlar.json'dan (telefondan değişir)
        return '%s + KDV / adet' % _tl(js('content/fiyatlar.json').get(u.get('fiyat_anahtar'), u.get('birim') or 0))
    return ''


URUN_GORSEL_ALT = {  # ürün kartı fotoğrafları (Higgsfield, Kasım 2026); yabancı dil karşılıkları ceviri_tr/*.json
    'folyo-baski': 'Fırın vitrin camına uygulanan baskılı folyo, taşıyıcı kâğıt soyulurken',
    'branda-baski': 'Konut şantiyesini çevreleyen “ÇOK YAKINDA” yazılı baskılı branda paravan',
    'sticker-etiket-baski': 'Masada kesimli sticker sayfası, rulo etiketler ve logolu çıkartmalar',
    'one-way-vision-baski': 'Kafe vitrin camında kahve ve ekmek görselli one way vision baskı',
    'folyo-yazi-kesim': 'Ticari araç kapısında folyo yazı kesim; masada uygulanmaya hazır kesilmiş yazı',
    'foreks-baski': 'Atölyede elde tutulan baskılı foreks levha',
    'fotoblok-baski': 'Mağaza vitrininde geyik, Noel Baba ve çam ağacı şeklinde dekupe fotobloklar',
    'afis-baski': 'Bahçe korkuluğuna bağlanmış SAHİBİNDEN SATILIK yazılı afiş',
    'kartvizit-baski': 'Masada farklı kâğıtlarda kartvizit desteleri ve elde tutulan bir kartvizit',
    'poster-baski': 'Atölye masasında İstanbul manzaralı ve desenli poster baskılar',
    'mesh-baski': 'Cephe iskelesini kaplayan bina görselli mesh baskı',
    'soguk-dtf-baski': 'Bardağa uygulanan UV DTF baskı, taşıyıcı film soyulurken',
    'sicak-dtf-baski': 'Siyah tişörte ütüyle uygulanan sıcak DTF transfer baskı',
    'duvar-kagidi-baski': 'Kafe duvarında İstanbul ve zeytin dalı desenli baskılı duvar kağıdı',
    'davetiye-baski': 'Masada farklı tasarımlarda düğün ve etkinlik davetiyeleri, zarflarıyla',
}


def sayfa_var(adres):
    """Bağlantı kapatılmış bir hizmete gidiyorsa kart gösterilmez."""
    return not hizmetler.baglanti_kapali(adres, KAPALI)


KAPALI = set()  # main() başında content/hizmet_durumu.json'dan dolar
KAPALI_HAZIR = set()  # panelden kapatılan hazır ürünlerin kodları


def urun_dugmeleri_html(A):
    F = js('siparis/src/fiyatlar.json')['urunler']
    liste = A.get('urun_dugmeleri') or [dict(kod=k, yol=y, ad=a, goster=True) for k, y, a in DUGMELER]
    out = []
    for i, d in enumerate(liste):
        if d.get('goster') is False or not sayfa_var(d.get('yol')):
            continue
        if d.get('tur') == 'sayfa':  # panelden eklenen kart: bir hizmet sayfasına gider (yalnızca Türkçe ana sayfada)
            if not d.get('gorsel') or not str(d.get('ad') or '').strip():
                continue
            img = '<img src="%s" alt="%s" loading="lazy" decoding="async" width="720" height="960">' % (S.gorsel(d['gorsel']), S.attr(d.get('gorsel_aciklama') or d.get('ad', '')))
            out.append('<a class="ukart" href="%s" data-yalniz-tr data-ad="%s"><span class="ukutu">%s</span><b>%s</b><small><span>%s</span></small></a>' % (
                S.guvenli_url(d['yol']), E(d.get('ad', '')), img, E(d.get('ad', '')), E(d.get('alt_yazi') or 'Teklifle fiyatlandırılır')))
            continue
        if d.get('kod') not in F:
            continue
        kod = d['kod']
        yalniz_tr = ' data-yalniz-tr' if os.path.exists(os.path.join('content', 'hizmetler', str(d.get('yol') or '').strip('/') + '.json')) else ''
        fy = baslangic_fiyati(F[kod]).split(' + ', 1)
        fiyat = ' '.join('<span>%s</span>' % E(x) for x in [fy[0]] + (['+ ' + fy[1]] if len(fy) > 1 else []))
        g = d.get('gorsel') or ''
        if g:
            img = '<img src="%s" alt="%s" loading="lazy" decoding="async" width="720" height="960">' % (S.gorsel(g), S.attr(d.get('gorsel_aciklama') or d.get('ad', '')))
        else:
            b = '/img/urun/%s' % kod
            img = ('<img src="%s-720.jpg" srcset="%s-360.webp 360w, %s-720.webp 720w" sizes="(max-width:760px) 46vw, (max-width:1180px) 30vw, 220px" alt="%s" %s decoding="async" width="720" height="960">'
                   % (b, b, b, E(URUN_GORSEL_ALT.get(kod, d.get('ad', ''))), 'fetchpriority="high"' if i < 2 else 'loading="lazy"'))
        not_ = '<em class="ukart-et">Kargo yok · atölyeden teslim veya nakliye</em>' if F[kod].get('kargo_yok') else ''
        out.append('<a class="ukart" href="%s"%s data-kod="%s" data-ad="%s"><span class="ukutu">%s</span><b>%s</b><small>%s</small>%s</a>' % (
            S.guvenli_url(d['yol']), yalniz_tr, E(kod), E(d.get('ad', '')), img, E(d.get('ad', '')), fiyat, not_))
    return '\n' + '\n'.join(out) + '\n'


def one_cikanlar_html(A):
    out = []
    for d in A.get('one_cikanlar') or []:
        if d.get('goster') is False or not sayfa_var(d.get('baglanti')):
            continue
        out.append('<article class="card"><img class="oc-img" src="%s" alt="%s" loading="lazy"><div class="in">%s<h3 style="font-size:19px">%s</h3><p class="muted" style="font-size:15px">%s</p>%s<a href="%s" class="btn sm">%s</a></div></article>' % (
            S.gorsel(d.get('gorsel')), S.attr(d.get('gorsel_aciklama') or d.get('baslik')), ('<span class="tag">%s</span>' % S.m2h(d['ust_yazi'])) if d.get('ust_yazi') else '',
            S.m2h(d.get('baslik')), S.m2h(d.get('aciklama')), ('<p class="price" style="margin-top:auto"%s>%s</p>' % ((' data-ceviri="%s"' % S.attr(d['fiyat_yabanci'])) if d.get('fiyat_yabanci') else '', re.sub(r' \+ KDV$', ' <small>+ KDV</small>', S.m2h(d['fiyat'])))) if d.get('fiyat') else '<p style="margin-top:auto"></p>',
            S.guvenli_url(d.get('baglanti') or '#teklif'), S.m2h(d.get('dugme') or 'İncele')))
    return '\n' + '\n'.join(out) + '\n'


def ne_yapiyoruz_html(A):
    out = []
    for d in A.get('ne_yapiyoruz') or []:
        if d.get('goster') is False or not sayfa_var(d.get('baglanti')):
            continue
        h = d.get('baglanti') or '#teklif'
        out.append('<a href="%s"%s><div class="clip"><img class="ph" src="%s" alt="%s" loading="lazy"></div><div><span class="tag">%s</span><h3>%s</h3><p>%s</p></div></a>' % (
            S.guvenli_url(h), ' target="_blank" rel="noopener"' if h.startswith('http') else '', S.gorsel(d.get('gorsel')), S.attr(d.get('gorsel_aciklama') or d.get('baslik')),
            S.m2h(d.get('etiket') or 'Teklif ile'), S.m2h(d.get('baslik')), S.m2h(d.get('aciklama'))))
    return '\n' + '\n'.join(out) + '\n'


# ---------- projeler galerisi (content/galeri.json) ----------
GALERI_STIL = ('<style>.gk{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.galeri{display:flex;flex-wrap:wrap;gap:20px 16px;margin-top:32px}.galeri::after{content:"";flex:200 1 0;height:0}'
               '.galeri figure{margin:0;min-width:0;flex:calc(var(--o,1.33)*10) 1 calc(var(--o,1.33)*265px)}.svc.svc img{width:100%;height:auto!important;aspect-ratio:1/1;object-fit:cover}@media(max-width:640px){.galeri{gap:16px 10px}.galeri::after{display:none}.galeri figure{flex-basis:calc(var(--o,1.33)*170px)}}'
               '.galeri img,.galeri video{width:100%;height:auto;border-radius:6px;display:block;cursor:zoom-in;background:var(--stone)}'
               '.galeri figcaption{font-size:14px;color:var(--mute);margin-top:6px}.buyut{position:fixed;inset:0;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;z-index:200;padding:20px;cursor:zoom-out}'
               '.buyut img{max-width:100%;max-height:100%;border-radius:4px}.refs{display:flex;flex-wrap:wrap;gap:8px 18px;color:var(--soft);font-size:16px;margin-top:10px}</style>')
BUYUT_JS = ("<script>document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-buyut]');if(!a)return;e.preventDefault();"
            "var d=document.createElement('div');d.className='buyut';d.innerHTML='<img alt=\"\">';d.firstChild.src=a.href;d.firstChild.alt=a.dataset.alt||'';"
            "d.addEventListener('click',function(){d.remove()});document.addEventListener('keydown',function k(ev){if(ev.key==='Escape'){d.remove();document.removeEventListener('keydown',k)}});document.body.appendChild(d)});</script>")


def kabuk(sablon, yol, baslik, aciklama, ad, ana):
    """Afiş sayfasının iskeletiyle (başlık, menü, teklif formu, alt bilgi) yeni sayfa üretir."""
    s = sablon
    t0 = re.search(r'<title>(.*?)</title>', s).group(1)
    d0 = re.search(r'<meta name="description" content="([^"]*)">', s).group(1)
    s = s.replace('<title>%s</title>' % t0, '<title>%s</title>' % E(baslik, quote=False))
    s = s.replace('content="%s"' % t0, 'content="%s"' % E(baslik)).replace('content="%s"' % d0, 'content="%s"' % E(aciklama))
    s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n', '', s)
    s = s.replace('https://www.istanbulprintlab.com/afis-baski/', 'https://www.istanbulprintlab.com%s' % yol)
    s = re.sub(r'<script type="application/ld\+json">\{"@context": "https://schema.org", "@type": "FAQPage".*?</script>\n', '', s, flags=re.S)
    s = s.replace('"name": "Afiş baskı"', '"name": %s' % json.dumps(ad, ensure_ascii=False))
    a, b = s.index('<main id="icerik">'), s.index('</main>')
    s = s[:a] + '<main id="icerik">\n' + ana + '\n' + s[b:]
    return s.replace(' data-en="en-poster-printing"', '').replace('href="/en/poster-printing/"', 'href="/en/"')


def gorsel_orani(g):
    """Fotoğrafın en/boy oranı: proje bölümlerinde fotoğraflar verilen sırayla, soldan sağa dizilir."""
    try:
        from PIL import Image, ImageOps
        with Image.open('site' + g.split('?')[0]) as im:
            w, h = ImageOps.exif_transpose(im).size
        return max(0.5, min(2.6, w / h))
    except Exception:
        return 1.333


KURUSLU = ('asgari', 'folyo_lam', 'foreks_lam', 'foreks_5070', 'foreks_70100', 'foreks_100150')


def galeri():
    G = {'kategoriler': sorted((js(f) for f in glob.glob('content/galeri/*.json')), key=lambda k: (k.get('sira', 999), k.get('baslik', ''))), 'referanslar': js('content/anasayfa.json').get('referanslar', [])}
    sablon = oku('site/afis-baski/index.html')
    kats = G.get('kategoriler', [])
    refs = ''.join('<span>%s</span>' % E(r) for r in G.get('referanslar', []))
    def kapak(k):
        if (k.get('kapak') or '').startswith('/img/'):
            return k['kapak']
        return next((x['gorsel'] for x in k.get('isler', []) if x.get('gorsel') and not x['gorsel'].endswith('.mp4')), '')
    kartlar = ''.join('<a href="/galeri/%s/"><div class="clip"><img class="ph" src="%s" alt="%s" loading="lazy"></div><div><span class="tag">%d iş</span><h3>%s</h3><p>%s</p></div></a>\n' % (
        k['slug'], S.gorsel(kapak(k)), E(k['baslik']), len(k.get('isler', [])), E(k['baslik']), E(k.get('giris', ''))) for k in kats if kapak(k))
    sm = oku('%s/sitemap.xml' % DIST)
    for k in kats:
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', k['slug']):
            raise S.IcerikHatasi('Galeri kategori adresi geçersiz: %r' % k['slug'])
        diger = ''.join('<a class="chip" href="/galeri/%s/"%s>%s</a>' % (x['slug'], ' style="background:var(--ink);color:#fff;border-color:var(--ink)" aria-current="page"' if x is k else '', E(x['baslik'])) for x in kats)
        isler = []
        for x in k.get('isler', []):
            g = x.get('gorsel', '')
            if g.endswith('.mp4'):
                isler.append('<figure><video src="%s" controls preload="none" playsinline%s></video><figcaption>%s</figcaption></figure>' % (E(g), (' poster="%s"' % S.gorsel(x['kapak'])) if x.get('kapak') else '', E(x.get('aciklama', ''))))
            else:
                isler.append('<figure style="--o:%.3f"><a href="%s" data-buyut data-alt="%s"><img src="%s" alt="%s" loading="lazy" style="aspect-ratio:%.3f"></a><figcaption>%s</figcaption></figure>' % (gorsel_orani(g), S.gorsel(g), E(x.get('aciklama', '')), S.gorsel(g), E(x.get('aciklama', '')), gorsel_orani(g), E(x.get('aciklama', ''))))
        ana = ('<div class="wrap crumbs"><a href="/">Ana sayfa</a> / <a href="/galeri/">Projeler</a> / %s</div>\n%s\n<section class="wrap" style="padding-top:20px;padding-bottom:88px">\n'
               '<h1>%s</h1>\n<p class="lead" style="margin-top:10px;max-width:760px">%s</p>\n<div class="gk">%s</div>\n<div class="galeri">\n%s\n</div>\n'
               '<p class="lead" style="margin-top:28px">Benzer bir iş mi düşünüyorsunuz? <a class="link" href="#teklif">Teklif alın →</a></p>\n</section>\n%s'
               % (E(k['baslik']), GALERI_STIL, E(k['baslik']), E(k.get('giris', '')), diger, '\n'.join(isler), BUYUT_JS))
        yaz('%s/galeri/%s/index.html' % (DIST, k['slug']), kabuk(sablon, '/galeri/%s/' % k['slug'], '%s — Projelerimiz | IstanbulPrintLab' % k['baslik'], k.get('giris', ''), k['baslik'], ana))
        if '/galeri/%s/<' % k['slug'] not in sm:
            sm = sm.replace('</urlset>', '  <url><loc>https://www.istanbulprintlab.com/galeri/%s/</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>\n</urlset>' % k['slug'])
    ana = ('<div class="wrap crumbs"><a href="/">Ana sayfa</a> / Projeler</div>\n%s\n<section class="wrap" style="padding-top:20px">\n<h1>Projelerimiz ve referanslarımız</h1>\n'
           '<p class="lead" style="margin-top:10px;max-width:760px">Kadıköy\'deki atölyemizde ürettiğimiz ve uyguladığımız işlerden seçmeler. Kategoriye tıklayın, fotoğrafları görün.</p>\n'
           '<div class="grid g3 svc" style="margin-top:32px">\n%s</div>\n<h2 class="h2" style="font-size:32px;margin-top:64px">Son projeler ve vaka çalışmaları</h2>\n<div class="grid g3 svc" style="margin-top:24px">%s</div>\n'
           '<h2 class="h2" style="font-size:32px;margin-top:64px">Referanslarımızdan bazıları</h2>\n<div class="refs">%s</div>\n</section>\n<div style="height:88px"></div>'
           % (GALERI_STIL, kartlar, projeler_html(), refs))
    yaz('%s/galeri/index.html' % DIST, kabuk(sablon, '/galeri/', 'Projelerimiz ve Referanslarımız | IstanbulPrintLab', 'IstanbulPrintLab projeleri: folyo, branda, fotoblok, tabela ve afiş işlerimizden fotoğraflar ve referanslarımız.', 'Projeler', ana))
    if '/galeri/<' not in sm:
        sm = sm.replace('</urlset>', '  <url><loc>https://www.istanbulprintlab.com/galeri/</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>\n</urlset>')
    yaz('%s/sitemap.xml' % DIST, sm)
    return kartlar, refs



# ---------- koleksiyon sayfaları (Yeni mantığı, Aralık 2026) ----------
ARAMA_URUNLER = []
TUM_KARTLAR = []
HAZIR_KARTLAR = []


def tum_urunler():
    """Yeni 'Shop All' karşılığı: baskı ürünleri + hazır ürünler tek koleksiyonda (/tum-urunler/)."""
    import koleksiyon as K
    kartlar = [K.kart(*x) for x in TUM_KARTLAR]
    etiketler = [x[8] for x in TUM_KARTLAR]
    sira = len(kartlar)
    # hazır ürünler (yönlendirme levhaları, bayrak tabelalar) tek tek, fiyatıyla
    kartlar += [K.kart(sira + j, *x[1:], baslayan=False) for j, x in enumerate(HAZIR_KARTLAR)]
    etiketler += [x[8] for x in HAZIR_KARTLAR]
    sira += len(HAZIR_KARTLAR)
    for l in (js('content/menu.json').get('paneller', {}).get('Hazır Ürünler', {}) or {}).get('liste', []):
        adres = l.get('adres', '')
        if not adres.startswith('/') or '?' in adres or adres == '/hazir-urunler/' or adres in {x[2] for x in HAZIR_KARTLAR} or not sayfa_var(adres):
            continue
        g = K.sayfa_gorselleri(DIST, adres, '')
        if not g:
            sx = oku('%s%sindex.html' % (DIST, adres)); sx = sx[sx.find('<main'):]
            m = re.search(r'<img[^>]+src="(/img/(?![^"]*logo)[^"]+\.(?:webp|jpg|png))"', sx)
            g = [m.group(1)] if m else []
        if not g:
            continue
        et = {'tur': ['hazir']}
        etiketler.append(et)
        kartlar.append(K.kart(sira, l.get('ad', ''), adres, g[:4], 'Ürünleri inceleyin', 0, l.get('ad', ''), '', et))
        sira += 1
    filtre = [('tur', 'Ürün türü', [('baski', 'Baskı'), ('hazir', 'Hazır ürün')])] + K.BASKI_FILTRE
    ana = '<div class="wrap crumbs"><a href="/">Ana sayfa</a> / Tüm ürünler</div>\n' + K.sayfa(
        'Tüm ürünler', 'Baskı ürünlerimiz ve hazır ürünlerimiz bir arada. Baskıda ölçünüzü yazın, fiyatı anında görün; Kadıköy\'deki atölyemizde üretilir.',
        kartlar, '', K.BASKI_SSS, K.filtre_paneli(filtre, etiketler))
    yaz('%s/tum-urunler/index.html' % DIST, kabuk(oku('site/afis-baski/index.html'), '/tum-urunler/', 'Tüm Ürünler: Baskı ve Hazır Ürünler | IstanbulPrintLab',
        'IstanbulPrintLab baskı ürünleri ve hazır ürünler: folyo, sticker, branda, poster, yönlendirme levhaları ve daha fazlası.', 'Tüm ürünler', ana))
    sm = oku('%s/sitemap.xml' % DIST)
    if '/tum-urunler/<' not in sm:
        yaz('%s/sitemap.xml' % DIST, sm.replace('</urlset>', '  <url><loc>https://www.istanbulprintlab.com/tum-urunler/</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>\n</urlset>'))
    return len(kartlar)


HAZIR_GRUP = {'yonlendirme': 'Yönlendirme levhaları', 'bayrak': 'Bayrak tabelalar', 'isikli': 'Işıklı bayrak tabelalar', 'kaldirim': 'Kaldırım tabelaları', 'vitrin': 'Teşhir vitrinleri', 'masa': 'Masaüstü ve kapı tabelaları', 'pano': 'Harf ve afiş panoları', 'mobilya': 'Kafe ve ev mobilyaları', 'yedek': 'Yedek parça ve aksesuarlar', 'takvim': 'Takvim'}
HAZIR_GRUP_TEKIL = {'yonlendirme': 'Yönlendirme levhası', 'bayrak': 'Bayrak tabela', 'isikli': 'Işıklı bayrak tabela', 'kaldirim': 'Kaldırım tabelası', 'vitrin': 'Teşhir vitrini', 'masa': 'Masaüstü tabela', 'pano': 'Duvar panosu', 'mobilya': 'Kafe ve ev mobilyası', 'yedek': 'Yedek parça'}


def hazir_sure(u, nerede):
    """Hazır üründe teslim yazısı: "sure" iş günü (yazılmadıysa 3); kargo_yok ürün (vitrin) kargoya verilmez, atölyeden ya da nakliyeyle teslim edilir."""
    n = int(u.get('sure') or 3)
    if u.get('kargo_yok'):
        return {'serit': '%d iş gününde hazır · atölyeden teslim veya nakliye',
                'tablo': "%d iş gününde hazır; Kadıköy'deki atölyemizden teslim ya da nakliye (kargoyla gönderilmez)",
                'google': '%d iş gününde hazır.'}[nerede] % n
    return {'serit': '%d iş günü içinde kargoda · Türkiye içi kargo ücretsiz',
            'tablo': 'Onaydan sonra %d iş günü içinde kargoda; Türkiye içi kargo ücretsiz',
            'google': '%d iş günü içinde kargoda.'}[nerede] % n
HAZIR_CSS = ('<style>.pdp[data-siparisli]{grid-template-columns:minmax(0,.82fr) minmax(0,1.18fr)}@media (max-width:900px){.pdp[data-siparisli]{grid-template-columns:1fr}}'
             '.sp-cerceve{margin-top:22px}.sp-cerceve iframe{width:100%;border:0;display:block;height:900px;background:transparent}</style>')



def kart_olcu(t):
    """Koleksiyon kartının altındaki kısa ölçü yazısı. Türkçede ondalık ayracı virgül
    olduğu için ', ' ile bölmek '45' ya da 'Ø40 cm (duvardan 54,5 cm' gibi yarım yazılar
    bırakıyordu; parantez içindeki virgüller atlanır, anlamsız kalan parça yerine ilk
    cümle alınır, uzun parça ilk ';' den kesilir."""
    if not t:
        return ''
    par, d, son = [], 0, 0
    for i, c in enumerate(t):
        if c == '(':
            d += 1
        elif c == ')':
            d = max(0, d - 1)
        elif d == 0 and c == ',' and t[i + 1:i + 2] == ' ':
            par.append(t[son:i]); son = i + 2
    par.append(t[son:])
    ilk = par[0].strip()
    if len(ilk) < 6 or not re.search(r'[A-Za-zÇĞİÖŞÜçğıöşü]', ilk):
        ilk = re.split(r';\s*', t)[0].strip()
    if len(ilk) > 44 and ';' in ilk:
        ilk = ilk.split(';')[0].strip()
    return ilk


def hazir_urunler():
    """Hazır ürün sayfaları (yönlendirme levhaları, bayrak tabelalar): sipariş modülü /siparis/<kod>/, yazı ve fotoğraflar
    content/sayfalar/<kod>.json'dan panelden değişir. Fotoğraf yoksa ürünün çizimi (site/img/urun/hazir/) görünür."""
    F = js('siparis/src/fiyatlar.json')['urunler']
    sablon = oku('site/afis-baski/index.html')
    n = 0
    for kod, u in F.items():
        if u.get('tur') != 'hazir' or u.get('kendi_sayfasi'):  # takvimin sayfası site/ klasöründe hazır; yalnız kartı ve sipariş ekranı buradan
            continue
        cizim = '/img/urun/hazir/%s-1200.webp' % kod
        ana = ('<div class="wrap crumbs"><a href="/">Ana sayfa</a> / <a href="/hazir-urunler/">Hazır ürünler</a> / %s</div>\n'
               '<section class="wrap pdp" data-siparisli>\n<div>\n<div class="crop"><i class="cm" aria-hidden="true"></i><img class="gal-main ph" src="%s" alt="%s" loading="lazy"></div>\n</div>\n'
               '<div class="conf">\n<div><span class="tag">%s</span>\n<h1 style="margin-top:8px">%s</h1>\n<p class="lead" style="margin-top:10px;max-width:760px">%s</p></div>\n%s\n'
               '<div class="sp-cerceve"><iframe data-sp src="/siparis/%s/?gomulu=1" title="Seçin ve sipariş verin"></iframe><noscript><p><a class="btn" href="/siparis/%s/">Sipariş ver</a></p></noscript></div>\n'
               '</div>\n</section>') % (E(u['ad']), cizim, E(u['ad']), E(HAZIR_GRUP_TEKIL.get(u.get('grup'), 'Hazır ürün')), E(u['ad']), E(u.get('aciklama', '')), HAZIR_CSS, kod, kod)
        try:
            _d = js('content/sayfalar/%s.json' % kod)
        except Exception:
            _d = {}
        _sss = [x for x in (_d.get('sss') or []) if x.get('soru') and x.get('cevap')]
        if _sss:  # Yeni ürün sayfalarındaki gibi soru-cevap bölümü; FAQPage şeması sss_html_semasi() ile kurulur
            ana += ('\n<section class="wrap" data-sss style="padding-top:8px;padding-bottom:48px">\n<h2>Sık sorulanlar</h2>\n%s\n</section>'
                    % ''.join('<details><summary>%s<span class="plus" aria-hidden="true">+</span></summary><p>%s</p></details>'
                              % (E(x['soru']), E(x['cevap'])) for x in _sss))
        # Baskısız ürünlerde (icerik: False) müşteri yazı seçmez; Google açıklaması da öyle demez (26 Ara 2026)
        SEC = ('Rengi seçin, kartla ödeyin; ' if u.get('icerik') is False else 'Rengi ve üzerindeki yazıyı seçin, kartla ödeyin; ') + hazir_sure(u, 'google')
        yaz('%s/%s/index.html' % (DIST, kod), kabuk(sablon, '/%s/' % kod, '%s | IstanbulPrintLab' % u['ad'],
            (lambda d: d if len(d) <= 160 else '%s. %s' % (u['ad'], SEC))('%s: %s. %s' % (u['ad'], u.get('olcu', ''), SEC)), u['ad'], ana))
        n += 1
    return n


def hazir_koleksiyon():
    import koleksiyon as K
    F = js('siparis/src/fiyatlar.json')['urunler']
    kartlar, etiketler = [], []
    renk_k = lambda r: re.sub(r'[^a-z]', '', r.lower().replace('ı', 'i').replace('ç', 'c').replace('ş', 's').replace('ğ', 'g').replace('ü', 'u').replace('ö', 'o'))
    renkler = {}
    KMP = kampanya.kampanyalar()
    SIRA = {k: n for n, k in enumerate(js('siparis/src/fiyatlar.json').get('hazir_sira') or [])}  # panelden verilen sıra; yazılmayan ürün sonda
    for i, (kod, u) in enumerate(sorted(((k, v) for k, v in F.items() if v.get('tur') == 'hazir'), key=lambda x: (x[0] not in KMP, SIRA.get(x[0], 10**6)))):  # indirimli ürün listenin başında
        yol = '/%s/' % kod
        g = K.sayfa_gorselleri(DIST, yol, '')
        if g and g[0] == '/img/urun/hazir/%s-1200.webp' % kod:
            g[0] = '/img/urun/hazir/%s-720.jpg' % kod  # çizimin küçük kopyaları (kart hızlı açılsın)
        rf = u.get('renk_filtre') or u.get('renkler') or []  # filtrede sade renk adı görünür
        for r in rf:
            renkler[renk_k(r)] = r
        et = {'grup': [u.get('grup', '')], 'renk': [renk_k(r) for r in rf], 'tur': ['hazir']}
        etiketler.append(et)
        birim = min([o['birim'] for o in u.get('olculer') or []] or [u['birim']])  # çok ölçülü ürün en küçük fiyattan başlar
        cok = len({o['birim'] for o in u.get('olculer') or []}) > 1
        fiyat_html = '%s%s <small>+ KDV</small>' % (E(_tl(birim)), '&#x27;den başlayan' if cok else '')
        kmp = kampanya.kampanyalar().get(kod)
        if kmp:  # indirimli üründe kartta eski ve yeni fiyat (KDV dahil) yan yana
            fiyat_html = kampanya.kart_fiyati(kmp, birim, u) + ('<span>&#x27;den başlayan</span>' if cok else '')
        elif birim != int(birim):
            fiyat_html = fiyat_html.replace(E(_tl(birim)), E(_tl_k(birim)))
        x = (i, u['ad'], yol, g or ['/img/urun/hazir/%s-720.jpg' % kod], fiyat_html, kampanya.sema_fiyati(kod, birim)[0], u['ad'], kart_olcu(u.get('olcu', '')), {'tur': ['hazir']})
        HAZIR_KARTLAR.append(x)
        ARAMA_URUNLER.append({'ad': u['ad'], 'adres': yol, 'gorsel': x[3][0], 'fiyat': '%s%s + KDV' % (_tl_k(kampanya.sema_fiyati(kod, birim)[0]), "'den" if cok else ''), 'f': {'tur': ['hazir']}})
        kartlar.append(K.kart(*x[:8], et, baslayan=False))
    filtre = [('grup', 'Ürün', [(k, v) for k, v in HAZIR_GRUP.items()]), ('renk', 'Renk', sorted(renkler.items(), key=lambda x: x[1]))]
    ana = '<div class="wrap crumbs"><a href="/">Ana sayfa</a> / Hazır ürünler</div>\n' + K.sayfa(
        'Hazır ürünler', 'Yönlendirme levhaları, bayrak ve kaldırım tabelaları, masaüstü ürünler, menü panoları, teşhir vitrinleri, kafe mobilyaları ve 2027 takvimi. Rengi seçin, kartla ödeyin; çoğu ürün 3 iş günü içinde kargoda.',
        kartlar, '', [('Hazır ürünlerde fiyatlara KDV dahil mi?', 'Fiyatlar KDV hariçtir; KDV sepette eklenir.'),
                      ('Üzerine kendi logomuzu bastırabilir miyiz?', 'Evet. Sipariş sırasında “Kendi logonuz / tasarımınız” seçeneğini seçip logonuzu yükleyin. Baskıdan önce kontrol ederiz.'),
                      ('Ne zaman kargoya verilir?', 'Siparişiniz onaylandıktan sonra çoğu ürün 3 iş günü içinde kargoya verilir; raf panosu, ağırlık torbası, kurutmalık ve yedek parçalarda süre 7 iş günüdür. Türkiye içinde kargo ücretsizdir; takvimde KDV dahil 3.000 ₺ altındaki siparişlerde 200 ₺ kargo eklenir.'),
                      ('Teşhir vitrinleri ve mobilyalar nasıl teslim edilir?', 'Vitrinler 7, mobilyalar 10 iş gününde hazır olur. Kargoda zarar görebileceği için kargoyla gönderilmez; Kadıköy\'deki atölyemizden teslim alabilir ya da nakliye isteyebilirsiniz. Nakliye bedeli önceden bildirilir ve alıcıya aittir.')],
        K.filtre_paneli(filtre, etiketler))
    yaz('%s/hazir-urunler/index.html' % DIST, kabuk(oku('site/afis-baski/index.html'), '/hazir-urunler/', 'Hazır Ürünler: Levha ve Bayrak Tabela | IstanbulPrintLab',
        'Yönlendirme levhaları, bayrak tabelalar ve ışıklı bayrak tabelalar. Rengi ve yazıyı seçin, kartla ödeyin; 3 iş günü içinde kargoda.', 'Hazır ürünler', ana))
    sm = oku('%s/sitemap.xml' % DIST)
    ek = ''.join('  <url><loc>https://www.istanbulprintlab.com/%s/</loc><changefreq>weekly</changefreq><priority>0.6</priority></url>\n' % k
                 for k in ['hazir-urunler'] + [k for k, v in F.items() if v.get('tur') == 'hazir'] if '/%s/<' % k not in sm)
    if ek:
        yaz('%s/sitemap.xml' % DIST, sm.replace('</urlset>', ek + '</urlset>'))
    return len(kartlar)


def baski_koleksiyon():
    import koleksiyon as K
    F = js('siparis/src/fiyatlar.json')['urunler']
    A = js('content/anasayfa.json')
    UD = A.get('urun_dugmeleri') or [dict(kod=k, yol=y, ad=a) for k, y, a in DUGMELER]
    liste = [(d['kod'], d['yol'], d['ad']) for d in UD if d.get('goster') is not False and d.get('kod') in F and d.get('tur') != 'sayfa']
    UD_SIRA = {d.get('kod'): j for j, d in enumerate(UD)}  # kart kapak fotoğrafı panelde ana sayfa > ürün kartları > Kart fotoğrafı alanından değişir
    if 'roll-up-baski' in F and sayfa_var('/roll-up-baski/'):
        liste.append(('roll-up-baski', '/roll-up-baski/', 'Roll-up'))  # kapak sayfanın ilk fotoğrafıdır; aynı kare iki kez çıkmaz
    kartlar = []
    etiketler = []
    for i, (kod, yol, ad) in enumerate(liste):
        if not sayfa_var(yol):
            continue
        ozel = (UD[UD_SIRA[kod]].get('gorsel') or '').strip() if kod in UD_SIRA else ''
        ilk = ozel if ozel.startswith('/img/') and os.path.exists('site' + ozel) else ('/img/urun/%s-720.jpg' % kod if os.path.exists('site/img/urun/%s-720.jpg' % kod) else '')
        if kod == 'roll-up-baski' and os.path.exists('site/img/rollup/rollup-lumicle-siyah.webp'):
            ilk = '/img/rollup/rollup-lumicle-siyah.webp'
        gorseller = K.sayfa_gorselleri(DIST, yol, ilk)
        if not gorseller:
            continue
        fy = baslangic_fiyati(F[kod])
        r = urun_fiyat_sayi(F[kod])
        sayi = r[0] if r else (js('content/fiyatlar.json').get(F[kod].get('fiyat_anahtar'), 0) if F[kod].get('tur') == 'sabit' else 0)
        fiyat_html = E(fy).replace(' + KDV', ' <small>+ KDV</small>', 1) if fy else 'Fiyat için dokunun'
        not_ = 'Kargo yok · atölyeden teslim veya nakliye' if F[kod].get('kargo_yok') else ''
        et = dict(K.BASKI_ETIKET.get(kod, {}))
        et['kargo'] = ['yok' if F[kod].get('kargo_yok') else 'var']
        et['tur'] = ['baski']
        etiketler.append(et)
        ipl = 'anasayfa|' + json.dumps(['urun_dugmeleri', UD_SIRA[kod], 'gorsel'], ensure_ascii=False) if kod in UD_SIRA and A.get('urun_dugmeleri') else ''
        kartlar.append(K.kart(i, ad, yol, gorseller, fiyat_html, sayi, URUN_GORSEL_ALT.get(kod, ad), not_, et, ipl))
        TUM_KARTLAR.append((i, ad, yol, gorseller, fiyat_html, sayi, URUN_GORSEL_ALT.get(kod, ad), not_, et, ipl))
        ARAMA_URUNLER.append({'ad': ad, 'adres': yol, 'gorsel': gorseller[0], 'fiyat': re.sub(r'^([\d.,]+ ₺)', r"\1'den başlayan", re.sub(r"'den$", '', fy)) if fy else '', 'f': {k: v for k, v in et.items()}})
    ana = '<div class="wrap crumbs"><a href="/">Ana sayfa</a> / Baskı</div>\n' + K.sayfa(
        'Baskı', 'Ürününüzü seçin, ölçünüzü yazın, fiyatınızı anında görün. Kadıköy\'deki atölyemizde basılır; kargoyla gönderilen standart işler 1–2 iş gününde kargoda.',
        kartlar, K.BASKI_REHBER, K.BASKI_SSS, K.filtre_paneli(K.BASKI_FILTRE, etiketler))
    yaz('%s/baski/index.html' % DIST, kabuk(oku('site/afis-baski/index.html'), '/baski/', 'Baskı Ürünleri: Folyo, Sticker, Branda, Poster | IstanbulPrintLab',
        'Folyo, sticker, branda, poster, foreks ve daha fazlası. Ölçünüzü yazın, fiyatı anında görün; Kadıköy atölyemizde basılır; standart işler 1–2 iş gününde kargoda.', 'Baskı', ana))
    sm = oku('%s/sitemap.xml' % DIST)
    if '/baski/<' not in sm:
        yaz('%s/sitemap.xml' % DIST, sm.replace('</urlset>', '  <url><loc>https://www.istanbulprintlab.com/baski/</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>\n</urlset>'))
    return len(kartlar)


def arama_sayfasi():
    import arama as AR
    import koleksiyon as K
    menu = js('content/menu.json')
    etiket = [u.get('f', {}) for u in ARAMA_URUNLER]
    for bolum, tur in (('Hazır Ürünler', 'hazir'), ('Uygulama ve Projeler', 'uygulama')):
        etiket += [{'tur': [tur]} for l in (menu.get('paneller', {}).get(bolum, {}) or {}).get('liste', []) if str(l.get('adres', '')).startswith('/')]
    ana = '<div class="wrap crumbs"><a href="/">Ana sayfa</a> / Arama</div>\n' + AR.sonuc_html(K, etiket)
    s = kabuk(oku('site/afis-baski/index.html'), '/arama/', 'Arama | IstanbulPrintLab', 'IstanbulPrintLab ürünlerinde arama.', 'Arama', ana)
    s = s.replace('<meta name="viewport"', '<meta name="robots" content="noindex, follow">\n<meta name="viewport"', 1)
    yaz('%s/arama/index.html' % DIST, s)
    return True


def dosya_gonder_sayfasi():
    import dosya_gonder as DG
    s = kabuk(oku('site/afis-baski/index.html'), '/dosya-gonder/', 'Baskı dosyanızı gönderin | IstanbulPrintLab', 'Siparişinizin baskı dosyasını gönderin.', 'Dosya gönder', DG.ana_html())
    s = s.replace('<meta name="viewport"', '<meta name="robots" content="noindex, nofollow">\n<meta name="viewport"', 1)
    yaz('%s/dosya-gonder/index.html' % DIST, s)
    return 1


def sepet_sayfasi():
    import sepet as SP
    ana = '<div class="wrap crumbs"><a href="/">Ana sayfa</a> / Sepet</div>\n' + SP.ana_html()
    s = kabuk(oku('site/afis-baski/index.html'), '/sepet/', 'Sepetiniz | IstanbulPrintLab', 'IstanbulPrintLab sepetiniz.', 'Sepet', ana)
    s = s.replace('<meta name="viewport"', '<meta name="robots" content="noindex, nofollow">\n<meta name="viewport"', 1)
    yaz('%s/sepet/index.html' % DIST, s)
    return 'noindex' in s


# ---------- fiyatlar ----------
TOK = re.compile(r'\{\{([a-z0-9_]+)(?:\*([\d.]+))?(\+kdv|-kdv|:ham)?\}\}')
HER_TOK = re.compile(r'\{\{[^{}]{0,40}\}\}')
KDV_DAHIL = {'takvim', 'takvim_cerceveli', 'cam_filmi_baslangic', 'pirinc_baslangic', 'dekupe'}
# Her fiyat için makul aralık (TL). Dışında kalan değer derlemeyi durdurur.
ARALIK = {'asgari': (0, 20000), 'kargo_esik': (0, 200000), 'kargo_ucreti': (0, 5000), 'kargo_max_m2': (1, 1000), 'rollup': (500, 50000)}
VARSAYILAN_ARALIK = (50, 30000)


class FiyatHatasi(Exception):
    pass


def fiyatlari_dogrula(P):
    for k, v in P.items():
        if k in ('buyuk_degisiklik_onay', 'buyuk_onay'):
            continue
        if isinstance(v, float) and v.is_integer():
            P[k] = v = int(v)
        # asgari ve laminasyonlu fiyatlar kuruşlu olabilir: laminasyon çarpanı (1,75) tam sayı
        # üretmiyor ve hesaplayıcı kuruşa yuvarlıyor; sayfadaki yazı onunla birebir olmalı.
        if (not isinstance(v, int) or isinstance(v, bool)) and not (k in KURUSLU and isinstance(v, float)):
            raise FiyatHatasi('"%s" fiyatı tam sayı olmalı (girilen: %r).' % (k, v))
        lo, hi = ARALIK.get(k, VARSAYILAN_ARALIK)
        if not lo <= v <= hi:
            raise FiyatHatasi('"%s" fiyatı %s olamaz; %s ile %s arasında olmalı.' % (k, v, lo, hi))


def siparis_dogrula():
    """Panelden gelen hesaplayıcı fiyatları sunucu tarafında da denetlenir: sıfır, eksi ya da uçuk değer derlemeyi durdurur
    (site önceki haliyle yayında kalır)."""
    F = js('siparis/src/fiyatlar.json')
    G = F['genel']
    kural = {'asgari_baski': (0, 20000), 'kargo_ucretsiz_esik': (0, 200000), 'kargo_ucreti': (0, 5000), 'kargo_max_m2': (1, 1000), 'yurtdisi_carpan': (1, 3), 'doviz_pay': (0, 0.2), 'kdv_orani': (0.2, 0.2)}
    for k, (lo, hi) in kural.items():
        v = G.get(k)
        if not isinstance(v, (int, float)) or isinstance(v, bool) or not lo <= v <= hi:
            raise FiyatHatasi('Genel kural "%s" = %r geçersiz (%s–%s olmalı).' % (k, v, lo, hi))

    def bak(v, yer, lo=50, hi=60000):
        if not isinstance(v, (int, float)) or isinstance(v, bool) or not lo <= v <= hi:
            raise FiyatHatasi('%s fiyatı %r geçersiz (%s–%s olmalı).' % (yer, v, lo, hi))
    for kod, u in F['urunler'].items():
        for m in u.get('malzemeler', []):
            if m.get('m2') not in (None, 0):
                bak(m['m2'], '%s / %s' % (kod, m.get('ad')))
        for m in u.get('kademeler', []):
            bak(m.get('m2'), '%s / %s' % (kod, m.get('ad')))
        for m in u.get('paketler', []):
            for t in ('tek', 'cift'):
                if t in m:
                    bak(m[t], '%s / %s adet %s' % (kod, m.get('adet'), t))
        if 'metre_fiyat' in u:
            bak(u['metre_fiyat'], kod + ' metre')
        if isinstance(u.get('tabaka'), dict) and 'fiyat' in u['tabaka']:
            bak(u['tabaka']['fiyat'], kod + ' tabaka')
        if isinstance(u.get('kusgozu'), dict) and 'fiyat' in u['kusgozu']:
            bak(u['kusgozu']['fiyat'], kod + ' kuşgözü', 1, 1000)
        if isinstance(u.get('laminasyon'), dict) and 'carpan' in u['laminasyon']:
            bak(u['laminasyon']['carpan'], kod + ' laminasyon çarpanı', 1, 4)
        for o in (u.get('cerceve') or {}).get('olculer', []):
            for r, v in (o.get('fiyat') or {}).items():
                bak(v, '%s / çerçeve %s %s' % (kod, o.get('ad'), r))


def siparis_fiyatlari():
    """Sitedeki eski fiyat kısaltmalarını ({{folyo}} vb.) sipariş hesaplayıcılarının fiyat dosyasından türetir.
    Telefondan "Sipariş fiyatları"nda bir fiyat değişince hesaplayıcı, anasayfa düğmesi ve sayfa metinleri birlikte değişir."""
    F = js('siparis/src/fiyatlar.json')
    U, G = F['urunler'], F['genel']
    m2 = lambda kod, mk=None: next(m['m2'] for m in U[kod]['malzemeler'] if mk is None or m['kod'] == mk)
    lam = lambda kod: U[kod]['laminasyon']['carpan']
    d = {
        'sticker': m2('sticker-etiket-baski'), 'folyo': m2('folyo-baski'), 'owv': m2('one-way-vision-baski'),
        'foreks': m2('foreks-baski', '3mm'), 'branda_beyaz': m2('branda-baski', 'branda-arkasi-beyaz'),
        'branda_siyah': m2('branda-baski', 'branda-arkasi-siyah'), 'mesh': m2('mesh-baski'),
        'duvar_kagidi': min(m['m2'] for m in U['duvar-kagidi-baski']['malzemeler'] if m['m2']),  # en uygun malzemenin m² fiyatı
        'asgari': G['asgari_baski'], 'kargo_esik': G['kargo_ucretsiz_esik'], 'kargo_ucreti': G['kargo_ucreti'], 'kargo_max_m2': G['kargo_max_m2'],
    }
    # Motor kuruşa yuvarlıyor (yuvarla); burada tam sayıya yuvarlanınca sayfadaki laminasyonlu
    # fiyat hesaplayıcınınkinden 30 kuruş farklı çıkıyordu (2.097,60 ₺ yerine 2.097,90 ₺).
    kurus = lambda x: round(x + 1e-9, 2)
    d['folyo_lam'] = kurus(d['folyo'] * lam('folyo-baski'))
    d['foreks_lam'] = kurus(d['foreks'] * lam('foreks-baski'))
    for ad, alan in (('foreks_5070', .35), ('foreks_70100', .7), ('foreks_100150', 1.5)):  # hazır pano ölçülerinin KDV hariç fiyatı
        d[ad] = kurus(d['foreks'] * alan)
    return d


def onceki_fiyatlar():
    # 1) Netlify'ın bir önceki başarılı yayınının commit'i, 2) bir önceki commit, 3) canlı site
    import subprocess
    for ref in [os.environ.get('CACHED_COMMIT_REF'), 'HEAD~1']:
        if not ref:
            continue
        try:
            out = subprocess.run(['git', 'show', '%s:content/fiyatlar.json' % ref], capture_output=True, timeout=20)
            if out.returncode == 0:
                return json.loads(out.stdout.decode('utf-8'))
        except Exception:
            pass
    try:
        with urllib.request.urlopen('https://www.istanbulprintlab.com/fiyatlar.json', timeout=15) as r:
            return json.loads(r.read().decode('utf-8'))
    except Exception as e:  # ilk yayında ya da erişilemezse karşılaştırma yapılmaz
        print('Uyarı: önceki fiyatlar okunamadı (%s); büyük değişiklik kontrolü atlandı.' % e)
        return None


def fiyat_raporu(P, eski):
    if not eski:
        return
    buyuk = []
    turetilen = set(siparis_fiyatlari())  # bunlar telefonda "Sipariş fiyatları"nda ayrıca onaylanır
    for k, v in P.items():
        if k in ('buyuk_degisiklik_onay', 'buyuk_onay') or k in turetilen or k not in eski or not isinstance(eski.get(k), int):
            continue
        if v != eski[k]:
            oran = (v - eski[k]) * 100.0 / eski[k] if eski[k] else 100.0
            satir = 'Fiyat değişti: %s %s → %s TL (%+.1f%%)' % (k, eski[k], v, oran)
            print(satir)
            YB.RAPOR.append(satir)
            # Yönetim uygulamasında sahip bu değişikliği tam olarak (eski → yeni) onayladıysa geçerlidir.
            onay = (P.get('buyuk_onay') or {}).get(k) if isinstance(P.get('buyuk_onay'), dict) else None
            if abs(oran) > 50 and onay != [eski[k], v]:
                buyuk.append('%s: %s → %s' % (k, eski[k], v))
    # Tarih bazlı genel onay kaldırıldı: büyük değişiklik yalnızca o değişikliğe bağlı onayla (buyuk_onay) geçer.
    if buyuk:
        raise FiyatHatasi('%%50\'den büyük fiyat değişikliği: %s. Doğruysa telefon uygulamasında Fiyatlar ekranından bu değişikliği onaylayarak yapın.' % ', '.join(buyuk))


def fiyat_isle(s, P, dosya=''):
    def r(m):
        k, carpan, tur = m.group(1), m.group(2), m.group(3)
        if k not in P or k in ('buyuk_degisiklik_onay', 'buyuk_onay'):
            raise FiyatHatasi('%s: tanınmayan fiyat kısaltması {{%s}}' % (dosya, k))
        if tur == '+kdv' and k in KDV_DAHIL:
            raise FiyatHatasi('%s: {{%s+kdv}} kullanılamaz; bu fiyat zaten KDV dahil.' % (dosya, k))
        n = Decimal(P[k]) * Decimal(carpan or '1')
        if tur == '-kdv':  # KDV dahil fiyatın KDV hariç karşılığı (ör. takvim 999 → 832,50)
            if k not in KDV_DAHIL:
                raise FiyatHatasi('%s: {{%s-kdv}} yalnızca KDV dahil fiyatlarda kullanılır.' % (dosya, k))
            n = (n / Decimal('1.2')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
            t = '{:,.2f}'.format(n).rstrip('0').rstrip('.') if n == n.to_integral() else '{:,.2f}'.format(n)
            return t if ingilizce else t.replace(',', 'X').replace('.', ',').replace('X', '.')
        if tur == '+kdv':
            n = n * Decimal('1.2')
        if tur == ':ham':  # JavaScript'e giden ham sayı: kuruşlu değer (ör. 832.5) yuvarlanmaz
            return str(int(n)) if n == n.to_integral() else str(n.quantize(Decimal('0.01')).normalize())
        if not tur and k in KURUSLU and not carpan and n != n.to_integral():  # kuruşlu tutar (ör. asgari 832,50 ₺ + KDV, laminasyonlu 1.748,25 ₺) yuvarlanmaz
            t = '{:,.2f}'.format(n.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
            return t if ingilizce else t.replace(',', 'X').replace('.', ',').replace('X', '.')
        n = int(n.quantize(Decimal('1'), rounding=ROUND_HALF_UP))
        return '{:,}'.format(n) if ingilizce else '{:,}'.format(n).replace(',', '.')
    ingilizce = bool(re.search(r'[/\\](en|ar|ur|fa)[/\\]', dosya or ''))  # bu dillerde binlik ayırıcı virgül
    out = TOK.sub(r, s)
    bozuk = [x for x in HER_TOK.findall(out) if not x.startswith('{{fields.')]
    if bozuk:
        raise FiyatHatasi('%s: hatalı yazılmış fiyat kısaltması: %s' % (dosya, ', '.join(sorted(set(bozuk))[:5])))
    return out


# ---------- iletişim ----------
ESKI = {'telefon': '+90 532 523 73 64', 'eposta': 'info@istanbulprintlab.com',
        'adres': 'Dispanser Sk. No:50/A, Fikirtepe Mah.', 'ilce': 'Kadıköy'}


def tel(t):
    d = re.sub(r'\D', '', t)
    if d.startswith('0'):
        d = '90' + d[1:]
    if not d.startswith('90'):
        d = '90' + d
    g = '+90 %s %s %s %s' % (d[2:5], d[5:8], d[8:10], d[10:]) if len(d) == 12 else '+' + d
    return g, '+' + d, d


def iletisim_ciftleri():
    yeni = dict(ESKI)
    yeni.update({k: (v or '').strip() for k, v in js('content/iletisim.json').items() if (v or '').strip()})
    if yeni == ESKI:
        return []
    (og, op, od), (ng, np_, nd) = tel(ESKI['telefon']), tel(yeni['telefon'])
    c = [(og, ng), (op, np_), (od, nd), (ESKI['eposta'], yeni['eposta']), (ESKI['adres'], yeni['adres']),
         (', %s / ' % ESKI['ilce'], ', %s / ' % yeni['ilce']),
         ('"addressLocality":"%s"' % ESKI['ilce'], '"addressLocality":"%s"' % yeni['ilce'])]
    return [(a, b) for a, b in c if a != b]


# ---------- vaka çalışmaları ----------
def vakalar():
    sablon = oku('site/projeler/antre-gourmet/index.html')
    sluglar = []
    for f in sorted(glob.glob('content/vakalar/*.json')):
        d = js(f)
        if d.get('taslak'):
            continue
        sl = (d.get('slug') or os.path.splitext(os.path.basename(f))[0]).strip()
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', sl):
            raise S.IcerikHatasi('Vaka sayfa adresi geçersiz: %r (yalnızca küçük harf, rakam ve tire)' % sl)
        if sl in [x for x, _ in sluglar]:
            raise S.IcerikHatasi('Aynı sayfa adresi iki vaka çalışmasında kullanılmış: %s' % sl)
        d['slug'] = sl
        sluglar.append((d['slug'], d))
        yaz('%s/projeler/%s/index.html' % (DIST, d['slug']), S.uret_vaka(sablon, 'antre-gourmet', d))
    if 'antre-gourmet' not in [x for x, _ in sluglar]:
        shutil.rmtree('%s/projeler/antre-gourmet' % DIST, ignore_errors=True)
    # site haritası: silinen projeleri çıkar, yenilerini ekle (mevcut satırlar yerinde kalır)
    sm = oku('%s/sitemap.xml' % DIST)
    var = set(re.findall(r'https://www\.istanbulprintlab\.com/projeler/([^/<]+)/', sm))
    yeni = [x for x, _ in sluglar]
    yonlendir = ''
    for sl in sorted(var - set(yeni)):
        yonlendir += '/projeler/%s/ /galeri/ 301\n' % sl
        sm = re.sub(r'\n?[ \t]*<url><loc>https://www\.istanbulprintlab\.com/projeler/%s/</loc>.*?</url>' % re.escape(sl), '', sm, flags=re.S)
    ek = ''.join('  <url><loc>https://www.istanbulprintlab.com/projeler/%s/</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>\n' % sl for sl in yeni if sl not in var)
    if ek:
        sm = sm.replace('</urlset>', ek + '</urlset>')
    yaz('%s/sitemap.xml' % DIST, sm)
    # Silinen (ya da adı değişen) her vaka sayfası, geçmişte yayınlanmış olsun olmasın, proje bölümüne yönlenir.
    # Netlify bu kuralı yalnızca o adreste dosya yoksa uygular; mevcut vaka sayfaları etkilenmez.
    # 60 cm yuvarlak bayrak tabela artık 40 cm sayfasında ölçü seçeneği; eski adresler oraya yönlenir
    import diller as _d
    birlesen = ('/yuvarlak-bayrak-tabela-60/  /yuvarlak-bayrak-tabela-40/  301\n'
                '/siparis/yuvarlak-bayrak-tabela-60/  /siparis/yuvarlak-bayrak-tabela-40/  301\n'
                # küçük/büyük ölçüler tek kartta (Karan Bey, 25 Ara 2026)
                + ''.join('/%s/  /%s/  301\n/siparis/%s/  /siparis/%s/  301\n' % (x, y, x, y) + ''.join('/%s/%s/  /%s/%s/  301\n/%s/siparis/%s/  /%s/siparis/%s/  301\n' % (d, fx, d, fy, d, x, d, y) for d in ['en'] + list(_d.DILLER))
                          for x, y, fx, fy in (('kare-yonlendirme-levhasi-buyuk', 'kare-yonlendirme-levhasi-kucuk', 'square-directional-sign-large', 'square-directional-sign-small'),
                                               ('kucuk-yuvarlak-bayrak-tabela', 'yuvarlak-bayrak-tabela-40', 'small-round-blade-sign', 'round-blade-sign-40cm'),
                                               ('yuvarlak-isikli-bayrak-tabela-kucuk', 'yuvarlak-isikli-bayrak-tabela-orta', 'round-illuminated-blade-sign-small', 'round-illuminated-blade-sign-medium'),
                                               ('buyuk-asma-magaza-tabelasi', 'asma-magaza-tabelasi', 'large-hanging-shop-sign', 'hanging-shop-sign')))
                + ''.join('/%s/round-blade-sign-60cm/  /%s/round-blade-sign-40cm/  301\n' % (d, d)
                          for d in ['en'] + list(_d.DILLER))
                + ''.join('/%s/siparis/yuvarlak-bayrak-tabela-60/  /%s/siparis/yuvarlak-bayrak-tabela-40/  301\n' % (d, d)
                          for d in ['en'] + list(_d.DILLER)))
    yaz('%s/_redirects' % DIST, yonlendir + birlesen + oku('%s/_redirects' % DIST).rstrip('\n') + '\n/projeler/*  /galeri/  301\n')


def ic_baglanti_kontrol():
    eksik = set()
    for kok, _, fs in os.walk(DIST):
        for f in fs:
            if not f.endswith('.html'):
                continue
            for h in re.findall(r'href="(/[^"#?]*)', oku(os.path.join(kok, f))):
                if h.startswith('//') or '.' in h.rsplit('/', 1)[-1]:
                    if os.path.splitext(h)[1] and not os.path.exists(DIST + h):
                        eksik.add(h)
                    continue
                if not (os.path.exists(DIST + h.rstrip('/') + '/index.html') or os.path.exists(DIST + h) or h == '/'):
                    eksik.add(h)
    return eksik


# ---------- ürün sayfaları: Product + Offer yapısal verisi (fiyat her derlemede siparis/src/fiyatlar.json'dan okunur) ----------
URUN_SEMA = {  # sayfa yolu -> hesaplayıcı kodu (None: sabit fiyat content/fiyatlar.json'dan)
    'sticker-baski': 'sticker-etiket-baski', 'seffaf-sticker-baski': 'sticker-etiket-baski', 'logo-sticker-baski': 'sticker-etiket-baski',
    'folyo-baski': 'folyo-baski', 'branda-baski': 'branda-baski', 'one-way-vision': 'one-way-vision-baski', 'folyo-yazi-kesim': 'folyo-yazi-kesim',
    'foreks-baski': 'foreks-baski', 'fotoblok-baski': 'fotoblok-baski', 'afis-baski': 'afis-baski', 'kartvizit-baski': 'kartvizit-baski',
    'poster-baski': 'poster-baski', 'mesh-branda': 'mesh-baski', 'soguk-dtf-baski': 'soguk-dtf-baski', 'sicak-dtf-baski': 'sicak-dtf-baski',
    'duvar-kagidi-baski': 'duvar-kagidi-baski', 'davetiye-baski': 'davetiye-baski', 'roll-up-baski': None, 'dekupe-figur': None}
URUN_SEMA.update({k: k for k, u in json.load(open('siparis/src/fiyatlar.json', encoding='utf-8'))['urunler'].items() if u.get('tur') == 'hazir' and '/%s/' % k not in hizmetler.kapali_oku()})


def urun_fiyat_sayi(u):
    """(en düşük fiyat KDV hariç, birim, 'den mi) — baslangic_fiyati ile aynı mantık."""
    t = u['tur']
    if t in ('rulo', 'duvar'):
        f = [m['m2'] for m in u.get('malzemeler', []) if isinstance(m.get('m2'), (int, float)) and m['m2'] > 0]
        return (min(f), 'MTK', len(set(f)) > 1) if f else None
    if t == 'yazi':
        return (min(k['m2'] for k in u['kademeler']), 'MTK', True)
    if t == 'dtf':
        return (u['metre_fiyat'], 'MTR', False) if u.get('metre_fiyat') else (u['tabaka']['fiyat'], 'tabaka', False)
    if t in ('kartvizit', 'davetiye'):
        p = u['paketler'][0]
        return (min(v for k, v in p.items() if k in ('tek', 'cift')), 'paket', True)
    if t == 'hazir':
        ol = [o['birim'] for o in u.get('olculer') or []]
        return (min(ol or [u['birim']]), 'adet', len(set(ol)) > 1)
    return None


KISACA_STIL = ('<style>.kisaca{margin:18px 0 4px;border:1px solid var(--line,#CED2C8);border-radius:12px;background:#fff}'
               '.kisaca caption{caption-side:top;text-align:left;font-weight:600;padding:10px 0 6px;font-size:15px}'
               '.kisaca{width:100%;border-collapse:separate;font-size:15px}.kisaca th,.kisaca td{padding:8px 0;border-bottom:1px solid var(--line,#CED2C8);vertical-align:top;text-align:left}'
               '.conf>.kisaca{order:1}.kisaca tr:last-child th,.kisaca tr:last-child td{border-bottom:0}.kisaca th{width:38%;font-weight:500;color:var(--mute,#5A6E5D);padding-left:14px;padding-right:12px}.kisaca td{padding-right:14px}</style>')


def kisaca_satirlari(yol, kod, F, C, G):
    """Ürün sayfası 'Kısaca' kutusu: fiyat, en az sipariş, ölçü, teslim, malzeme — hepsi fiyat dosyasından."""
    def tl(x):
        return ('{:,.0f}'.format(x)).replace(',', '.') + ' ₺'
    asgari = '%s + KDV' % ('{:,.2f}'.format(G['asgari_baski']).replace(',', 'X').replace('.', ',').replace('X', '.') + ' ₺')  # Türkiye: KDV hariç tek fiyat (17 Ara 2026)
    std = 'Dosya ve ödeme onayından sonra 1–2 iş gününde kargoda'
    if not kod:
        if yol == 'roll-up-baski':
            return [('Fiyat', '%s + KDV (85 × 200 cm, mekanizma ve çanta dahil)' % tl(C['rollup'])), ('Teslim', std)]
        return [('Fiyat', "%s'den başlar (KDV dahil); ölçüye ve kesime göre değişir" % tl(C['dekupe'])), ('Teslim', 'Ölçüye göre; sipariş onayında bildirilir')]
    u = F[kod]
    t = u['tur']
    if t == 'hazir':
        renkler = u.get('renkler') or []
        ozel_renk = {r: [o['ad'] for o in u.get('olculer') or [] if r in (o.get('renkler') or renkler)] for r in renkler}  # yalnız bir ölçüde olan renk ölçüsüyle yazılır
        renkler = [r if len(ozel_renk[r]) in (0, len(u.get('olculer') or [])) else '%s (yalnız %s)' % (r, ', '.join(ozel_renk[r])) for r in renkler]
        satir = [('Fiyat', baslangic_fiyati(u)), ('Ölçü', u.get('olcu', '')), ('Renk', (' / ' if any(',' in r for r in renkler) else ', ').join(renkler))]
        # Baskısız ürünlerde (harf panosu, fiyat etiketi, masa numarası...) genel "UV DTF" satırı yazılmaz; malzemesi
        # farklı olanlarda genel "toz boyalı alüminyum" da yazılmaz, doğrusu sayfadaki "Malzeme ve üretim" sorusunda (26 Ara 2026)
        ozel = next((x['m'] for x in u.get('bilgi', []) if x['b'].startswith('Malzeme')), '')
        baskili = u.get('icerik') is not False
        if u.get('grup') == 'isikli':
            satir.append(('Malzeme', 'Alüminyum gövde, akrilik yüzey, LED aydınlatma'))
        elif baskili or not ozel or ozel.startswith('Toz boyalı alüminyum'):
            satir.append(('Malzeme', 'Toz boyalı alüminyum'))
        if baskili:
            satir.append(('Baskı', 'Yazı, sembol veya logo UV DTF ile basılır'))
        return satir + [('Teslim', hazir_sure(u, 'tablo'))]
    bf = baslangic_fiyati(u).replace("'den", "'den başlar")
    satir = [('Birim fiyat' if t in ('rulo', 'yazi', 'dtf', 'duvar') else 'Fiyat', bf)]
    if t in ('kartvizit', 'davetiye'):
        p = u['paketler'][0]
        satir.append(('En az sipariş', '%s adet (%s + KDV)' % (p['adet'], tl(min(p['tek'], p['cift'])))))
    else:
        satir.append(('En az sipariş', asgari))
    if t == 'rulo':
        if u.get('max_boy'):
            olcu = 'Tek parça en fazla %s × %s cm' % (u['net_en'], u['max_boy'])
        elif u.get('kesim'):
            olcu = 'Her sticker en az %s cm; en fazla %s adet. Genişlik en fazla %s cm' % (u['kesim']['min_cm'], u['kesim']['max_adet'], u['net_en'])
        else:
            olcu = 'Bir kenar en fazla %s cm, diğer kenar en fazla %s metre' % (u['net_en'], G['tek_parca_max_boy'] // 100)
    elif t == 'yazi':
        olcu = 'Harf yüksekliği en az %s cm; tek parça yazının yüksekliği en fazla %s cm, uzunluğu en fazla %s metre' % (min(k['min_harf'] for k in u['kademeler']), u['max_en'], G['tek_parca_max_boy'] // 100)
    elif t == 'dtf':
        olcu = ('Tek parça en fazla %s × %s cm; en küçük tasarım %s cm' % (u['tabaka']['en'], u['tabaka']['boy'], u['min_cm'])) if u.get('tabaka') else \
               ('Genişlik en fazla %s cm, uzunluk en fazla %s metre; en küçük tasarım %s cm' % (u['rulo_en'], G['tek_parca_max_boy'] // 100, u['min_cm']))
    elif t == 'duvar':
        olcu = 'Duvarınızın ölçüsünde; kenarlar en fazla %s metre' % (G['tek_parca_max_boy'] // 100)
    elif t == 'kartvizit':
        olcu = u.get('olcu', '')
    elif t == 'davetiye':
        o = u['olcu']
        olcu = '%s × %s cm' % (('%g' % (o['en'] / 10)), ('%g' % (o['boy'] / 10)))
    else:
        olcu = ''
    if olcu:
        satir.append(('Ölçü', olcu))
    if u.get('kargo_yok'):
        tes = "1–2 iş gününde hazır; Kadıköy'deki atölyemizden teslim ya da nakliye (kargoyla gönderilmez)"
    elif t == 'davetiye':
        tes = 'Onaydan sonra %s iş gününde kargoda' % u.get('uretim_is_gunu', 3)
    elif t == 'duvar':
        tes = 'Malzeme siparişinize özel alınır; teslim süresi sipariş onayında bildirilir'
    elif t == 'kartvizit':
        tes = std + '; kargo ücretsiz'
    else:
        tes = std
    if u.get('laminasyon') and not u.get('kargo_yok'):
        tes += '. Laminasyonlu işlerde süre sipariş onayında bildirilir'
    satir.append(('Teslim', tes))
    if u.get('malzemeler'):
        satir.append(('Malzeme', ', '.join(m['ad'] for m in u['malzemeler'])))
    elif u.get('kagit'):
        satir.append(('Malzeme', u['kagit']))
    return satir


def kisaca_ekle(s, satir):
    """Kutuyu hesaplayıcının altına, sayfadaki teknik tablonun hemen önüne koyar; sayfanın üst kısmı değişmez."""
    if 'class="spec kisaca"' in s:
        return s
    tablo = '<table class="spec kisaca"><caption>Kısaca</caption><tbody>%s</tbody></table>' % ''.join(
        '<tr><th scope="row">%s</th><td>%s</td></tr>' % (E(a), E(b)) for a, b in satir)
    yer = -1
    c = s.find('class="sp-cerceve"')
    if c >= 0:
        n = s.find('</noscript></div>', c)
        yer = n + len('</noscript></div>') if n >= 0 else -1
    if yer < 0:
        yer = s.find('<table class="spec">')
    if yer < 0:
        h = s.find('</h1>')
        if h < 0:
            return s
        pk = s.find('</p>', h)
        yer = pk + 4 if 0 <= pk < h + 900 else h + 5
    s = s[:yer] + tablo + s[yer:]
    return s.replace('</head>', KISACA_STIL + '</head>', 1)


def urun_semalari():
    F = js('siparis/src/fiyatlar.json')['urunler']
    F_genel = js('siparis/src/fiyatlar.json')['genel']
    C = js('content/fiyatlar.json')
    taban = 'https://www.istanbulprintlab.com'
    for yol, kod in URUN_SEMA.items():
        f = '%s/%s/index.html' % (DIST, yol)
        if not os.path.exists(f):
            continue
        s = open(f, encoding='utf-8').read()
        if kod:
            if kod not in F:
                continue
            r = urun_fiyat_sayi(F[kod])
        elif yol == 'roll-up-baski':
            r = (C.get('rollup'), 'adet', False)
        else:
            r = ((C.get('dekupe') or 0) / 1.2, 'adet', True)  # fiyat KDV dahil girilir (2 Ocak 2027)
        if not r or not r[0]:
            continue
        fiyat, birim, den = r
        kmp_bitis = None
        if kod:
            fiyat, kmp_bitis, kmp_bas = kampanya.sema_fiyati(kod, fiyat)
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S)
        ad = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h1.group(1))).strip() if h1 else yol
        ac = re.search(r'<meta name="description" content="([^"]*)"', s)
        gr = re.search(r'<meta property="og:image" content="([^"]*)"', s)
        kdv = 1 + F_genel.get('kdv_orani', 0.2)
        fiyat_kdvli = round(fiyat * kdv, 2)
        ps = {'@type': 'UnitPriceSpecification', 'price': '%.2f' % fiyat_kdvli, 'priceCurrency': 'TRY', 'valueAddedTaxIncluded': True}
        if birim in ('MTK', 'MTR'):
            ps['unitCode'] = birim
            ps['unitText'] = 'm²' if birim == 'MTK' else 'metre'
            ps['referenceQuantity'] = {'@type': 'QuantitativeValue', 'value': 1, 'unitCode': birim}
        else:
            ps['unitText'] = birim
        teklif = {'@type': 'Offer', 'url': '%s/%s/' % (taban, yol), 'priceCurrency': 'TRY', 'price': '%.2f' % fiyat_kdvli,
                  'availability': 'https://schema.org/InStock', 'seller': {'@id': taban + '/#isletme'}, 'priceSpecification': ps}
        if kmp_bitis:
            teklif['priceValidUntil'] = kmp_bitis
            teklif['validFrom'] = kmp_bas  # Google: indirimin başladığı gün (Search Console 'validFrom' önerisi); kampanya yoksa uydurma tarih yazılmaz
        teklif.update(tr_kargo_iade(F.get(kod) if kod else ({'kargo_yok': True} if 'dekupe' in yol else F.get('roll-up-baski') if yol == 'roll-up-baski' else None), F_genel, fiyat_kdvli if birim not in ('MTK', 'MTR') else 0))
        if kod and birim in ('MTK', 'MTR', 'tabaka'):
            teklif['eligibleTransactionVolume'] = {'@type': 'PriceSpecification', 'minPrice': '%.2f' % round(F_genel['asgari_baski'] * kdv, 2),
                                                   'priceCurrency': 'TRY', 'valueAddedTaxIncluded': True}
        sema = {'@context': 'https://schema.org', '@type': 'Product', 'name': html.unescape(ad), 'brand': {'@type': 'Brand', 'name': 'IstanbulPrintLab'},
                'url': '%s/%s/' % (taban, yol), 'offers': teklif}
        if kod:
            sema['sku'] = kod
        elif 'roll-up' in yol or 'dekupe' in yol:
            sema['sku'] = 'roll-up-baski' if 'roll-up' in yol else 'dekupe-figur'
        if ac:
            sema['description'] = html.unescape(ac.group(1))
        gi = urun_gorseli(s, kod) or (gr.group(1) if gr else None)
        tb = re.search(r'<div class="thumbs".*?</div>', s, re.S)
        ek_g = [x if x.startswith('http') else taban + x for x in re.findall(r'data-src="([^"]+)"', tb.group(0))] if tb else []
        gl = list(dict.fromkeys(([gi] if gi else []) + ek_g))[:6]  # Google: ürünün en az üç fotoğrafı
        if gl:
            sema['image'] = gl if len(gl) > 1 else gl[0]
        # sayfada elle yazılmış (eski fiyatlı) Product bloğu varsa kaldır, güncelini ekle
        s = re.sub(r'<script type="application/ld\+json">\s*\{[^<]*?"@type":\s*"Product"[^<]*?</script>\n?', '', s)
        s = s.replace('</head>', '<script type="application/ld+json">%s</script>\n</head>' % json.dumps(sema, ensure_ascii=False), 1)
        if not (kod and F[kod].get('kisaca') is False):  # takvimde aynı bilgiler sayfanın kendi tablosunda
            s = kisaca_ekle(s, kisaca_satirlari(yol, kod, F, C, F_genel))
        open(f, 'w', encoding='utf-8').write(s)


def tr_kargo_iade(urun, G, fiyat=0):
    """Türkiye ürün teklifine kargo bilgisi (teslimat-ve-kargo ve iade-ve-degisim sayfalarıyla aynı kurallar).
    Kargoyla gönderilmeyen ürünlerde (foreks, fotoblok) kargo satırı yazılmaz."""
    # İade politikası bilerek eklenmedi: Google'da "iade yok" etiketi güveni düşürür (ChatGPT ve Gemini danışması, 15 Ara 2026)
    ek = {}
    if urun is not None and urun.get('kargo_yok'):
        return ek
    gun = lambda a, b: {'@type': 'QuantitativeValue', 'minValue': a, 'maxValue': b, 'unitCode': 'DAY'}
    hz = gun(1, int(urun.get('sure') or 3)) if urun is not None and (urun.get('sure') or urun.get('tur') == 'hazir') else gun(1, 2)  # hazır üründe sayfada yazan süre
    if urun is not None and (urun.get('kargo_hep_ucretsiz') or fiyat >= G.get('kargo_ucretsiz_esik', 3000)):  # tek adedi eşiği geçen ürün de ücretsiz gider  # kartvizit ve roll-up: hesaplayıcıda kargo her tutarda ücretsiz (motor.js ile aynı kural)
        return dict(ek, shippingDetails={'@type': 'OfferShippingDetails', 'shippingRate': {'@type': 'MonetaryAmount', 'value': '0.00', 'currency': 'TRY'},
                                         'shippingDestination': {'@type': 'DefinedRegion', 'addressCountry': 'TR'},
                                         'deliveryTime': {'@type': 'ShippingDeliveryTime', 'handlingTime': hz, 'transitTime': gun(1, 3)}})
    ek['shippingDetails'] = {'@type': 'OfferShippingDetails',
                             'shippingRate': {'@type': 'MonetaryAmount', 'value': '%.2f' % G.get('kargo_ucreti', 200), 'currency': 'TRY'},
                             'shippingDestination': {'@type': 'DefinedRegion', 'addressCountry': 'TR'},
                             'deliveryTime': {'@type': 'ShippingDeliveryTime', 'handlingTime': hz, 'transitTime': gun(1, 3)},
                             'description': 'Türkiye içi: KDV dahil %s ₺ ve üzeri siparişlerde kargo ücretsiz, altında %s ₺.' % (
                                 format(int(G.get('kargo_ucretsiz_esik', 3000)), ',').replace(',', '.'), int(G.get('kargo_ucreti', 200)))}
    return ek


def urun_gorseli(s, kod):
    """Ürün yapısal verisi için ürünün kendi görseli: ana sayfa kart görseli, yoksa sayfanın ana galeri görseli."""
    if kod and os.path.exists('%s/img/urun/%s-720.jpg' % (DIST, kod)):
        return 'https://www.istanbulprintlab.com/img/urun/%s-720.jpg' % kod
    m = re.search(r'<img[^>]*class="gal-main[^"]*"[^>]*\ssrc="([^"]+)"', s)
    if m:
        u = m.group(1)
        return u if u.startswith('http') else 'https://www.istanbulprintlab.com' + u
    return None


YD_BIRIM = {'MTK': ('MTK', 'm²'), 'MTR': ('MTR', 'metre')}


def yabanci_urun_semalari():
    """Yabancı dil ürün sayfaları: kendi dilinde Product verisi. Yurt dışı fiyat kuralı: Türkiye KDV hariç fiyatı x1,2, KDV yok (ana sayfa kartlarıyla aynı)."""
    F = js('siparis/src/fiyatlar.json')['urunler']
    C = js('content/fiyatlar.json')
    taban = 'https://www.istanbulprintlab.com'
    n = 0
    for f in glob.glob('%s/*/*/index.html' % DIST):
        dil = f.split('/')[-3]
        if dil not in ('en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa'):
            continue
        s = open(f, encoding='utf-8').read()
        if '"@type": "Product"' in s or '"@type":"Product"' in s:
            continue
        m = re.search(r'<link rel="alternate" hreflang="tr" href="%s/([^"]+)/">' % re.escape(taban), s)
        if not m or m.group(1) not in URUN_SEMA:
            continue
        yol, kod = m.group(1), URUN_SEMA[m.group(1)]
        if kod:
            if kod not in F:
                continue
            r = urun_fiyat_sayi(F[kod])
        elif yol == 'roll-up-baski':
            r = (C.get('rollup'), 'adet', False)
        else:
            r = ((C.get('dekupe') or 0) / 1.2, 'adet', True)  # fiyat KDV dahil girilir (2 Ocak 2027)
        if not r or not r[0]:
            continue
        fiyat, birim, den = r
        kmp_bitis = None
        if kod:
            fiyat, kmp_bitis, kmp_bas = kampanya.sema_fiyati(kod, fiyat)
        yd = round(fiyat * 1.2, 2)
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S)
        ac = re.search(r'<meta name="description" content="([^"]*)"', s)
        url = re.search(r'<link rel="canonical" href="([^"]*)"', s).group(1)
        ps = {'@type': 'UnitPriceSpecification', 'price': '%.2f' % yd, 'priceCurrency': 'TRY', 'valueAddedTaxIncluded': False}
        if birim in YD_BIRIM:
            ps['unitCode'], ps['unitText'] = YD_BIRIM[birim]
            ps['referenceQuantity'] = {'@type': 'QuantitativeValue', 'value': 1, 'unitCode': birim}
        else:
            ps['unitText'] = birim
        sema = {'@context': 'https://schema.org', '@type': 'Product', 'inLanguage': dil,
                'name': html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h1.group(1))).strip()) if h1 else yol,
                'brand': {'@type': 'Brand', 'name': 'IstanbulPrintLab'}, 'url': url,
                'offers': {'@type': 'Offer', 'url': url, 'priceCurrency': 'TRY', 'price': '%.2f' % yd, 'availability': 'https://schema.org/InStock',
                           'seller': {'@id': taban + '/#isletme'}, 'priceSpecification': ps, **({'priceValidUntil': kmp_bitis, 'validFrom': kmp_bas} if kmp_bitis else {}),
                           'shippingDetails': {'@type': 'OfferShippingDetails', 'shippingDestination': {'@type': 'DefinedRegion', 'name': 'Worldwide'},
                                               'description': 'International shipping is paid by the buyer and quoted separately.'}}}
        if ac:
            sema['description'] = html.unescape(ac.group(1))
        gi = urun_gorseli(s, kod)
        if gi:
            sema['image'] = gi
        s = s.replace('</head>', '<script type="application/ld+json">%s</script>\n</head>' % json.dumps(sema, ensure_ascii=False), 1)
        open(f, 'w', encoding='utf-8').write(s)
        n += 1
    return n


def llms_txt():
    """Site köküne yapay zekâ asistanları için tek sayfalık sade özet (fiyatlar her derlemede güncel dosyadan)."""
    import diller
    F = js('siparis/src/fiyatlar.json')
    C = js('content/fiyatlar.json')
    G = F['genel']
    taban = 'https://www.istanbulprintlab.com'
    def tl(x):
        return ('{:,.0f}'.format(x)).replace(',', '.') + ' TL'
    birimler = {'MTK': 'm²', 'MTR': 'metre', 'tabaka': 'tabaka', 'paket': 'paket', 'adet': 'adet'}
    urunler = []
    for yol, kod in URUN_SEMA.items():
        f = '%s/%s/index.html' % (DIST, yol)
        if not os.path.exists(f):
            continue
        if kod:
            if kod not in F['urunler']:
                continue
            r = urun_fiyat_sayi(F['urunler'][kod])
        elif yol == 'roll-up-baski':
            r = (C.get('rollup'), 'adet', False)
        else:
            r = ((C.get('dekupe') or 0) / 1.2, 'adet', True)  # fiyat KDV dahil girilir (2 Ocak 2027)
        if not r or not r[0]:
            continue
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', open(f, encoding='utf-8').read(), re.S)
        ad = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h1.group(1))).strip()) if h1 else yol
        urunler.append('- [%s](%s/%s/): %s / %s%s' % (ad, taban, yol, tl(round(r[0] * 1.2, 2)), birimler.get(r[1], r[1]), ' (en düşük fiyat; seçeneğe göre değişir)' if r[2] else ''))
    # İngilizce sayfalar: baskı/tabela, hazır ürünler ve firma bilgileri ayrı başlıkta; bütün dillerde olmayan sayfada hangi dilde olduğu yazar
    BILGI = ('about', 'business-customers', 'shipping-and-payment', 'pre-information-form')
    ATLA = ('privacy', 'order-status', 'projects', 'siparis', 'odeme', 'search', 'guides')
    en_urunler, en_hazir, en_bilgi = [], [], []
    for f in sorted(glob.glob('%s/en/*/index.html' % DIST)):
        t, k = open(f, encoding='utf-8').read(), f.split('/')[-2]
        if re.search(r'<meta name="robots" content="[^"]*noindex', t) or k in ATLA:
            continue
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', t, re.S)
        if not h1:
            continue
        ad = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h1.group(1))).strip())
        var = [d for d in diller.DILLER if os.path.exists('%s/%s/%s/index.html' % (DIST, d, k))]
        ek = '' if len(var) == len(diller.DILLER) else ' (English only)' if not var else ' (also in %s)' % ', '.join({'ru': 'Russian', 'ar': 'Arabic', 'de': 'German', 'fr': 'French', 'es': 'Spanish', 'it': 'Italian', 'ur': 'Urdu', 'fa': 'Persian'}[d] for d in var)
        satir = '- [%s](%s/en/%s/)%s' % (ad, taban, k, ek)
        tr = re.search(r'<link rel="alternate" hreflang="tr(?:-TR)?" href="%s/([^"/]*)/">' % re.escape(taban), t)
        u = F['urunler'].get(tr.group(1)) if tr else None
        kod = URUN_SEMA.get(tr.group(1)) if tr else None
        r = urun_fiyat_sayi(F['urunler'][kod]) if kod in F['urunler'] else None
        if r and r[0]:  # yurt dışı fiyatı = KDV'siz Türkiye fiyatı × 1,2
            satir += ': from %s TRY / %s' % ('{:,.0f}'.format(r[0] * 1.2), {'MTK': 'm²', 'MTR': 'metre', 'tabaka': 'sheet', 'paket': 'pack', 'adet': 'piece'}.get(r[1], r[1]))
        (en_bilgi if k in BILGI else en_hazir if u and u.get('tur') == 'hazir' else en_urunler).append(satir)
    teklif = []
    for yol, ad in (('pirinc-tabela', 'Pirinç tabela'), ('rulo-etiket-baski', 'Rulo etiket baskı'), ('ofis-cam-filmi', 'Ofis cam filmi ve kumlama folyo'),
                    ('yilbasi-ayakli-fotoblok', 'Yılbaşı ayaklı fotoblok (AVM ve mağazalar)'), ('yonlendirme-tabelalari', 'Yönlendirme tabelaları'), ('otel-tabelalari', 'Otel tabelaları'), ('folyo-kaplama', 'Folyo kaplama'), ('cam-yazisi-uygulama', 'Cam yazısı uygulama')):
        if os.path.exists('%s/%s/index.html' % (DIST, yol)):
            bas = {'ofis-cam-filmi': 'cam_filmi_baslangic', 'pirinc-tabela': 'pirinc_baslangic'}.get(yol)
            teklif.append('- [%s](%s/%s/)%s' % (ad, taban, yol, ": %s ₺'den başlar, KDV dahil" % '{:,}'.format(js('content/fiyatlar.json')[bas]).replace(',', '.') if bas else ''))
    # Rehber makaleleri: dizine açık her /rehber/ sayfası, H1 başlığıyla (elle liste tutulmuyor, yeni makale eklenince kendiliğinden girer)
    REHBER_SIRA = ['greenguard-gold-cocuk-odasi-duvar-kagidi', '3m-mi-oracal-mi-folyo-omru', 'one-way-vision-nedir',
                   'ofis-cami-kumlama-mi-baskili-film-mi', 'iyi-branda-baski-nasil-anlasilir', 'branda-mi-mesh-mi', 'sticker-mi-folyo-baski-mi']
    rehberler = []
    for f in sorted(glob.glob('%s/rehber/*/index.html' % DIST),
                    key=lambda f: (REHBER_SIRA.index(f.split('/')[-2]) if f.split('/')[-2] in REHBER_SIRA else len(REHBER_SIRA), f)):
        t = open(f, encoding='utf-8').read()
        if re.search(r'<meta name="robots" content="[^"]*noindex', t):
            continue
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', t, re.S)
        if not h1:
            continue
        ad = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h1.group(1))).strip())
        rehberler.append('- [%s](%s/rehber/%s/)' % (ad, taban, f.split('/')[-2]))
    # İngilizce rehber makaleleri (yabancı ziyaretçiler ve yapay zekâ asistanları /en/llms.txt'i okuyor):
    # adresi yabanci_rehber.AD haritasından, başlığı İngilizce sözlükten alınır
    en_rehberler = []
    try:
        _en_sozluk = json.load(open('ceviri_tr/rehber/en.json', encoding='utf-8'))
    except Exception:
        _en_sozluk = {}
    for satir in rehberler:
        tr_ad = satir[satir.index('](') + 2:].rstrip(')').rstrip('/').split('/')[-1]
        tr_baslik = satir[satir.index('[') + 1:satir.index('](')]
        en_ad, en_baslik = yabanci_rehber.AD.get(tr_ad), _en_sozluk.get(tr_baslik)
        if en_ad and en_baslik and os.path.exists('%s/en/guides/%s/index.html' % (DIST, en_ad)):
            en_rehberler.append('- [%s](%s/en/guides/%s/)' % (en_baslik, taban, en_ad))
    profiller = ['- Pinterest: https://www.pinterest.com/istanbulprintlab/', '- Trendyol mağazası: https://www.trendyol.com/magaza/istanbulprintlab-m-692531', '- Etsy: https://www.etsy.com/shop/IstanbulPrintLab', '- Shopier mağazası: https://www.shopier.com/istanbulprintlab']
    metin = '\n'.join([
        '# IstanbulPrintLab',
        '',
        "> İstanbul Kadıköy'de dijital baskı atölyesi. Sticker, etiket, folyo, branda, afiş, poster, foreks, fotoblok, one way vision, duvar kağıdı, kartvizit, davetiye ve DTF baskı yapar. Müşteri sitede ürünü seçer, ölçüsünü yazar, fiyatı anında görür ve kartla öder; baskı dosyasını sipariş verirken yükler ya da ödemeden sonra gönderir.",
        '',
        "- Kadıköy, İstanbul'da baskı merkezi. 10 dilde hizmet: Türkçe, İngilizce, Rusça, Arapça, Almanca, Fransızca, İspanyolca, İtalyanca, Urduca, Farsça.",
        '- Türkiye geneline kargo ve dünya geneline gönderim. Kargoyla gönderilmeyen ürünler (foreks, fotoblok, teşhir vitrini, mobilya) Kadıköy\'deki atölyeden teslim alınır ya da nakliyeyle gönderilir.',
        '',
        '## Nasıl sipariş verilir',
        '- Ürünü seçin, ölçüyü yazın. Fiyat anında ekranda görünür. Baskı dosyası sipariş verirken yüklenir ya da ödemeden sonra gönderilir.',
        '- Site dosyanın baskıya uygun olup olmadığını hemen söyler. Uygun değilse yeni dosya yüklenir ya da WhatsApp\'tan yardım istenir.',
        '- Ödeme kartla (PayTR, 3D Secure, taksit seçenekli; Türk lirası, ABD doları veya euro) ya da havale/EFT ile yapılır.',
        "- Standart işler dosya ve ödeme onayından sonra 1–2 iş gününde kargoya verilir. Laminasyonlu işler, davetiye ve büyük işlerde süre ürün sayfasında yazar.",
        '',
        '## Fiyat kuralları',
        '- Tüm fiyatlar KDV dahildir (ürün sayfaları, hesaplayıcı, sepet ve ödeme).',
        '- En az sipariş tutarı KDV dahil %s.' % tl(round(G['asgari_baski'] * 1.2, 2)),
        '- Kargo: KDV dahil %s altındaki siparişlerde %s; %s ve üzerinde ücretsiz (%s m²\'ye kadar). Kartvizitte kargo her zaman ücretsiz. Foreks, fotoblok, teşhir vitrinleri ve mobilyalar kargoyla gönderilmez; atölyeden teslim veya nakliye.' % (tl(G['kargo_ucretsiz_esik']), tl(G['kargo_ucreti']), tl(G['kargo_ucretsiz_esik']), G['kargo_max_m2']),
        "- Tüm Mimaki baskılarda Japonya'dan orijinal Mimaki CS250 mürekkep kullanılır; GREENGUARD Gold sertifikalı (no. 187835-420, 27 Mart 2027'ye kadar geçerli). UV DTF bu sertifikanın kapsamında değildir.",
        '- Makineler: Mimaki CJV200-160B baskı-kesim makinesi ve profesyonel Mimaki UV DTF makinesi. Folyolar: Oracal ve 3M. Laminasyon filmleri: Oracal Oraguard 290 (dökme) ve Oraguard 215.',
        '- Büyük ölçekli tabela ve cephe işleri kardeş markamız Reklamİstanbul tarafından yapılır: https://www.reklamistanbul.com.tr/',
        '',
        '## Rehberler (sık sorulan sorulara net cevaplar)',
    ] + rehberler + [
        '',
        '## Ürünler ve başlangıç fiyatları (KDV dahil)',
    ] + urunler + [
        '',
        '## Ölçüye göre teklifle yapılan işler',
    ] + teklif + [
        '',
        '## İletişim',
        "- Atölye: Dispanser Sk. No:50/A, Fikirtepe Mah., Kadıköy / İstanbul",
        '- Telefon ve WhatsApp: +90 532 523 73 64',
        '- E-posta: info@istanbulprintlab.com',
        '- Çalışma saatleri: Pazartesi–Cumartesi 09:00–19:00',
        '- Instagram: https://www.instagram.com/istanbulprintlab',
    ] + profiller + [
        '- Google İşletme Profili (harita ve yorumlar): https://maps.google.com/?cid=11540116692720624947',
        '- Site: %s/' % taban,
        '- English version of this file: %s/en/llms.txt' % taban,
        '',
        '---',
        '',
        '# IstanbulPrintLab (English)',
        '',
        "> A print shop in Kadıköy, Istanbul, Türkiye. We print stickers, labels, printed vinyl, PVC banners, mesh banners, posters, foam boards, rigid display boards, one way vision window film, wallpaper, business cards, invitations and DTF transfers in our own workshop.",
        '',
        '- Service in 10 languages: Turkish, English, Russian, Arabic, German, French, Spanish, Italian, Urdu and Persian. Each language has its own pages: %s/en/, /ru/, /ar/, /de/, /fr/, /es/, /it/, /ur/, /fa/.' % taban,
        '- We ship across Türkiye and worldwide. Foam boards, rigid boards, display cases and furniture are not shipped abroad; they are collected from our workshop in Kadıköy or delivered within Türkiye by freight.',
        '- Standard print jobs ship 1–2 business days after the file and payment are approved. Delivery time abroad depends on the country and the carrier.',
        '',
        '## How to order',
        '- Choose a product, type your size and upload your print file. The price appears right away.',
        '- The site checks whether the file is good enough to print. If it is not, upload a new file or ask us on WhatsApp.',
        '',
        '## How prices work',
        '- Turkish prices on the Turkish pages are shown including VAT (KDV). Minimum order: %s including VAT.' % tl(round(G['asgari_baski'] * 1.2, 2)),
        '- Orders shipped outside Türkiye: prices are 20% above the Turkish price without VAT, shown in euros and US dollars at the daily rate of the Central Bank of the Republic of Türkiye (TCMB). VAT is added only if it applies.',
        '- International shipping is paid by the buyer. We find the cheapest suitable carrier and tell you the shipping cost before you pay.',
        '- We print with original Mimaki ink certified GREENGUARD Gold.',
        '',
        '## Guides (clear answers to the questions customers ask most; each guide exists in all nine foreign languages, e.g. /ru/guides/banner-or-mesh/)',
    ] + en_rehberler + [
        '',
        '## Printing and signs (each page exists in all nine foreign languages at the same address, e.g. /ru/stickers/, unless marked)',
    ] + en_urunler + [
        '',
        '## Ready-made products (signs, letter boards, displays, café furniture; prices in Turkish lira, shown in euros and dollars on the site)',
    ] + en_hazir + [
        '',
        '## About the company, shipping and payment',
    ] + en_bilgi + [
        '',
        '## Contact',
        '- Workshop: Dispanser Sk. No:50/A, Fikirtepe Mah., Kadıköy / Istanbul, Türkiye',
        '- Phone and WhatsApp: +90 532 523 73 64',
        '- Email: info@istanbulprintlab.com',
        '- Opening hours: Monday–Saturday 09:00–19:00 (GMT+3)',
        '- Google Business Profile (map and reviews): https://maps.google.com/?cid=11540116692720624947',
        '- Instagram: https://www.instagram.com/istanbulprintlab',
        '- Pinterest: https://www.pinterest.com/istanbulprintlab/',
        '- Etsy: https://www.etsy.com/shop/IstanbulPrintLab',
        '- Trendyol store: https://www.trendyol.com/magaza/istanbulprintlab-m-692531',
        '- Shopier store: https://www.shopier.com/istanbulprintlab',
        '',
    ])
    yaz('%s/llms.txt' % DIST, metin)
    # İngilizce ayrı dosya: yurt dışı ziyaretçiler ve yapay zekâ asistanları için (Türkçe kısmı olmadan)
    os.makedirs('%s/en' % DIST, exist_ok=True)
    yaz('%s/en/llms.txt' % DIST, metin[metin.index('# IstanbulPrintLab (English)'):].replace('# IstanbulPrintLab (English)', '# IstanbulPrintLab', 1)
        + '- Turkish version: %s/llms.txt\n' % taban)


def sss_ek_listesi(F, G):
    """Soru-cevabı olmayan sayfalar için rakamla cevap veren sorular (rakamlar fiyat dosyasından)."""
    def tl(x):
        return ('{:,.0f}'.format(x)).replace(',', '.') + ' ₺'

    def tlk(x):
        # paket fiyatları: yanlarında "+ KDV" olmadığı için kdv_dahil.py bunlara dokunmaz; KDV dahil tutar burada yazılır
        n = ('{:,.2f}'.format(round(x * 1.2, 2))).replace(',', 'X').replace('.', ',').replace('X', '.')
        return (n[:-3] if n.endswith(',00') else n) + ' ₺'
    std = 'Dosya ve ödeme onayından sonra 1–2 iş gününde kargoya verilir.'
    asg = 'En az sipariş tutarı %s ₺ + KDV.' % '{:,.2f}'.format(G['asgari_baski']).replace(',', 'X').replace('.', ',').replace('X', '.')
    L = {}
    y = F.get('folyo-yazi-kesim')
    if y:
        k = sorted(y['kademeler'], key=lambda x: -x['min_harf'])
        renk = [r['ad'] for r in y.get('renkler', []) if not r.get('teklif')]
        L['folyo-yazi-kesim'] = [
            ('Folyo yazı kesim fiyatı ne kadar?', 'Harfleri %s cm ve üstü olan yazılarda %s + KDV / m², %s–%s cm arası harflerde %s + KDV / m². Aktarma bandı fiyata dahildir. %s %s cm\'den küçük harfler ve el yazısı için bize yazın, size özel fiyat verelim.' % (
                k[0]['min_harf'], tl(k[0]['m2']), k[-1]['min_harf'], k[0]['min_harf'], tl(k[-1]['m2']), asg, k[-1]['min_harf'])),
            ('Hangi renkler var?', '%s. Altın, gümüş ve listede olmayan renkler için bize yazın.' % ', '.join(renk)),
            ('En büyük ne kadar olabilir?', 'Tek parça yazının yüksekliği en fazla %s cm, uzunluğu en fazla %s metre olabilir.' % (y['max_en'], G['tek_parca_max_boy'] // 100)),
            ('Kaç günde hazır olur?', std)]
    y = F.get('kartvizit-baski')
    if y:
        pk = '\n'.join('%s adet: tek yön %s, çift yön %s' % (p['adet'], tlk(p['tek']), tlk(p['cift'])) for p in y['paketler'])
        L['kartvizit-baski'] = [
            ('Kartvizit fiyatı ne kadar?', 'Fiyatlar KDV dahildir; selefon ve kargo dahildir.\n' + pk),
            ('Kendi tasarımımı yükleyebilir miyim?', 'Evet. Tasarımınızı PDF olarak yükleyin; aynı fiyatlarla basılır. Tasarımınız yoksa sitedeki 10 hazır şablondan birini seçip bilgilerinizi yazın.'),
            ('100 adet kartvizit bastırabilir miyim?', 'En az %s adet basıyoruz. Bir sonraki basamaklar: %s adet.' % (y['paketler'][0]['adet'], ' ve '.join(str(p['adet']) for p in y['paketler'][1:]))),
            ('Kartvizit ölçüsü kaç cm?', 'Standart kartvizit 8,5 × 5,5 cm\'dir. Dosyanızı her kenarda 3 mm taşma ile 9,1 × 6,1 cm hazırlayın. Boş PDF\'yi [ücretsiz baskı şablonları](/rehber/ucretsiz-baski-sablonlari/) sayfasından indirebilirsiniz.'),
            ('Kartvizit bastırmak için İstanbul\'a gelmem gerekir mi?', 'Hayır. Tasarımı ve ödemeyi siteden yaparsınız; kartvizitleriniz İstanbul\'a ve Türkiye\'nin her yerine ücretsiz kargoyla gelir.'),
            ('Hangi kağıda basılıyor?', '%s; ölçü %s.' % (y.get('kagit', ''), y.get('olcu', ''))),
            ('Kaç günde elime ulaşır?', std + ' Kargo ücretsizdir.')]
    y = F.get('soguk-dtf-baski')
    if y:
        L['soguk-dtf-baski'] = [
            ('UV DTF baskı fiyatı ne kadar?', '%s cm genişlikte metresi %s + KDV. %s' % (y['rulo_en'], tl(y['metre_fiyat']), asg)),
            ('UV DTF nedir, nereye yapışır?', 'Arka planı olmayan, yalnızca tasarımınızın basıldığı transfer sticker\'dır. Kupa, cam, şişe ve sert yüzeylere yapıştırılır, üstteki taşıyıcı film soyulur.'),
            ('En küçük ve en büyük ölçü nedir?', 'Genişlik en fazla %s cm, uzunluk en fazla %s metre. En küçük tasarım %s cm.' % (y['rulo_en'], G['tek_parca_max_boy'] // 100, y['min_cm'])),
            ('Kaç günde hazır olur?', std)]
    y = F.get('sicak-dtf-baski')
    if y and y.get('tabaka'):
        t = y['tabaka']
        L['sicak-dtf-baski'] = [
            ('Sıcak DTF baskı fiyatı ne kadar?', '%s × %s cm\'lik bir tabaka %s + KDV. %s' % (t['en'], t['boy'], tl(t['fiyat']), asg)),
            ('Nasıl uygulanır?', 'Ev ütüsüyle tişört, sweatshirt ve kumaşa uygulanır; pres makinesi gerekmez.'),
            ('En küçük ve en büyük ölçü nedir?', 'Tek parça en fazla %s × %s cm. En küçük tasarım %s cm.' % (t['en'], t['boy'], y['min_cm'])),
            ('Kaç günde hazır olur?', std)]
    y = F.get('davetiye-baski')
    if y:
        pk = '\n'.join('%s adet: tek yön %s, çift yön %s' % (p['adet'], tlk(p['tek']), tlk(p['cift'])) for p in y['paketler'])
        o = y['olcu']
        L['davetiye-baski'] = [
            ('Davetiye fiyatı ne kadar?', 'Fiyatlar KDV dahildir; zarf dahil değildir.\n' + pk),
            ('Davetiye ölçüsü nedir?', '%s × %s cm; yatay ya da dikey kullanılabilir.' % ('%g' % (o['en'] / 10), '%g' % (o['boy'] / 10))),
            ('Kendi tasarımımı yükleyebilir miyim?', 'Evet, PDF olarak yükleyin. Tasarımınız yoksa sitedeki hazır şablonlardan birini seçip bilgilerinizi yazın.'),
            ('Kaç günde hazır olur?', 'Onaydan sonra %s iş gününde kargoya verilir.' % y.get('uretim_is_gunu', 3))]
    L['pirinc-tabela'] = [
        ('Pirinç tabela fiyatı ne kadar?', "Pirinç tabela fiyatları %s ₺'den başlar (KDV dahil). Kesin fiyat ölçüye, yazıya ve logo işçiliğine göre değişir. Ölçüyü ve yazıyı WhatsApp'tan gönderin, size özel fiyat verelim." % '{:,}'.format(js('content/fiyatlar.json')['pirinc_baslangic']).replace(',', '.')),
        ('Hangi yerler için yapıyorsunuz?', 'Ofis, klinik, hukuk bürosu ve butik mağaza kapıları; isim tabelaları ve "Toplantı Odası" gibi yönlendirme tabelaları.'),
        ('Nerede üretiliyor?', "Kadıköy'deki atölyemizde, ölçünüze göre üretilir.")]
    return L


def rehber_article_semasi():
    """Elle yazılmış rehber sayfalarına Article yapısal verisi (üretilen rehberlerde zaten var)."""
    n = 0
    for f in sorted(glob.glob('%s/rehber/*/index.html' % DIST)):
        s = open(f, encoding='utf-8').read()
        if '"Article"' in s:
            continue
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S)
        ac = re.search(r'<meta name="description" content="([^"]*)"', s)
        kan = re.search(r'rel="canonical" href="([^"]*)"', s)
        if not (h1 and ac and kan):
            continue
        baslik = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', h1.group(1)))).strip()
        ld = {'@context': 'https://schema.org', '@type': 'Article', 'headline': baslik[:110],
              'description': html.unescape(ac.group(1)), 'mainEntityOfPage': kan.group(1),
              'inLanguage': 'tr',
              'author': {'@type': 'Organization', 'name': 'IstanbulPrintLab'},
              'publisher': {'@type': 'Organization', 'name': 'IstanbulPrintLab'}}
        ek = '<script type="application/ld+json">%s</script>\n' % json.dumps(ld, ensure_ascii=False).replace('<', '\\u003c')
        open(f, 'w', encoding='utf-8').write(s.replace('</head>', ek + '</head>', 1))
        n += 1
    return n


def sss_html_semasi():
    """Panelden düzenlenen sayfalarda <section data-sss> içindeki h3/p çiftlerinden FAQPage yapısal verisi (yazı değişince şema da değişir)."""
    n = 0
    for f in glob.glob('%s/*/index.html' % DIST):
        s = open(f, encoding='utf-8').read()
        m = re.search(r'<section[^>]*\sdata-sss[^>]*>(.*?)</section>', s, re.S)
        if not m or '"FAQPage"' in s:
            continue
        art = re.compile(r'<span class="plus"[^>]*>.*?</span>', re.S)
        temiz = lambda t: html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', art.sub('', t)))).strip()
        # h3+p (panel sayfaları) ya da details/summary+p (ürün sayfaları) ikilileri
        ikili = re.findall(r'<h3[^>]*>(.*?)</h3>\s*<p[^>]*>(.*?)</p>', m.group(1), re.S) \
            or re.findall(r'<summary[^>]*>(.*?)</summary>\s*<p[^>]*>(.*?)</p>', m.group(1), re.S)
        L = [(temiz(q), temiz(a)) for q, a in ikili]
        if not L:
            continue
        sema = {'@context': 'https://schema.org', '@type': 'FAQPage', 'inLanguage': 'tr',
                'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in L]}
        s = s.replace('</head>', '<script type="application/ld+json">%s</script>\n</head>' % json.dumps(sema, ensure_ascii=False), 1)
        open(f, 'w', encoding='utf-8').write(s); n += 1
    return n


def koleksiyon_hreflang():
    """Koleksiyon sayfaları (baski / hazir-urunler / tum-urunler ve yabancı karşılıkları) dil bağlantıları
    yazıldıktan sonra üretiliyor; hreflang kümesi burada kurulur (önceden yabancı sayfalarda yalnız tr vardı)."""
    import gw_dil as GW
    n = 0
    for tr, yol in GW.KOLEKSIYON.items():
        sayfalar = [('tr', '/%s/' % tr)] + [(d, '/%s/%s/' % (d, yol)) for d in GW.DILLER]
        sayfalar = [(d, u) for d, u in sayfalar if os.path.exists('%s%sindex.html' % (DIST, u))]
        if len(sayfalar) < 2:
            continue
        kume = ''.join('<link rel="alternate" hreflang="%s" href="%s%s">\n' % (d, SITE, u) for d, u in sayfalar)
        kume += '<link rel="alternate" hreflang="x-default" href="%s/%s/">\n' % (SITE, tr)
        for _d, u in sayfalar:
            f = '%s%sindex.html' % (DIST, u)
            s = open(f, encoding='utf-8').read()
            s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', s)
            s = s.replace('</head>', kume + '</head>', 1)
            open(f, 'w', encoding='utf-8').write(s); n += 1
    return n


def yabanci_sss_semasi():
    """Yabancı sayfalardaki FAQPage şemasını, çeviri bittikten sonra sayfanın kendi görünen metninden yeniden kurar.
    (Şema Türkçe kopyalanıyordu; Google'ın şartı şema ile görünen metnin birebir aynı olması.)"""
    DIL = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')
    art = re.compile(r'<span class="plus"[^>]*>.*?</span>', re.S)
    temiz = lambda t: html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', art.sub('', t)))).strip()
    n = 0
    for dil in DIL:
        for f in glob.glob('%s/%s/*/index.html' % (DIST, dil)) + glob.glob('%s/%s/index.html' % (DIST, dil)):
            s = open(f, encoding='utf-8').read()
            if '"FAQPage"' not in s:
                continue
            m = re.search(r'<section[^>]*\sdata-sss[^>]*>(.*?)</section>', s, re.S)
            if not m:  # metni zaten çevrilmiş şema: yalnız dil alanını düzelt
                d = s.replace('"@type": "FAQPage", "inLanguage": "tr"', '"@type": "FAQPage", "inLanguage": "%s"' % dil)
                if d != s:
                    open(f, 'w', encoding='utf-8').write(d); n += 1
                continue
            ikili = re.findall(r'<summary[^>]*>(.*?)</summary>\s*<p[^>]*>(.*?)</p>', m.group(1), re.S)
            L = [(temiz(q), temiz(a)) for q, a in ikili]
            if not L:
                continue
            sema = {'@context': 'https://schema.org', '@type': 'FAQPage', 'inLanguage': dil,
                    'mainEntity': [{'@type': 'Question', 'name': q,
                                    'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in L]}
            yeni = '<script type="application/ld+json">%s</script>' % json.dumps(sema, ensure_ascii=False)
            s = re.sub(r'<script type="application/ld\+json">[^<]*?"FAQPage".*?</script>', lambda _: yeni, s, count=1, flags=re.S)
            open(f, 'w', encoding='utf-8').write(s)
            n += 1
    return n


def sss_ekle():
    F = js('siparis/src/fiyatlar.json')
    for yol, liste in sss_ek_listesi(F['urunler'], F['genel']).items():
        f = '%s/%s/index.html' % (DIST, yol)
        if not os.path.exists(f):
            continue
        s = open(f, encoding='utf-8').read()
        if '"FAQPage"' in s or '</main>' not in s:
            continue
        bolum = '<section class="wrap" style="padding-bottom:96px;max-width:900px"><h2 class="h2" style="margin-bottom:24px">Sık sorulanlar</h2>%s</section>\n' % ''.join(
            '<details><summary>%s<span class="plus" aria-hidden="true">+</span></summary><p>%s</p></details>' % (E(q), S.m2h(a).replace('\n', '<br>')) for q, a in liste)
        sema = {'@context': 'https://schema.org', '@type': 'FAQPage', 'inLanguage': 'tr',
                'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': S.m2t(a).replace('.\n', '. ').replace('\n', '; ')}} for q, a in liste]}
        s = s.replace('</main>', bolum + '</main>', 1)
        s = s.replace('</head>', '<script type="application/ld+json">%s</script>\n</head>' % json.dumps(sema, ensure_ascii=False), 1)
        open(f, 'w', encoding='utf-8').write(s)


def en_alt_bilgi():
    """Eski şablonlu İngilizce sayfaların alt bilgisine yeni İngilizce sayfaları ekler (diğer diller bunlardan üretilir)."""
    urun = ('<a href="/en/brass-signs/">Brass signs</a><a href="/en/wayfinding-signs/">Wayfinding signs</a>'
            '<a href="/en/kids-room-wallpaper/">Children\'s room wallpaper</a><a href="/en/shop-window-graphics/">Shop window graphics</a>'
            '<a href="/en/trade-show-printing/">Trade show printing</a><a href="/en/hotel-signs/">Hotel signs</a>'
            '<a href="/en/printing-for-cafes/">Café and restaurant signs</a>')
    sirket = ('<a href="/en/about/">About us</a><a href="/en/business-customers/">Business customers</a>'
              '<a href="/en/shipping-and-payment/">Shipping and payment</a><a href="/en/our-work/">Our work</a>')
    n = 0
    for f in glob.glob('%s/en/**/index.html' % DIST, recursive=True):
        if f == '%s/en/index.html' % DIST:
            continue
        s = oku(f)
        s2 = re.sub(r'(<nav aria-label="Products"><b>Products</b>.*?)(</nav>)', lambda m: m.group(1) + urun + m.group(2), s, count=1, flags=re.S)
        s2 = s2.replace('<nav aria-label="Company"><b>Company</b>', '<nav aria-label="Company"><b>Company</b>' + sirket, 1)
        if s2 != s:
            yaz(f, s2); n += 1
    return n


def main():
    KAPALI.update(hizmetler.kapali_oku())
    KAPALI_HAZIR.update(hizmetler.kapali_hazir(json.load(open('siparis/src/fiyatlar.json', encoding='utf-8'))['urunler']))
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree('site', DIST)
    # web-to-print sipariş sayfaları (siparis/): /siparis/<ürün>/ altına derlenir, ürün sayfalarına çerçeveyle gömülür
    import subprocess
    r = subprocess.run([sys.executable, os.path.join('siparis', 'build.py')], env=dict(os.environ, YAYIN='1', CIKTI=os.path.abspath(os.path.join(DIST, 'siparis'))), capture_output=True, text=True)
    if r.returncode != 0:
        raise S.IcerikHatasi('Sipariş sayfaları derlenemedi: %s' % (r.stderr.strip().splitlines() or ['bilinmeyen hata'])[-1])
    print('Hazır ürün sayfası:', hazir_urunler())
    # ürün sayfaları
    for f in glob.glob('content/sayfalar/*.json'):
        d = js(f)
        p = '%s/%s/index.html' % (DIST, d['yol'])
        if '/%s/' % d['yol'] in KAPALI and d['yol'] in KAPALI_HAZIR:  # panelden kapatılan hazır ürün hiç üretilmez
            continue
        if not os.path.exists(p):
            raise S.IcerikHatasi('Ürün sayfası bulunamadı: /%s/ (%s)' % (d['yol'], f))
        try:
            yaz(p, S.uygula_urun(oku(p), d))
        except S.IcerikHatasi as e:
            raise S.IcerikHatasi('/%s/ sayfası: %s' % (d['yol'], e))
    # anasayfa
    p = '%s/index.html' % DIST
    s = S.uygula_ana(oku(p), js('content/anasayfa.json'))
    s = re.sub(r'<!--PROJELER-->.*?<!--/PROJELER-->', lambda m: '<!--PROJELER-->' + projeler_html() + '<!--/PROJELER-->', s, flags=re.S)
    gk, grefs = galeri()
    print('Baskı koleksiyonu kartı:', baski_koleksiyon())
    print('Hazır ürünler kartı:', hazir_koleksiyon())
    print('Tüm ürünler kartı:', tum_urunler())
    print('Sepet sayfası (noindex):', sepet_sayfasi())
    print('Dosya gönderme sayfası (noindex):', dosya_gonder_sayfasi())
    print('Arama sayfası (noindex):', arama_sayfasi())
    s = re.sub(r'<!--GALERI_KARTLARI-->.*?<!--/GALERI_KARTLARI-->', lambda m: '<!--GALERI_KARTLARI-->\n' + gk + '<!--/GALERI_KARTLARI-->', s, flags=re.S)
    s = re.sub(r'<!--REFERANSLAR-->.*?<!--/REFERANSLAR-->', lambda m: '<!--REFERANSLAR-->' + grefs + '<!--/REFERANSLAR-->', s, flags=re.S)
    A = js('content/anasayfa.json')
    for isim, html_ in (('URUN_DUGMELERI', urun_dugmeleri_html(A)), ('ONE_CIKANLAR', one_cikanlar_html(A)), ('NE_YAPIYORUZ', ne_yapiyoruz_html(A)),
                        ('HAKKIMIZDA_KISA', '<span>%s</span>' % S.m2h(A.get('hakkimizda_kisa') or ''))):
        s = re.sub(r'<!--%s-->.*?<!--/%s-->' % (isim, isim), lambda m, h=html_, i=isim: '<!--%s-->%s<!--/%s-->' % (i, h, i), s, flags=re.S)
    yaz(p, s)
    hesap_seridi()
    kalite_hizmet_ve_ri()
    ana_gorsel_oncelik()
    vakalar()
    print('Yeni hizmet sayfaları:', hizmetler.uret(DIST))
    hesap_seridi()  # hesaplayıcılı yeni hizmet sayfalarına da fiyat şeridi (zaten olanlara dokunmaz)
    print('Yeni rehber ve semt sayfaları:', bilgi_sayfalari.uret(DIST, os.path.dirname(os.path.abspath(__file__))))
    print('Kısa rehberlere tablo ve soru-cevap:', bilgi_sayfalari.kisa_rehber_ekle(DIST, os.path.dirname(os.path.abspath(__file__))))
    # ek diller (ar, ru, fr, de, ur): /en/ sayfalarından, fiyatlar işlenmeden önce üretilir
    print('İngilizce alt bilgi:', en_alt_bilgi())
    import diller
    if os.environ.get('DIL_CIKAR'):
        diller.cikar(DIST, os.environ['DIL_CIKAR'])
    EKSIK_ESKI = diller.uret(DIST)
    print('Ek diller, çevirisi eksik metin sayısı:', EKSIK_ESKI)
    # fiyat ve iletişim — bütün sayfalara
    P = js('content/fiyatlar.json')
    siparis_dogrula()
    kampanya.denetle()
    P.update(siparis_fiyatlari())  # hesaplayıcılardaki fiyatlar tek kaynak: siparis/src/fiyatlar.json
    fiyatlari_dogrula(P)
    fiyat_raporu(P, onceki_fiyatlar())
    cift = iletisim_ciftleri()
    for kok, _, dosyalar in os.walk(DIST):
        if kok.startswith(os.path.join(DIST, 'admin')) or kok.startswith(os.path.join(DIST, 'yonetim')):
            continue
        siparis = (kok + os.sep).startswith(os.path.join(DIST, 'siparis') + os.sep)  # yalnızca /siparis/ klasörü ("siparis-durumu" değil)
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(kok, f)
            s = oku(yol)
            s2 = s if siparis else fiyat_isle(s, P, yol)  # sipariş sayfaları fiyatlarını kendi fiyat dosyasından alır
            for a, b in cift:
                s2 = s2.replace(a, b)
            s2 = cerez_ekle(s2)
            if s2 != s:
                yaz(yol, s2)
    yaz('%s/fiyatlar.json' % DIST, json.dumps({k: v for k, v in P.items() if k not in ('buyuk_degisiklik_onay', 'buyuk_onay')}, ensure_ascii=False, indent=2))
    import foto_isle
    foto_isle.isle(DIST, YB.RAPOR)
    # favicon (yeni çerçeveli logo motifi): kendi simgesi olmayan tüm sayfalara eklenir
    FAV = ('<link rel="icon" href="/favicon.ico" sizes="any">'
       '<link rel="icon" type="image/svg+xml" href="/favicon.svg">'
           '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">'
           '<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png">'
           '<link rel="apple-touch-icon" href="/apple-touch-icon.png">')
    for f in glob.glob('%s/**/*.html' % DIST, recursive=True):
        s = open(f, encoding='utf-8').read()
        if 'rel="icon"' in s or '</head>' not in s:
            continue
        open(f, 'w', encoding='utf-8').write(s.replace('</head>', FAV + '</head>', 1))
    # yönetim uygulaması, değişikliğin sitede yayına girdiğini bu dosyadan anlar
    yaz('%s/yonetim/surum.json' % DIST, json.dumps({'commit': os.environ.get('COMMIT_REF', '')}))
    urun_semalari()
    sss_ekle()
    print('Sayfa içi SSS yapısal verisi:', sss_html_semasi())
    print('Rehber Article yapısal verisi:', rehber_article_semasi())
    print('Bilgi kutusu:', bilgi_kutusu.ekle(DIST))
    print('Sistem sayfalarında değişen yazı:', sistem_metinleri.uygula(DIST))
    print('Üst şerit ve Google başlıkları uygulanan sayfa:', gorunum.metinler(DIST))
    print('Ana sayfa video/fotoğrafı (panel):', gorunum.hero(DIST))
    print('Panelden değişen sabit yazı uygulanan sayfa:', panel_isaret.yazilari_uygula(DIST, os.path.dirname(os.path.abspath(__file__))))
    EKSIK_YENI = cok_dil.uret(DIST, dict({'en': ('English', 'ltr')}, **diller.DILLER), dict(diller.YEREL, en='en-GB'), diller.RTL_CSS)
    print('Yeni tasarım sayfaları, çevirisi eksik metin:', EKSIK_YENI)
    print('Yabancı dil rehberler (dil: makale, eksik metin):', yabanci_rehber.uygula(DIST, os.path.dirname(os.path.abspath(__file__))))
    diller.site_haritasi(DIST, diller.baglantilar(DIST))
    diller.guven_ekle(DIST, js('content/iletisim.json'))
    print('Ülke kargo bölümü:', ulke_kargo.ekle(DIST))
    print('Google yorumları:', ulke_kargo.yorum_ekle(DIST))
    print('Eski sayfalara yeni panel:', eski_panel.uygula(DIST, ['en'] + list(diller.DILLER)))
    print('RTL sayı aralıkları:', eski_panel.rtl_sayilar(DIST))
    print('Yabancı sayfa kalite satırı:', kalite_yabanci.ekle(DIST))
    print('Yabancı ürün sayfalarına yeni bölümler (dil: sayfa, eksik metin):', yabanci_urun.uygula(DIST, os.path.dirname(os.path.abspath(__file__))))
    print('Kapatılan hizmetler:', hizmetler.kapat(DIST, KAPALI, hizmetler.hedef_oku()))
    for k in KAPALI_HAZIR:  # kapalı ürünün sipariş ekranı da kalkar
        for q in glob.glob('%s/siparis/%s' % (DIST, k)) + glob.glob('%s/*/siparis/%s' % (DIST, k)):
            shutil.rmtree(q)
    print('Ana sayfa bölüm sırası:', gorunum.bolumler(DIST))
    print('Türkçe menü ve alt bağlantılar:', menu.uygula(DIST, kapali=KAPALI, gizli=gorunum.gizli()))
    print('Teklif bölümü ana sayfayla aynı:', menu.teklif_esitle(DIST))
    print('Yabancı sayfalarda şerit yazısı:', gorunum.serit_yabanci(DIST, ['en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa']))
    print('Logo değişen sayfa:', gorunum.logo(DIST))
    print('Panel yönlendirmeleri:', yonlendirmeler.uygula(DIST))
    # Güvence: kaynak yönlendirmelerin hepsi yayına çıkan dosyada olmalı (24 Ara: kurallar silinmiş,
    # ziyaretçi istatistiği ve eski adresler 404 vermişti). Eksik varsa yayın durur.
    _cikan = set(oku('%s/_redirects' % DIST).splitlines())
    _eksik = [x for x in oku('site/_redirects').splitlines() if x.strip() and not x.startswith('#') and x not in _cikan]
    if _eksik:
        raise RuntimeError('Yönlendirme kuralları kayboldu (%d): %s' % (len(_eksik), _eksik[0]))
    print('Google listesi (panel):', gorunum.google_listesi(DIST))
    print('Yeni görünüm uygulanan sayfa:', yeni_gorunum.uygula(DIST))
    print('Kampanya gösterilen sayfa:', kampanya.uygula(DIST, URUN_SEMA))
    import arama
    print('Arama dizini kaydı:', arama.dizin_yaz(DIST, ARAMA_URUNLER, js('content/menu.json')))
    import gw_tema
    print('Yeni teması uygulanan sayfa:', gw_tema.uygula(DIST))
    import gw_urun
    print('Yeni ürün sayfası düzeni:', gw_urun.uygula(DIST, js('siparis/src/fiyatlar.json')['urunler'], {u['adres']: u['ad'] for u in ARAMA_URUNLER}))
    import gw_ana
    print('Yeni ana sayfa:', gw_ana.uygula(DIST))
    import gw_dil
    print('Yeni yabancı dil ana sayfa:', gw_dil.ana(DIST))
    print('Yabancı dil koleksiyon sayfaları:', gw_dil.koleksiyon(DIST))
    print('Yabancı dil arama sayfaları:', gw_dil.arama_sayfasi(DIST))
    print('Yeni yabancı dil (tema, ürün sayfası):', gw_dil.tema(DIST), gw_dil.urun(DIST))
    print('Yabancı dil hazır ürün sayfaları (fiyat, kırıntı):', gw_dil.hazir(DIST))
    print('Yabancı dil yeni menü:', gw_dil.menu(DIST))
    print('Site haritasına yabancı koleksiyon adresleri:', gw_dil.site_haritasi(DIST))
    panel_isaret.uygula(DIST, os.path.dirname(os.path.abspath(__file__)))
    import ceviriler_en
    print('Panelden düzeltilen yabancı dil yazısı (İngilizce kaynaklı) uygulanan sayfa:', ceviriler_en.uygula(DIST))
    panel_isaret.yabanci_uygula(DIST, os.path.dirname(os.path.abspath(__file__)))
    import panel_duzen
    print('Panelden sayfa düzeni işlemi (uygulanan, uygulanamayan):', panel_duzen.uygula(DIST))
    # yönetim paneli "Diller" ekranı: her dilde çevirisi eksik kalan metin sayısı
    yaz('%s/yonetim/ceviri-durumu.json' % DIST, json.dumps({'eski': EKSIK_ESKI if isinstance(EKSIK_ESKI, dict) else {}, 'yeni': EKSIK_YENI if isinstance(EKSIK_YENI, dict) else {}}, ensure_ascii=False))
    import sade_gorunum
    print('Sade görünüm (noktalı diziler, etiketler, çizgili kutular) uygulanan sayfa:', sade_gorunum.uygula(DIST))
    print('Yabancı ekran okuyucu etiketi çevrilen sayfa:', gw_dil.etiketleri_cevir(DIST))
    print('Yabancı FAQPage şeması kendi dilinde:', yabanci_sss_semasi())
    print('Yabancı koleksiyon sayfası hreflang:', koleksiyon_hreflang())
    print('Yabancı dil arama dizinleri:', arama.dizin_yaz_yabanci(DIST))  # yabancı sayfalar bittikten sonra okunur
    print('Tabela sayfalarında teklif formu ürünü:', tabela_formu())
    print('Teklif formu ürün listesi güncellenen sayfa:', form_urunleri())
    print('Boşa giden bağlantısı düzeltilen sayfa:', bosa_giden_baglantilar())
    print('Telefon menüsüne tüm diller:', menu.mobil_diller(DIST))
    diller.isletme_sema(DIST)
    print('Yabancı dil ürün yapısal verisi:', yabanci_urun_semalari())
    print('İşletme yapısal verisi tamamlanan sayfa:', sema_tamamla())
    import kdv_dahil
    print('Türkçe sayfalarda fiyatlar KDV dahile çevrildi:', kdv_dahil.uygula(DIST))
    print('Toplu takvim indirimi yazılan yer:', kampanya.toplu(DIST, '2027-ajanda-takvim', '2027-ajanda-takvim', js('content/fiyatlar.json')['takvim_50']))
    # hazır ürün sayfalarında telefondaki alt düğme: fiyat zaten sayfada, işlem sipariş vermek
    for kod, u in js('siparis/src/fiyatlar.json')['urunler'].items():
        if u.get('tur') != 'hazir':
            continue
        yol = '%s/%s/index.html' % (DIST, kod)
        if os.path.exists(yol):
            h = open(yol, encoding='utf-8').read()
            h2 = h.replace('class="main" data-ipl="yazi|[&quot;Fiyatı hesapla&quot;]">Fiyatı hesapla</a>', 'class="main" data-ipl="yazi|[&quot;Sipariş ver&quot;]">Sipariş ver</a>')
            if h2 != h:
                open(yol, 'w', encoding='utf-8').write(h2)
    import set_birim
    print('Fiyatı "/ set" yazılan sayfa:', set_birim.uygula(DIST, js('siparis/src/fiyatlar.json')['urunler']))
    import meta_kirp
    print('Arama motoru sınırına kırpılan (başlık, açıklama):', meta_kirp.uygula(DIST))
    print('Paylaşım görseli (logo):', paylasim_gorseli())
    print('Site haritasından çıkarılan dizine kapalı/olmayan adres:', site_haritasi_temizle())
    llms_txt()  # bütün sayfalar üretilip kapatılanlar çıkarıldıktan sonra: listede 404 ya da yönlenen adres kalmasın
    print('IndexNow için değişen sayfa:', indexnow_listesi())
    eksik = ic_baglanti_kontrol()
    if eksik:
        raise S.IcerikHatasi('Sitede kırık iç bağlantı var: %s' % ', '.join(sorted(eksik)[:10]))
    # telif yılı her derlemede güncel yıl olur (en sonda: sonradan üretilen sayfalar da kapsansın)
    import datetime as _dt
    for _f in glob.glob('%s/**/*.html' % DIST, recursive=True):
        _s = oku(_f)
        if '>© 2026 IstanbulPrintLab<' in _s:
            yaz(_f, _s.replace('>© 2026 IstanbulPrintLab<', '>© %d IstanbulPrintLab<' % _dt.date.today().year))
    print('Derleme tamam.')



# ---------- Paylaşım görseli: WhatsApp / sosyal medya önizlemesinde IstanbulPrintLab logosu (bütün sayfalar) ----------
SITE_ADRES = 'https://www.istanbulprintlab.com'
PAYLASIM = dict(url=SITE_ADRES + '/img/paylasim-logo.jpg', en=1200, boy=630, alt='IstanbulPrintLab')


def paylasim_gorseli():
    n = 0
    for f in glob.glob('%s/**/*.html' % DIST, recursive=True):
        s = oku(f)
        if '</head>' not in s:
            continue
        s2 = re.sub(r'<meta property="og:image(?::[a-z]+)?" content="[^"]*">\n?', '', s)
        s2 = re.sub(r'<meta name="twitter:image(?::alt)?" content="[^"]*">\n?', '', s2)
        if s2 == s and 'property="og:title"' not in s:
            continue  # paylaşım etiketi olmayan teknik sayfalar
        etiket = ('<meta property="og:image" content="%s">\n<meta property="og:image:width" content="%d">\n<meta property="og:image:height" content="%d">\n'
                  '<meta property="og:image:alt" content="%s">\n<meta name="twitter:image" content="%s">\n') % (
            PAYLASIM['url'], PAYLASIM['en'], PAYLASIM['boy'], PAYLASIM['alt'], PAYLASIM['url'])
        if 'name="twitter:card"' not in s2:
            etiket += '<meta name="twitter:card" content="summary_large_image">\n'
        s2 = s2.replace('</head>', etiket + '</head>', 1)
        if s2 != s:
            yaz(f, s2); n += 1
    return n


# ---------- İşletme yapısal verisi (Google + yapay zekâ): logo, konum, Google İşletme Profili, 10 dil ----------
ISLETME = dict(
    profiller=['https://www.pinterest.com/istanbulprintlab/', 'https://www.trendyol.com/magaza/istanbulprintlab-m-692531', 'https://www.etsy.com/shop/IstanbulPrintLab', 'https://www.shopier.com/istanbulprintlab',
               # yayında olduğu tek tek açılıp görülen rehber kayıtları (2 Ocak 2027); onay bekleyenler yayına girince eklenir
               'https://www.trustpilot.com/review/istanbulprintlab.com', 'https://www.provenexpert.com/istanbulprintlab/',
               'https://www.sortlist.com/agency/istanbulprintlab', 'https://www.brownbook.net/business/56527440/istanbulprintlab',
               'https://www.europages.com.tr/tr/company/istanbulprintlab-22438408',
               'https://yandex.com.tr/maps/org/istanbulprintlab/244143630013/',
               'https://www.firmasec.com/firma/0252lw-istanbulprintlab',
               'https://dugundavetiyelerim.com.tr/firma/istanbulprintlab/'],
    harita='https://maps.google.com/?cid=11540116692720624947',  # Google İşletme Profili
    enlem=40.9917007, boylam=29.0510231, posta='34720',
    logo=SITE_ADRES + '/img/logo-ipl-black.png',
    gorseller=[SITE_ADRES + '/img/paylasim-logo.jpg', SITE_ADRES + '/img/paravan-birgen-aksam.webp', SITE_ADRES + '/img/gercek-cam-magaza.webp',
               SITE_ADRES + '/img/pirinc-yonlendirme.webp'],
    fiyat='₺₺',
    aciklama={
        'tr': 'İstanbul Kadıköy’de dijital baskı atölyesi: sticker, etiket, folyo, branda, afiş, poster, foreks, fotoblok, one way vision, duvar kağıdı, kartvizit, davetiye ve DTF baskı. Fiyat sitede anında hesaplanır; Türkiye geneline ve dünyaya gönderim.',
        'en': 'Digital print workshop in Kadıköy, Istanbul: stickers, labels, printed vinyl, banners, posters, foam boards, one way vision, wallpaper, business cards, invitations and DTF transfers. Instant online prices; shipping across Türkiye and worldwide.',
        'ru': 'Мастерская цифровой печати в Кадыкёе, Стамбул: наклейки, этикетки, плёнка, баннеры, постеры, фотоблоки, one way vision, обои, визитки, приглашения и DTF. Мгновенный расчёт цены онлайн; доставка по Турции и всему миру.',
        'ar': 'ورشة طباعة رقمية في قاضي كوي، إسطنبول: ستيكرات وملصقات وفينيل مطبوع وبانرات وبوسترات وفوم بورد وون واي فيجن وورق جدران وبطاقات عمل ودعوات وطباعة DTF. أسعار فورية أونلاين؛ شحن داخل تركيا وإلى العالم.',
        'de': 'Digitaldruckwerkstatt in Kadıköy, Istanbul: Aufkleber, Etiketten, bedruckte Folie, Banner, Poster, Fotoblöcke, One Way Vision, Tapeten, Visitenkarten, Einladungen und DTF-Transfers. Sofortpreis online; Versand in der Türkei und weltweit.',
        'fr': 'Atelier d’impression numérique à Kadıköy, Istanbul : stickers, étiquettes, vinyle imprimé, bâches, affiches, panneaux mousse, one way vision, papier peint, cartes de visite, faire-part et transferts DTF. Prix instantané en ligne ; livraison en Turquie et dans le monde.',
        'es': 'Taller de impresión digital en Kadıköy, Estambul: pegatinas, etiquetas, vinilo impreso, lonas, pósteres, cartón pluma, one way vision, papel pintado, tarjetas de visita, invitaciones y transferencias DTF. Precio al instante online; envíos a Turquía y a todo el mundo.',
        'it': 'Laboratorio di stampa digitale a Kadıköy, Istanbul: adesivi, etichette, vinile stampato, striscioni, poster, pannelli forex, one way vision, carta da parati, biglietti da visita, inviti e transfer DTF. Prezzo immediato online; spedizioni in Turchia e in tutto il mondo.',
        'ur': 'کادیکوئے، استنبول میں ڈیجیٹل پرنٹنگ ورکشاپ: اسٹیکرز، لیبلز، پرنٹڈ وینائل، بینرز، پوسٹرز، فوم بورڈ، ون وے ویژن، وال پیپر، بزنس کارڈز، دعوتی کارڈز اور DTF ٹرانسفر۔ آن لائن فوری قیمت؛ ترکی اور دنیا بھر میں ترسیل۔',
        'fa': 'کارگاه چاپ دیجیتال در قاضی‌کوی، استانبول: برچسب، لیبل، وینیل چاپی، بنر، پوستر، فوم‌برد، وان‌وی‌ویژن، کاغذ دیواری، کارت ویزیت، کارت دعوت و انتقال DTF. قیمت فوری آنلاین؛ ارسال به سراسر ترکیه و جهان.'})
TUM_DILLER = ['tr', 'en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa']


def _sema_duzelt(j, dil):
    dugumler = j.get('@graph') if isinstance(j, dict) and '@graph' in j else [j]
    for d in dugumler:
        if not isinstance(d, dict):
            continue
        t = d.get('@type')
        if t in ('LocalBusiness', 'Organization'):
            same = [x for x in (d.get('sameAs') or []) if x not in ISLETME['profiller'] and x != ISLETME['harita']]
            d['sameAs'] = same + [ISLETME['harita']] + ISLETME['profiller']
            d['logo'] = ISLETME['logo']
            d.setdefault('description', ISLETME['aciklama'].get(dil, ISLETME['aciklama']['en']))
        if t == 'LocalBusiness':
            d['image'] = ISLETME['gorseller']
            d['priceRange'] = ISLETME['fiyat']
            d['hasMap'] = ISLETME['harita']
            d['parentOrganization'] = {'@id': SITE_ADRES + '/#kurum'}  # tek işletme: şube ile kurum aynı kimlik
            d['geo'] = {'@type': 'GeoCoordinates', 'latitude': ISLETME['enlem'], 'longitude': ISLETME['boylam']}
            adr = d.get('address')
            if isinstance(adr, dict):
                adr.setdefault('postalCode', ISLETME['posta'])
        if t == 'WebSite':
            d['inLanguage'] = TUM_DILLER
            d.setdefault('publisher', {'@id': SITE_ADRES + '/#kurum'})
    return j


def sema_tamamla():
    n = 0
    for f in glob.glob('%s/**/*.html' % DIST, recursive=True):
        s = oku(f)
        if '"LocalBusiness"' not in s and '"WebSite"' not in s:
            continue
        m = re.search(r'<html lang="([a-z]{2})', s)
        dil = m.group(1) if m else 'tr'
        def r(mm):
            try:
                j = json.loads(mm.group(2))
            except ValueError:
                return mm.group(0)
            if '"LocalBusiness"' not in mm.group(2) and '"WebSite"' not in mm.group(2) and '"Organization"' not in mm.group(2):
                return mm.group(0)
            return mm.group(1) + json.dumps(_sema_duzelt(j, dil), ensure_ascii=False) + mm.group(3)
        s2 = re.sub(r'(<script type="application/ld\+json">)(.*?)(</script>)', r, s, flags=re.S)
        if s2 != s:
            yaz(f, s2); n += 1
    return n


# ---------- Site haritası: dizine kapalı (noindex) ya da var olmayan adresler haritada ve dil bağlantılarında yer almaz ----------
def _dizinlenir(url):
    if not url.startswith(SITE_ADRES + '/'):
        return False
    yol = url[len(SITE_ADRES):]
    f = os.path.join(DIST, yol.lstrip('/'), 'index.html') if yol.endswith('/') else os.path.join(DIST, yol.lstrip('/'))
    if not os.path.exists(f):
        return False
    s = oku(f)
    return not re.search(r'<meta name="robots" content="[^"]*noindex', s)


TABELA_FORM = {'otel-tabelalari': ('Otel ve ofis yönlendirme tabelaları', 'ör. 40 oda tabelası, 12 yönlendirme'),
               'yonlendirme-tabelalari': ('Otel ve ofis yönlendirme tabelaları', 'ör. 12 kat tabelası, 30 kapı tabelası'),
               'pirinc-tabela': ('Pirinç tabela / kapı isimliği', 'ör. 40×20 cm, 3 adet')}


def bosa_giden_baglantilar():
    """Tema değişince kalkan bölümlere giden bağlantılar gerçek sayfalara bağlanır:
    #projeler → projeler sayfası, #hizli-siparis → tüm ürünler, formu olmayan yabancı ürün sayfasında #teklif → o dilin ana sayfasındaki form."""
    n = 0
    for f in glob.glob('%s/**/index.html' % DIST, recursive=True):
        yol = f[len(DIST):-len('index.html')]
        if re.match(r'/([a-z]{2}/)?(siparis|admin|yonetim|odeme)/', yol):
            continue
        dil = (re.match(r'/(en|de|fr|es|it|ru|ar|fa|ur)/', yol) or [None, ''])[1]
        kok = '/%s/' % dil if dil else '/'
        s = s0 = oku(f)
        proje = kok + ('our-work/' if dil else 'galeri/')
        if dil and not os.path.exists(DIST + proje + 'index.html'):  # çalışmalarımız sayfası o dilde yoksa vaka sayfası
            proje = kok + 'projects/antre-gourmet/'
        if os.path.exists(DIST + proje + 'index.html') and 'id="projeler"' not in s:
            s = s.replace('href="#projeler"', 'href="%s"' % proje)
        if os.path.exists(DIST + proje + 'index.html'):
            s = s.replace('href="%s#projeler"' % kok, 'href="%s"' % proje)
        if 'id="hizli-siparis"' not in s:
            s = s.replace('href="#hizli-siparis"', 'href="%s"' % (kok + 'all-products/' if dil else '/baski/'))
        if 'id="teklif"' not in s:
            s = s.replace('href="#teklif"', 'href="%s#teklif"' % kok)
        if s != s0:
            yaz(f, s)
            n += 1
    return n


# Teklif formunda sayfanın kendi ürünü seçili gelir; listede olmayan ürünler eklenir (yalnız Türkçe sayfalar)
FORM_EK = ('Kartvizit / davetiye', 'UV DTF / sıcak DTF', 'Hazır tabela / menü panosu')
FORM_URUN = {'kartvizit-baski': FORM_EK[0], 'davetiye-baski': FORM_EK[0], 'soguk-dtf-baski': FORM_EK[1], 'sicak-dtf-baski': FORM_EK[1],
             'ayakli-panolar': 'Fotoblok / dekupe figür', 'vitrin-giydirme': 'Folyo / cam yazısı', 'folyo-kaplama': 'Folyo / cam yazısı',
             'cam-yazisi-uygulama': 'Folyo / cam yazısı', 'santiye-paravani-giydirme': 'Afiş / branda', 'fuar-projeleri': 'Roll-up / foreks'}


def form_urunleri():
    n = 0
    F = js('siparis/src/fiyatlar.json')['urunler']
    for f in glob.glob('%s/**/index.html' % DIST, recursive=True):
        yol = f[len(DIST) + 1:-len('/index.html')] if f != DIST + '/index.html' else ''
        if re.match(r'(en|de|fr|es|it|ru|ar|fa|ur|siparis|admin|yonetim|odeme)(/|$)', yol):
            continue
        s = oku(f)
        m = re.search(r'(<select name="urun" class="inp" id="qP">)(.*?)(</select>)', s, re.S)
        if not m or FORM_EK[0] in m.group(2):
            continue
        ic = m.group(2).replace('<option>2027 ajanda takvim</option>', ''.join('<option>%s</option>' % x for x in FORM_EK) + '<option>2027 ajanda takvim</option>', 1)
        sec = FORM_URUN.get(yol) or (FORM_EK[2] if (F.get(yol) or {}).get('tur') == 'hazir' or yol == 'hazir-urunler' else None)
        if sec and '<option>%s</option>' % sec in ic:
            ic = re.sub(r'<option selected(="")?>', '<option>', ic).replace('<option>%s</option>' % sec, '<option selected>%s</option>' % sec, 1)
        s = s[:m.start()] + m.group(1) + ic + m.group(3) + s[m.end():]
        yaz(f, s)
        n += 1
    return n


def tabela_formu():
    """Tabela sayfalarının teklif formunda ürün listesine tabela seçenekleri eklenir ve sayfanın ürünü seçili gelir
    (önceden varsayılan "Sticker / etiket" geliyordu)."""
    n = 0
    for yol, (urun, ornek) in TABELA_FORM.items():
        f = '%s/%s/index.html' % (DIST, yol)
        if not os.path.exists(f):
            continue
        s = oku(f)
        m = re.search(r'(<select name="urun" class="inp" id="qP">)(.*?)(</select>)', s, re.S)
        if not m or urun in m.group(2):
            continue
        sec = ''.join('<option%s>%s</option>' % (' selected' if x == urun else '', x)
                      for x in ('Pirinç tabela / kapı isimliği', 'Otel ve ofis yönlendirme tabelaları'))
        ic = m.group(2).replace('<option>2027 ajanda takvim</option>', sec + '<option>2027 ajanda takvim</option>', 1)
        s = s[:m.start()] + m.group(1) + ic + m.group(3) + s[m.end():]
        s = s.replace('id="qS" placeholder="ör. 5×5 cm, 500 adet"', 'id="qS" placeholder="%s"' % ornek, 1)
        yaz(f, s)
        n += 1
    return n


def site_haritasi_tarih(degisen):
    """Değişen sayfaların <lastmod> tarihi derleme günü olur; değişmeyenler canlı haritadaki tarihini korur
    (böylece bir sonraki yayında eski tarihe geri dönmez). Canlı harita okunamazsa hiçbir tarihe dokunulmaz."""
    import datetime
    try:
        with urllib.request.urlopen(SITE_ADRES + '/sitemap.xml', timeout=15) as r:
            canli = dict(re.findall(r'<loc>([^<]*)</loc><lastmod>([^<]*)</lastmod>', r.read().decode('utf-8')))
    except Exception:
        return
    bugun = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).strftime('%Y-%m-%d')
    p = '%s/sitemap.xml' % DIST
    def blok(m):
        loc, tarih = m.group(1), m.group(2)
        if loc in degisen:
            tarih = bugun
        elif canli.get(loc, '') > tarih:
            tarih = canli[loc]
        return '<loc>%s</loc><lastmod>%s</lastmod>' % (loc, tarih)
    yaz(p, re.sub(r'<loc>([^<]*)</loc><lastmod>([^<]*)</lastmod>', blok, oku(p)))


def indexnow_listesi():
    """Site haritasındaki her sayfanın özeti; canlı sitedeki özetle karşılaştırılır, değişen ve yeni adresler
    /indexnow/degisen.json'a yazılır (yayından sonra netlify/functions/deploy-succeeded.mjs bildirir)."""
    import hashlib
    sm = oku('%s/sitemap.xml' % DIST)
    ozet = {}
    for u in re.findall(r'<loc>([^<]*)</loc>', sm):
        yol = u[len(SITE_ADRES):]
        f = os.path.join(DIST, yol.lstrip('/'), 'index.html') if yol.endswith('/') else os.path.join(DIST, yol.lstrip('/'))
        if os.path.exists(f):
            ic = re.sub(r' data-ipl="[^"]*"', '', oku(f)).replace(panel_isaret.KORUMA, '')  # panelin görünmez işaretleri sayılmaz
            ozet[u] = hashlib.md5(re.sub(r'\s+', ' ', ic).encode('utf-8')).hexdigest()[:12]
    eski = {}
    try:
        with urllib.request.urlopen(SITE_ADRES + '/indexnow/ozet.json', timeout=15) as r:
            eski = json.loads(r.read().decode('utf-8'))
    except Exception:
        pass
    degisen = [u for u, h in ozet.items() if eski.get(u) != h]
    if eski:  # canlı özet okunabildiyse: değişen sayfaların harita tarihi bugün olur
        site_haritasi_tarih(set(degisen))
    os.makedirs('%s/indexnow' % DIST, exist_ok=True)
    yaz('%s/indexnow/ozet.json' % DIST, json.dumps(ozet))
    yaz('%s/indexnow/degisen.json' % DIST, json.dumps(degisen))
    return len(degisen)


SON_DEGISIKLIK = '2026-11-30'  # tarihi olmayan harita kayıtları için (yeni dil sayfalarının eklendiği gün)


def site_haritasi_temizle():
    p = '%s/sitemap.xml' % DIST
    sm = oku(p)
    onbellek = {}
    def ok(u):
        if u not in onbellek:
            onbellek[u] = _dizinlenir(u)
        return onbellek[u]
    cikan = []
    def url_blok(m):
        b = m.group(0)
        loc = re.search(r'<loc>([^<]*)</loc>', b).group(1)
        if not ok(loc):
            cikan.append(loc)
            return ''
        b = re.sub(r'<xhtml:link rel="alternate" hreflang="[^"]*" href="([^"]*)"/>', lambda mm: mm.group(0) if ok(mm.group(1)) else '', b)
        if '<lastmod>' not in b:  # tarihsiz kayıt: sayfanın eklendiği gün (her derlemede değişmez)
            b = b.replace('</loc>', '</loc><lastmod>%s</lastmod>' % SON_DEGISIKLIK, 1)
        return b
    sm2 = re.sub(r'<url>.*?</url>\n?', url_blok, sm, flags=re.S)
    yaz(p, sm2)
    return len(cikan)

# ---------- Ürün sayfası üst şeridi: başlangıç fiyatı + "Fiyatı hesapla" / WhatsApp (reklamdan gelen mobil ziyaretçi ilk ekranda görsün) ----------
SERIT_CSS = ('<style>.hs{margin-top:16px;display:grid;gap:12px}.hs-fiyat{margin:0;font-size:17px}.hs-fiyat b{font-size:22px;font-weight:600}'
             '.hs-fiyat small{display:block;font-size:14px;color:#5A6E5D;margin-top:2px}'
             '.hs-not{margin:0;padding:8px 12px;border-left:3px solid #3E5843;background:#F1F3EC;color:#2F4433;font-size:14px;line-height:1.45}'
             '.hs-kalite{margin:0;font-size:14px;line-height:1.45;padding:8px 12px;border-left:3px solid #3E5843;background:#FAF2E6}.hs-btn{display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:460px}.hs-btn a{min-height:50px;display:flex;align-items:center;justify-content:center;'
             'border-radius:999px;border:1px solid #3E5843;text-decoration:none;font-weight:500;font-size:16px;white-space:nowrap;padding:0 12px;text-align:center}'
             '.hs-btn a.ana{background:#3E5843;color:#fff}.hs-btn a.ikinci{background:#fff;color:#3E5843}#hesapla{scroll-margin-top:84px}'
             '@media (max-width:900px){.pdp[data-siparisli]{display:flex!important;flex-direction:column}.pdp[data-siparisli]>.conf{display:contents}'
             '.pdp[data-siparisli]>.conf>div:first-child{order:-1;margin-bottom:6px}.pdp[data-siparisli]>.conf>.sp-cerceve{order:1}}</style>')


def ana_gorsel_oncelik():
    # ürün sayfasının ana görseli ilk ekrandadır: tembel yüklenmesin, öncelikli insin (LCP)
    for f in glob.glob('%s/**/index.html' % DIST, recursive=True):
        s = oku(f)
        s2 = re.sub(r'<img class="gal-main[^>]*>', lambda m: m.group(0).replace(' loading="lazy"', '').replace('<img ', '<img fetchpriority="high" ', 1) if 'fetchpriority' not in m.group(0) else m.group(0), s)
        if s2 != s:
            yaz(f, s2)


def hesap_seridi():
    F = js('siparis/src/fiyatlar.json')['urunler']
    for f in glob.glob('%s/*/index.html' % DIST):
        s = oku(f)
        m = re.search(r'<iframe data-sp src="/siparis/([a-z0-9-]+)/', s)
        if not m or 'class="hs"' in s or m.group(1) not in F:
            continue
        u = F[m.group(1)]
        fy = baslangic_fiyati(u).split(' + ', 1)
        fiyat = ('<b>%s</b> + %s' % (E(fy[0]), E(fy[1]))) if len(fy) > 1 else ''
        asgari = u.get('serit_not') or hazir_sure(u, 'serit') if u['tur'] == 'hazir' else 'Baskı, mekanizma ve taşıma çantası dahil · Türkiye içi kargo ücretsiz' if u['tur'] == 'sabit' else 'En az %d adet · Zarf dahil değildir' % min(p['adet'] for p in u['paketler']) if u['tur'] == 'davetiye' else ('En az %d adet · Türkiye içi kargo ücretsiz' % min(p['adet'] for p in u['paketler'])) if u['tur'] == 'kartvizit' else 'Asgari sipariş tutarı %s + KDV · Montaj ve kargo hariç · Dosyanız yoksa tasarım desteği WhatsApp\'ta' % _tl_k(js('siparis/src/fiyatlar.json')['genel']['asgari_baski'])
        # kalite notu: Mimaki'de basılan ürünlerde mürekkep + malzeme + geçiş; yazı kesimde malzeme
        # her ürüne kendi alıcısının derdine göre kalite farkı (garanti yılı yok: belgeyle doğrulanınca eklenecek)
        MUR = "Japonya'dan orijinal Mimaki mürekkep"
        GG = 'GREENGUARD Gold sertifikalı, düşük kimyasal emisyonlu mürekkep'
        kalite = {
            'folyo-baski': 'Orijinal Oracal folyo (3M folyo için WhatsApp\'tan fiyat alın) · %s · Mimaki CJV200-160B ile baskı · laminasyonda Oracal Oraguard · laminasyonlu folyoda Oracal verilerine göre 5 yıl' % MUR,
            'sticker-etiket-baski': 'Mimaki CJV200-160B baskı-kesim makinesi: çok ince yazıları bile net basar · orijinal Oracal folyo · %s · laminasyonda Oracal Oraguard · laminasyonlu stickerda Oracal verilerine göre 5 yıl' % MUR,
            'branda-baski': 'Dış mekâna dayanıklı Avrupa branda · %s · koşullara bağlı olarak dış mekânda 3 yıl' % MUR,
            'afis-baski': 'Dış mekâna dayanıklı Avrupa branda veya ekonomik blueback · %s · keskin, okunaklı yazılar' % MUR,
            'mesh-baski': 'Rüzgârı geçiren dayanıklı mesh branda · %s · uzaktan okunaklı baskı · koşullara bağlı olarak dış mekânda 3 yıl' % MUR,
            'one-way-vision-baski': 'Kapalı alanlara uygun, %s · net baskı · orijinal Oracal one way vision · %s · laminasyonda Oracal Oraguard' % (GG, MUR),
            'poster-baski': 'Ekrana en yakın renk için renk ayarlı baskı · %s · 240 gr saten kağıt' % MUR,
            'foreks-baski': '%s · ince yazıda bile net baskı · birinci sınıf levha · laminasyonda Oracal Oraguard' % MUR,
            'fotoblok-baski': '%s · ince yazıda bile net baskı · birinci sınıf levha · laminasyonda Oracal Oraguard' % MUR,
            'duvar-kagidi-baski': '%s · çocuk odaları dahil iç mekâna uygun · %s · PVC içermeyen seçenek' % (GG, MUR),
            'folyo-yazi-kesim': 'Orijinal Oracal kesim folyosu (3M için WhatsApp\'tan fiyat alın) · Mimaki ile net, temiz kesim · transfer bandı dahil',
            'soguk-dtf-baski': 'Profesyonel Mimaki UV DTF makinesinde baskı · küçük yazılarda ve ince detaylarda net sonuç',
        }.get(m.group(1), '')
        wa = 'https://wa.me/905325237364?text=' + urllib.parse.quote('Merhaba, %s için fiyat bilgisi almak istiyorum.' % u['ad'])
        serit = ('<div class="hs">' + ('<p class="hs-fiyat">%s%s</p>' % (fiyat, '<small>%s</small>' % asgari if asgari else '') if fiyat else '')
                 + ('<p class="hs-not">%s</p>' % E(u['fiyat_notu']) if u.get('fiyat_notu') else '')
                 + ('<p class="hs-kalite">%s%s</p>' % (E(kalite), (' · <a href="%s">Neden önemli?</a>' % REHBER_LINK[m.group(1)]) if m.group(1) in REHBER_LINK else '') if kalite else '')
                 + '<div class="hs-btn"><a class="ana" href="#hesapla">%s</a>' % ('Sipariş ver' if u['tur'] in ('sabit', 'hazir') else 'Fiyatı hesapla') + '<a class="ikinci" href="%s" target="_blank" rel="noopener">WhatsApp\'tan sor</a></div></div>' % E(wa))
        # başlık açıklamasının hemen altına
        s2, n = re.subn(r'(<p class="lead"[^>]*>.*?</p>)', lambda mm: mm.group(1) + serit, s, count=1, flags=re.S)
        if not n:
            continue
        s2 = s2.replace('<div class="sp-cerceve">', '<div class="sp-cerceve" id="hesapla">', 1)
        s2 = s2.replace('<a href="#teklif" class="main">Teklif Al</a>', '<a href="#hesapla" class="main">Fiyatı hesapla</a>', 1)
        s2 = s2.replace('</head>', SERIT_CSS + '</head>', 1)
        yaz(f, s2)


SITE = 'https://www.istanbulprintlab.com'

REHBER_LINK = {'duvar-kagidi-baski': '/rehber/greenguard-gold-cocuk-odasi-duvar-kagidi/', 'folyo-baski': '/rehber/3m-mi-oracal-mi-folyo-omru/',
               'folyo-yazi-kesim': '/rehber/3m-mi-oracal-mi-folyo-omru/', 'one-way-vision-baski': '/rehber/one-way-vision-nedir/',
               'branda-baski': '/rehber/iyi-branda-baski-nasil-anlasilir/', 'afis-baski': '/rehber/iyi-branda-baski-nasil-anlasilir/'}


def kalite_hizmet_ve_ri():
    # hesaplayıcısız hizmet sayfalarına kalite satırı + tüm sayfaların altına Reklamİstanbul yönlendirmesi
    K = {'ofis-cam-filmi': ('Baskılı filmlerde Japonya\'dan orijinal Mimaki mürekkep: GREENGUARD Gold sertifikalı, düşük kimyasal salımlı · net baskı', '/rehber/ofis-cami-kumlama-mi-baskili-film-mi/'),
         'cam-yazisi-uygulama': ('Orijinal Oracal ve 3M folyo · Mimaki ile net, temiz kesim', '/rehber/3m-mi-oracal-mi-folyo-omru/')}
    for k, (t, l) in K.items():
        f = '%s/%s/index.html' % (DIST, k)
        s = oku(f)
        if 'class="hs-kalite"' in s:
            continue
        s2 = re.sub(r'(<p class="lead"[^>]*>.*?</p>)', lambda mm: mm.group(1) + '<p class="hs-kalite" style="margin:12px 0 0;font-size:14px;line-height:1.45;padding:8px 12px;border-left:3px solid #3E5843;background:#FAF2E6;max-width:720px">%s · <a href="%s">Neden önemli?</a></p>' % (E(t), l), s, count=1, flags=re.S)
        yaz(f, s2)
    ri = '<a href="https://www.reklamistanbul.com.tr/" target="_blank" rel="noopener" style="color:var(--mute)">Büyük ölçekli tabela ve cephe işleri: Reklamİstanbul</a>'
    for f in glob.glob('%s/**/index.html' % DIST, recursive=True):
        if '/admin/' in f or '/yonetim/' in f or '/siparis/' in f:
            continue
        s = oku(f)
        a = '<div class="wrap base"><span>© 2026 IstanbulPrintLab</span>'
        if a in s and 'reklamistanbul.com.tr/" target="_blank" rel="noopener" style="color:var(--mute)"' not in s:
            dl = (re.search(r'<html lang="([a-z]+)', s) or [None, 'tr'])[1]
            t = ri
            if dl != 'tr' and os.path.exists('ceviri_tr/%s.json' % dl):
                t = ri.replace('Büyük ölçekli tabela ve cephe işleri: Reklamİstanbul', E(js('ceviri_tr/%s.json' % dl).get('Büyük ölçekli tabela ve cephe işleri: Reklamİstanbul', 'Reklamİstanbul')))
            s = s.replace(a, a + t, 1)
            yaz(f, s)

# ---------- Çerez onayı + Google Consent Mode + PostHog (src/cerez_onay.py) ----------
import cerez_onay  # noqa: E402
import cok_dil
import ulke_kargo  # noqa: E402
import bilgi_kutusu  # noqa: E402
import eski_panel  # noqa: E402
import kalite_yabanci  # noqa: E402
import yabanci_urun  # noqa: E402
import yabanci_rehber  # noqa: E402
import menu  # noqa: E402
import hizmetler  # noqa: E402
import sistem_metinleri  # noqa: E402
import panel_isaret  # noqa: E402
import bilgi_sayfalari  # noqa: E402
import gorunum  # noqa: E402
import yonlendirmeler  # noqa: E402
import yeni_gorunum  # noqa: E402
import kampanya  # noqa: E402
CEREZ = dict(
    bant=False,  # True yapılırsa sağ alttaki çerez onay bandı geri gelir
    anahtar='ipl_cerez', posthog='phc_sXf3DbVV3R6LBHcQTHi7T4boryXwiLoVidPvEoB3XPY7',  # herkese açık proje anahtarı
    diller=['tr', 'en'], yedek='tr', politika={'tr': '/cerez-politikasi/', 'en': '/en/privacy/', 'ar': '/ar/privacy/', 'ru': '/ru/privacy/', 'fr': '/fr/privacy/', 'de': '/de/privacy/', 'ur': '/ur/privacy/', 'es': '/es/privacy/', 'it': '/it/privacy/', 'fa': '/fa/privacy/'},
    renk=dict(zemin='#FFFFFF', yazi='#3E5843', cizgi='#CED2C8', vurgu='#3E5843', vurgu_yazi='#FFFFFF'))
ESKI_IZIN = "gtag('consent','default',{ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted'});"


def cerez_ekle(s):
    if CEREZ.get('bant', True):
        s = s.replace(ESKI_IZIN + '\n', '').replace(ESKI_IZIN, '')
    return cerez_onay.uygula(s, CEREZ)


def calistir():
    try:
        main()
        import gorsel_surum
        print('Yeni sürüm adresi verilen görsel / sayfa: %s / %s' % gorsel_surum.uygula(DIST))
        import gorsel_ad
        print('Markalı adla yayınlanan ürün fotoğrafı / güncellenen sayfa: %s / %s' % gorsel_ad.uygula(DIST))
        import ic_bag
        print('Rehber/galeri bağlantısı eklenen ürün / galeri bölümü / ürün sayfasına giden form / fotoğraf grubu adı / yabancı sayfada kutusu taşınan: %s / %s / %s / %s / %s' % ic_bag.uygula(DIST, [k for k, u in json.load(open('siparis/src/fiyatlar.json', encoding='utf-8'))['urunler'].items() if u['tur'] == 'hazir']))
        import alt_ceviri
        print('Fotoğraf açıklaması çevrilen yabancı sayfa: %d' % alt_ceviri.uygula(DIST))
        import sepet as SP
        print('Sepette teslim süresi yazan ürün: %d' % SP.sure_yaz(DIST))
        import hiz
        print('Hız: yazı tipi yerelleştirilen sayfa / küçük kopya / fotoğrafı işaretlenen sayfa / ölçümü sonraya kalan / ilk görseli bildirilen / yazı tipi yerel form: %s / %s / %s / %s / %s / %s' % hiz.uygula(DIST))
    except (S.IcerikHatasi, FiyatHatasi) as e:
        print('\nYAYIN DURDURULDU — site değişmedi.\nSebep: %s\n' % e)
        YB.bildir(SITE, False, str(e))
        sys.exit(1)
    except Exception as e:
        YB.bildir(SITE, False, 'Beklenmeyen teknik hata (%s: %s). Bu sizin girdiğiniz içerikten kaynaklanmıyor olabilir; Claude\'a iletin.' % (type(e).__name__, e))
        raise
    YB.bildir(SITE, True)


if __name__ == '__main__':
    calistir()
