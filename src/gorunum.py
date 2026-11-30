# -*- coding: utf-8 -*-
"""Panelden yönetilen görünüm ayarları (content/gorunum.json):
  ust_serit  : bütün sayfaların en üstündeki siyah şeritteki yazı (Türkçe; diğer diller çeviriyle)
  logo       : üstteki ve alttaki logo (site/img/yuklenen/logo/*.png); boşsa sitedeki hazır logo
  bolumler   : {"sira": [...], "gizli": [...]} ana sayfa bölümlerinin sırası ve gizlenenler
  google     : {"/sayfa/": {"baslik": "...", "aciklama": "..."}} kendi düzenleme ekranı olmayan sayfaların Google görünümü
  hero       : {"video": "/img/yuklenen/hero/*.mp4" ya da "", "kapak": "*.jpg", "kapak_tel": "*.jpg", "alt": "..."} ana sayfanın en üstündeki video/fotoğraf; boşsa hazır video
Derleme ayrıca panel için bütün Türkçe sayfaların Google başlık/açıklama listesini yonetim/google.json'a yazar."""
import html
import json
import os
import re
import struct

KAYNAK = 'content/gorunum.json'
YABANCI = re.compile(r'^(en|ru|ar|de|fr|es|it|ur|fa|yonetim|admin)(/|$)')
# Sırası değiştirilebilen ana sayfa bölümleri (teklif bölümü her sayfada ortak olduğu için en altta sabit).
OYNAR = ['urunler', 'yilbasi-bant', 'cam-filmi-bant', 'projeler', 'google-yorumlar', 'sss', 'hakkimizda-kisa']
GIZLENIR = {'urunler', 'projeler', 'google-yorumlar', 'sss', 'hakkimizda-kisa'}
VARSAYILAN_LOGO = '/img/logo-ipl-black.png'


def oku(kaynak=KAYNAK):
    if not os.path.exists(kaynak):
        return {}
    try:
        d = json.load(open(kaynak, encoding='utf-8'))
    except ValueError:
        raise SystemExit('content/gorunum.json okunamadı (bozuk JSON).')
    return d if isinstance(d, dict) else {}


def gizli(d=None):
    d = oku() if d is None else d
    return {x for x in ((d.get('bolumler') or {}).get('gizli') or []) if x in GIZLENIR}


def _tr_sayfalari(dist):
    for kok, _, dosyalar in os.walk(dist):
        goreli = os.path.relpath(kok, dist).replace(os.sep, '/')
        if goreli != '.' and YABANCI.match(goreli):
            continue
        for f in dosyalar:
            if f.endswith('.html'):
                sayfa = ('/' if goreli == '.' else '/' + goreli + '/') + ('' if f == 'index.html' else f)
                yield os.path.join(kok, f), sayfa


def _yaz(yol, eski, yeni):
    if yeni != eski:
        open(yol, 'w', encoding='utf-8').write(yeni)
        return 1
    return 0


SERIT_RE = re.compile(r'(<div class="topbar"><div class="wrap">\s*<span>)(.*?)(</span>)', re.S)
TITLE_RE = re.compile(r'(<title>)(.*?)(</title>)', re.S)


def _meta_re(ad):
    return re.compile(r'(<meta (?:name|property)="%s" content=")([^"]*)(")' % re.escape(ad))


def metinler(dist, d=None):
    """Türkçe sayfalara üst şerit yazısını ve Google başlıklarını uygular (çeviriden önce)."""
    d = oku() if d is None else d
    serit = str(d.get('ust_serit') or '').strip()
    G = d.get('google') or {}
    n = 0
    ciftler = set()  # (eski Türkçe, yeni Türkçe): çevirisi henüz yoksa yabancı sayfalarda eski çeviri kalsın
    for yol, sayfa in _tr_sayfalari(dist):
        s = open(yol, encoding='utf-8').read()
        s2 = s
        if serit:
            m0 = SERIT_RE.search(s2)
            if m0:
                ciftler.add((html.unescape(m0.group(2)).strip(), serit))
            s2 = SERIT_RE.sub(lambda m: m.group(1) + html.escape(serit, quote=False) + m.group(3), s2, count=1)
        g = G.get(sayfa) or {}
        b, a = str(g.get('baslik') or '').strip(), str(g.get('aciklama') or '').strip()
        if b:
            m0 = TITLE_RE.search(s2)
            if m0:
                ciftler.add((html.unescape(m0.group(2)).strip(), b))
            s2 = TITLE_RE.sub(lambda m: m.group(1) + html.escape(b, quote=False) + m.group(3), s2, count=1)
            for k in ('og:title', 'twitter:title'):
                s2 = _meta_re(k).sub(lambda m: m.group(1) + html.escape(b) + m.group(3), s2, count=1)
        if a:
            m0 = _meta_re('description').search(s2)
            if m0:
                ciftler.add((html.unescape(m0.group(2)).strip(), a))
            for k in ('description', 'og:description', 'twitter:description'):
                s2 = _meta_re(k).sub(lambda m: m.group(1) + html.escape(a) + m.group(3), s2, count=1)
        n += _yaz(yol, s, s2)
    _eslemeye_ekle([(e, y) for e, y in ciftler if e and e != y])
    return n


def _eslemeye_ekle(L):
    """Panel eşlemelerine eklenir: yeni yazının çevirisi yoksa eski yazının çevirisi kullanılır (çeviri gelince o geçer)."""
    import cok_dil
    import ceviri_esleme
    if cok_dil.ESLEME is None:
        cok_dil.ESLEME = ceviri_esleme.ciftler(cok_dil.metinler)
    cok_dil.ESLEME.extend(L)


def serit_yabanci(dist, diller, d=None):
    """Yabancı dildeki bütün sayfaların şerit yazısı: Türkçe yazının o dildeki çevirisi (yoksa eskisi kalır)."""
    import cok_dil
    d = oku() if d is None else d
    serit = str(d.get('ust_serit') or '').strip()
    if not serit:
        return 0
    n = 0
    for dil in diller:
        C = cok_dil.sozluk(dil)
        t = C.get(serit)
        if not t:
            continue
        kok = os.path.join(dist, dil)
        for k, _, dosyalar in os.walk(kok):
            for f in dosyalar:
                if f.endswith('.html'):
                    yol = os.path.join(k, f)
                    s = open(yol, encoding='utf-8').read()
                    n += _yaz(yol, s, SERIT_RE.sub(lambda m: m.group(1) + html.escape(t, quote=False) + m.group(3), s, count=1))
    return n


def google_listesi(dist):
    """Panel için: her Türkçe sayfanın şu anki Google başlığı ve açıklaması."""
    L = []
    for yol, sayfa in _tr_sayfalari(dist):
        if not yol.endswith('index.html') and not yol.endswith('404.html'):
            continue
        s = open(yol, encoding='utf-8').read()
        t = TITLE_RE.search(s)
        if not t or re.search(r'<meta name="robots" content="[^"]*noindex', s):
            continue  # Google'a kapalı sayfalar (ödeme, 404 ...) listede yok
        a = _meta_re('description').search(s)
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S)
        ad = re.sub(r'<[^>]+>|\s+', ' ', h1.group(1)).strip() if h1 else ''
        L.append({'yol': sayfa, 'ad': html.unescape(ad)[:80], 'baslik': html.unescape(t.group(2).strip()), 'aciklama': html.unescape(a.group(2)) if a else ''})
    L.sort(key=lambda x: (x['yol'] != '/', x['yol']))
    os.makedirs(os.path.join(dist, 'yonetim'), exist_ok=True)
    json.dump(L, open(os.path.join(dist, 'yonetim', 'google.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    return len(L)


def _bloklar(s):
    """Ana sayfadaki üst düzey <section> bloklarını (başlangıç, bitiş, id) sırasıyla verir."""
    B = []
    for m in re.finditer(r'<section\b[^>]*\bid="([^"]+)"[^>]*>', s):
        son = s.find('</section>', m.end())
        if son < 0:
            break
        if B and m.start() < B[-1][1]:
            continue  # iç içe değil; güvenlik
        B.append((m.start(), son + len('</section>'), m.group(1)))
    return B


def bolumler(dist, d=None):
    """Ana sayfalardaki (Türkçe ve yabancı) bölümleri panelde seçilen sıraya koyar, gizlenenleri çıkarır."""
    d = oku() if d is None else d
    ayar = d.get('bolumler') or {}
    sira = [x for x in (ayar.get('sira') or []) if x in OYNAR]
    gz = gizli(d)
    if not sira and not gz:
        return 0
    n = 0
    anasayfalar = [os.path.join(dist, 'index.html')] + [os.path.join(dist, k, 'index.html') for k in ('en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa')]
    for yol in anasayfalar:
        if not os.path.exists(yol):
            continue
        s = open(yol, encoding='utf-8').read()
        B = _bloklar(s)
        ids = [b[2] for b in B]
        if 'teklif' not in ids:
            continue
        # Yalnız ilk oynayan bölümden teklif'e kadar olan aralık yeniden dizilir.
        ilk = next((i for i, b in enumerate(B) if b[2] in OYNAR), None)
        son = ids.index('teklif')
        if ilk is None or ilk >= son:
            continue
        aralik = B[ilk:son]
        parca = {b[2]: s[b[0]:b[1]] for b in aralik}
        # Sıralamada olmayan bölümler (örn. yabancı dillere özel olanlar) önceki komşularının hemen arkasında kalır.
        hedef = [x for x in sira if x in parca] + [x for x in OYNAR if x in parca and x not in sira]
        ekler = {}
        onceki = None
        for b in aralik:
            if b[2] in OYNAR:
                onceki = b[2]
            else:
                ekler.setdefault(onceki, []).append(b[2])
        son_sira = ekler.get(None, [])[:]
        for x in hedef:
            son_sira.append(x)
            son_sira += ekler.get(x, [])
        yeni = '\n\n'.join(parca[x] for x in son_sira if x not in gz)
        s2 = s[:aralik[0][0]] + yeni + '\n\n' + s[aralik[-1][1]:].lstrip('\n')
        n += _yaz(yol, s, s2)
    return n


def _png_olcu(yol):
    with open(yol, 'rb') as f:
        b = f.read(24)
    if b[:8] != b'\x89PNG\r\n\x1a\n':
        raise SystemExit('Logo PNG değil: %s' % yol)
    return struct.unpack('>II', b[16:24])


def logo(dist, d=None, kok='site'):
    """Üstteki ve alttaki logoyu (bütün diller) panelden yüklenen logoyla değiştirir."""
    d = oku() if d is None else d
    L = str(d.get('logo') or '').strip()
    if not L or L == VARSAYILAN_LOGO:
        return 0
    if not re.match(r'^/img/yuklenen/logo/[a-z0-9-]+\.png$', L) or not os.path.exists(kok + L):
        raise SystemExit('Logo dosyası bulunamadı: %s' % L)
    w, h = _png_olcu(kok + L)
    n = 0
    for k, _, dosyalar in os.walk(dist):
        if os.path.relpath(k, dist).replace(os.sep, '/').startswith(('yonetim', 'admin')):
            continue
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(k, f)
            s = open(yol, encoding='utf-8').read()
            s2 = re.sub(r'<img src="%s"([^>]*?) width="\d+" height="\d+"' % re.escape(VARSAYILAN_LOGO),
                        lambda m: '<img src="%s"%s width="%d" height="%d"' % (L, m.group(1), w, h), s)
            n += _yaz(yol, s, s2)
    return n


HERO_RE = re.compile(r'<figure class="hero-medya">.*?</figure>', re.S)
HERO_DOSYA = re.compile(r'^/img/yuklenen/hero/[a-z0-9-]+\.(jpg|mp4)$')


def hero(dist, d=None):
    """Ana sayfa (Türkçe; yabancı ana sayfalar bundan türetilir): panelden yüklenen video ya da fotoğraf."""
    d = oku() if d is None else d
    h = d.get('hero') or {}
    kapak = str(h.get('kapak') or '')
    if not kapak:
        return 0
    video = str(h.get('video') or '')
    tel = str(h.get('kapak_tel') or '') or kapak
    for x in (kapak, tel) + ((video,) if video else ()):
        if not HERO_DOSYA.match(x) or not os.path.exists(os.path.join(dist, x.lstrip('/'))):
            raise SystemExit('Ana sayfa video/fotoğrafı bulunamadı ya da geçersiz: %s' % x)
    alt = str(h.get('alt') or '').strip() or 'IstanbulPrintLab baskı atölyesi'
    yol = os.path.join(dist, 'index.html')
    s = open(yol, encoding='utf-8').read()
    m = HERO_RE.search(s)
    if not m:
        raise SystemExit('Ana sayfada hero bölümü bulunamadı.')
    eski_alt = re.search(r'<img class="hero-kapak"[^>]*\salt="([^"]*)"', m.group(0))
    if eski_alt and html.unescape(eski_alt.group(1)) != alt:
        _eslemeye_ekle([(html.unescape(eski_alt.group(1)), alt)])
    yeni = ('<figure class="hero-medya">\n<picture><source media="(max-width:760px)" srcset="%s"><img class="hero-kapak" src="%s" alt="%s" width="1280" height="720" fetchpriority="high" decoding="async"></picture>\n%s</figure>'
            % (tel, kapak, html.escape(alt), ('<video class="hero-video" data-src="%s" data-src-tel="%s" muted playsinline preload="none" width="1280" height="720" aria-hidden="true" tabindex="-1"></video>\n' % (video, video)) if video else ''))
    return _yaz(yol, s, s[:m.start()] + yeni + s[m.end():])
