# -*- coding: utf-8 -*-
"""Sade görünüm (Aralık 2026, Hallmark denetimi + ChatGPT/Gemini danışması).

Sitedeki "yapay zekâ şablonu" izlenimini azaltan, yalnızca GÖRÜNÜMÜ değiştiren son adım.
Metinler, başlıklar, bağlantılar, fiyatlar, yapısal veri ve sipariş/ödeme akışı DEĞİŞMEZ (SEO etkilenmez).

1) Ortası noktalı diziler ("A · B · C"): noktalar ince dikey çizgiye döner. Yazının kendisi aynı kalır,
   ayraç yerinde bir boşluk bırakılır (arama motoru ve ekran okuyucu kelimeleri ayrı okur).
   Yalnızca sayfa gövdesindeki düz yazıya uygulanır; <script>, <style>, <title>, <option>, <textarea>
   ve öznitelikler (alt, data-ipl, content...) olduğu gibi kalır. Tek noktalı imza satırları
   ("IstanbulPrintLab · Kadıköy", "1 · İşiniz") dokunulmaz; üst bant ve etiketler hariç.
2) Küçük büyük harfli, aralıklı ve daktilo (mono) yazılı etiketler normal yazıya döner.
3) Sol kenarı kalın çizgili kutular, fotoğraf köşelerindeki vizör işaretleri, bölüm numaraları (01, 02)
   ve buzlu cam menü kaldırılır.
Bütün dillerde çalışır, çeviriden SONRA uygulanır (çeviri eşleşmesi bozulmaz).
"""
import glob
import os
import re

ISARET = '<!--sade-gorunum-->'

CSS = ISARET + ('<style id="sade-gorunum">'
       # 2) etiketler: büyük harf, harf aralığı ve daktilo yazı yok
       '.eyebrow,.tag,.mono,.hero .hsmall,body.uf .hero .hsmall,.hero h1 small,.pf li .k,.pf .top small,.badge-demo,.uf-adim li'
       '{text-transform:none!important;letter-spacing:normal!important;font-family:inherit!important}'
       # 3) bölüm numaraları ve vizör köşeleri
       '.shead:before{content:none!important;display:none!important}'
       '.crop .cm,.cm{display:none!important}.crop:before,.crop:after{content:none!important;display:none!important}.crop{padding:0!important}'
       # 3) sol çizgili kutular: çizgi yok, düz zemin
       '.hfast,.hs-kalite,body.uf .hfast{border-left:0!important;border-right:0!important;padding-left:0!important;padding-right:0!important;background:transparent!important}'
       # 3) menü: buzlu cam yerine düz zemin
       'body.uf header.site>.wrap{background:var(--paper,#FEFBF4)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}'
       # 5) "Nasıl çalışıyoruz" kutusu: tikler yok, ince ayraçlı düz liste
       '.sum.uretim .checks{gap:0}.sum.uretim .checks li{display:block;padding:8px 0;border-top:1px solid var(--line,#CED2C8)}.sum.uretim .checks .dot{display:none!important}'
       '.sum.uretim .checks li:first-child{border-top:0}'
       # ana sayfa ilk ekran düğmesi
       '.hero-eylem{margin:0}.hero-eylem .btn{display:inline-flex;align-items:center;min-height:50px;padding:0 28px;font-size:17px}'
       # 1) nokta yerine ince ayraç
       '.ayr{display:inline-block;width:1px;height:.95em;background:currentColor;opacity:.35;margin:0;margin-inline-start:.65em;margin-inline-end:.4em;vertical-align:-.12em}'
       '.ayrk{white-space:nowrap;unicode-bidi:isolate}.hfast,.hs-kalite,.hs-fiyat small,.topbar span{text-wrap:pretty}'
       # Koyu teklif formundaki ürün seçimi: iPhone/Safari kendi açık zeminini çizip beyaz yazıyı okunmaz yapıyordu
       '.dark select.inp{-webkit-appearance:none;appearance:none;background-color:#2E4737!important;color:#fff;padding-right:40px;'
       'background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%278%27%3E%3Cpath d=%27M1 1l5 5 5-5%27 fill=%27none%27 stroke=%27%23fff%27 stroke-width=%272%27/%3E%3C/svg%3E")!important;'
       'background-repeat:no-repeat!important;background-position:right 16px center!important}.dark select.inp option{color:#1F2A22;background:#fff}'
       '[dir=rtl] .dark select.inp{padding-right:14px;padding-left:40px;background-position:left 16px center!important}'
       '</style>')

ATLA_ETIKET = ('script', 'style', 'title', 'option', 'textarea', 'head')
PARCA = re.compile(r'(<!--.*?-->|<script\b.*?</script>|<style\b.*?</style>|<title\b.*?</title>|<option\b.*?</option>|<textarea\b.*?</textarea>|<[^>]+>)', re.S | re.I)
# ayraç önceki kelimeye yapışık, ardından boşluk: satır yalnızca ayraçtan SONRA kırılır,
# böylece ayraç hiçbir zaman satır başına düşmez
AYRAC = '<span class="ayr" aria-hidden="true"></span>'
NOKTA = ' · '


def _ayir(t):
    """'A · B · C' -> son kelime + ayraç kırılmaz kutuda: ayraç asla satır başına düşmez (Safari dahil)."""
    parcalar = t.split(NOKTA)
    out = []
    for i, p in enumerate(parcalar):
        if i == len(parcalar) - 1:
            out.append(p)
            break
        bas, _, son = p.rpartition(' ')
        out.append((bas + ' ' if bas else '') + '<span class="ayrk">' + son + AYRAC + '</span> ')
    return ''.join(out)


def _cevir_metin(t, onceki_etiket):
    n = t.count(NOKTA)
    if not n:
        return t
    etiket_ici = bool(re.search(r'class="[^"]*\b(tag|eyebrow)\b', onceki_etiket or ''))
    ust_bant = 'data-ipl="yazi|[&quot;Kadıköy atölyemizde üretim' in (onceki_etiket or '')
    if n >= 2 or etiket_ici or ust_bant:
        return _ayir(t)
    return t


def _isle(s):
    b = s.find('<body')
    if b < 0:
        return s
    bas, govde = s[:b], s[b:]
    # üst bant (bütün dillerde): ilk yazı parçasındaki nokta da ayraç olur
    govde = re.sub(r'(<div class="topbar"><div class="wrap">\s*<span[^>]*>)([^<]*)(</span>)', lambda m: m.group(1) + _ayir(m.group(2)) + m.group(3), govde, count=1)
    out = []
    onceki = ''
    for p in PARCA.split(govde):
        if not p:
            continue
        if p.startswith('<'):
            out.append(p)
            if not p.startswith('</') and not p.startswith('<!--'):
                onceki = p
            continue
        out.append(_cevir_metin(p, onceki))
    s = bas + ''.join(out)
    if ISARET not in s:
        s = s.replace('</head>', CSS + '</head>', 1)
    return s


def uygula(dist):
    n = 0
    for f in glob.glob(os.path.join(dist, '**', '*.html'), recursive=True):
        yol = f.replace('\\', '/')
        if '/admin/' in yol or '/yonetim/' in yol or '/siparis/' in yol or '/.hallmark/' in yol:
            continue
        s = open(f, encoding='utf-8').read()
        if '</head>' not in s or ISARET in s:
            continue
        y = _isle(s)
        if y != s:
            open(f, 'w', encoding='utf-8').write(y)
            n += 1
    return n
