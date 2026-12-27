"""Set hâlinde satılan hazır ürünlerde fiyatın birimi "adet" değil "set" yazılır (27 Ara 2026: ChatGPT ve Gemini kontrolü).
Adında "set" geçen ya da "20’li" gibi biten hazır ürünler kendiliğinden bulunur; panelden eklenenler dahil. Derlemenin en sonunda çalışır."""
import os, re

SET = {'tr': 'set', 'en': 'set', 'de': 'Set', 'fr': 'lot', 'es': 'juego', 'it': 'set', 'ru': 'набор', 'ar': 'طقم', 'fa': 'ست', 'ur': 'سیٹ'}
AD = re.compile(r"\bset(?:i)?\b|\d+[’'](?:l[iıuü])$", re.I)


def set_mi(u):
    return u.get('tur') == 'hazir' and bool(AD.search(str(u.get('ad') or '').strip()))


def urun_sayfasi(t, s):
    t = re.sub(r'(<p class="hs-fiyat"[^>]*>(?:(?!</p>).)*?</b>)\s*/ [^<]+', lambda m: m.group(1) + ' / ' + s, t, count=1, flags=re.S)
    return re.sub(r"(₺(?:</span>)?(?:&#x27;den|'den)?) / [^<]+</td>", lambda m: m.group(1) + ' / ' + s + '</td>', t)


def siparis_sayfasi(t, dil, s):
    t = re.sub(r"(P0\(EN_UCUZ\)\+'[^']*?/ )[^']+'", lambda m: m.group(1) + s + "'", t, count=1)
    t = re.sub(r"(P0\(C\.birim\)\+' / )[^']+'", lambda m: m.group(1) + s + "'", t, count=1)
    t = re.sub(r"esc\(g\.adet\)\+' [^'<]*</span></div>'", lambda m: "esc(g.adet)+' set</span></div>'" if dil == 'tr' else "'× '+esc(g.adet)+'</span></div>'", t, count=1)
    if dil == 'tr':
        t = t.replace('</span>Adet</h2>', '</span>Set sayısı</h2>').replace('<span>Adet</span><input id="adet"', '<span>Set sayısı</span><input id="adet"')
        t = t.replace('20 adetten fazlası için', '20 setten fazlası için').replace("g.adet+' adet.'", "g.adet+' set.'")
    return t


def uygula(dist, urunler):
    n = 0
    for kod, u in urunler.items():
        if not set_mi(u): continue
        yer = {'tr': kod}
        p = os.path.join(dist, kod, 'index.html')
        if os.path.exists(p):
            yer.update({d: y.strip('/') for d, y in re.findall(r'hreflang="(\w\w)" href="https://www\.istanbulprintlab\.com/([^"]+)"', open(p, encoding='utf-8').read())})
        for dil, yol in yer.items():
            on = '' if dil == 'tr' else dil + '/'
            for f, is_ in ((yol, lambda t: urun_sayfasi(t, SET[dil])), (on + 'siparis/' + kod, lambda t: siparis_sayfasi(t, dil, SET[dil]))):
                p = os.path.join(dist, f, 'index.html')
                if dil not in SET or not os.path.exists(p): continue
                t = open(p, encoding='utf-8').read(); y = is_(t)
                if y != t: open(p, 'w', encoding='utf-8').write(y); n += 1
    return n
