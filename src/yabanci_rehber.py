"""Türkçe rehber makalelerinin yabancı dil sürümleri: /<dil>/guides/<ad>/ ve /<dil>/guides/
Kabuk: o dilin gizlilik sayfası (üst menü, alt bilgi, dil). İçerik: Türkçe rehberin <main> bölümü, sözlükle çevrilir.
Türk lirası/KDV geçen paragraf, madde ve soru-cevap yabancı dilde çıkarılır (yurt dışı fiyatıyla çelişmesin).
Çeviri: ceviri_tr/rehber/<dil>.json. Çevirisi eksik paragraf, madde ya da soru o dilde yazılmaz; başlığı ya da açıklaması çevrilmemiş makale üretilmez."""
import glob, html, json, os, re
import cok_dil, kalite_yabanci

SITE = 'https://www.istanbulprintlab.com'
AD = {'3m-mi-oracal-mi-folyo-omru': '3m-or-oracal-vinyl-lifespan', 'baski-dosyasi-hazirlama': 'print-file-preparation',
      'branda-mi-mesh-mi': 'banner-or-mesh', 'cam-filmi-secimi': 'choosing-window-film',
      'fotoblok-foreks-baski': 'foam-board-printing-guide', 'fuar-ve-etkinlik-baski-listesi': 'trade-show-print-checklist',
      'greenguard-gold-cocuk-odasi-duvar-kagidi': 'greenguard-gold-childrens-room-wallpaper',
      'iyi-branda-baski-nasil-anlasilir': 'how-to-spot-a-good-banner-print', 'ofis-cam-filmi-fiyati': 'office-window-film-cost',
      'ofis-cami-kumlama-mi-baskili-film-mi': 'office-glass-frosted-or-printed-film', 'one-way-vision-nedir': 'what-is-one-way-vision',
      'sticker-mi-folyo-baski-mi': 'sticker-or-printed-vinyl', 'sticker-olcu-ve-kesim-payi': 'sticker-size-and-cut-margin',
      'cam-filmi-nasil-yapistirilir-nasil-sokulur': 'how-to-apply-and-remove-window-film',
      'fotoblok-foreks-kac-mm-olmali': 'foam-board-thickness', 'mat-mi-parlak-mi-laminasyon': 'matte-or-gloss-lamination',
      'sticker-mi-rulo-etiket-mi': 'sheet-stickers-or-roll-labels', 'ucretsiz-baski-sablonlari': 'free-print-templates',
      'baski-terimleri-sozlugu': 'printing-glossary'}
# Her dilde ayrı yazılmış rehberler (çeviri değil): content/yabanci_rehberler/<ad>.json, eşleşen Türkçe rehberin adresiyle
OZEL = {}
for _f in sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'content', 'yabanci_rehberler', '*.json'))):
    _d = json.load(open(_f, encoding='utf-8'))
    AD[_d['tr']] = os.path.splitext(os.path.basename(_f))[0]
    OZEL[_d['tr']] = _d['diller']
KLASOR = 'guides'
ISARET = {'en': 'en_GB', 'de': 'de_DE', 'fr': 'fr_FR', 'es': 'es_ES', 'it': 'it_IT', 'ru': 'ru_RU', 'ar': 'ar_AR', 'fa': 'fa_IR', 'ur': 'ur_PK'}


def _main(s):
    i = s.find('<main id="icerik">')
    return s[i:s.find('</main>', i) + len('</main>')]


def _fiyatsiz(x):
    F = lambda t: '₺' in t or 'KDV' in t
    x = re.sub(r'<li\b.*?</li>', lambda m: '' if F(m.group(0)) else m.group(0), x, flags=re.S)
    x = re.sub(r'(<h3\b[^>]*>.*?</h3>)(<p\b[^>]*>.*?</p>)', lambda m: '' if F(m.group(0)) else m.group(0), x, flags=re.S)
    x = re.sub(r'<p\b.*?</p>', lambda m: '' if F(m.group(0)) else m.group(0), x, flags=re.S)
    x = re.sub(r'<tr>.*?</tr>', lambda m: '' if F(m.group(0)) else m.group(0), x, flags=re.S)
    x = re.sub(r'<ul\b[^>]*>\s*</ul>', '', x)
    # altı boş kalan başlık (içeriği fiyat olduğu için çıkan bölüm)
    for _ in range(3):
        x = re.sub(r'<h2\b[^>]*>(?:(?!</h2>).)*</h2>\s*(?=<h2\b|</div>|<div class="row")', '', x, flags=re.S)
    return x


def _baglar(x, dil, harita):
    def bag(m):
        once, href, sonra, ic = m.group(1), m.group(2), m.group(3), m.group(4)
        yalin, _, ek = href.partition('#')
        ek = ('#' + ek) if ek else ''
        if href in cok_dil.YALNIZ_TR and not href.startswith('/rehber/'):
            return m.group(4) if m.lastindex >= 4 else m.group(2)
        if yalin.startswith('/rehber/'):
            k = yalin[len('/rehber/'):].strip('/')
            if not k:
                return '<a%shref="/%s/%s/"%s>%s</a>' % (once, dil, KLASOR, sonra, ic)
            if k in AD:
                return '<a%shref="/%s/%s/%s/"%s>%s</a>' % (once, dil, KLASOR, AD[k], sonra, ic)
            return ic
        if yalin == '/':
            return '<a%shref="/%s/"%s>%s</a>' % (once, dil, sonra, ic)
        if yalin in harita:
            h = harita[yalin]
            import diller
            h = h if diller.yalniz_en(h, dil) else h.replace('/en/', '/%s/' % dil, 1)
            return '<a%shref="%s%s"%s>%s</a>' % (once, h, ek, sonra, ic)
        if href.startswith(('http', 'mailto:', 'tel:', '#')):
            return m.group(0)
        return ic
    return re.sub(r'<a\b([^>]*?)href="([^"]*)"([^>]*)>(.*?)</a>', bag, x, flags=re.S)


def _ozel(d, C):
    """Ayrı yazılmış rehberin sayfa gövdesi: Türkçe rehberlerle aynı düzen."""
    import sayfalar as S
    P = ['<span class="tag">%s</span>' % html.escape(C['Rehber']), '<h1 class="h2" style="margin:12px 0">%s</h1>' % S.m2h(d['baslik']), '<p class="lead">%s</p>' % S.m2h(d['giris'])]
    for b in d['bolumler']:
        P.append('<h2>%s</h2>' % S.m2h(b['baslik']))
        P += ['<p>%s</p>' % S.m2h(x) for x in b['yazi'].split('\n\n')]
    P.append('<h2>%s</h2><div style="border-top:1px solid var(--line);margin-top:12px">%s</div>' % (html.escape(C['Sık sorulan sorular']), ''.join(
        '<details><summary>%s<span class="plus" aria-hidden="true">+</span></summary><p>%s</p></details>' % (S.m2h(x['soru']), S.m2h(x['cevap'])) for x in d['sss'])))
    return ('<main id="icerik">\n<div class="view legal">\n<section class="wrap" style="padding-top:24px;padding-bottom:112px"><div style="max-width:860px">\n%s\n'
            '<div class="row" style="margin-top:32px"><a class="btn" href="https://wa.me/905325237364" target="_blank" rel="noopener">%s</a></div>\n</div></section>\n</div>\n</main>') % ('\n'.join(P), html.escape(C["WhatsApp'tan yazın"]))


def _bas(s):
    t = re.search(r'<title>(.*?)</title>', s, re.S)
    d = re.search(r'<meta name="description" content="([^"]*)"', s)
    return html.unescape(t.group(1)).strip() if t else '', html.unescape(d.group(1)).strip() if d else ''


def _kaynaklar(dist):
    out = []
    for k in list(AD) + ['']:
        f = os.path.join(dist, 'rehber', k, 'index.html')
        if os.path.exists(f):
            s = open(f, encoding='utf-8').read()
            if not k:  # dizin: yabancı dilde karşılığı olmayan (panelden yeni eklenen) rehberlerin satırı çıkar
                s = re.sub(r'<li\b[^>]*>(?:(?!</li>).)*?href="/rehber/([a-z0-9-]+)/"(?:(?!</li>).)*</li>', lambda m: m.group(0) if m.group(1) in AD else '', s, flags=re.S)
            out.append((k, s))
    return out


def noktalama(x, dil):
    """Bağlantıdan sonra gelen nokta/virgül önünde Türkçe cümle düzeninden kalan boşluk silinir ('sayfa .' → 'sayfa.')."""
    return re.sub(r'</a>\s+([.,،。۔]|:(?!//))' if dil != 'fr' else r'</a>\s+([.,])', r'</a>\1', x)


def _eksiksiz(x, C, eksik):
    """Çevirisi eksik satır, madde, soru ya da paragraf o dilde yazılmaz; makalenin kalanı yayınlanır.
    (2 Ocak 2027: tek bir 'Fiyat' sözü eksik diye makale 9 dilde hiç üretilmemiş, adresi 404 vermişti.)"""
    def al(m):
        ek = [t for t in cok_dil.metinler(m.group(0)) if not C.get(t)]
        eksik.update(ek)
        return '' if ek else m.group(0)
    for kalip in (r'<tr>.*?</tr>', r'<li\b.*?</li>', r'<h3\b[^>]*>.*?</h3>\s*<p\b[^>]*>.*?</p>', r'<p\b.*?</p>'):
        x = re.sub(kalip, al, x, flags=re.S)
    return x


def _icerik(s, dil, harita):
    m = _main(s)
    m = re.sub(r'<div class="wrap crumbs">.*?</div>', '', m, count=1, flags=re.S)
    return _baglar(_fiyatsiz(m), dil, harita)


def gereken(dist):
    harita = cok_dil._tr_en_haritasi(dist)
    out = []
    for k, s in _kaynaklar(dist):
        t, d = _bas(s)
        out += [t, d] + cok_dil.metinler(_icerik(s, 'en', harita))
    out += ['Ana sayfa', 'Rehber', 'Son güncelleme: 5 Aralık 2026']
    seen = set()
    return [x for x in out if x and not (x in seen or seen.add(x))]


def _sema(dil, k, baslik, aciklama, govde, url, yol_adi):
    sss = []
    i = govde.find('<h2')
    for h, p in re.findall(r'<h3\b[^>]*>(.*?)</h3><p\b[^>]*>(.*?)</p>', govde, re.S):
        sss.append({'@type': 'Question', 'name': html.unescape(re.sub('<[^>]+>', '', h)).strip(),
                    'acceptedAnswer': {'@type': 'Answer', 'text': html.unescape(re.sub('<[^>]+>', '', p)).strip()}})
    temiz = lambda y: html.unescape(re.sub(r'\s+', ' ', re.sub('<[^>]+>', '', re.sub(r'<span class="plus"[^>]*>.*?</span>', '', y, flags=re.S)))).strip()
    for h, p in re.findall(r'<details\b[^>]*>\s*<summary[^>]*>(.*?)</summary>\s*<p\b[^>]*>(.*?)</p>', govde, re.S):
        sss.append({'@type': 'Question', 'name': temiz(h), 'acceptedAnswer': {'@type': 'Answer', 'text': temiz(p)}})
    g = [{'@type': 'Article', 'headline': baslik, 'description': aciklama, 'inLanguage': dil, 'mainEntityOfPage': url,
          'datePublished': '2026-12-05', 'dateModified': '2026-12-05',
          'author': {'@id': SITE + '/#kurum'}, 'publisher': {'@id': SITE + '/#kurum'}}] if k else []
    if sss:
        g.append({'@type': 'FAQPage', 'mainEntity': sss})
    # Google'a sayfa yolu: Ana sayfa / Rehber / makale
    adim = [(yol_adi[0], '%s/%s/' % (SITE, dil)), (yol_adi[1], '%s/%s/%s/' % (SITE, dil, KLASOR))] + ([(baslik, url)] if k else [])
    g.append({'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i, 'name': a, 'item': u} for i, (a, u) in enumerate(adim, 1)]})
    return ('<script type="application/ld+json">%s</script>' % json.dumps({'@context': 'https://schema.org', '@graph': g}, ensure_ascii=False)) if g else ''


def uygula(dist, kok):
    harita = cok_dil._tr_en_haritasi(dist)
    rapor = {}
    kaynak = _kaynaklar(dist)
    for dil in kalite_yabanci.P:
        f = os.path.join(kok, 'ceviri_tr', 'rehber', '%s.json' % dil)
        C = json.load(open(f, encoding='utf-8')) if os.path.exists(f) else {}
        import yabanci_urun
        C = yabanci_urun.panel_ceviri(C, dil, kok)
        kabuk_f = os.path.join(dist, dil, 'privacy', 'index.html')
        if not os.path.exists(kabuk_f):
            continue
        kabuk = open(kabuk_f, encoding='utf-8').read()
        kabuk = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', kabuk)
        kabuk = re.sub(r'<script type="application/ld\+json">(?:(?!</script>).)*BreadcrumbList(?:(?!</script>).)*</script>\n?', '', kabuk, flags=re.S)
        n, eksik = 0, set()
        uretilen = set()
        for k, v in OZEL.items():  # dizin sayfasındaki adı
            if dil in v:
                for a, b in kaynak:
                    if a == k:
                        m = re.search(r'<h1[^>]*>(.*?)</h1>', b, re.S)
                        C[html.unescape(re.sub('<[^>]+>', '', m.group(1))).strip()] = v[dil]['baslik']
        for k, s in kaynak:
            t, d = _bas(s)
            if k in OZEL:
                if dil not in OZEL[k]:
                    continue
                o = OZEL[k][dil]
                C[t], C[d] = o['seo_baslik'], o['seo_aciklama']
                govde = _ozel(o, C)
            else:
                govde = _eksiksiz(_icerik(s, dil, harita), C, eksik)
            ek = [] if k in OZEL else [x for x in [t, d, 'Ana sayfa', 'Rehber'] + cok_dil.metinler(govde) if not C.get(x)]
            if ek:
                eksik |= set(ek)
                continue
            govde = govde if k in OZEL else cok_dil.cevir(govde, C)
            yol = '/%s/%s/%s' % (dil, KLASOR, (AD[k] + '/') if k else '')
            tr_yol = '/rehber/%s' % ((k + '/') if k else '')
            kirinti = '<div class="wrap crumbs"><a href="/%s/">%s</a> / %s%s</div>' % (
                dil, html.escape(C['Ana sayfa']), ('<a href="/%s/%s/">%s</a> / ' % (dil, KLASOR, html.escape(C['Rehber']))) if k else '',
                html.escape(re.sub(r'\s*\|\s*IstanbulPrintLab$', '', C[t])))
            govde = govde.replace('<main id="icerik">', '<main id="icerik">' + '\n' + kirinti, 1)
            # yalnız bu dilde üretilen makalelere bağlantı kalsın
            sayfa = kabuk
            sayfa = re.sub(r'<title>.*?</title>', '<title>%s</title>' % html.escape(C[t]), sayfa, count=1, flags=re.S)
            for a, v in (('name="description"', C[d]), ('property="og:title"', C[t]), ('property="og:description"', C[d]), ('property="og:url"', SITE + yol)):
                sayfa = re.sub(r'(<meta %s content=")[^"]*(")' % re.escape(a), lambda m: m.group(1) + html.escape(v) + m.group(2), sayfa, count=1)
            sayfa = re.sub(r'<link rel="canonical" href="[^"]*">', '<link rel="canonical" href="%s%s">' % (SITE, yol), sayfa, count=1)
            sayfa = sayfa.replace('</head>', '<link rel="alternate" hreflang="tr" href="%s%s">\n%s\n</head>' % (
                SITE, tr_yol, _sema(dil, k, re.sub(r'\s*\|\s*IstanbulPrintLab$', '', C[t]), C[d], govde, SITE + yol, (C['Ana sayfa'], C['Rehber']))), 1)
            govde = noktalama(govde, dil)
            i = sayfa.find('<main id="icerik">')
            j = sayfa.find('</main>', i) + len('</main>')
            sayfa = sayfa[:i] + govde + sayfa[j:]
            hedef = os.path.join(dist, dil, KLASOR, AD[k] if k else '', 'index.html')
            os.makedirs(os.path.dirname(hedef), exist_ok=True)
            open(hedef, 'w', encoding='utf-8').write(sayfa)
            uretilen.add(k)
            n += 1
        # dizin sayfasında, bu dilde üretilmeyen makalelerin satırı çıkar
        fi = os.path.join(dist, dil, KLASOR, 'index.html')
        if os.path.exists(fi):
            x = open(fi, encoding='utf-8').read()
            for k in AD:
                if k not in uretilen:
                    x = re.sub(r'<li\b[^>]*>(?:(?!</li>).)*/%s/%s/(?:(?!</li>).)*</li>' % (KLASOR, re.escape(AD[k])), '', x, flags=re.S)
            open(fi, 'w', encoding='utf-8').write(x)
        if n and C.get('Rehber'):
            bag_ = '<a href="/%s/%s/">%s</a>' % (dil, KLASOR, html.escape(C['Rehber']))
            for f in glob.glob(os.path.join(dist, dil, '**', 'index.html'), recursive=True):
                x = open(f, encoding='utf-8').read()
                hedef_ = '<a href="/%s/order-status/">' % dil
                if '<footer' in x and bag_ not in x and hedef_ in x[x.find('<footer'):]:
                    i = x.find('<footer'); j = x.find(hedef_, i)
                    open(f, 'w', encoding='utf-8').write(x[:j] + bag_ + x[j:])
        rapor[dil] = (n, len(eksik)) if not eksik else (n, len(eksik), sorted(eksik)[:3])
    return rapor
