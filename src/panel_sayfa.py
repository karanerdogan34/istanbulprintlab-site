# -*- coding: utf-8 -*-
"""Panelden açılan yeni (boş) sayfalar (content/duzen.json -> "sayfalar").

Her sayfa: {"id", "yol": "/adres/", "baslik", "giris", "aciklama" (Google açıklaması), "diller": [...]}
Türkçe sayfa /hakkimizda/ sayfasının üst ve alt kısmıyla, yabancı dil sürümleri o dilin
/<dil>/privacy/ sayfasının kabuğuyla üretilir; gövde başlık + giriş yazısıdır. Gövdeye panelden
hazır bölümler eklenir (panel_bolum). Yazılar content/ceviriler.json'daki çevirilerle gelir.
Kapatılan sayfa üretilmez; adresi seçilen sayfaya yönlenir (content/hizmet_durumu.json)."""
import html
import json
import os
import re

import panel_duzen

SITE = 'https://www.istanbulprintlab.com'
KABUK_TR = '/hakkimizda/'
AYRILMIS = re.compile(r'^/(en|de|fr|es|it|ru|ar|fa|ur|tr|yonetim|admin|odeme|siparis|siparis-durumu|api|img|fonts|css|js|indexnow|yayin-durumu|rehber|istanbul|projeler|galeri)/?$')
YON = {'ar': 'rtl', 'fa': 'rtl', 'ur': 'rtl'}


def gecerli_yol(y):
    return bool(re.fullmatch(r'/[a-z0-9]+(?:-[a-z0-9]+)*/', y or '')) and not AYRILMIS.match(y)


def _esc(t):
    return html.escape(str(t or ''), quote=False)


def _govde(sayfa, n, dil, cevir):
    c = cevir if dil else (lambda t: t)
    def ipl(alan, deger):
        if dil:
            return ' data-ipl="%s"' % html.escape('ceviri|' + json.dumps([deger], ensure_ascii=False), quote=True) if deger else ''
        return ' data-ipl="%s"' % html.escape('duzen|["sayfalar", %d, "%s"]' % (n, alan), quote=True)
    b, g = str(sayfa.get('baslik') or ''), str(sayfa.get('giris') or '')
    return ('<div class="view" data-view="panel-%s"><section class="wrap" style="padding-top:56px;padding-bottom:24px">'
            '<h1 class="h2"%s>%s</h1>%s</section></div>') % (
        html.escape(str(sayfa.get('id') or ''), quote=True), ipl('baslik', b), _esc(c(b)),
        ('<p class="lead" style="max-width:760px;margin-top:16px"%s>%s</p>' % (ipl('giris', g), _esc(c(g)))) if g else '')


def _kabuk(s, yol, baslik, aciklama, govde, hreflang, dil):
    i, j = s.find('<main'), s.find('</main>')
    if i < 0 or j < 0:
        return None
    i = s.find('>', i) + 1
    s = s[:i] + govde + s[j:]
    s = re.sub(r'<title>[^<]*</title>', '<title>%s | IstanbulPrintLab</title>' % _esc(baslik), s, count=1)
    for ad in ('description', 'og:description', 'twitter:description'):
        s = re.sub(r'(<meta (?:name|property)="%s" content=")[^"]*(")' % re.escape(ad), lambda m: m.group(1) + html.escape(aciklama, quote=True) + m.group(2), s)
    for ad in ('og:title', 'twitter:title'):
        s = re.sub(r'(<meta (?:name|property)="%s" content=")[^"]*(")' % re.escape(ad), lambda m: m.group(1) + html.escape(baslik, quote=True) + m.group(2), s)
    s = re.sub(r'(<link rel="canonical" href=")[^"]*(")', r'\g<1>%s%s\g<2>' % (SITE, yol), s, count=1)
    s = re.sub(r'(<meta property="og:url" content=")[^"]*(")', r'\g<1>%s%s\g<2>' % (SITE, yol), s, count=1)
    s = re.sub(r'<script type="application/ld\+json">.*?</script>', '', s, flags=re.S)  # kabuk sayfanın yapısal verisi yeni sayfayı yanlış tanıtmasın
    s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', s)
    s = s.replace('</head>', hreflang + '</head>', 1)
    # dil seçici: her dil bu sayfanın kendi sürümüne gitsin
    hreflang_yol = dict(re.findall(r'hreflang="([a-z]{2})" href="%s([^"]*)"' % re.escape(SITE), hreflang))
    s = re.sub(r'(<a href=")[^"]*(?=" hreflang="([a-z]{2})")()', lambda m: m.group(1) + (hreflang_yol.get(m.group(2)) or ('/' if m.group(2) == 'tr' else '/%s/' % m.group(2))), s)
    return s


def uygula(dist, kok='.'):
    """Yeni sayfaları üretir. Döner: (üretilen sayfa sayısı, rapor)."""
    import hizmetler
    D = panel_duzen.oku(kok)
    S = D.get('sayfalar') or []
    if not S:
        return 0, []
    kapali = hizmetler.kapali_oku(os.path.join(kok, 'content', 'hizmet_durumu.json'))
    hedef = hizmetler.hedef_oku(os.path.join(kok, 'content', 'hizmet_durumu.json'))
    import panel_bolum
    rapor, n_sayfa, yonlendir = [], 0, []
    sm_p = os.path.join(dist, 'sitemap.xml')
    sm = open(sm_p, encoding='utf-8').read()
    for n, sy in enumerate(S):
        yol = str(sy.get('yol') or '')
        if not gecerli_yol(yol):
            rapor.append({'id': sy.get('id'), 'sayfa': yol, 'neden': 'adres geçersiz'})
            continue
        if yol in kapali:
            h = hedef.get(yol) or '/'
            yonlendir.append((yol, h))
            for d in sy.get('diller') or []:
                if d in panel_duzen.DILLER:
                    yonlendir.append(('/%s%s' % (d, yol), hizmetler._yabanci_karsilik(dist, h, d) or '/%s/' % d))
            continue
        if os.path.exists(panel_duzen._dosya(dist, yol)):
            rapor.append({'id': sy.get('id'), 'sayfa': yol, 'neden': 'bu adreste zaten bir sayfa var'})
            continue
        diller = [d for d in (sy.get('diller') or []) if d in panel_duzen.DILLER and os.path.exists(os.path.join(dist, d, 'privacy', 'index.html'))]
        yollar = {'tr': yol, **{d: '/%s%s' % (d, yol) for d in diller}}
        hl = ''.join('<link rel="alternate" hreflang="%s" href="%s%s">\n' % (d, SITE, y) for d, y in yollar.items())
        hl += '<link rel="alternate" hreflang="x-default" href="%s%s">\n' % (SITE, yol)
        for d, y in yollar.items():
            kabuk = panel_duzen._dosya(dist, KABUK_TR if d == 'tr' else '/%s/privacy/' % d)
            if not os.path.exists(kabuk):
                rapor.append({'id': sy.get('id'), 'sayfa': y, 'neden': 'kabuk sayfa yok'})
                continue
            cevir = panel_bolum._cevirmen(d, kok) if d != 'tr' else (lambda t: t)
            baslik, aciklama = cevir(str(sy.get('baslik') or '')), cevir(str(sy.get('aciklama') or sy.get('giris') or ''))
            s = _kabuk(open(kabuk, encoding='utf-8').read(), y, baslik, aciklama[:300], _govde(sy, n, None if d == 'tr' else d, cevir), hl, d)
            if s is None:
                rapor.append({'id': sy.get('id'), 'sayfa': y, 'neden': 'kabuk sayfada içerik alanı yok'})
                continue
            p = panel_duzen._dosya(dist, y)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p, 'w', encoding='utf-8').write(s)
            if '<loc>%s%s</loc>' % (SITE, y) not in sm:
                sm = sm.replace('</urlset>', '<url><loc>%s%s</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>\n</urlset>' % (SITE, y))
            n_sayfa += 1
    open(sm_p, 'w', encoding='utf-8').write(sm)
    if yonlendir:
        rd = os.path.join(dist, '_redirects')
        ek = ''.join('%s  %s  302\n' % (y, h) for y, h in yonlendir)
        # önce oku, sonra yaz: open(rd,'w') dosyayı hemen boşaltır; tek satırda okununca eski kurallar siliniyordu
        eski_kurallar = open(rd, encoding='utf-8').read()
        open(rd, 'w', encoding='utf-8').write(ek + eski_kurallar)
    return n_sayfa, rapor
