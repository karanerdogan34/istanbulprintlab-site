# Görsel yönetim paneli için işaretleme.
# Derlenmiş Türkçe sayfalarda, panelden düzenlenen içerik alanlarının sitede göründüğü öğelere
# görünmez bir kimlik ekler: data-ipl="<albüm>|<alan yolu JSON>". Panel bu kimlikle öğeyi alana bağlar.
# Sayfa HTML'si yeniden yazılmaz: yalnızca eşleşen öğenin açılış etiketine öznitelik eklenir.
# Ayrıca her sayfa için kaç yazının panele bağlı olduğu /yonetim/kapsam.json'a yazılır.
import glob, html, json, os, re
from html.parser import HTMLParser

YABANCI = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur', 'yonetim', 'odeme', 'img', 'fonts', 'api', 'siparis')
TOK = re.compile(r'\{\{[a-z0-9_]+(?:\*[\d.]+)?(?:\+kdv|:ham)?\}\}')
LOGO = re.compile(r'^/img/(logo-ipl-black\.png|yuklenen/logo/[a-z0-9-]+\.png)$')
GORSEL = re.compile(r'^/img/[^\s"<>]+\.(?:webp|jpe?g|png|avif|svg|mp4)$', re.I)
METINSIZ = {'script', 'style', 'noscript', 'template', 'svg', 'head', 'title', 'select', 'option', 'textarea'}
BOS = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
YAZI_OGE = {'h1', 'h2', 'h3', 'h4', 'p', 'li', 'summary', 'figcaption', 'blockquote', 'dt', 'dd', 'td', 'th', 'label', 'button', 'a', 'span', 'b', 'strong', 'small', 'em', 'div'}


def bosluk(s):
    return re.sub(r'\s+', ' ', s.replace(' ', ' ')).strip()


def sade(deger):
    """Panel alanının sitede görünen düz yazısı: **kalın** ve [yazı](adres) işaretleri kaldırılır."""
    s = re.sub(r'\*\*(.+?)\*\*', r'\1', deger)
    s = re.sub(r'\[([^\]]+)\]\([^)\s]+\)', r'\1', s)
    return bosluk(s)


def desen(deger):
    """Alan değerinden sayfa yazısını yakalayan düzenli ifade (otomatik fiyatlar herhangi bir sayı olabilir)."""
    s = sade(deger)
    if len(s) < 2:
        return None
    parcalar = TOK.split(s)
    if len(parcalar) == 1:
        return s  # düz karşılaştırma
    return re.compile('^' + r'[\d.,\s]+'.join(re.escape(p) for p in parcalar) + '$')


def adaylar(album, veri, yol=()):
    """JSON içindeki her yazı ve görsel yolu: (albüm, yol, değer). Satır listeleri ayrıca birleşik halde."""
    if isinstance(veri, str):
        yield album, list(yol), veri
    elif isinstance(veri, list):
        if veri and all(isinstance(x, str) for x in veri) and len(veri) > 1:
            yield album, list(yol), ' '.join(veri)
        for i, x in enumerate(veri):
            yield from adaylar(album, x, yol + (i,))
    elif isinstance(veri, dict):
        for k, x in veri.items():
            if k in ('seo_baslik', 'seo_aciklama', 'yol', 'slug', 'kod', 'sira', 'goster', 'href', 'id'):
                continue
            if (k == 'renk' and 'gorsel' in veri) or (k == 'etiket' and album == 'menu'):
                continue  # sitede görünmeyen eşleştirme bilgisi: aynı yazıyı taşıyan asıl alan bulunur
            yield from adaylar(album, x, yol + (k,))


class Tarayici(HTMLParser):
    def __init__(self, kaynak):
        super().__init__(convert_charrefs=True)
        self.kaynak = kaynak
        satirlar = kaynak.split('\n')
        self.bas = [0]
        for s in satirlar:
            self.bas.append(self.bas[-1] + len(s) + 1)
        self.yigin = []   # [etiket, açılış ucu (öznitelik ekleme yeri), metin parçaları, öznitelikler]
        self.ogeler = []  # (etiket, ekleme yeri, metin, öznitelikler, derinlik)
        self.gorseller = []  # (ekleme yeri, src)
        self.atla = 0
        self.govde = False

    def konum(self):
        s, k = self.getpos()
        return self.bas[s - 1] + k

    def _uc(self, bas):
        # Açılış etiketinin '>' ya da '/>' öncesi
        t = self.get_starttag_text()
        son = bas + len(t)
        return son - (2 if t.endswith('/>') else 1)

    def handle_starttag(self, tag, attrs):
        bas = self.konum()
        if tag == 'body':
            self.govde = True
        A = dict(attrs)
        if tag in ('img', 'source') and self.govde and not self.atla:
            for k in ('data-src', 'src', 'srcset'):  # data-src: açılır menü fotoğrafları sonradan yüklenir
                v = A.get(k)
                if v:
                    self.gorseller.append((self._uc(bas), v.split(',')[0].split()[0], tag, 'data-ipl' in A or 'data-g' in A, any(y[0] == 'main' for y in self.yigin)))
                    break
        if tag in BOS:
            if self.yigin and tag != 'br':
                self.yigin[-1][4] += 1
            return
        if tag in METINSIZ:
            self.atla += 1
        if self.yigin:
            self.yigin[-1][4] += 1
        self.yigin.append([tag, self._uc(bas), [], A, 0, False, []])

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag in BOS:
            return
        # Kapanmamış öğeleri atla
        for i in range(len(self.yigin) - 1, -1, -1):
            if self.yigin[i][0] == tag:
                break
        else:
            return
        while len(self.yigin) > i:
            t, uc, parca, A, cocuk, alt_yazi, dogrudan = self.yigin.pop()
            metin = ''.join(parca)
            yazi = False
            if t in METINSIZ:
                self.atla = max(0, self.atla - 1)
            elif self.govde and not self.atla:
                m = bosluk(metin)
                yazi = t in YAZI_OGE and len(m) >= 2 and bool(re.search(r'[A-Za-zÇĞİÖŞÜçğıöşü]', m))
                dg = [bosluk(x) for x in dogrudan if bosluk(x)]
                bolge = 'footer' if any(x[0] == 'footer' for x in self.yigin) or t == 'footer' else 'header' if any(x[0] == 'header' for x in self.yigin) or t == 'header' else 'main' if any(x[0] == 'main' for x in self.yigin) else 'diger'
                self.ogeler.append((t, uc, m, A, len(self.yigin), dg, yazi and not alt_yazi, bolge))
            if self.yigin and (yazi or alt_yazi):
                self.yigin[-1][5] = True
            if self.yigin:
                self.yigin[-1][2].append(metin if t not in METINSIZ else '')

    def handle_data(self, data):
        if self.yigin:
            self.yigin[-1][2].append(data)
            self.yigin[-1][6].append(data)


def isaretle(kaynak, aday_listesi, geri=None, serbest=True):
    """Kaynak HTML'e data-ipl ekler. Döner: (yeni kaynak, bağlı yazı sayısı, toplam yazı sayısı, eksik yazılar)."""
    T = Tarayici(kaynak)
    T.feed(kaynak)
    T.close()
    duz = {}
    desenli = []
    gorsel = {}
    for album, yol, deger in aday_listesi:
        if GORSEL.match(deger.strip()):
            gorsel.setdefault(deger.strip(), (album, yol))
            continue
        d = desen(deger)
        if d is None:
            continue
        if isinstance(d, str):
            duz.setdefault(d, []).append((album, yol))
        else:
            desenli.append((d, album, yol))

    def uygun(L, bolge):
        for a, y in L or []:
            if a == 'menu':
                ok = (bolge == 'footer') if (y and y[0] == 'alt_menu') else (bolge == 'header')
            elif a in ('iletisim', 'gorunum'):
                ok = True
            else:
                ok = bolge == 'main'
            if ok:
                return a, y
        return None

    def bul(metin):
        """Yazıya uyan bütün adaylar (sırayla)."""
        L = []
        for m in (metin, metin[:-1].strip() if metin.endswith('+') else None):
            if m and m in duz:
                L += duz[m]
        for r in (r'^(.+) / İstanbul$', r'^— (.+) · Google$'):
            m2 = re.match(r, metin)
            if m2 and m2.group(1) in duz:
                L += duz[m2.group(1)]
        for d, a, y in desenli:
            if d.match(metin):
                L.append((a, y))
        return L

    eklenecek = {}
    isaretli_metin = []  # aynı yazı için yalnız en içteki öğe
    # Öğeler kapanış sırasıyla gelir (önce içtekiler).
    for t, uc, metin, A, der, tek, yap, bolge in T.ogeler:
        if not metin or 'data-ipl' in A:
            continue
        if 'kol-fiyat' in str(dict(A).get('class') or ''):  # fiyat hesaplanır; yazı gibi düzenlenirse başka kaydı bozar
            continue
        b = uygun(bul(metin), bolge)
        if not b:
            continue
        if any(m == metin and u > uc for m, u in isaretli_metin):
            continue  # içteki öğe zaten bu yazıyla işaretli
        eklenecek[uc] = b
        isaretli_metin.append((metin, uc))
    for uc, src, tag, var, ana in T.gorseller:
        if var:
            continue
        b = gorsel.get(src)
        if b:
            eklenecek[uc] = b
        elif tag == 'img' and LOGO.match(src):
            eklenecek[uc] = ('gorunum', ['logo'])
        elif tag == 'img' and serbest and ana and GORSEL.match(src):
            eklenecek[uc] = ('foto', [src])  # kendi alanı olmayan fotoğraf: content/yazilar.json > gorseller

    bagli_uclar = set(eklenecek)
    mevcut = {o[1] for o in T.ogeler if 'data-ipl' in o[3] or 'data-y' in o[3]}
    yaprak = [o for o in T.ogeler if o[6]]
    # Hiçbir alana bağlı olmayan, içinde başka etiket olmayan yazılar: "yazı değişikliği" ile düzenlenir.
    geri = geri or {}
    for o in yaprak:
        if o[1] in bagli_uclar or o[1] in mevcut or not o[5]:
            continue
        parcalar = [uygun(bul(x), o[7]) for x in o[5]]
        if len(o[5]) > 1 and all(parcalar) and len({a for a, y in parcalar}) == 1:
            eklenecek[o[1]] = (parcalar[0][0], [])   # birkaç alandan oluşan satır (ör. adres): albümün kendisi
        elif serbest and re.search(r'[A-Za-zÇĞİÖŞÜçğıöşü]', ' '.join(o[5])) and len(o[5]) <= 6:
            eklenecek[o[1]] = ('yazi', [geri.get(x, x) for x in o[5]])
        else:
            continue
        bagli_uclar.add(o[1])
    bagli = [o for o in yaprak if o[1] in bagli_uclar or o[1] in mevcut]
    eksik = [o[2][:80] for o in yaprak if o[1] not in bagli_uclar and o[1] not in mevcut]

    yeni = kaynak
    for uc in sorted(eklenecek, reverse=True):
        a, y = eklenecek[uc]
        deger = html.escape(a + '|' + json.dumps(y, ensure_ascii=False), quote=True)
        yeni = yeni[:uc] + ' data-ipl="' + deger + '"' + yeni[uc:]
    return yeni, len(bagli), len(yaprak), eksik


# Panel önizlemesinde (iframe, ?ipl_panel=1) Google Tag Manager yüklenmez; PostHog zaten gomulu=1 ile kapalı.
KORUMA = '<script>if(window.parent!==window&&/[?&]ipl_panel=1/.test(location.search))window.__gtm=1;</script>'


BETIK = re.compile(r'(<script\b[\s\S]*?</script>|<style\b[\s\S]*?</style>|<head\b[\s\S]*?</head>)', re.I)
METIN = re.compile(r'>([^<>]+)<')


def yazi_degistir(s, C):
    """Yalnızca sayfa gövdesindeki görünen yazılar değişir (betikler, stiller ve <head> dokunulmaz):
    bir etiketin içindeki yazı, baştaki/sondaki boşluklar hariç, eski yazıyla birebir aynıysa."""
    def r(m):
        ham = m.group(1)
        t = html.unescape(ham)
        k = bosluk(t)
        if k in C:
            bas = t[:len(t) - len(t.lstrip())]
            son = t[len(t.rstrip()):]
            return '>' + bas + html.escape(C[k], quote=False) + son + '<'
        return m.group(0)
    P = BETIK.split(s)
    for i in range(0, len(P), 2):
        P[i] = METIN.sub(r, P[i])
    return ''.join(P)


def _js(y):
    with open(y, encoding='utf-8') as f:
        return json.load(f)


def yazilar(kok='.'):
    """content/yazilar.json: panelden değiştirilen sabit yazılar → [(eski, yeni, sayfa)]"""
    D = []
    y = os.path.join(kok, 'content', 'yazilar.json')
    if os.path.exists(y):
        for x in (_js(y).get('degisiklikler') or []):
            e, yn, sf = str(x.get('eski') or '').strip(), str(x.get('yeni') or '').strip(), str(x.get('sayfa') or '*')
            if e and yn and e != yn and '{{' not in yn and '<' not in yn:
                D.append((e, yn, sf))
    return D


def foto_degisiklikleri(kok='.'):
    """content/yazilar.json > gorseller: kendi alanı olmayan fotoğraflar → [(eski, yeni, Türkçe sayfa)]"""
    y = os.path.join(kok, 'content', 'yazilar.json')
    L = (_js(y).get('gorseller') or []) if os.path.exists(y) else []
    D = []
    for x in L:
        e, yn, sf = str(x.get('eski') or ''), str(x.get('yeni') or ''), str(x.get('sayfa') or '')
        if GORSEL.match(e) and GORSEL.match(yn) and e != yn and sf.startswith('/') and os.path.exists(os.path.join(kok, 'site') + yn):
            D.append((e.replace('/istanbulprintlab-', '/'), yn, sf))  # markalı ad derlemenin sonunda verilir
    return D


def foto_degistir(s, C, isaret=True):
    """<main> içindeki, başka alana bağlı olmayan fotoğrafın adresi değişir; açıklaması ve yeri aynı kalır."""
    a, b = s.find('<main'), s.rfind('</main>')
    if a < 0 or b < 0:
        return s
    def r(m):
        t = m.group(0)
        k = re.search(r'\ssrc="([^"?]+)[^"]*"', t)
        if not k or k.group(1) not in C or 'data-g=' in t:
            return t
        y = t.replace(k.group(0), ' src="%s"' % C[k.group(1)], 1)
        y = re.sub(r'\s(?:srcset|sizes)="[^"]*"', '', y)
        if isaret:
            y = '<img data-ipl="%s"' % html.escape('foto|' + json.dumps([k.group(1)], ensure_ascii=False), quote=True) + y[4:]
        return y
    return s[:a] + re.sub(r'<img\b[^>]*>', r, s[a:b]) + s[b:]


def turkce_sayfalar(dist):
    for p in sorted(glob.glob(os.path.join(dist, '**', 'index.html'), recursive=True)):
        rel = os.path.relpath(p, dist).replace(os.sep, '/')
        sayfa = '/' + rel[:-len('index.html')]
        if sayfa.strip('/').split('/')[0] in YABANCI:
            continue
        yield p, sayfa


def yazilari_uygula(dist, kok='.'):
    """Yabancı dil sayfaları üretilmeden ÖNCE Türkçe sayfalara uygulanır; böylece çeviri sistemi yeni yazıyı görür."""
    D = yazilar(kok)
    n = 0
    if not D:
        return 0
    for p, sayfa in turkce_sayfalar(dist):
        C = {e: y for e, y, sf in D if sf in ('*', sayfa)}
        if not C:
            continue
        with open(p, encoding='utf-8') as f:
            s = f.read()
        y = yazi_degistir(s, C)
        if y != s:
            with open(p, 'w', encoding='utf-8') as f:
                f.write(y)
            n += 1
    return n


def uygula(dist, kok='.'):
    c = lambda *p: os.path.join(kok, *p)
    ortak = []
    for ad, yol in (('menu', 'content/menu.json'), ('iletisim', 'content/iletisim.json'), ('gorunum', 'content/gorunum.json')):
        if os.path.exists(c(yol)):
            ortak += list(adaylar(ad, _js(c(yol))))
    sayfaya = {}
    def ekle(sayfa, al, veri):
        sayfaya.setdefault(sayfa, []).extend(adaylar(al, veri))
    if os.path.exists(c('content/anasayfa.json')):
        ekle('/', 'anasayfa', _js(c('content/anasayfa.json')))
    if os.path.exists(c('content/yorumlar.json')):
        ekle('/', 'yorumlar', _js(c('content/yorumlar.json')))
    if os.path.exists(c('content/projeler.json')):
        ekle('/', 'projeler', _js(c('content/projeler.json')))
    for klasor in ('sayfalar', 'hizmetler'):
        for f in sorted(glob.glob(c('content', klasor, '*.json'))):
            v = _js(f)
            if v.get('yol') and not str(v.get('yol')).startswith('en/'):
                ekle('/' + v['yol'].strip('/') + '/', 'content/%s/%s' % (klasor, os.path.basename(f)), v)
    for klasor, kok2 in (('rehberler', 'rehber'), ('semtler', 'istanbul')):
        for f in sorted(glob.glob(c('content', klasor, '*.json'))):
            v = _js(f)
            sl = v.get('yol') or os.path.splitext(os.path.basename(f))[0]
            al = 'content/%s/%s' % (klasor, os.path.basename(f))
            ekle('/%s/%s/' % (kok2, sl), al, v)
            ekle('/%s/' % kok2, al, {'baslik': v.get('baslik', '')} if klasor == 'rehberler' else {'ilce': v.get('ilce', ''), 'kisa': v.get('kisa', '')})
    for f in sorted(glob.glob(c('content', 'vakalar', '*.json'))):
        v = _js(f)
        if v.get('slug'):
            ekle('/projeler/' + v['slug'] + '/', 'content/vakalar/' + os.path.basename(f), v)
    for f in sorted(glob.glob(c('content', 'galeri', '*.json'))):
        v = _js(f)
        if v.get('slug'):
            ekle('/galeri/' + v['slug'] + '/', 'content/galeri/' + os.path.basename(f), v)

    D = yazilar(kok)
    FD = foto_degisiklikleri(kok)
    kapsam = {}
    yazi_sayfa = {}
    for p in sorted(glob.glob(os.path.join(dist, '**', 'index.html'), recursive=True)):
        rel = os.path.relpath(p, dist).replace(os.sep, '/')
        sayfa = '/' + rel[:-len('index.html')]
        if sayfa.strip('/').split('/')[0] in YABANCI:
            continue
        with open(p, encoding='utf-8') as f:
            s = f.read()
        if '<body' not in s:
            continue
        C = {e: y for e, y, sf in D if sf in ('*', sayfa)}
        if C:
            s = yazi_degistir(s, C)
        geri = {y: e for e, y in C.items()}
        FC = {e: y for e, y, sf in FD if sf == sayfa}
        if FC:
            for h in re.findall(r'<link rel="alternate" hreflang="[a-z]{2}" href="https?://[^/"]+(/[a-z]{2}/[^"]*)"', s):
                q = os.path.join(dist, h.strip('/'), 'index.html')
                if h.strip('/').split('/')[0] in YABANCI and os.path.exists(q):
                    with open(q, encoding='utf-8') as f:
                        sy = f.read()
                    with open(q, 'w', encoding='utf-8') as f:
                        f.write(foto_degistir(sy, FC, isaret=False))
            s = foto_degistir(s, FC)
        if KORUMA not in s and '<head>' in s:
            s = s.replace('<head>', '<head>' + KORUMA, 1)
        yeni, bagli, toplam, eksik = isaretle(s, sayfaya.get(sayfa, []) + ortak, geri)
        if C:
            yeni = yeni  # değişiklikler zaten s'ye uygulandı
        if C or yeni != s:
            pass
        with open(p, encoding='utf-8') as f:
            eski_dosya = f.read()
        if yeni != eski_dosya:
            with open(p, 'w', encoding='utf-8') as f:
                f.write(yeni)
        kapsam[sayfa] = {'bagli': bagli, 'toplam': toplam, 'eksik': eksik[:60]}
        for m in re.finditer(r'data-ipl="yazi\|([^"]*)"', yeni):
            try:
                L = json.loads(html.unescape(m.group(1)))
            except ValueError:
                continue
            for t in L:
                yazi_sayfa.setdefault(t, set()).add(sayfa)
    os.makedirs(os.path.join(dist, 'yonetim'), exist_ok=True)
    with open(os.path.join(dist, 'yonetim', 'kapsam.json'), 'w', encoding='utf-8') as f:
        json.dump(kapsam, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(dist, 'yonetim', 'yazi-sayfa.json'), 'w', encoding='utf-8') as f:
        json.dump({k: len(v) for k, v in yazi_sayfa.items()}, f, ensure_ascii=False, separators=(',', ':'))
    T = sum(v['toplam'] for v in kapsam.values()); B = sum(v['bagli'] for v in kapsam.values())
    print('Panel işaretleri: %d sayfa, %d/%d yazı panele bağlı' % (len(kapsam), B, T))
    return kapsam


if __name__ == '__main__':
    import sys
    uygula(sys.argv[1] if len(sys.argv) > 1 else 'dist')


# ---------- yabancı dil sayfaları: görünen yazı → Türkçe kaynağı (çeviriyi düzeltmek için) ----------
DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')


def _sade_m(v):
    v = re.sub(r'<[^>]+>', '', str(v))
    return sade(html.unescape(v))


def yabanci_uygula(dist, kok='.'):
    """Yabancı dil sayfalarında her yazıya, çevrildiği Türkçe yazıyı gösteren kimlik eklenir: data-ipl="ceviri|[\"<Türkçe>\"]".
    Panel bu kimlikle yazının 9 dildeki çevirisini açar. Kapsam /yonetim/kapsam-yabanci.json'a yazılır."""
    import cok_dil
    eski = os.getcwd()
    os.chdir(kok)
    try:
        EN = cok_dil.sozluk('en')
        S = {d: (EN if d == 'en' else dict(EN, **cok_dil.sozluk(d))) for d in DILLER}
        import yabanci_urun
        for d in DILLER:  # ürün ve rehber sayfalarının çevirileri de (panel düzeltmeleri en son)
            for alt in ('urun', 'rehber'):
                f = os.path.join('ceviri_tr', alt, '%s.json' % d)
                if os.path.exists(f):
                    S[d] = dict(json.load(open(f, encoding='utf-8')), **S[d])
            S[d] = yabanci_urun.panel_ceviri(S[d], d, '.')
    finally:
        os.chdir(eski)
    # İngilizce kaynaklı ürün sayfaları (content/sayfalar/en-*.json): yazılar doğrudan o sayfanın alanlarına bağlanır
    en_aday = {}
    for f in sorted(glob.glob(os.path.join(kok, 'content', 'sayfalar', '*.json'))):
        v = _js(f)
        y = str(v.get('yol') or '')
        if y.startswith('en/'):
            en_aday['/' + y.strip('/') + '/'] = list(adaylar('content/sayfalar/' + os.path.basename(f), v))
    for sayfa, A in en_aday.items():
        p = os.path.join(dist, sayfa.strip('/'), 'index.html')
        if os.path.exists(p):
            s0 = open(p, encoding='utf-8').read()
            s1 = isaretle(s0, A, None, serbest=False)[0]
            if s1 != s0:
                open(p, 'w', encoding='utf-8').write(s1)
    # İngilizce kaynaklı sözlükler (ceviri/<dil>.json): Türkçe karşılığı olmayan yazılar "en:<İngilizce>" kimliğiyle bağlanır
    import ceviriler_en
    ENK = {}
    for d in DILLER:
        if d == 'en':
            continue
        f = os.path.join(kok, 'ceviri', '%s.json' % d)
        if os.path.exists(f):
            ENK[d] = ceviriler_en.sozluge_ekle(json.load(open(f, encoding='utf-8')), d, kok)
    ENK['en'] = {k: k for C in ENK.values() for k in C}
    for k, v in ceviriler_en.oku(kok).items():
        if v.get('en'):
            ENK['en'][k] = v['en']
    # Yabancı sayfaların üstündeki güven satırı (diller.GUVEN): İngilizce yazıyla anahtarlanır
    import diller as _dl
    for d in DILLER:
        if d in _dl.GUVEN:
            for en_, v_ in zip(_dl.GUVEN['en'], _dl.guven_metinleri(d, kok)):
                ENK.setdefault(d, {})[en_] = v_
    # İngilizce sayfalarda geçen bütün yazılar (çevrilmeden kalan İngilizce yazılar da düzeltilebilsin)
    EN_METIN = set()
    for p in glob.glob(os.path.join(dist, 'en', '**', 'index.html'), recursive=True):
        if '/siparis/' in p.replace(os.sep, '/'):
            continue
        T0 = Tarayici(open(p, encoding='utf-8').read())
        T0.feed(T0.kaynak)
        T0.close()
        for o in T0.ogeler:
            if o[6]:
                EN_METIN.add(o[2])
    # İletişim bilgileri: yabancı sayfalarda da iletişim alanına bağlanır (değişince bütün dillerde değişir)
    ILT = _js(os.path.join(kok, 'content', 'iletisim.json')) or {}
    FIYAT = re.compile(r'[\d][\d.,\s]*\s*₺|₺\s*[\d][\d.,]*')
    kapsam = {}
    kullanilan = set()
    kullanilan_en = set()
    YD = yazilar(kok)
    yazi_sayfa = {}
    SAYI = {}  # yazı kimliği -> {dil: geçtiği sayfa sayısı} (panel "N sayfada değişir" diye gösterir)
    for dil in DILLER:
        ters = {}
        for k, v in S[dil].items():
            if not isinstance(v, str) or not isinstance(k, str):
                continue
            t = _sade_m(v)
            if len(t) >= 2 and t not in ters:
                ters[t] = k
        for k, v in (ENK.get(dil) or {}).items():
            if not isinstance(v, str) or not isinstance(k, str):
                continue
            t = _sade_m(v)
            if len(t) >= 2 and t not in ters:
                ters[t] = 'en:' + k
        for p in sorted(glob.glob(os.path.join(dist, dil, '**', 'index.html'), recursive=True)):
            rel = '/' + os.path.relpath(p, dist).replace(os.sep, '/')[:-len('index.html')]
            if '/siparis/' in rel or '/odeme/' in rel:
                continue
            with open(p, encoding='utf-8') as f:
                s = f.read()
            if '<body' not in s:
                continue
            ilk = s
            YC = {e: y for e, y, sf in YD if sf in (rel, '/%s/*' % dil)}  # yalnız bu dilde değiştirilen yazılar
            if YC:
                s = yazi_degistir(s, YC)
            geri = {y: e for e, y in YC.items()}
            T = Tarayici(s)
            T.feed(s)
            T.close()
            ekle = {}
            DIL_ADI = {'English', 'Türkçe', 'Deutsch', 'Français', 'Español', 'Italiano', 'Русский', 'العربية', 'فارسی', 'اردو', 'EN', 'TR', 'DE', 'FR', 'ES', 'IT', 'RU', 'AR', 'FA', 'UR'}
            yaprak = [o for o in T.ogeler if o[6] and o[2] not in DIL_ADI]
            mevcut = {o[1] for o in T.ogeler if 'data-ipl' in o[3]}
            fiyat = set()
            for o in T.ogeler:
                if 'data-ipl' in o[3]:
                    continue
                k = ters.get(o[2]) if not any(x in geri for x in o[5]) else ('yazi', [geri.get(x, x) for x in o[5]])
                if k is None and o[5] and len(o[5]) == 1:
                    k = ters.get(o[5][0])
                if k is None and o[6] and o[2] in EN_METIN and not FIYAT.search(o[2]):
                    k = 'en:' + o[2]  # İngilizce kaynaklı yazı (İngilizcede kendisi, diğer dillerde çevrilmeden kalmış hâli)
                if k is None and o[6] and len(o[2]) < 160:
                    if ILT.get('adres') and ILT['adres'] in o[2]:
                        k = ('iletisim', ['adres'])
                    elif (ILT.get('telefon') and ILT['telefon'] in o[2]) or (ILT.get('eposta') and ILT['eposta'] in o[2]):
                        k = ('iletisim', ['telefon'] if ILT.get('telefon') and ILT['telefon'] in o[2] else ['eposta'])
                if k is None and o[6] and FIYAT.search(o[2]) and len(re.sub(r'[^A-Za-zÀ-ÿА-яЁё\u0600-\u06FF]', '', FIYAT.sub('', o[2]))) <= 12:
                    fiyat.add(o[1])  # yalnız otomatik fiyat: fiyat ekranlarından yönetilir
                    continue
                if k is not None and (o[6] or o[1] not in ekle):
                    ekle[o[1]] = k
            for o in yaprak:  # çeviri kaydı bulunmayan yazı: bu dilde doğrudan değiştirilir (content/yazilar.json, sayfa: /<dil>/…)
                if o[1] in ekle or o[1] in mevcut or o[1] in fiyat or not o[5] or len(o[5]) > 6:
                    continue
                ekle[o[1]] = ('yazi', [geri.get(x, x) for x in o[5]])
            for v in ekle.values():
                if not isinstance(v, str) and v[0] == 'yazi':
                    for x in v[1]:
                        yazi_sayfa.setdefault(dil + '|' + x, set()).add(rel)
            # aynı yazı iç içe öğelerde: yalnız en içteki
            yeni = s
            kullanilan.update(v for v in ekle.values() if isinstance(v, str) and not v.startswith('en:'))
            kullanilan_en.update(v[3:] for v in ekle.values() if isinstance(v, str) and v.startswith('en:'))
            for v in {v for v in ekle.values() if isinstance(v, str)}:
                SAYI.setdefault(v, {}).setdefault(dil, 0)
                SAYI[v][dil] += 1
            for uc in sorted(ekle, reverse=True):
                v = ekle[uc]
                deger = ('ceviri|' + json.dumps([v], ensure_ascii=False)) if isinstance(v, str) else (v[0] + '|' + json.dumps(v[1], ensure_ascii=False))
                yeni = yeni[:uc] + ' data-ipl="%s"' % html.escape(deger, quote=True) + yeni[uc:]
            bagli = sum(1 for o in yaprak if o[1] in ekle or o[1] in mevcut or o[1] in fiyat)
            kapsam[rel] = {'bagli': bagli, 'toplam': len(yaprak), 'fiyat': sum(1 for o in yaprak if o[1] in fiyat),
                           'eksik': [o[2][:80] for o in yaprak if o[1] not in ekle and o[1] not in mevcut and o[1] not in fiyat][:40]}
            if yeni != ilk:
                with open(p, 'w', encoding='utf-8') as f:
                    f.write(yeni)
    ys = os.path.join(dist, 'yonetim', 'yazi-sayfa.json')
    YS = _js(ys) if os.path.exists(ys) else {}
    YS.update({k: len(v) for k, v in yazi_sayfa.items()})
    with open(ys, 'w', encoding='utf-8') as f:
        json.dump(YS, f, ensure_ascii=False, separators=(',', ':'))
    # Panelde çeviri düzenleyicisi her yazının bugünkü çevirilerini gösterebilsin
    sozluk = {k: {d: S[d][k] for d in DILLER if isinstance(S[d].get(k), str)} for k in sorted(kullanilan)}
    for k in sorted(kullanilan_en):
        sozluk['en:' + k] = {d: (ENK.get(d) or {}).get(k) or (k if d == 'en' else None) for d in DILLER}
        sozluk['en:' + k] = {d: v for d, v in sozluk['en:' + k].items() if isinstance(v, str)}
    for k in sozluk:
        if k in SAYI:
            sozluk[k]['_n'] = SAYI[k]
    with open(os.path.join(dist, 'yonetim', 'sozluk.json'), 'w', encoding='utf-8') as f:
        json.dump(sozluk, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(dist, 'yonetim', 'kapsam-yabanci.json'), 'w', encoding='utf-8') as f:
        json.dump(kapsam, f, ensure_ascii=False, separators=(',', ':'))
    B = sum(v['bagli'] for v in kapsam.values()); T2 = sum(v['toplam'] for v in kapsam.values())
    print('Yabancı dil sayfaları: %d sayfa, %d/%d yazının Türkçe kaynağı bulundu' % (len(kapsam), B, T2))
    return kapsam
