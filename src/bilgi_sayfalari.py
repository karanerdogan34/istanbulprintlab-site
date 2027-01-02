# -*- coding: utf-8 -*-
"""Panelden eklenen yeni rehber yazıları ve semt (bölge) sayfaları.

content/rehberler/<adres>.json -> /rehber/<adres>/   (rehber yazılarının tasarımıyla)
content/semtler/<adres>.json   -> /istanbul/<adres>/ (semt sayfalarının tasarımıyla)

Alanlar: baslik, giris, bolumler [{baslik, yazi}], sss [{soru, cevap}], fotolar [{gorsel, aciklama}],
seo_baslik, seo_aciklama; semtte ayrıca ilce (kısa ad) ve kisa (listede adın yanındaki tek satır).
Sayfa üretilir, ilgili listeye (Rehber / Hizmet bölgeleri) ve site haritasına eklenir. Yalnız Türkçedir.
Kaldırmak için content/hizmet_durumu.json "kapali" listesi kullanılır (hizmetler.kapat)."""
import glob
import html
import json
import os
import re

import sayfalar as S

SITE = 'https://www.istanbulprintlab.com'
YOL_RE = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
TUR = {
    'rehber': {'klasor': 'content/rehberler', 'kok': 'rehber', 'sablon': 'site/rehber/sticker-olcu-ve-kesim-payi/index.html',
               'sablon_yol': '/rehber/sticker-olcu-ve-kesim-payi/', 'liste': 'rehber/index.html', 'ust': ('/rehber/', 'Rehber'),
               'etiket': 'Rehber · IstanbulPrintLab atölyesinden'},
    'semt': {'klasor': 'content/semtler', 'kok': 'istanbul', 'sablon': 'site/istanbul/kadikoy-dijital-baski/index.html',
             'sablon_yol': '/istanbul/kadikoy-dijital-baski/', 'liste': 'istanbul/index.html', 'ust': ('/istanbul/', 'Hizmet bölgeleri'),
             'etiket': 'İstanbul'},
}


def E(s):
    return html.escape(str(s or ''), quote=True)


def oku(tur, kok='.'):
    T = TUR[tur]
    L = []
    for f in sorted(glob.glob(os.path.join(kok, T['klasor'], '*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        yol = (d.get('yol') or os.path.splitext(os.path.basename(f))[0]).strip()
        if not YOL_RE.match(yol):
            raise S.IcerikHatasi('Yeni %s sayfasının adresi geçersiz: %r' % (tur, yol))
        if not str(d.get('baslik') or '').strip():
            raise S.IcerikHatasi('/%s/%s/ sayfasının başlığı boş.' % (T['kok'], yol))
        d['yol'] = yol
        L.append(d)
    return L


def _govde(tur, d):
    T = TUR[tur]
    adres = '/%s/%s/' % (T['kok'], d['yol'])
    kirinti = d.get('ilce') if tur == 'semt' and d.get('ilce') else S.m2t(d['baslik'])
    etiket = T['etiket'] + (' · ' + E(d['ilce']) if tur == 'semt' and d.get('ilce') else '')
    P = ['<span class="tag">%s</span>' % etiket,
         '<h1 class="h2" style="margin:12px 0">%s</h1>' % S.m2h(d['baslik'])]
    if d.get('giris'):
        P.append('<p class="lead">%s</p>' % S.m2h(d['giris']))
    fot = [x for x in d.get('fotolar') or [] if x.get('gorsel') and not x.get('gizle')]
    if fot:
        P.append('<img class="ph" src="%s" alt="%s" width="1080" height="810" style="width:100%%;height:auto;border-radius:6px;margin:20px 0">'
                 % (S.gorsel(fot[0]['gorsel']), S.attr(fot[0].get('aciklama') or d['baslik'])))
    for b in d.get('bolumler') or []:
        if str(b.get('baslik') or '').strip():
            P.append('<h2>%s</h2>' % S.m2h(b['baslik']))
        for par in [x for x in re.split(r'\n\s*\n', str(b.get('yazi') or '')) if x.strip()]:
            P.append('<p>%s</p>' % S.m2h(par.strip()))
    for x in fot[1:]:
        P.append('<img class="ph" src="%s" alt="%s" width="1080" height="810" loading="lazy" style="width:100%%;height:auto;border-radius:6px;margin:12px 0">'
                 % (S.gorsel(x['gorsel']), S.attr(x.get('aciklama'))))
    sss = [x for x in d.get('sss') or [] if x.get('soru') and x.get('cevap')]
    if sss:
        P.append('<h2>Sık sorulan sorular</h2><div style="border-top:1px solid var(--line);margin-top:12px">%s</div>' % ''.join(
            '<details><summary>%s<span class="plus" aria-hidden="true">+</span></summary><p>%s</p></details>' % (S.m2h(x['soru']), S.m2h(x['cevap'])) for x in sss))
    wa = 'Merhaba, %s hakkında bilgi almak istiyorum.' % re.sub(r'[*\[\]()]', '', S.m2t(d['baslik']))
    P.append('<div class="row" style="margin-top:32px"><a class="btn" href="#teklif">Teklif al</a><a class="btn ghost" href="https://wa.me/905325237364?text=%s">WhatsApp\'tan yazın</a></div>'
             % re.sub(r'[^A-Za-z0-9]', lambda m: ''.join('%%%02X' % b for b in m.group(0).encode('utf-8')), wa))
    govde = ('<div class="view legal" data-view="%s-%s">\n<div class="wrap crumbs"><a href="/">Ana sayfa</a> / <a href="%s">%s</a> / %s</div>\n'
             '<section class="wrap" style="padding-top:24px;padding-bottom:112px"><div style="max-width:860px">\n%s\n</div></section>\n</div>') % (
        tur, E(d['yol']), T['ust'][0], T['ust'][1], E(kirinti), '\n'.join(P))
    return govde, sss, adres


def _kabuk(tur, sablon, d, govde, sss, adres):
    T = TUR[tur]
    s = sablon
    baslik = d.get('seo_baslik') or '%s | IstanbulPrintLab' % S.m2t(d['baslik'])
    aciklama = d.get('seo_aciklama') or S.m2t(d.get('giris') or d['baslik'])[:155]
    t0 = re.search(r'<title>(.*?)</title>', s, re.S).group(1)
    d0 = re.search(r'<meta name="description" content="([^"]*)">', s).group(1)
    s = s.replace('<title>%s</title>' % t0, '<title>%s</title>' % html.escape(baslik, quote=False), 1)
    s = s.replace('content="%s"' % t0, 'content="%s"' % E(baslik)).replace('content="%s"' % d0, 'content="%s"' % E(aciklama))
    s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', s)
    # Şablon sayfaya ait yapısal veriler çıkarılır, bu sayfanınkiler eklenir.
    s = re.sub(r'<script type="application/ld\+json">(?:(?!</script>).)*?%s(?:(?!</script>).)*?</script>\n?' % re.escape(T['sablon_yol']), '', s, flags=re.S)
    s = s.replace(SITE + T['sablon_yol'], SITE + adres)
    s = re.sub(r' data-(?:en|y|g)="[^"]*"', '', s)
    a, b = s.index('<main id="icerik">'), s.index('</main>')
    s = s[:a] + '<main id="icerik">\n' + govde + '\n' + s[b:]
    ld = [{'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Ana sayfa', 'item': SITE + '/'},
        {'@type': 'ListItem', 'position': 2, 'name': T['ust'][1], 'item': SITE + T['ust'][0]},
        {'@type': 'ListItem', 'position': 3, 'name': S.m2t(d['baslik']), 'item': SITE + adres}]}]
    if tur == 'rehber':
        ld.append({'@context': 'https://schema.org', '@type': 'Article', 'headline': S.m2t(d['baslik'])[:110], 'description': aciklama,
                   'mainEntityOfPage': SITE + adres, 'author': {'@type': 'Organization', 'name': 'IstanbulPrintLab'},
                   'publisher': {'@type': 'Organization', 'name': 'IstanbulPrintLab'}})
    if sss:
        ld.append({'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': S.m2t(x['soru']), 'acceptedAnswer': {'@type': 'Answer', 'text': S.m2t(x['cevap'])}} for x in sss]})
    ek = ''.join('<script type="application/ld+json">%s</script>\n' % json.dumps(x, ensure_ascii=False).replace('<', '\\u003c') for x in ld)
    return s.replace('</head>', ek + '</head>', 1)


def uret(dist, kok='.'):
    """Yeni rehber ve semt sayfalarını üretir; listeye ve site haritasına ekler. Üretilen adresleri döndürür."""
    out = []
    smy = os.path.join(dist, 'sitemap.xml')
    sm = open(smy, encoding='utf-8').read() if os.path.exists(smy) else None
    for tur in ('rehber', 'semt'):
        L = oku(tur, kok)
        if not L:
            continue
        T = TUR[tur]
        sablon = open(os.path.join(kok, T['sablon']), encoding='utf-8').read()
        lp = os.path.join(dist, T['liste'])
        liste = open(lp, encoding='utf-8').read() if os.path.exists(lp) else None
        for d in L:
            govde, sss, adres = _govde(tur, d)
            hedef = os.path.join(dist, T['kok'], d['yol'], 'index.html')
            if os.path.exists(hedef):
                raise S.IcerikHatasi('%s adresinde zaten bir sayfa var; yeni sayfa için başka bir adres seçin.' % adres)
            os.makedirs(os.path.dirname(hedef), exist_ok=True)
            with open(hedef, 'w', encoding='utf-8') as f:
                f.write(_kabuk(tur, sablon, d, govde, sss, adres))
            if sm is not None and '<loc>%s%s</loc>' % (SITE, adres) not in sm:
                sm = sm.replace('</urlset>', '  <url><loc>%s%s</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>\n</urlset>' % (SITE, adres))
            if liste is not None and 'href="%s"' % adres not in liste:
                ad = d.get('ilce') if tur == 'semt' and d.get('ilce') else S.m2t(d['baslik'])
                li = '<li><b><a href="%s">%s</a></b>%s</li>' % (adres, E(ad), ('<span>%s</span>' % E(d['kisa'])) if tur == 'semt' and d.get('kisa') else '')
                m = re.search(r'(<ul class="uselist">.*?)(</ul>)', liste, re.S)
                if m:
                    liste = liste[:m.end(1)] + li + liste[m.end(1):]
            out.append(adres)
        if liste is not None:
            with open(lp, 'w', encoding='utf-8') as f:
                f.write(liste)
    if sm is not None and out:
        with open(smy, 'w', encoding='utf-8') as f:
            f.write(sm)
    return out


def kisa_rehber_ekle(dist, kok='.'):
    """content/rehber_ek.json: elle yazılmış kısa rehberlere tablo ve soru-cevap ekler, FAQPage şemasını aynı metinden kurar."""
    f = os.path.join(kok, 'content', 'rehber_ek.json')
    if not os.path.exists(f):
        return 0
    n = 0
    for yol, d in json.load(open(f, encoding='utf-8'))['rehberler'].items():
        h = os.path.join(dist, 'rehber', yol, 'index.html')
        if not os.path.exists(h):
            continue
        s = open(h, encoding='utf-8').read()
        i = s.rfind('<div class="row" style="margin-top:32px">', 0, s.index('</main>'))
        if i < 0 or '"FAQPage"' in s:
            print('  kısa rehber eklenemedi:', yol)
            continue
        P = []
        t = d.get('tablo')
        if t:
            P.append('<h2>%s</h2>' % S.m2h(t['baslik']))
            P.append('<div class="tablo-kay" style="overflow-x:auto;margin-top:12px"><table class="rt"><thead><tr>%s</tr></thead><tbody>%s</tbody></table></div>' % (
                ''.join('<th scope="col">%s</th>' % S.m2h(x) for x in t['ust']),
                ''.join('<tr><th scope="row">%s</th>%s</tr>' % (S.m2h(r[0]), ''.join('<td>%s</td>' % S.m2h(x) for x in r[1:])) for r in t['satir'])))
            if t.get('not'):
                P.append('<p class="muted">%s</p>' % S.m2h(t['not']))
        sss = d.get('sss') or []
        P.append('<h2>Sık sorulan sorular</h2><div style="border-top:1px solid var(--line);margin-top:12px">%s</div>' % ''.join(
            '<details><summary>%s<span class="plus" aria-hidden="true">+</span></summary><p>%s</p></details>' % (S.m2h(x['soru']), S.m2h(x['cevap'])) for x in sss))
        s = s[:i] + '\n'.join(P) + '\n' + s[i:]
        ld = {'@context': 'https://schema.org', '@type': 'FAQPage', 'inLanguage': 'tr', 'mainEntity': [
            {'@type': 'Question', 'name': S.m2t(x['soru']), 'acceptedAnswer': {'@type': 'Answer', 'text': S.m2t(x['cevap'])}} for x in sss]}
        css = ('<style>.rt{width:100%;border-collapse:collapse;font-size:15.5px}.rt th,.rt td{text-align:start;vertical-align:top;padding:11px 14px 11px 0;border-bottom:1px solid var(--line)}'
               '[dir=rtl] .rt th,[dir=rtl] .rt td{padding:11px 0 11px 14px}.rt thead th{font-weight:600}.rt tbody th{font-weight:600}@media (max-width:600px){.rt{font-size:14.5px}}</style>\n')
        s = s.replace('</head>', css + '<script type="application/ld+json">%s</script>\n</head>' % json.dumps(ld, ensure_ascii=False).replace('<', '\\u003c'), 1)
        open(h, 'w', encoding='utf-8').write(s)
        n += 1
    return n
