"""Türkçe sayfalarda tüm fiyatlar KDV dahil gösterilir (Karan Bey, 17 Ara 2026).

Fiyat dosyaları ve içerik metinleri KDV hariç tutarla kalır ("{{folyo}} ₺ + KDV" gibi); derlemenin en sonunda,
yabancı dil sayfaları üretildikten sonra, yalnızca Türkçe sayfalarda "X ₺ + KDV" ifadeleri KDV dahil tutara çevrilir.
Böylece yabancı dil sayfaları (yurt dışı fiyatı, KDV yok) ve çeviri sözlükleri değişmez; ödenen tutar da değişmez.
"""
import json
import os
import re
from decimal import Decimal, ROUND_HALF_UP

KDV = Decimal('1.2')
SAYI = re.compile(r'(?<!KDV dahil )(?<![\d.,])(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?) ₺')
YABANCI = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')
BLOK = re.compile(r'^</?(p|div|li|td|th|tr|h[1-6]|section|details|summary|br|ul|ol|table|article|header|footer|main|dd|dt|option|label|button|figcaption|blockquote|a)\b', re.I)


def _oku(t):
    return Decimal(t.replace('.', '').replace(',', '.'))


def yaz(n):
    n = n.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    if n == n.to_integral():
        return '{:,}'.format(int(n)).replace(',', '.')
    return '{:,.2f}'.format(n).replace(',', 'X').replace('.', ',').replace('X', '.')


def dahil(t):
    """'832,50' -> '999' (KDV hariç tutarın KDV dahil karşılığı)"""
    return yaz(_oku(t) * KDV)


# "+ KDV" kaldırıldıktan sonra kalan "(KDV dahil 552 ₺ / m²)" gibi tekrarlar
TEKRAR = re.compile(r"\s*\(KDV dahil [\d.,]+ ₺(?: / m²(?:'den)?| / adet| / metre)?\)")
SABIT = [  # KDV hariç anlatan cümleler
    ('KDV hariç, başlangıç fiyatı', 'KDV dahil, başlangıç fiyatı'),
    ('Gördüğünüz fiyatlar KDV hariçtir.', 'Gördüğünüz fiyatlar KDV dahildir.'),
    ('Fiyatlar KDV hariçtir; KDV sepette eklenir.', 'Evet, tüm fiyatlar KDV dahildir.'),
    ('Fiyatlar KDV hariçtir;', 'Fiyatlar KDV dahildir;'),
    ('Fiyatlar KDV hariç · ', 'Fiyatlar KDV dahil · '),
    ('Ürün fiyatları KDV hariç yazılır; hesaplayıcıda ve ödemede KDV dahil toplam gösterilir.', 'Tüm fiyatlar KDV dahildir.'),
    ('Sitede fiyatlar KDV dahil ve KDV hariç olarak birlikte gösterilir', 'Sitede fiyatlar KDV dahil gösterilir'),
    ('toplu sipariş fiyatları KDV hariçtir', 'toplu sipariş fiyatları da KDV dahildir'),
    ('(KDV hariç)', '(KDV dahil)'),
    ('Poster ve çerçeveli takvim fiyatları KDV dahildir; toplu sipariş fiyatları da KDV dahildir', 'Tüm takvim fiyatları KDV dahildir'),
    ('<dt>Fiyatlar</dt><dd><span>KDV hariç</span>', '<dt>Fiyatlar</dt><dd><span>KDV dahil</span>'),
]


def _metin_dugumleri(parca):
    """[(etiket mi, metin)] — etiketler ve aradaki metinler"""
    return [(bool(i % 2), x) for i, x in enumerate(re.split(r'(<[^>]*>)', parca))]


def _kdv_sil(y, k):
    """y[k:] '+ KDV' ile başlar: ifade silinir ('X ₺ + KDV'den' -> 'X ₺'den'). Fiyatın KDV dahil olduğu
    sayfada bir kez 'Fiyatlarımıza KDV dahildir.' notuyla söylenir (her fiyatın yanına yazılmaz)."""
    on = y[:k]
    if on.strip():
        on = on.rstrip()
    else:
        on = ''
    son = y[k + len('+ KDV'):]
    if on and son[:1] not in ("'", ' ', '', '&'):
        son = ' ' + son
    if not on:
        son = son.lstrip()
        on = '' if son.startswith(("'", '&#x27;', '&#39;')) else y[:k]
    return on + son


def metin(parca):
    """HTML parçası (script/style dışı): '+ KDV'den önceki en yakın 'X ₺' tutarını KDV dahile çevirir"""
    d = _metin_dugumleri(parca)
    bekleyen = None  # (düğüm sırası, eşleşme başlangıcı, bitişi)
    for i, (etiket, x) in enumerate(d):
        if etiket:
            if x.startswith('<meta') and '+ KDV' in x:  # açıklama/paylaşım metni
                d[i] = (True, re.sub(r'content="([^"]*)"', lambda m: 'content="%s"' % metin(m.group(1)), x))
                continue
            if BLOK.match(x):
                bekleyen = None
            continue
        if '<' in x:
            continue
        y = x
        p = 0  # işlenmiş kısmın sonu
        while True:
            sayilar = [m for m in SAYI.finditer(y) if m.start() >= p]
            k = y.find('+ KDV', p)
            onceki = [m for m in sayilar if m.end() <= k] if k >= 0 else sayilar
            if k < 0:
                if sayilar:
                    bekleyen = (i, sayilar[-1].start(1), sayilar[-1].end(1))
                break
            if onceki:
                m = onceki[-1]
                yeni = dahil(m.group(1))
                y = y[:m.start(1)] + yeni + y[m.end(1):]
                k += len(yeni) - len(m.group(1))
            elif bekleyen and bekleyen[0] != i:
                j, a, b = bekleyen
                dd = d[j][1]
                d[j] = (False, dd[:a] + dahil(dd[a:b]) + dd[b:])
            elif not bekleyen:
                p = k + 5  # önünde tutar yok ("Türk lirası fiyatı + KDV"): dokunma
                continue
            bekleyen = None
            once = len(y)
            y = _kdv_sil(y, k)
            p = max(0, k - (once - len(y)))
        d[i] = (False, y)
    out = ''.join(x for _, x in d)
    out = TEKRAR.sub('', out)
    out = re.sub(r'\s*<small\b[^>]*>\s*</small>', '', out)
    out = re.sub(r'₺ (?=[,.;:)])', '₺', out)  # '+ KDV' kalkınca noktalamadan önce boşluk kalmasın
    for a, b in SABIT:
        out = out.replace(a, b)
    return out


def _js(s):
    s = s.replace("fmt(Math.round(net*1.2))+' KDV dahil · '+fmt(net)+' + KDV'", "fmt(Math.round(net*1.2))+' KDV dahil'")
    s = re.sub(r"fmt\(([a-zA-Z.]+)\)\+' \+ KDV'", r"fmt(Math.round(\1*1.2))+' KDV dahil'", s)
    s = re.sub(r"(\d[\d.,]*) ₺ \+ KDV", lambda m: '%s ₺' % dahil(m.group(1)), s)
    return s


def _ld(s):
    def cev(v):
        if isinstance(v, str):
            return metin(v) if ('KDV' in v) else v
        if isinstance(v, list):
            return [cev(x) for x in v]
        if isinstance(v, dict):
            return {k: cev(x) for k, x in v.items()}
        return v
    try:
        return json.dumps(cev(json.loads(s)), ensure_ascii=False)
    except Exception:
        return s


NOT = 'Fiyatlarımıza KDV <span class="ayrk">dahildir<span class="ayr" aria-hidden="true"></span></span> '


NOT_KISA = 'KDV <span class="ayrk">dahil<span class="ayr" aria-hidden="true"></span></span> '  # sade ürün sayfası (gw_urun.py)


def sayfa(html):
    if 'KDV' not in html:
        return html
    # sade görünüm "+ KDV · " ayırıcısını <span class="ayrk">KDV…</span> ile sarıyor: önce tek parça yap
    html = re.sub(r'\+ <span class="ayrk">KDV(<span class="ayr"[^>]*></span>)</span>', r'<span class="ayrk">+ KDV\1</span>', html)
    # ürün sayfası fiyat şeridi: fiyatın altına bir kez "Fiyatlarımıza KDV dahildir"
    # ana sayfa öne çıkan baskılar: başlığın altında bir kez
    html = html.replace('<div class="gwa-ray" id="gwa-ray1">', '<p class="gwa-kdv" style="margin:-12px 0 16px;font-size:14px;color:#4A5F4E">Fiyatlarımıza KDV dahildir.</p><div class="gwa-ray" id="gwa-ray1">', 1)
    # koleksiyon sayfaları (Baskı, Hazır ürünler, Tüm ürünler): girişin altında bir kez
    html = re.sub(r'(<div class="kol-bas"><h1\b[^>]*>.*?</h1><p class="lead"[^>]*>.*?</p>)', r'\1<p class="kol-kdv" style="margin:8px 0 0;font-size:14px;color:#4A5F4E">Fiyatlarımıza KDV dahildir.</p>', html, count=1, flags=re.S)
    html = re.sub(r'(<p class="hs-fiyat">.*?<small\b[^>]*>)', lambda m: m.group(1) + (NOT_KISA if 'id="gwu-css"' in html else NOT), html, count=1, flags=re.S)
    parcalar = re.split(r'(<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>)', html, flags=re.S | re.I)
    for i, p in enumerate(parcalar):
        if i % 2 == 0:
            parcalar[i] = metin(p)
        elif p[:7].lower() == '<script':
            m = re.match(r'(<script\b[^>]*>)(.*)(</script>)$', p, re.S | re.I)
            if 'ld+json' in m.group(1):
                parcalar[i] = m.group(1) + _ld(m.group(2)) + m.group(3)
            else:
                parcalar[i] = m.group(1) + _js(m.group(2)) + m.group(3)
    html = ''.join(parcalar)
    html = re.sub(r'(<p class="hs-fiyat">.*?</p>)', lambda m: re.sub(r'(\d) ₺', '\\1\u00a0₺', m.group(1)), html, count=1, flags=re.S)  # "999 ₺" satır sonunda bölünmesin
    return html


def _arama_dizini(dist):
    """Site içi arama kartları da Türkçe: /arama-dizini.json içindeki fiyat yazıları KDV dahile çevrilir
    (dosya yalnızca Türkçe sayfalarda kullanılır; yabancı dillerde karşılığı yok)."""
    yol = os.path.join(dist, 'arama-dizini.json')
    if not os.path.exists(yol):
        return 0
    with open(yol, encoding='utf-8') as f:
        d = json.load(f)
    n = 0
    for x in d:
        for alan in ('fiyat', 'aciklama'):
            v = x.get(alan)
            if isinstance(v, str) and '+ KDV' in v:
                y = metin(v)
                if y != v:
                    x[alan] = y
                    n += 1
    if n:
        with open(yol, 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
    return n


def uygula(dist):
    n = _arama_dizini(dist)
    for kok, dizinler, dosyalar in os.walk(dist):
        rel = os.path.relpath(kok, dist).replace('\\', '/')
        ilk = rel.split('/')[0]
        if ilk in YABANCI or ilk == 'yonetim':
            dizinler[:] = []
            continue
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(kok, f)
            s = open(yol, encoding='utf-8').read()
            y = sayfa(s)
            if y != s:
                open(yol, 'w', encoding='utf-8').write(y)
                n += 1
    return n
