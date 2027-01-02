"""Yabancı dil ürün sayfalarına Türkçe ürün sayfasındaki yeni bölümleri taşır:
fiyat şeridi (fiyat + asgari tutar + kalite satırı + düğmeler), "Kısaca" ve ayrıntı tabloları, sayfa altındaki bilgi ve soru-cevap bölümleri.
Kabuk (üst menü, başlık etiketleri, dil bağlantıları, sipariş paneli, alt bilgi) eski yabancı sayfadan kalır.
Fiyat kuralı ana sayfa kartlarıyla aynı: KDV hariç Türkiye fiyatı x1,2, KDV yok, yanında günlük kurla ≈ € / $.
Türk lirası tutarı ve KDV geçen satır/soru/bölüm yabancı dilde gösterilmez (yurt dışı fiyatıyla çelişmesin).
Çeviri: ceviri_tr/urun/<dil>.json (Türkçe metin -> hedef dil). Bir dilde tek metin eksikse o dilde sayfa değişmez."""
import html, json, os, re, urllib.parse
import cok_dil, kalite_yabanci, diller, yabanci_rehber
HARITA = {}

SAYFA = {k: v for k, v in kalite_yabanci.SAYFA.items() if k != 'kids-room-wallpaper'}
SAYFA.update({'business-cards': 'kartvizit-baski', 'roll-up-banners': 'roll-up-baski', 'invitations': 'davetiye-baski',
              'dtf-heat-transfers': 'sicak-dtf-baski', 'standing-cutouts': 'dekupe-figur'})
# ürün anahtarı ile Türkçe sayfanın adresi aynı olmayan ürünler (2 Ocak 2027: bu üç sayfa adres farkı yüzünden hiç eşleşmiyordu)
TR_ADRES = {'sticker-etiket-baski': 'sticker-baski', 'mesh-baski': 'mesh-branda', 'one-way-vision-baski': 'one-way-vision'}
TERS = {}
for _y, _t in SAYFA.items():
    TERS.setdefault(_t, _y)
    TERS.setdefault(TR_ADRES.get(_t, _t), _y)
ESLE = {'/rehber/baski-dosyasi-hazirlama/': '/%s/guides/print-file-preparation/'}
KUR = {'en': 'You can pay by card in Turkish lira (TRY), US dollars or euros; € and $ amounts shown here are approximate, and the exact amount is shown on the payment page. Import duties or taxes in your country may apply.',
       'de': 'Sie können per Karte in türkischen Lira (TRY), US-Dollar oder Euro bezahlen; die hier gezeigten €- und $-Beträge sind Richtwerte, der genaue Betrag steht auf der Zahlungsseite. Einfuhrabgaben oder Steuern in Ihrem Land können anfallen.',
       'fr': 'Vous pouvez payer par carte en livres turques (TRY), en dollars américains ou en euros ; les montants en € et en $ affichés ici sont indicatifs, le montant exact figure sur la page de paiement. Des droits ou taxes d’importation peuvent s’appliquer dans votre pays.',
       'es': 'Puede pagar con tarjeta en liras turcas (TRY), dólares estadounidenses o euros; los importes en € y $ que se muestran aquí son orientativos y el importe exacto aparece en la página de pago. Pueden aplicarse aranceles o impuestos de importación en su país.',
       'it': 'Può pagare con carta in lire turche (TRY), dollari USA o euro; gli importi in € e $ indicati qui sono orientativi e l’importo esatto è indicato nella pagina di pagamento. Nel Suo paese possono essere applicati dazi o tasse di importazione.',
       'ru': 'Оплатить картой можно в турецких лирах (TRY), долларах США или евро; суммы в € и $ здесь ориентировочные, точная сумма указана на странице оплаты. В вашей стране могут взиматься импортные пошлины или налоги.',
       'ar': 'يمكنك الدفع بالبطاقة بالليرة التركية (TRY) أو بالدولار الأمريكي أو باليورو؛ المبالغ باليورو والدولار المعروضة هنا تقديرية، ويظهر المبلغ الدقيق في صفحة الدفع. قد تُفرض رسوم جمركية أو ضرائب استيراد في بلدك.',
       'fa': 'می‌توانید با کارت به لیر ترکیه (TRY)، دلار آمریکا یا یورو پرداخت کنید؛ مبالغ یورو و دلار در اینجا تقریبی است و مبلغ دقیق در صفحه پرداخت نمایش داده می‌شود. ممکن است در کشور شما عوارض یا مالیات واردات اعمال شود.',
       'ur': 'آپ کارڈ سے ترکی لیرا (TRY)، امریکی ڈالر یا یورو میں ادائیگی کر سکتے ہیں؛ یہاں دکھائی گئی یورو اور ڈالر کی رقوم تخمینی ہیں، درست رقم ادائیگی کے صفحے پر دکھائی جاتی ہے۔ آپ کے ملک میں درآمدی ڈیوٹی یا ٹیکس لاگو ہو سکتے ہیں۔'}
REHBER = {'folyo-baski': '3m-or-oracal-vinyl-lifespan', 'folyo-yazi-kesim': '3m-or-oracal-vinyl-lifespan',
          'branda-baski': 'how-to-spot-a-good-banner-print', 'afis-baski': 'how-to-spot-a-good-banner-print',
          'one-way-vision-baski': 'what-is-one-way-vision', 'duvar-kagidi-baski': 'greenguard-gold-childrens-room-wallpaper'}
NEDEN = {'en': 'Why it matters', 'de': 'Warum das wichtig ist', 'fr': 'Pourquoi c’est important', 'es': 'Por qué importa',
         'it': 'Perché è importante', 'ru': 'Почему это важно', 'ar': 'لماذا يهم ذلك', 'fa': 'چرا مهم است', 'ur': 'یہ کیوں اہم ہے'}
WA = {'en': 'Hello, I would like a price for %s.', 'de': 'Guten Tag, ich hätte gern einen Preis für %s.',
      'fr': 'Bonjour, je souhaiterais un prix pour %s.', 'es': 'Hola, quisiera un precio para %s.',
      'it': 'Buongiorno, vorrei un prezzo per %s.', 'ru': 'Здравствуйте, хотел(а) бы узнать цену на %s.',
      'ar': 'مرحبًا، أود معرفة سعر %s.', 'fa': 'سلام، می‌خواهم قیمت %s را بدانم.', 'ur': 'السلام علیکم، مجھے %s کی قیمت معلوم کرنی ہے۔'}


def _tr_bloklar(s):
    """Türkçe sayfadan taşınacak parçalar"""
    hs = re.search(r'<div class="hs">.*?</div></div>', s, re.S)
    tab = re.search(r'<table class="spec kisaca".*?</table>(?:\s*<table class="spec">.*?</table>)?', s, re.S)
    p = s.find('<iframe data-sp')
    if p < 0:  # sipariş paneli olmayan (teklifle yapılan) ürün: ürün bölümünün sonundan başla
        p = s.find('<section class="wrap pdp')
    i = s.find('</section>', p) + len('</section>')
    m = re.compile(r'<section[^>]*id="teklif"|</main>').search(s, i)
    e = m.start() if m else s.find('<footer', i)
    alt = ''.join(x + '\n' for x in re.findall(r'<section\b.*?</section>', _sekmesiz(s[i:e]), re.S))
    return (hs.group(0) if hs else ''), (tab.group(0) if tab else ''), alt


def _sekmesiz(x):
    """Sekmeli bilgi bölümü (sticker) yabancı sayfada düz başlıklarla yazılır; son sekme soru-cevap bölümüne gider."""
    a = x.find('<div class="tabs" role="tablist"')
    if a < 0:
        return x
    a = x.rfind('<section', 0, a)
    b = x.find('</section>', a) + len('</section>')
    bol = x[a:b]
    adlar = re.findall(r'<button role="tab"[^>]*>(.*?)</button>', bol, re.S)
    ic = [y[:y.rfind('</div>')] for y in re.split(r'<div class="tabpanel"[^>]*>', bol)[1:]]
    out = ''
    for ad, y in zip(adlar, ic):
        st = 'padding-bottom:96px;max-width:900px' if '<details' in y else 'padding-bottom:40px;max-width:900px'
        out += '<section class="wrap" style="%s"><h2 class="h2" style="margin-bottom:18px">%s</h2>%s</section>\n' % (st, ad, y)
    return x[:a] + out + x[b:]


def _eksiksiz(x, C, eksik):
    """Çevirisi olmayan tablo satırı, soru-cevap ya da bölüm o dilde yazılmaz; sayfanın geri kalanı yazılır (eksikler derleme çıktısında)."""
    def al(m):
        ek = [t for t in cok_dil.metinler(m.group(0)) if not C.get(t)]
        eksik.update(ek)
        return '' if ek else m.group(0)
    x = re.sub(r'<tr>.*?</tr>\n?', al, x, flags=re.S)
    x = re.sub(r'<details\b.*?</details>\n?', al, x, flags=re.S)
    x = re.sub(r'<section\b.*?</section>\n?', al, x, flags=re.S)
    return '' if [t for t in cok_dil.metinler(x) if not C.get(t)] else x


def _tekrarsiz(tab, sy):
    """Yabancı sayfanın kendi tablosunda aynı adla bulunan satır yeniden yazılmaz."""
    var = {re.sub('<[^>]+>', '', h).strip() for h in re.findall(r'<th scope="row"[^>]*>(.*?)</th>', sy, re.S)}
    tab = re.sub(r'<tr><th scope="row">(.*?)</th>.*?</tr>\n?', lambda m: '' if re.sub('<[^>]+>', '', m.group(1)).strip() in var else m.group(0), tab, flags=re.S)
    return re.sub(r'<table\b(?:(?!<tr>|</table>).)*</table>', '', tab, flags=re.S)


def _sss(dil, yab, alt, C):
    """Ürünün soru-cevapları + yurt dışı müşterisinin soruları (kargo, teslim, gümrük, para birimi, dosya) tek bölümde; şeması da yazılır."""
    import yabanci_sss
    ic = ''.join(re.findall(r'<details\b.*?</details>', alt, re.S))
    bas = ''
    def cikar(m):
        nonlocal bas
        if '<details' not in m.group(0):
            return m.group(0)
        h = re.search(r'<h2[^>]*>(.*?)</h2>', m.group(0), re.S)
        bas = bas or (re.sub('<[^>]+>', '', h.group(1)).strip() if h else '')
        return ''
    alt = re.sub(r'<section\b.*?</section>\n?', cikar, alt, flags=re.S)
    ic += ''.join('<details><summary>%s<span class="plus" aria-hidden="true">+</span></summary><p>%s</p></details>' % (q, a)
                  for q, a in yabanci_sss.sorular(dil, yab))
    if not ic:
        return alt
    return alt + ('<section class="wrap" data-sss style="padding-bottom:96px;max-width:900px"><h2 class="h2" style="margin-bottom:24px">%s</h2>%s</section>'
                  % (bas or html.escape(yabanci_sss.BASLIK[dil]), ic))


SEMA = '<script type="application/ld+json">{"@context": "https://schema.org", "@type": "FAQPage"}</script>\n'  # içi sayfanın görünen metninden build.py yabanci_sss_semasi() ile dolar


def _fiyatsiz(x):
    """₺/KDV geçen tablo satırını, soru-cevabı, düz bölümü çıkarır"""
    F = lambda t: '₺' in t or 'KDV' in t
    x = re.sub(r'<tr>.*?</tr>\n?', lambda m: '' if F(m.group(0)) else m.group(0), x, flags=re.S)
    x = re.sub(r'<details\b.*?</details>\n?', lambda m: '' if F(m.group(0)) else m.group(0), x, flags=re.S)
    x = re.sub(r'<section\b.*?</section>\n?', lambda m: '' if F(m.group(0)) else m.group(0), x, flags=re.S)
    return x


def _ayrinti(tab):
    """ayrıntı tablosundaki 'Malzeme' satırı 'Kısaca' tablosundakiyle aynı adı taşımasın"""
    i = tab.find('<table class="spec">')
    return tab if i < 0 else tab[:i] + tab[i:].replace('<th scope="row">Malzeme</th>', '<th scope="row">Malzeme ayrıntısı</th>')


def _baglar(x, dil):
    def bag(m):
        href, ic = m.group(1), m.group(2)
        yalin = href.split('#')[0]
        if href in cok_dil.YALNIZ_TR and not href.startswith('/rehber/'):
            return m.group(4) if m.lastindex >= 4 else m.group(2)
        if yalin in ESLE:
            return '<a href="%s">%s</a>' % (ESLE[yalin] % dil, ic)
        if yalin in HARITA:
            h = HARITA[yalin]
            return '<a href="%s%s">%s</a>' % (h if diller.yalniz_en(h, dil) else h.replace('/en/', '/%s/' % dil, 1), ('#' + href.split('#', 1)[1]) if '#' in href else '', ic)
        k = yalin.strip('/')
        if k in TERS:
            return '<a href="/%s/%s/">%s</a>' % (dil, TERS[k], ic)
        if href.startswith(('http', '#', 'mailto:', 'tel:')):
            return m.group(0)
        return ic  # karşılığı olmayan Türkçe sayfa: bağlantı kalkar, yazı kalır
    return re.sub(r'<a\b[^>]*href="([^"]*)"[^>]*>(.*?)</a>', bag, x, flags=re.S)


def _tl(x):
    return float(x.replace('.', '').replace(',', '.'))


def _serit(hs, dil, C, ad):
    """fiyat şeridi: yurt dışı fiyatı"""
    m = re.search(r'<b>([\d.,]+) ₺</b> \+ KDV([^<]*)<small>(.*?)</small>', hs)
    if not m:
        return None
    tl = _tl(m.group(1)) * cok_dil.YD_CARPAN
    birim = html.unescape(m.group(2))
    den = "'den" in birim
    birim = birim.replace("'den", '').strip()
    bc = C.get(birim) if birim else ''
    if birim and not bc:
        return None
    on = cok_dil.ONEK.get(dil, '') if den else ''
    span = lambda v: '<span class="tlp" dir="ltr" data-tl="%.2f" style="white-space:nowrap">%s\u00a0₺</span>' % (v, cok_dil._sayi(v, dil))
    fiyat = '%s<b>%s</b>%s' % (html.escape(on), span(tl), (' ' + html.escape(bc)) if bc else '')
    ka = re.search(r'Asgari sipariş tutarı ([\d.,]+) ₺ \+ KDV', m.group(3))  # yurt dışı fiyatı = KDV hariç Türkiye tutarı × YD_CARPAN
    parca = []
    if ka:
        if not C.get('Asgari sipariş tutarı'):
            return None
        parca.append('%s %s' % (html.escape(C['Asgari sipariş tutarı']), span(round(_tl(ka.group(1)) * cok_dil.YD_CARPAN, 2))))
    for t in html.unescape(m.group(3)).split(' · ')[1 if ka else 0:]:
        if 'Türkiye içi kargo' in t:
            continue
        if not C.get(t.strip()):
            return None
        parca.append(html.escape(C[t.strip()]))
    kal = re.search(r'<p class="hs-kalite">(.*?)</p>', hs, re.S)
    ks = ''
    if kal:
        ks = '<p class="hs-kalite">%s%s</p>' % (html.escape(C['__kalite__']), C.get('__neden__', '')) if C.get('__kalite__') else ''
    for t in ('Fiyatı hesapla', "WhatsApp'tan sor"):
        if not C.get(t):
            return None
    wa = 'https://wa.me/905325237364?text=' + urllib.parse.quote(WA[dil] % ad)
    return ('<div class="hs"><p class="hs-fiyat">%s<small>%s</small></p>%s<div class="hs-btn"><a class="ana" href="#hesapla">%s</a>'
            '<a class="ikinci" href="%s" target="_blank" rel="noopener">%s</a></div></div>') % (
        fiyat, ' · '.join(parca) + ('۔ ' if dil == 'ur' else '. ') + html.escape(KUR[dil]), ks, html.escape(C['Fiyatı hesapla']), html.escape(wa), html.escape(C["WhatsApp'tan sor"]))


def sozluk(dil, kok):
    f = os.path.join(kok, 'ceviri_tr', 'urun', '%s.json' % dil)
    C = json.load(open(f, encoding='utf-8')) if os.path.exists(f) else {}
    return panel_ceviri(C, dil, kok)


def panel_ceviri(C, dil, kok):
    """Panelden yapılan (otomatik ya da elle düzeltilmiş) çeviriler en son uygulanır."""
    try:
        import ceviriler, cok_dil
        for a, b in ceviriler.ciftler(dil, cok_dil.metinler, os.path.join(kok, 'content', 'ceviriler.json')):
            C[a] = b
    except Exception:
        pass
    return C


def gereken(dist):
    """çevirisi gereken Türkçe metinler (sıralı, benzersiz)"""
    HARITA.update(cok_dil._tr_en_haritasi(dist))
    out = []
    for t in sorted(set(SAYFA.values())):
        f = os.path.join(dist, TR_ADRES.get(t, t), 'index.html')
        if not os.path.exists(f):
            continue
        hs, tab, alt = _tr_bloklar(open(f, encoding='utf-8').read())
        for x in (_fiyatsiz(tab), _baglar(_fiyatsiz(alt), 'en')):
            out += cok_dil.metinler(x)
        m = re.search(r'<small>(.*?)</small>', hs)
        if m:
            out += [p.strip() for p in html.unescape(m.group(1)).split(' · ')[1:]]
        b = re.search(r'\+ KDV([^<]*)<small>', hs)
        if b and html.unescape(b.group(1)).replace("'den", '').strip():
            out.append(html.unescape(b.group(1)).replace("'den", '').strip())
    out += ['Asgari sipariş tutarı', 'Fiyatı hesapla', "WhatsApp'tan sor", 'Malzeme ayrıntısı']
    seen = set()
    return [t for t in out if not (t in seen or seen.add(t))]


def uygula(dist, kok):
    HARITA.update(cok_dil._tr_en_haritasi(dist))
    rapor = {}
    tr_css = None
    for dil in kalite_yabanci.P:
        C = sozluk(dil, kok)
        n, eksik = 0, set()
        for yab, tr in SAYFA.items():
            fy = os.path.join(dist, dil, yab, 'index.html')
            ft = os.path.join(dist, TR_ADRES.get(tr, tr), 'index.html')
            if not (os.path.exists(fy) and os.path.exists(ft)):
                continue
            st = open(ft, encoding='utf-8').read()
            if tr_css is None:
                m = re.search(r'<style>[^<]*\.hs\{.*?</style>', st, re.S)
                tr_css = m.group(0) if m else ''
                m = re.search(r'<style>\.kisaca\{.*?</style>', st, re.S)
                tr_css += (m.group(0).replace('text-align:left', 'text-align:start').replace('padding-left:14px;padding-right:12px', 'padding-inline-start:14px;padding-inline-end:12px')
                           .replace('.kisaca td{padding-right:14px}', '.kisaca td{padding-inline-end:14px}')) if m else ''
                tr_css += '<style>summary .plus{flex-shrink:0}</style>'
            hs, tab, alt = _tr_bloklar(st)
            tab, alt = _fiyatsiz(tab), _baglar(_fiyatsiz(alt), dil)
            tab = _eksiksiz(_ayrinti(tab), C, eksik)
            alt = _eksiksiz(alt, C, eksik)
            sy = open(fy, encoding='utf-8').read()
            ad = re.search(r'<h1[^>]*>(.*?)</h1>', sy, re.S)
            ad = html.unescape(re.sub('<[^>]+>', '', ad.group(1))).strip() if ad else yab
            Ck = dict(C, __kalite__=kalite_yabanci.satir(dil, tr) if tr in kalite_yabanci.SIRA else '')
            if tr in REHBER and os.path.exists(os.path.join(dist, dil, 'guides', REHBER[tr], 'index.html')):
                Ck['__neden__'] = ' · <a href="/%s/guides/%s/">%s</a>' % (dil, REHBER[tr], html.escape(NEDEN[dil]))
            serit = _serit(hs, dil, Ck, ad) if hs and 'sp-cerceve' in sy else ''
            if serit is None:
                eksik.add('(fiyat şeridi: %s)' % yab)
                serit = ''
            tab = _tekrarsiz(cok_dil.cevir(tab, C), sy) if tab else ''
            alt = yabanci_rehber.noktalama(_sss(dil, yab, cok_dil.cevir(alt, C) if alt else '', C), dil)
            # şerit: başlık açıklamasının altına (eski tek kalite satırının yerine)
            if serit:
                sy = re.sub(r'<p class="hs-kalite"[^>]*>.*?</p>', '', sy, count=1, flags=re.S)
                sy = re.sub(r'(<p class="lead"[^>]*>.*?</p>)', lambda m: m.group(1) + serit, sy, count=1, flags=re.S)
            # tablolar: sipariş panelinin altına; panel yoksa sayfanın kendi tablosunun ya da düğmelerinin önüne
            sy, k2 = re.subn(r'(<div class="sp-cerceve"[^>]*>.*?</noscript></div>)', lambda m: m.group(1) + tab, sy, count=1, flags=re.S)
            if not k2 and tab:  # bu sayfaların kendi düz tablosu var: çerçeveli 'Kısaca' görünümü yerine aynı düz tablo
                tab = re.sub(r'<caption>.*?</caption>', '', tab.replace('class="spec kisaca"', 'class="spec"'), flags=re.S)
                sy = re.sub(r'(<div class="row"><a class="btn")', lambda m: tab + m.group(1), sy, count=1)
            # bilgi ve soru-cevap: ürün bölümünün altına
            i = sy.find('<iframe data-sp')
            i = i if i > 0 else sy.find('<h1')
            j = sy.find('</section>', i) + len('</section>') if i > 0 else -1
            if j <= len('</section>'):
                eksik.add('(yerleşim: %s)' % yab)
                continue
            sy = sy[:j] + '\n' + alt + '\n' + sy[j:]
            if 'data-sss' in alt and '"FAQPage"' not in sy:
                sy = sy.replace('</head>', SEMA + '</head>', 1)
            if '.kisaca{' not in sy and '.hs{' not in sy:
                sy = sy.replace('</head>', tr_css + '</head>', 1)
            if 'data-tl=' in sy and 'fxp' not in sy.split('</head>')[0] and '"fxp"' not in sy:
                sy = sy.replace('</body>', cok_dil.FX_JS + '</body>', 1)
            open(fy, 'w', encoding='utf-8').write(sy)
            n += 1
        rapor[dil] = (n, len(eksik))
        if os.environ.get('IPL_EKSIK'):
            json.dump(sorted(eksik), open('%s-%s.json' % (os.environ['IPL_EKSIK'], dil), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    return rapor
