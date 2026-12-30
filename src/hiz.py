# -*- coding: utf-8 -*-
"""Telefonda hız (30 Aralık 2026).

1) Yazı tipleri Google'dan iki ayrı istekle geliyor, sayfa onları bekliyordu. Artık aynı yazı tipleri (Archivo, Petrona;
   SIL Open Font License) kendi sitemizden gelir: /yazitipi/. Kullanılmayan Jost ve IBM Plex Mono istenmez.
   Sipariş hesaplayıcıları (/siparis/…) da aynı yazı tiplerini alır (form_yazi_tipi).
2) Telefona gereğinden büyük fotoğraf gitmesin: /img/ altındaki büyük webp'lerin 720 px'lik kopyası derlemede
   /img/k/ altına üretilir, sayfadaki <img> etiketine srcset olarak yazılır. Asıl dosyalar değişmez; büyük ekran ve
   keskin ekranlı telefon yine asıl fotoğrafı alır. Panel, fotoğraf değişince srcset'i zaten kaldırır.
3) Google Etiket Yöneticisi ana görselle aynı anda inip onu yavaşlatıyordu: artık sayfa yüklenince (ya da ziyaretçi ilk
   dokunduğunda) başlar. Ödeme ve sipariş sayfalarında eskisi gibi hemen başlar; satış ölçümü değişmez.
4) Sayfanın ilk büyük görseli (fetchpriority="high") tarayıcıya en başta bildirilir.
Derlemenin en sonunda çalışır (sürüm ve markalı ad ekleri verildikten sonra).
"""
import glob
import os
import re

LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
EK = 'U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'


def _yuz(ad, dosya, agirlik, aralik, stil='normal'):
    return ("@font-face{font-family:%s;font-style:%s;font-weight:%s;font-display:swap;"
            "src:url(/yazitipi/%s.woff2) format('woff2');unicode-range:%s}" % (ad, stil, agirlik, dosya, aralik))


YAZI = ('<link rel="preload" href="/yazitipi/archivo-latin.woff2" as="font" type="font/woff2" crossorigin>'
        '<link rel="preload" href="/yazitipi/petrona-latin.woff2" as="font" type="font/woff2" crossorigin>'
        '<style id="gw-font">'
        + _yuz('Archivo', 'archivo-latin', '400 700', LATIN) + _yuz('Archivo', 'archivo-latin-ext', '400 700', EK)
        + _yuz('Archivo', 'archivo-latin-italic', '400', LATIN, 'italic')
        + _yuz('Petrona', 'petrona-latin', '600 700', LATIN) + _yuz('Petrona', 'petrona-latin-ext', '600 700', EK)
        + '</style>')
GOOGLE = re.compile(r'<link[^>]*href="https://fonts\.(?:googleapis|gstatic)\.com[^"]*"[^>]*>\n?')
KUCUK = 720        # px genişlik
EN_AZ_EN = 960     # bundan dar fotoğrafa kopya gerekmez
EN_AZ_BOY = 40000  # bayt
LOGO = '/img/logo-ipl-black.png'


def _sayfalar(dist):
    for f in glob.glob(dist + '/**/*.html', recursive=True):
        y = '/' + os.path.relpath(f, dist).replace(os.sep, '/')
        if y.startswith(('/yonetim/', '/admin/')) or '/siparis/' in y:
            continue
        yield f


def yazi_tipi(dist):
    n = 0
    for f in _sayfalar(dist):
        s = open(f, encoding='utf-8').read()
        if 'id="gw-font"' not in s or not GOOGLE.search(s):
            continue
        i = GOOGLE.search(s).start()
        s2 = s[:i] + YAZI + GOOGLE.sub('', s[i:])
        open(f, 'w', encoding='utf-8').write(s2)
        n += 1
    return n


def form_yazi_tipi(dist):
    """Sipariş formları (/siparis/…, her dilde): Google Fonts yerine kendi yazı tiplerimiz."""
    n, ek = 0, YAZI.replace('<link rel="preload" href="/yazitipi/petrona-latin.woff2" as="font" type="font/woff2" crossorigin>', '')
    for f in glob.glob(dist + '/**/siparis/*/index.html', recursive=True):
        s = open(f, encoding='utf-8').read()
        if '<!--yazitipi-->' in s:
            open(f, 'w', encoding='utf-8').write(s.replace('<!--yazitipi-->', ek))
            n += 1
    return n


def _kopya(dist, adres, onbellek):
    """Fotoğrafın küçük kopyasını üretir; (kopya adresi, kopya eni, asıl en) ya da None."""
    if adres in onbellek:
        return onbellek[adres]
    onbellek[adres] = None
    from PIL import Image
    yol = dist + adres
    if not os.path.isfile(yol):
        return None
    logo = adres == LOGO
    with Image.open(yol) as im:
        en, boy = im.size
        if not logo and (en < EN_AZ_EN or os.path.getsize(yol) < EN_AZ_BOY):
            return None
        hedef = 480 if logo else KUCUK
        ad = '/img/k/' + adres[5:].replace('/', '-').rsplit('.', 1)[0] + '-%d.webp' % hedef
        os.makedirs(dist + '/img/k', exist_ok=True)
        im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB').resize((hedef, round(boy * hedef / en)), Image.LANCZOS)
        im.save(dist + ad, 'WEBP', **(dict(lossless=True) if logo else dict(quality=80, method=6)))
    if os.path.getsize(dist + ad) > os.path.getsize(yol) * .8:
        os.remove(dist + ad)
        return None
    onbellek[adres] = (ad, hedef, en)
    return onbellek[adres]


HAZIR = re.compile(r'^(/img/urun/(?:hazir/)?.+)-(1200|720)\.(webp|jpg)$')
OLCU = '(max-width:767.98px) 92vw, (max-width:1180px) 46vw, 600px'
GALERI = "if(!m)return;m.src=b.dataset.src;"
GALERI_YENI = "if(!m)return;if(b.dataset.srcset){m.sizes='%s';m.srcset=b.dataset.srcset}else m.removeAttribute('srcset');m.src=b.dataset.src;" % OLCU


def _takim(dist, adres, surum, onbellek):
    """Bir fotoğrafın srcset metni: ürün fotoğraflarında derlemenin zaten ürettiği 360/540/720 kopyaları, ötekilerde /img/k/ kopyası."""
    m = HAZIR.match(adres)
    if m:
        L = [(n, '%s-%d.webp' % (m.group(1), n)) for n in (360, 540, 720) if os.path.isfile('%s%s-%d.webp' % (dist, m.group(1), n))]
        L = [(n, y) for n, y in L if n < int(m.group(2)) or (n == int(m.group(2)) and y != adres)]
        if not L:
            return ''
        if L[-1][0] < int(m.group(2)):
            L.append((int(m.group(2)), adres))
        return ', '.join('%s%s %dw' % (y, surum, n) for n, y in L)
    k = _kopya(dist, adres, onbellek)
    return '%s%s %dw, %s%s %dw' % (k[0], surum, k[1], adres, surum, k[2]) if k else ''


def fotograflar(dist):
    onbellek, n = {}, 0
    kalip = re.compile(r'<img\b[^>]*>')

    def coz(y):
        a = re.fullmatch(r'(/img/[^"?]+\.(?:webp|png|jpg))(\?v=[0-9a-f]+)?', y or '')
        if not a or (a.group(1).endswith('.png') and a.group(1) != LOGO) or a.group(1).startswith('/img/hero/'):
            return '', ''
        if a.group(1).endswith('.jpg') and not HAZIR.match(a.group(1)):
            return '', ''
        return a.group(1), a.group(2) or ''

    def degis(m, olcu=OLCU):
        t = m.group(0)
        if 'srcset=' in t or ' data-src=' in t:
            return t
        a = re.search(r'\ssrc="([^"]+)"', t)
        adres, surum = coz(a.group(1)) if a else ('', '')
        k = _takim(dist, adres, surum, onbellek) if adres else ''
        if not k:
            return t
        return t[:a.end()] + ' srcset="%s" sizes="%s"' % (k, '180px' if adres == LOGO else olcu) + t[a.end():]

    def dugme(m):
        """Galeri düğmesi: küçük resim 100 px'lik kopyayı alır, basınca büyük fotoğrafın kopyaları da değişir."""
        t = m.group(0)
        d = re.search(r'\sdata-src="([^"]+)"', t)
        adres, surum = coz(d.group(1)) if d else ('', '')
        k = _takim(dist, adres, surum, onbellek) if adres else ''
        if k and 'data-srcset=' not in t:
            t = t[:d.end()] + ' data-srcset="%s"' % k + t[d.end():]
        return kalip.sub(lambda x: degis(x, '96px'), t)

    for f in _sayfalar(dist):
        s = open(f, encoding='utf-8').read()
        # <picture> içindeki kapaklar kendi telefon kaynağını taşır; onlara dokunulmaz
        parca = re.split(r'(<picture\b.*?</picture>|<script\b.*?</script>|<button\b[^>]*\sdata-src="[^"]*"[^>]*>.*?</button>)', s, flags=re.S)
        s2 = ''.join(kalip.sub(degis, p) if i % 2 == 0 else
                     dugme(re.match(r'.*', p, re.S)) if p.startswith('<button') else
                     p.replace(GALERI, GALERI_YENI) if p.startswith('<script') else p for i, p in enumerate(parca))
        if s2 != s:
            open(f, 'w', encoding='utf-8').write(s2)
            n += 1
    return sum(1 for v in onbellek.values() if v), n


GTM_HEMEN = '\niplLoadGTM();\n'
GTM_SONRA = ("\n(function(){var b=function(){iplLoadGTM()};if(document.readyState==='complete'){b();return}"
             "addEventListener('load',function(){setTimeout(b,300)},{once:true});"
             "['pointerdown','keydown'].forEach(function(o){addEventListener(o,b,{once:true,capture:true,passive:true})});setTimeout(b,6000)})();\n")


def olcum_sonra(dist):
    n = 0
    for f in _sayfalar(dist):
        if '/odeme/' in f.replace(os.sep, '/'):
            continue
        s = open(f, encoding='utf-8').read()
        if s.count(GTM_HEMEN) != 1:
            continue
        open(f, 'w', encoding='utf-8').write(s.replace(GTM_HEMEN, GTM_SONRA))
        n += 1
    return n


def on_yukle(dist):
    """Sayfanın ilk büyük görselini <head> içinde önceden bildirir."""
    n = 0
    oz = lambda t, a: (re.search(r'\s%s="([^"]*)"' % a, t) or [None, ''])[1]
    for f in _sayfalar(dist):
        s = open(f, encoding='utf-8').read()
        m = re.search(r'<img\b[^>]*fetchpriority="high"[^>]*>', s)
        if not m or 'rel="preload" as="image"' in s:
            continue
        img, on = m.group(0), s[:m.start()]
        p = on.rfind('<picture')
        L = '<link rel="preload" as="image" fetchpriority="high"%s>'
        if p >= 0 and '</picture>' not in on[p:]:
            K = re.findall(r'<source\b[^>]*>', on[p:])
            med = oz(K[0], 'media') if len(K) == 1 else ''
            g = re.fullmatch(r'\(max-width:([\d.]+)px\)', med)
            if not g or ',' in oz(K[0], 'srcset'):
                continue
            ek = L % (' href="%s" media="%s"' % (oz(K[0], 'srcset'), med)) + L % (' href="%s" media="(min-width:%dpx)"' % (oz(img, 'src'), int(float(g.group(1))) + 1))
        elif oz(img, 'srcset'):
            ek = L % (' href="%s" imagesrcset="%s" imagesizes="%s"' % (oz(img, 'src'), oz(img, 'srcset'), oz(img, 'sizes')))
        elif oz(img, 'src'):
            ek = L % (' href="%s"' % oz(img, 'src'))
        else:
            continue
        i = s.find('</title>')
        if i < 0:
            continue
        open(f, 'w', encoding='utf-8').write(s[:i + 8] + ek + s[i + 8:])
        n += 1
    return n


def uygula(dist):
    return (yazi_tipi(dist),) + fotograflar(dist) + (olcum_sonra(dist), on_yukle(dist), form_yazi_tipi(dist))
