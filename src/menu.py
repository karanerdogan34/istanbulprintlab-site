# -*- coding: utf-8 -*-
"""Türkçe sayfaların üst menüsü, telefon menüsü ve alt kısımdaki bağlantı listeleri: content/menu.json.
Yönetim panelinden düzenlenir. Yalnızca Türkçe sayfalara uygulanır (yabancı dil sayfaları kendi çevrilmiş menülerini korur).
Bir sayfada menü bulunamazsa o sayfaya dokunulmaz."""
import html
import json
import os
import re

YABANCI = re.compile(r'^(en|ru|ar|de|fr|es|it|ur|fa|yonetim|admin)(/|$)')
ADRES = re.compile(r'^(/[A-Za-z0-9._~/\-]*(#[A-Za-z0-9_-]+)?|#[A-Za-z0-9_-]+|https://[^\s"<>]+|tel:\+?[0-9]+|mailto:[^\s"<>]+)$')


class MenuHatasi(Exception):
    pass


def _e(s):
    return html.escape(str(s or ''), quote=True)


def _dogrula(M):
    def b(L, yer):
        if not isinstance(L, list):
            raise MenuHatasi('%s bir liste olmalı' % yer)
        for x in L:
            ad, adres = str(x.get('ad') or '').strip(), str(x.get('adres') or '').strip()
            if not ad or not adres or not ADRES.match(adres):
                print('  menü: geçersiz bağlantı atlandı (%s): %r -> %r' % (yer, ad, adres))
                x['_atla'] = True
    b(M.get('ust_menu'), 'Üst menü')
    if not [x for x in M['ust_menu'] if not x.get('_atla')]:
        raise MenuHatasi('Üst menü boş olamaz')
    b(M.get('mobil_ek', []), 'Telefon menüsü ekleri')
    for g in M.get('alt_menu', []):
        if not str(g.get('baslik') or '').strip():
            raise MenuHatasi('Alt kısım: başlıksız liste')
        b(g.get('baglantilar'), 'Alt kısım / ' + g['baslik'])


def _adres(h, sayfa, kaynak=''):
    """Aynı sayfadaki bölüme giden bağlantı yalnız #bolum olarak yazılır (sayfa yeniden yüklenmesin).
    #bolum bağlantısı, o bölüm bu sayfada yoksa ana sayfadaki bölüme gider."""
    if h.startswith('#'):
        return h if ('id="%s"' % h[1:]) in kaynak else '/' + h
    if '#' in h and h.split('#', 1)[0] == sayfa:
        return '#' + h.split('#', 1)[1]
    return h


def _a(x, sayfa, cls='', kaynak=''):
    return '<a%s href="%s">%s</a>' % (' class="%s"' % cls if cls else '', _e(_adres(x['adres'], sayfa, kaynak)), _e(x['ad']))


TEKLIF_RE = re.compile(r'(<section id="teklif"[^>]*>.*?<h2 class="h2" style="font-size:64px;line-height:1\.02"[^>]*>)(.*?)(</h2>\s*<p class="lead"[^>]*>)(.*?)(</p>)', re.S)


def teklif_esitle(dist):
    """"Projenizi birlikte üretelim" bölümü her Türkçe sayfada var; panelde ana sayfadaki hali değişince bütün Türkçe sayfalara aynen uygulanır."""
    ana = os.path.join(dist, 'index.html')
    m = TEKLIF_RE.search(open(ana, encoding='utf-8').read()) if os.path.exists(ana) else None
    if not m:
        return 0
    baslik, yazi = m.group(2), m.group(4)
    n = 0
    for kok, _, dosyalar in os.walk(dist):
        goreli = os.path.relpath(kok, dist).replace(os.sep, '/')
        if goreli == '.' or YABANCI.match(goreli):
            continue
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(kok, f)
            s = open(yol, encoding='utf-8').read()
            s2 = TEKLIF_RE.sub(lambda x: x.group(1) + baslik + x.group(3) + yazi + x.group(5), s, count=1)
            if s2 != s:
                open(yol, 'w', encoding='utf-8').write(s2)
                n += 1
    return n


def uygula(dist, kaynak='content/menu.json', kapali=(), gizli=()):
    if not os.path.exists(kaynak):
        return 0
    M = json.load(open(kaynak, encoding='utf-8'))
    _dogrula(M)
    for L in [M.get('ust_menu') or [], M.get('mobil_ek') or []] + [g.get('baglantilar') or [] for g in M.get('alt_menu', [])]:
        for x in L:  # kapatılan hizmete giden bağlantı menüden çıkar
            if str(x.get('adres') or '').split('#', 1)[0] in kapali:
                x['_atla'] = True
            ad = str(x.get('adres') or '')  # ana sayfada gizlenen bölüme giden bağlantı da çıkar
            if '#' in ad and ad.split('#', 1)[0] in ('', '/') and ad.split('#', 1)[1] in gizli:
                x['_atla'] = True
    tem = lambda L: [x for x in (L or []) if not x.get('_atla')]
    M['ust_menu'], M['mobil_ek'] = tem(M['ust_menu']), tem(M.get('mobil_ek'))
    for g in M.get('alt_menu', []):
        g['baglantilar'] = tem(g['baglantilar'])
    n = 0
    for kok, _, dosyalar in os.walk(dist):
        goreli = os.path.relpath(kok, dist).replace(os.sep, '/')
        if goreli != '.' and YABANCI.match(goreli):
            continue
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(kok, f)
            sayfa = '/' if goreli == '.' else '/' + goreli + '/'
            if f != 'index.html':
                sayfa = sayfa + f
            s = open(yol, encoding='utf-8').read()
            s2 = s
            ust = '\n'.join(_a(x, sayfa, '', s) for x in M['ust_menu'])
            s2 = re.sub(r'(<nav class="nav hide-sm" aria-label="Ana menü">\n).*?(\n</nav>)', lambda m: m.group(1) + ust + m.group(2), s2, count=1, flags=re.S)
            ek = [_a(x, sayfa, 'sub sub1' if i == 0 else 'sub', s) for i, x in enumerate(M.get('mobil_ek', []))]
            mob = '\n'.join([_a(x, sayfa, '', s) for x in M['ust_menu']] + ek)
            s2 = re.sub(r'(<nav id="mobileNav" aria-label="Mobil menü" hidden>\n).*?(\n</nav>)', lambda m: m.group(1) + mob + m.group(2), s2, count=1, flags=re.S)
            for g in M.get('alt_menu', []):
                ic = ''.join(_a(x, sayfa, '', s) for x in g['baglantilar'])
                s2 = re.sub(r'(<nav aria-label="%s"><b>)[^<]*(</b>).*?(</nav>)' % re.escape(g.get('etiket') or g['baslik']),
                            lambda m: m.group(1) + _e(g['baslik']) + m.group(2) + ic + m.group(3), s2, count=1, flags=re.S)
            if s2 != s:
                open(yol, 'w', encoding='utf-8').write(s2)
                n += 1
    return n
