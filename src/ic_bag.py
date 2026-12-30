# -*- coding: utf-8 -*-
"""Sayfalar arası bağlantılar (yalnız Türkçe): ürün ↔ rehber, ürün ↔ yapılan işler; tek başına açılan sipariş formu ürün sayfasına gider."""
import glob, html, json, os, re

G = '/galeri/%s/'
R = '/rehber/%s/'
SOZLUK = ('baski-terimleri-sozlugu', 'Baskı terimleri')
DOSYA = ('baski-dosyasi-hazirlama', 'Dosya nasıl hazırlanır?')
SABLON = ('ucretsiz-baski-sablonlari', 'Ücretsiz şablonlar')
STICKER = ('sticker-olcu-ve-kesim-payi', 'Sticker ölçüsü ve kesim payı')
PANO = ('fotoblok-foreks-kac-mm-olmali', 'Kaç mm levha seçmeliyim?')
CAM = ('cam-filmi-secimi', 'Cam filmi seçim rehberi')
MESH = ('branda-mi-mesh-mi', 'Branda mı, mesh mi?')
OMUR = ('3m-mi-oracal-mi-folyo-omru', 'Hangi folyo kaç yıl dayanır?')
# ürün: (rehberler, galeri bölümü)
BAG = {
    'folyo-baski': ([OMUR], 'cam-vitrin-ve-folyo'), 'folyo-yazi-kesim': ([OMUR], 'cam-vitrin-ve-folyo'),
    'one-way-vision': ([('one-way-vision-nedir', 'One way vision nedir?')], 'bina-ve-cephe-giydirme'),
    'ofis-cam-filmi': ([CAM, ('ofis-cam-filmi-fiyati', 'Fiyatı neler değiştirir?')], 'cam-vitrin-ve-folyo'),
    'branda-baski': ([MESH], 'branda-ve-santiye'), 'mesh-branda': ([MESH], 'branda-ve-santiye'),
    'fotoblok-baski': ([PANO], 'fotoblok-ve-dekupe'), 'foreks-baski': ([PANO], 'fotoblok-ve-dekupe'),
    'dekupe-figur': ([PANO], 'fotoblok-ve-dekupe'), 'afis-baski': ([DOSYA], 'afis-ve-poster'),
    'poster-baski': ([DOSYA, SABLON], 'afis-ve-poster'), 'pirinc-tabela': ([SOZLUK], 'yonlendirme-ve-pirinc-tabela'),
    'sticker-baski': ([STICKER], None), 'seffaf-sticker-baski': ([STICKER], None), 'logo-sticker-baski': ([STICKER], None),
    'cocuk-odasi-duvar-kagidi': ([('greenguard-gold-cocuk-odasi-duvar-kagidi', 'Çocuk odasında mürekkep güvenli mi?')], None),
    'folyo-kaplama': ([OMUR], 'cam-vitrin-ve-folyo'), 'yonlendirme-tabelalari': ([SOZLUK], 'yonlendirme-ve-pirinc-tabela'), 'ayakli-panolar': ([PANO], 'fotoblok-ve-dekupe'),
    'kartvizit-baski': ([SABLON, SOZLUK], None), 'davetiye-baski': ([SABLON, SOZLUK], None),
    'soguk-dtf-baski': ([DOSYA, SOZLUK], None), 'sicak-dtf-baski': ([DOSYA, SOZLUK], None),
}
ADLAR = {'folyo-baski': 'Folyo baskı', 'folyo-yazi-kesim': 'Folyo yazı kesim', 'one-way-vision': 'One way vision', 'ofis-cam-filmi': 'Ofis cam filmi',
         'branda-baski': 'Branda baskı', 'mesh-branda': 'Mesh branda', 'fotoblok-baski': 'Fotoblok baskı', 'foreks-baski': 'Foreks baskı',
         'dekupe-figur': 'Dekupe figür', 'afis-baski': 'Afiş baskı', 'poster-baski': 'Poster baskı', 'pirinc-tabela': 'Pirinç tabela',
         'folyo-kaplama': 'Folyo kaplama', 'yonlendirme-tabelalari': 'Yönlendirme tabelaları', 'ayakli-panolar': 'Ayaklı panolar'}
GALERI_EK = {'tabela-ve-kabartma-harf': [('/hazir-urunler/', 'Hazır tabelalar'), ('/pirinc-tabela/', 'Pirinç tabela')],
             'yonlendirme-ve-pirinc-tabela': [('/hazir-urunler/', 'Hazır yönlendirme levhaları')],
             'bina-ve-cephe-giydirme': [('/branda-baski/', 'Branda baskı'), ('/mesh-branda/', 'Mesh branda')]}


def _oku(f):
    return open(f, encoding='utf-8').read()


def _yaz(f, s):
    open(f, 'w', encoding='utf-8').write(s)


def _a(liste):
    return ' · '.join('<a class="link" href="%s">%s</a>' % x for x in liste)


def uygula(dist, hazir_kodlar=()):
    var = lambda adres: os.path.exists(dist + adres + 'index.html')
    n = g = f_n = h = 0
    ters = {}
    for slug, (rehber, galeri) in BAG.items():
        f = '%s/%s/index.html' % (dist, slug)
        if not os.path.exists(f):
            continue
        s = _oku(f)
        L = [(R % r, ad) for r, ad in rehber if var(R % r)]
        if galeri and var(G % galeri):
            L.append((G % galeri, 'Yaptığımız işler'))
            ters.setdefault(galeri, []).append(('/%s/' % slug, ADLAR[slug]))
        if not L:
            continue
        p = '<p class="ic-bag" style="font-size:15px;line-height:2;margin:18px 0 0">%s</p>' % _a(L)
        m = re.search(r'<p class="gwu-wa">.*?</p>', s, re.S)
        if m:
            s = s[:m.end()] + p + s[m.end():]
        else:
            i = s.rfind('</section>', 0, s.rfind('</main>'))
            if i < 0:
                continue
            s = s[:i] + p + s[i:]
        _yaz(f, s); n += 1
    for k in set(ters) | set(GALERI_EK):
        f = dist + G % k + 'index.html'
        if not os.path.exists(f):
            continue
        L = list(dict.fromkeys(ters.get(k, []) + [x for x in GALERI_EK.get(k, []) if var(x[0])]))
        s = _oku(f)
        i = s.find('<div class="galeri">')
        if L and i > 0:
            _yaz(f, s[:i] + '<p class="ic-bag" style="font-size:15px;line-height:2;margin:14px 0 18px">Bu bölümün ürünleri: %s</p>' % _a(L) + s[i:]); g += 1
    # Tek başına açılan sipariş formu ürün sayfasına gider (panel ve ürün sayfasındaki çerçeve hariç)
    sayfa = {}
    for f in glob.glob(dist + '/*/index.html'):
        s = _oku(f)
        slug = os.path.basename(os.path.dirname(f))
        kod = re.search(r'<iframe data-sp src="/siparis/([a-z0-9-]+)/\?', s)
        if kod and (kod.group(1) not in sayfa or slug == kod.group(1)):
            sayfa[kod.group(1)] = '/%s/' % slug
        if slug in hazir_kodlar and 'aria-label="Gerçek işlerimizden"' in s:  # ürün fotoğrafları iş referansı değildir
            _yaz(f, s.replace('aria-label="Gerçek işlerimizden"', 'aria-label="Ürün fotoğrafları"')); h += 1
    # Aynı ürünün farklı fotoğraflarında aynı açıklama yinelenmesin: fotoğraftaki renk de yazılır
    for kod in hazir_kodlar:
        f, k = '%s/%s/index.html' % (dist, kod), 'content/sayfalar/%s.json' % kod
        if not (os.path.exists(f) and os.path.exists(k)):
            continue
        s = _oku(f)
        i, j = s.find('<main'), s.find('</main>')
        ana = s[i:j]
        for x in json.load(open(k, encoding='utf-8')).get('fotolar') or []:
            if not (x.get('renk') and x.get('gorsel') and x.get('aciklama')):
                continue
            ad = re.escape(re.sub(r'-(?:360|540|720|1200)?\.\w+$', '', os.path.basename(x['gorsel'].split('?')[0])))
            e, y = html.escape(x['aciklama'], quote=True), html.escape('%s, %s' % (x['aciklama'], x['renk'][0].replace('I', 'ı').replace('İ', 'i').lower() + x['renk'][1:]), quote=True)

            def renk_yaz(m):
                return re.sub(r'\b(alt|data-alt|aria-label)="%s"' % re.escape(e), lambda q: '%s="%s"' % (q.group(1), y), m.group(0))
            ana = re.sub(r'<(?:img|button)\b[^>]*?/(?:istanbulprintlab-)?%s-(?:360|540|720|1200)\.\w+[^>]*>' % ad, renk_yaz, ana)
        _yaz(f, s[:i] + ana + s[j:])
    for kod, adres in sayfa.items():
        f = '%s/siparis/%s/index.html' % (dist, kod)
        if os.path.exists(f):
            s = _oku(f)
            _yaz(f, s.replace('<head>', '<head>\n<script>if(window.top===window&&!/[?&](gomulu|panel)\\b/.test(location.search))location.replace("%s"+location.hash)</script>' % adres, 1)); f_n += 1
    # Yabancı dilde "Neden IstanbulPrintLab" kutusu telefonda ürün adını ve fiyatı aşağı itiyordu: açılır bilgilerin üstüne taşınır
    k_n = 0
    for f in glob.glob(dist + '/??/*/index.html'):
        s = _oku(f)
        m = re.search(r'<div class="sum" style="margin-top:20px;background:#fff">(?:(?!<div).)*?</ul>\s*</div>', s, re.S)
        j, o = s.find('<div class="gwu-acik">'), s.find('<div class="gwu-sonra">')
        if j < 0 < o:  # açılır satırı olmayan sayfada açıklamanın altına
            j = s.find('</p>', o) + 4 if '</p>' in s[o:o + 1500] else o + 23
        if m and 0 < m.end() < j and s.rfind('gwu-sol', 0, m.start()) > 0:
            _yaz(f, s[:m.start()] + s[m.end():j] + m.group(0) + s[j:]); k_n += 1
    return n, g, f_n, h, k_n
