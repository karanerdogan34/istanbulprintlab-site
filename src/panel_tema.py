"""Panelden seçilen renk ve yazı tipleri (content/duzen.json -> "tema").

Yalnız <body class="uf"> sayfalarına <style id="ipl-tema"> eklenir; sipariş/hesaplayıcı sayfaları (beyaz tema)
hiç değişmez. Düğme, form, hesaplayıcı ve sipariş alanlarında renk değişkenleri ilk değerlerine geri sabitlenir.
Arapça, Farsça, Urduca (dir=rtl) sayfaların yazı tipleri değişmez. Okunamayan renk çifti varsa renkler uygulanmaz.
"""
import json, os, re

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TANIM_YOLU = os.path.join(KOK, 'site', 'yonetim', 'tema.json')
RENK = re.compile(r'^#[0-9A-Fa-f]{6}$')


def tanim():
    with open(TANIM_YOLU, encoding='utf-8') as f:
        return json.load(f)


def _parlaklik(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def oran(a, b):
    x, y = sorted([_parlaklik(a), _parlaklik(b)], reverse=True)
    return (x + 0.05) / (y + 0.05)


def renkler(tema, T=None):
    """Tam renk tablosu (varsayılanlarla). Geçersiz değer varsayılana döner."""
    T = T or tanim()
    secilen = (tema or {}).get('renkler') or {}
    return {r['k']: (secilen.get(r['k']) if RENK.match(str(secilen.get(r['k']) or '')) else r['varsayilan']).upper() for r in T['renkler']}


def kontrast_hatalari(R, T=None):
    T = T or tanim()
    out = []
    for on, arka, en_az, ad in T['kontrast']:
        a = on if on.startswith('#') else R[on]
        b = arka if arka.startswith('#') else R[arka]
        o = oran(a, b)
        if o < en_az:
            out.append((ad, round(o, 2), en_az))
    return out


def _font(liste, aile):
    return next((f for f in liste if f['aile'] == aile), None)


def _kok(f):
    # Sağdan sola diller kendi yazı tiplerini korur; Kiril harfi olmayan yazı tipi Rusça sayfalarda kullanılmaz
    return 'html:not([dir=rtl])' + ('' if f.get('kiril', True) else ':not([lang=ru])')


def stil(tema, T=None):
    """(<style>…</style>, ek font <link> listesi) — değişiklik yoksa ('', [])."""
    T = T or tanim()
    tema = tema or {}
    V = {r['k']: r['varsayilan'].upper() for r in T['renkler']}
    R = renkler(tema, T)
    parcalar, linkler = [], []
    if R != V and not kontrast_hatalari(R, T):
        degiskenler = ';'.join('--%s:%s' % (k, v) for k, v in R.items())
        ilk = ';'.join('--%s:%s' % (k, v) for k, v in V.items())
        parcalar.append('body.uf{%s}' % degiskenler)
        parcalar.append('body.uf %s{%s}' % (T['kilit_secici'], ilk))
    bf = _font(T['baslik_fontlari'], str(tema.get('baslik_font') or ''))
    gf = _font(T['govde_fontlari'], str(tema.get('govde_font') or ''))
    if bf and bf['aile'] != T['baslik_fontlari'][0]['aile']:
        parcalar.append('%s body.uf %s{font-family:"%s",\'Helvetica Neue\',Arial,sans-serif}' % (_kok(bf), T['baslik_secici'], bf['aile']))
        if bf['yuk']:
            linkler.append(bf['yuk'])
    if gf and gf['aile']:
        parcalar.append('%s body.uf{font-family:"%s",%s}' % (_kok(gf), gf['aile'], T['govde_varsayilan']))
        parcalar.append('%s body.uf %s{font-family:%s}' % (_kok(gf), T['kilit_secici'], T['govde_varsayilan']))
        if gf['yuk']:
            linkler.append(gf['yuk'])
    if not parcalar:
        return '', []
    return '<style id="ipl-tema">' + ''.join(parcalar) + '</style>', linkler


def uygula(dist, tema):
    T = tanim()
    s, linkler = stil(tema, T)
    R = renkler(tema, T)
    hata = kontrast_hatalari(R, T)
    if hata:
        print('Renkler uygulanmadı, okunması zor çiftler:', '; '.join('%s (%.2f < %.1f)' % h for h in hata))
    if not s:
        return 0, hata
    ek = s + ''.join('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=%s&display=swap">' % l for l in linkler)
    n = 0
    for kok, _, dosyalar in os.walk(dist):
        for ad in dosyalar:
            if not ad.endswith('.html'):
                continue
            yol = os.path.join(kok, ad)
            with open(yol, encoding='utf-8') as f:
                h = f.read()
            if '<body class="uf' not in h or 'id="ipl-tema"' in h or '</head>' not in h:
                continue
            h = h.replace('</head>', ek + '</head>', 1)
            with open(yol, 'w', encoding='utf-8') as f:
                f.write(h)
            n += 1
    return n, hata
