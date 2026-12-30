# -*- coding: utf-8 -*-
"""Panelden eklenen yeni hizmet sayfaları ve kapatılan hizmetler.

content/hizmetler/<adres>.json  -> /<adres>/ (Türkçe; pirinç tabela sayfasının tasarımıyla üretilir)
content/hizmet_durumu.json      -> {"kapali": ["/pirinc-tabela/", ...]}
  Kapalı hizmetin Türkçe sayfası (ve varsa yabancı dil karşılıkları) siteden kaldırılır, adresi ana sayfaya
  yönlenir (geçici yönlendirme: yeniden açılınca hemen çalışır), site haritasından, menülerden ve ana sayfa
  kartlarından çıkar. Hiçbir dosya silinmez; yeniden açmak için listeden çıkarmak yeterlidir."""
import html
import json
import glob
import os
import re

import sayfalar as S

YOL_RE = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
DILLER = ('en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa')
SITE = 'https://www.istanbulprintlab.com'
# Yeni hizmet sayfasına verilemeyecek adresler (sitenin bölümleri)
AYRILMIS = {'en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa', 'img', 'yonetim', 'admin', 'siparis', 'odeme', 'api', 'galeri',
            'projeler', 'rehber', 'istanbul', 'hizmet', 'urun', 'urun-kategori', 'kvkk', 'iletisim'}

SABLON = 'site/pirinc-tabela/index.html'
STIL = ('<style>.hz{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:56px;padding-top:24px;padding-bottom:40px;align-items:start}'
        '.hz img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:6px}.hz ul{margin:20px 0 0;padding-left:20px;display:grid;gap:8px}'
        '.hz .row{margin-top:26px;flex-wrap:wrap}.hz .row .btn{white-space:nowrap}.hz-kare{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.hz-kare img{width:100%;height:auto;aspect-ratio:1/1;object-fit:cover;border-radius:6px}'
        '.hz-ozel{margin-top:22px}.hz-sss{padding-bottom:72px}'
        '@media (max-width:900px){.hz{grid-template-columns:1fr;gap:28px}.hz-kare{grid-template-columns:repeat(2,minmax(0,1fr))}}</style>')


def E(s):
    return html.escape(str(s or ''), quote=True)


def kapali_oku(kaynak='content/hizmet_durumu.json'):
    if not os.path.exists(kaynak):
        return set()
    try:
        d = json.load(open(kaynak, encoding='utf-8'))
    except ValueError:
        return set()
    return {y for y in d.get('kapali') or [] if isinstance(y, str) and re.fullmatch(r'/(?:(?:rehber|istanbul)/)?[a-z0-9]+(?:-[a-z0-9]+)*/', y)}


def kapali_hazir(urunler, kaynak='content/hizmet_durumu.json'):
    """Panelden kapatılan hazır ürünlerin kodları (sayfa adresi = ürün kodu)."""
    k = kapali_oku(kaynak)
    return [kod for kod, u in urunler.items() if u.get('tur') == 'hazir' and '/%s/' % kod in k]


def hedef_oku(kaynak='content/hizmet_durumu.json'):
    """Panelde seçilen yönlendirme hedefleri: {kapatılan yol: gideceği yol}. Geçersiz olanlar atlanır."""
    if not os.path.exists(kaynak):
        return {}
    try:
        d = json.load(open(kaynak, encoding='utf-8'))
    except ValueError:
        return {}
    H = d.get('hedef') or {}
    yol_re = re.compile(r'/(?:[a-z0-9]+(?:-[a-z0-9]+)*/)*')
    return {k: v for k, v in H.items() if isinstance(k, str) and isinstance(v, str) and yol_re.fullmatch(k) and yol_re.fullmatch(v) and k != v}


def _hedef_sec(dist, yol, varsayilan, hedefler, kapali, kaldirilan):
    """Seçilen hedef geçerliyse onu, değilse varsayılanı döndürür. Döngü, zincir ve kapalı sayfaya yönlenme engellenir."""
    h = hedefler.get(yol)
    if not h:
        return varsayilan
    gorulen = {yol}
    while h in hedefler and h in kapali and h not in gorulen:  # kapatılan bir sayfaya gidiyorsa onun hedefini izle
        gorulen.add(h)
        h = hedefler[h]
    if h in gorulen or h in kapali or h in kaldirilan:
        return varsayilan
    if h != '/' and not os.path.exists(os.path.join(dist, h.strip('/'), 'index.html')):
        return varsayilan
    return h


def _yabanci_karsilik(dist, hedef, dil):
    """Türkçe hedef sayfanın verilen dildeki karşılığı (hreflang bağlantısından); yoksa None."""
    if hedef == '/':
        return '/%s/' % dil
    p = os.path.join(dist, hedef.strip('/'), 'index.html')
    if not os.path.exists(p):
        return None
    m = re.search(r'<link rel="alternate" hreflang="%s" href="(?:https?://[^/"]+)?(/%s/[^"]*)"' % (dil, dil), open(p, encoding='utf-8').read())
    if m and os.path.exists(os.path.join(dist, m.group(1).strip('/'), 'index.html')):
        return m.group(1)
    return None


def yeni_sayfalar(kaynak='content/hizmetler'):
    L = []
    for f in sorted(glob.glob(os.path.join(kaynak, '*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        yol = (d.get('yol') or os.path.splitext(os.path.basename(f))[0]).strip()
        if not YOL_RE.match(yol) or yol in AYRILMIS:
            raise S.IcerikHatasi('Yeni hizmet sayfasının adresi geçersiz: %r' % yol)
        if not str(d.get('baslik') or '').strip():
            raise S.IcerikHatasi('/%s/ yeni hizmet sayfasının başlığı boş.' % yol)
        d['yol'] = yol
        L.append(d)
    return L


def _hesaplayici(d):
    kod = str(d.get('hesap') or '')
    if not re.fullmatch(r'[a-z0-9-]+', kod):
        return ''
    try:
        F = json.load(open('siparis/src/fiyatlar.json', encoding='utf-8'))['urunler']
    except Exception:
        return ''
    if kod not in F:
        return ''
    return ('<style>.sp-cerceve{margin-top:22px}.sp-cerceve iframe{width:100%%;border:0;display:block;height:900px;background:transparent}</style>'
            '<div class="sp-cerceve"><iframe data-sp src="/siparis/%s/?gomulu=1" title="Fiyat hesapla ve sipariş ver"></iframe>'
            '<noscript><p><a class="btn" href="/siparis/%s/">Fiyat hesapla ve sipariş ver</a></p></noscript></div>') % (kod, kod)


def _govde(d, wa):
    fot = [x for x in d.get('fotolar') or [] if x.get('gorsel') and not x.get('gizle') and not str(x['gorsel']).endswith('.mp4')]
    kapak = fot[0] if fot else None
    sol = ('<div class="crop"><i class="cm" aria-hidden="true"></i><img class="ph" src="%s" alt="%s" width="1080" height="810"></div>' % (S.gorsel(kapak['gorsel']), S.attr(kapak.get('aciklama') or d['baslik']))) if kapak else '<div></div>'
    maddeler = ''.join('<li>%s</li>' % S.m2h(x) for x in d.get('neden') or [] if str(x).strip())
    ozel = ''.join('<tr><th scope="row">%s</th><td>%s</td></tr>' % (S.m2h(x.get('ad')), S.m2h(x.get('deger'))) for x in d.get('ozellikler') or [] if x.get('ad'))
    wa_metin = 'Merhaba, %s için teklif almak istiyorum.' % re.sub(r'[*\[\]()]', '', d['baslik'])
    sag = ('<div>%s<h1 style="margin-top:8px">%s</h1>%s%s%s'
           '<div class="row"><a class="btn" href="#teklif" style="flex:1">Teklif al</a><a class="btn ghost" href="https://wa.me/%s?text=%s">WhatsApp\'tan yazın</a></div></div>') % (
        ('<span class="tag">%s</span>' % S.m2h(d['etiket'])) if d.get('etiket') else '', S.m2h(d['baslik']),
        ('<p class="lead" style="margin-top:10px">%s</p>' % S.m2h(d['giris'])) if d.get('giris') else '',
        ('<ul>%s</ul>' % maddeler) if maddeler else '',
        ('<table class="spec hz-ozel"><tbody>%s</tbody></table>' % ozel) if ozel else '',
        wa, re.sub(r'[^A-Za-z0-9]', lambda m: ''.join('%%%02X' % b for b in m.group(0).encode('utf-8')), wa_metin))
    kareler = ''.join('<img class="ph" src="%s" alt="%s" width="1000" height="1000" loading="lazy">' % (S.gorsel(x['gorsel']), S.attr(x.get('aciklama'))) for x in fot[1:])
    sss = [x for x in d.get('sss') or [] if x.get('soru') and x.get('cevap')]
    sss_html = ''.join('<details%s><summary>%s<span class="plus" aria-hidden="true">+</span></summary><p>%s</p></details>' % (' open' if x.get('acik') else '', S.m2h(x['soru']), S.m2h(x['cevap'])) for x in sss)
    hs = _hesaplayici(d)
    if hs:  # hesaplayıcılı ürün: teklif yerine fiyat hesaplama
        sag = re.sub(r'<div class="row">.*?</div></div>$', '</div>', sag, flags=re.S)  # düğmeleri fiyat şeridi verir
    return ('<div class="view" data-view="%s">\n<div class="wrap crumbs"><a href="/">Ana sayfa</a> / <a href="/baski/">Baskı hizmetleri</a> / %s</div>\n%s\n'
            '<section class="wrap hz">\n%s\n%s\n</section>\n%s%s%s</div>') % (
        E(d['yol']), S.m2h(d['baslik']), STIL, sol, sag,
        ('<section class="wrap" style="padding-bottom:40px">%s</section>\n' % hs) if hs else '',
        ('<section class="wrap" style="padding-bottom:72px"><div class="hz-kare">%s</div></section>\n' % kareler) if kareler else '',
        ('<section class="wrap hz-sss"><h2 class="h2" style="font-size:32px">Sık sorulan sorular</h2><div style="border-top:1px solid var(--line);margin-top:20px">%s</div></section>\n' % sss_html) if sss_html else ''), sss


def _kabuk(sablon, d, govde, sss):
    s = sablon
    yol = '/%s/' % d['yol']
    baslik = d.get('seo_baslik') or '%s | IstanbulPrintLab' % S.m2t(d['baslik'])
    aciklama = d.get('seo_aciklama') or S.m2t(d.get('giris') or d['baslik'])[:155]
    t0 = re.search(r'<title>(.*?)</title>', s).group(1)
    d0 = re.search(r'<meta name="description" content="([^"]*)">', s).group(1)
    s = s.replace('<title>%s</title>' % t0, '<title>%s</title>' % html.escape(baslik, quote=False))
    s = s.replace('content="%s"' % t0, 'content="%s"' % E(baslik)).replace('content="%s"' % d0, 'content="%s"' % E(aciklama))
    s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', s)
    s = s.replace('%s/pirinc-tabela/' % SITE, SITE + yol)
    s = s.replace('"name": "Butik pirinç tabela"', '"name": %s' % json.dumps(S.m2t(d['baslik']), ensure_ascii=False).replace('<', '\\u003c'))
    # şablonun Service şeması pirinç tabelayı anlatır; üretilen hizmet sayfasına kopyalanmaz (yanıltıcı olur)
    s = re.sub(r'<script type="application/ld\+json">\{[^<]*"@type": "Service"[^<]*\}</script>\n?', '', s)
    s = re.sub(r' data-en="[^"]*"', '', s)
    a, b = s.index('<main id="icerik">'), s.index('</main>')
    s = s[:a] + '<main id="icerik">\n' + govde + '\n' + s[b:]
    if sss:
        ld = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': S.m2t(x['soru']), 'acceptedAnswer': {'@type': 'Answer', 'text': S.m2t(x['cevap'])}} for x in sss]}
        s = s.replace('</head>', '<script type="application/ld+json">%s</script>\n</head>' % json.dumps(ld, ensure_ascii=False).replace('<', '\\u003c'), 1)
    return s


def uret(dist, wa='905325237364'):
    """Yeni hizmet sayfalarını üretir; site haritasına ekler. Üretilen adres listesini döndürür."""
    L = yeni_sayfalar()
    if not L:
        return []
    sablon = open(SABLON, encoding='utf-8').read()
    smy = os.path.join(dist, 'sitemap.xml')
    sm = open(smy, encoding='utf-8').read()
    out = []
    for d in L:
        hedef = os.path.join(dist, d['yol'], 'index.html')
        if os.path.exists(hedef):
            raise S.IcerikHatasi('/%s/ adresinde zaten bir sayfa var; yeni hizmet sayfası için başka bir adres seçin.' % d['yol'])
        govde, sss = _govde(d, wa)
        os.makedirs(os.path.dirname(hedef), exist_ok=True)
        open(hedef, 'w', encoding='utf-8').write(_kabuk(sablon, d, govde, sss))
        if '%s/%s/<' % (SITE, d['yol']) not in sm:
            sm = sm.replace('</urlset>', '  <url><loc>%s/%s/</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>\n</urlset>' % (SITE, d['yol']))
        out.append('/%s/' % d['yol'])
    open(smy, 'w', encoding='utf-8').write(sm)
    return out


def kapat(dist, kapali, hedefler=None):
    """Kapalı hizmetleri siteden kaldırır. Kaldırılan adreslerin listesini döndürür (Türkçe + yabancı dil karşılıkları).
    hedefler: panelde seçilen yönlendirme hedefleri; seçilmemişse ana sayfa / ilgili liste sayfası."""
    if not kapali:
        return []
    import shutil
    hedefler = hedefler or {}
    giden = []
    # Hedefler, sayfalar silinmeden önce belirlenir (yabancı karşılıklar hedef sayfanın hreflang bağlantısından okunur)
    secilen = {}
    for yol in sorted(kapali):
        ust = re.match(r'^/(rehber|istanbul)/', yol)
        v = '/%s/' % ust.group(1) if ust else '/'
        h = _hedef_sec(dist, yol, v, hedefler, kapali, set())
        secilen[yol] = (h, {dil: _yabanci_karsilik(dist, h, dil) for dil in DILLER} if h != v else {})
    for yol in sorted(kapali):
        p = os.path.join(dist, yol.strip('/'), 'index.html')
        if not os.path.exists(p):
            yy = json.load(open('content/hazir_yabanci_yol.json', encoding='utf-8'))['yollar'].get(yol.strip('/'))
            if yy:  # kapalı hazır ürün hiç üretilmedi (build.py); eski adresleri listeye yönlensin
                h = hedefler.get(yol)
                giden.append((yol, h if h and h not in kapali and os.path.exists(os.path.join(dist, h.strip('/'), 'index.html')) else '/hazir-urunler/'))
                giden += [('/%s/%s/' % (dil, yy), '/%s/ready-made-signs/' % dil) for dil in DILLER]
            continue
        s = open(p, encoding='utf-8').read()
        m = re.search(r' data-en="en-([a-z0-9-]+)"', s)
        # Yabancı dil karşılıkları sayfanın hreflang bağlantılarından (adresleri dile göre farklı olabilir)
        karsilik = {}
        for dil, ad in re.findall(r'<link rel="alternate" hreflang="([a-z]{2})" href="(?:https?://[^/"]+)?(/[a-z]{2}/[a-z0-9-]+(?:/[a-z0-9-]+)*/)"', s):
            if dil in DILLER and ad.startswith('/%s/' % dil):
                karsilik[dil] = ad
        shutil.rmtree(os.path.dirname(p))
        ust = re.match(r'^/(rehber|istanbul)/', yol)
        th, yh = secilen.get(yol, (None, {}))
        giden.append((yol, th or ('/%s/' % ust.group(1) if ust else '/')))
        if ust and ust.group(1) == 'rehber':  # rehber yazısının yabancı dil karşılıkları (/en/guides/... vb.)
            try:
                import yabanci_rehber
                en = yabanci_rehber.AD.get(yol.strip('/').split('/')[1])
            except Exception:
                en = None
            if en:
                for dil in DILLER:
                    q = os.path.join(dist, dil, yabanci_rehber.KLASOR, en)
                    if os.path.isdir(q):
                        shutil.rmtree(q)
                        giden.append(('/%s/%s/%s/' % (dil, yabanci_rehber.KLASOR, en), yh.get(dil) or '/%s/%s/' % (dil, yabanci_rehber.KLASOR)))
        for dil, ad in sorted(karsilik.items() if not (ust and ust.group(1) == 'rehber') else []):
            q = os.path.join(dist, ad.strip('/'))
            if os.path.isdir(q) and os.path.exists(os.path.join(q, 'index.html')) and not any(g == ad for g, _ in giden):
                shutil.rmtree(q)
                giden.append((ad, yh.get(dil) or '/%s/' % dil))
        if m:  # yabancı dil karşılıkları (/en/stickers/ vb.)
            for dil in DILLER:
                q = os.path.join(dist, dil, m.group(1))
                if os.path.isdir(q):
                    shutil.rmtree(q)
                    giden.append(('/%s/%s/' % (dil, m.group(1)), yh.get(dil) or '/%s/' % dil))
    smy = os.path.join(dist, 'sitemap.xml')
    sm = open(smy, encoding='utf-8').read()
    for y, _ in giden:
        sm = re.sub(r'\s*<url>\s*<loc>%s%s</loc>.*?</url>' % (re.escape(SITE), re.escape(y)), '', sm, flags=re.S)
    open(smy, 'w', encoding='utf-8').write(sm)
    # Sitedeki bağlantılar: menülerde bağlantı tamamen çıkar, yazı içinde yalnızca bağlantı kalkar (yazı kalır).
    yollar = sorted({y for y, _ in giden}, key=len, reverse=True)
    hedef = re.compile(r'<a\s[^>]*?href="(?:%s)?(%s)(?:#[^"]*)?"[^>]*>(.*?)</a>' % (re.escape(SITE), '|'.join(re.escape(y) for y in yollar)), re.S)
    for kok, _, dosyalar in os.walk(dist):
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            q = os.path.join(kok, f)
            s = open(q, encoding='utf-8').read()
            if not hedef.search(s):
                continue
            s2 = re.sub(r'<nav\b.*?</nav>', lambda m: hedef.sub('', m.group(0)), s, flags=re.S)
            # Rehber ve bölge listelerinde satır tamamen çıkar
            s2 = re.sub(r'<li\b[^>]*><b><a [^>]*>(?:(?!</?li\b).){0,600}?</li>', lambda m: '' if hedef.search(m.group(0)) else m.group(0), s2, flags=re.S)
            s2 = hedef.sub(lambda m: m.group(2), s2)
            s2 = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="(?:%s)?(?:%s)">\n?' % (re.escape(SITE), '|'.join(re.escape(y) for y in yollar)), '', s2)
            if s2 != s:
                open(q, 'w', encoding='utf-8').write(s2)
    rd = os.path.join(dist, '_redirects')
    ek = ''.join('%s  %s  302\n%s*  %s  302\n' % (y, h, y, h) for y, h in giden)
    # önce oku, sonra yaz: open(rd,'w') dosyayı hemen boşaltır; tek satırda okununca eski kurallar siliniyordu
    eski_kurallar = open(rd, encoding='utf-8').read()
    open(rd, 'w', encoding='utf-8').write(ek + eski_kurallar)
    return [y for y, _ in giden]


def baglanti_kapali(adres, kapali):
    """Bir bağlantı kapalı bir hizmete mi gidiyor? (/pirinc-tabela/ ve /pirinc-tabela/#bolum)"""
    a = str(adres or '').split('#', 1)[0]
    return bool(a) and a in kapali
