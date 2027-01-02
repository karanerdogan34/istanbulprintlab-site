# -*- coding: utf-8 -*-
"""Yeni tasarım sayfalarının (ana sayfa, sipariş panelleri, ödeme) yabancı dil sürümleri.
Kaynak: derlenmiş Türkçe sayfa. Çeviri: ceviri_tr/<dil>.json (Türkçe metin -> hedef dil).
Yalnızca sözlükte birebir karşılığı olan metin değişir; kod, fiyat mantığı ve formlar aynı kalır.
"""
import diller
import html, json, os, re

TR_HARF = re.compile(r'[A-Za-zÇĞİÖŞÜçğıöşü]{2}')
METIN_RE = re.compile(r'>([^<>]*[A-Za-zÇĞİÖŞÜçğıöşü][^<>]*)<')
OZ_RE = re.compile(r'\b(content|alt|title|placeholder|aria-label|data-ad|data-etiket)="([^"]*[A-Za-zÇĞİÖŞÜçğıöşü][^"]*)"')
JS_STR = re.compile(r"'((?:[^'\\\n]|\\.)*)'")
LD_RE = re.compile(r'"(name|text|description|headline|alternateName|caption)":\s*"((?:[^"\\]|\\.)*)"')
KOD_GIBI = re.compile(r'[{}=<>]|^[\w.#\-\[\]:()]+$|^\s*$|https?:|^/(?! )')
KENAR = re.compile(r'^(\s*)(.*?)(\s*)$', re.S)
# yapılandırma (fiyat dosyası) içindeki görünen metinler
CFG_RE = re.compile(r'"(ad|boy_ad|not|uyari|b|m|aciklama|olcu|ozel_mesaj|lamNot|malzeme_baslik|kargo_metni|mesaj)":\s*"((?:[^"\\]|\\.)*)"')
# "chips" ve duvar kağıdı uygulama adımları (tutkalli / tutkalli_agir / yapiskanli) metin dizileridir
CHIPS_RE = re.compile(r'"(chips|renkler|tutkalli|tutkalli_agir|yapiskanli)":\s*\[((?:\s*"(?:[^"\\]|\\.)*",?)*)\]')
KELIME_IZIN = {'adet', 'laminasyon', 'kuşgözü', 'kesim'}  # HTML parçası içindeki küçük harfli kelimeler
JS_KELIME_IZIN = {'kuşgözü', 'Gönderiliyor…'}  # tek başına JS metni olarak çevrilebilecekler ('adet', 'laminasyon' kod anahtarıdır, çevrilmez)
TEK_KELIME = re.compile(r'^[A-ZÇĞİÖŞÜ][a-zçğıöşü]+$')
KORU = {'Tarih', 'Currency', 'Date', 'Error', 'Image', 'Object', 'Math', 'Number', 'String', 'Array', 'Promise', 'Event', 'Blob', 'File', 'Enter', 'Escape'}
JS_OZ = re.compile(r'\b(placeholder|aria-label|title|alt)="([^"]+)"')
HTML_IC = re.compile(r'(^|>)([^<>]*[A-Za-zÇĞİÖŞÜçğıöşü][^<>]*)(<|$)')


def _parca(s):
    return re.split(r'(<script\b.*?</script>|<style\b.*?</style>|<!--.*?-->)', s, flags=re.S)


def _dogal(t):
    """insan için yazılmış metin mi (kod parçası değil)"""
    t = t.strip()
    return len(t) > 1 and TR_HARF.search(t) and not KOD_GIBI.search(t)


def _html_ok(t):
    """HTML metni ve öznitelikleri: tek kelime de olabilir"""
    t = t.strip()
    return len(t) > 1 and TR_HARF.search(t) and not re.match(r'^(https?:|/|#|mailto:|tel:)', t) and '{{' not in t


def metinler(s):
    out = []
    for i, p in enumerate(_parca(s)):
        if i % 2:
            if p.startswith('<script') and 'ld+json' in p[:80]:
                out += [json.loads('"%s"' % m.group(2)) for m in LD_RE.finditer(p) if _dogal(json.loads('"%s"' % m.group(2)))]
            elif p.startswith('<script'):
                out += _js_metinler(p)
            continue
        out += [KENAR.match(html.unescape(m.group(1))).group(2) for m in METIN_RE.finditer(p) if _html_ok(html.unescape(m.group(1)))]
        out += [html.unescape(m.group(2)).strip() for m in OZ_RE.finditer(p) if _html_ok(html.unescape(m.group(2)))]
    return out


def _js_metinler(p):
    out = []
    for m in CFG_RE.finditer(p):
        v = json.loads('"%s"' % m.group(2))
        if _dogal(v) or TEK_KELIME.match(v):
            out.append(v)
    for m in CHIPS_RE.finditer(p):
        out += [json.loads(x) for x in re.findall(r'"(?:[^"\\]|\\.)*"', m.group(2))]
    for m in JS_STR.finditer(p):
        v = m.group(1).replace("\\'", "'")
        if '<' in v:
            out += [KENAR.match(h.group(2)).group(2) for h in HTML_IC.finditer(v) if _dogal(h.group(2)) or TEK_KELIME.match(h.group(2).strip()) or h.group(2).strip() in KELIME_IZIN]
            out += [o.group(2) for o in JS_OZ.finditer(v) if _html_ok(o.group(2))]
        elif (' ' in v and _dogal(v)) or (TEK_KELIME.match(v) and v not in KORU) or v in JS_KELIME_IZIN:
            out.append(v)
    return out


def _js_cevir(x, C):
    def cr(m):
        v = C.get(json.loads('"%s"' % m.group(2)))
        return '"%s":%s' % (m.group(1), json.dumps(v, ensure_ascii=False)) if v else m.group(0)
    x = CFG_RE.sub(cr, x)
    def ch(m):
        ogeler = [json.loads(y) for y in re.findall(r'"(?:[^"\\]|\\.)*"', m.group(2))]
        return '"%s":%s' % (m.group(1), json.dumps([C.get(o) or o for o in ogeler], ensure_ascii=False))
    x = CHIPS_RE.sub(ch, x)
    def jsr(m):
        v = m.group(1).replace("\\'", "'")
        if '<' in v:
            def hr(h):
                a, ic, b = KENAR.match(h.group(2)).groups()
                t = C.get(ic)
                return h.group(1) + (a + t + b if t else h.group(2)) + h.group(3)
            yeni = HTML_IC.sub(hr, v)
            yeni = JS_OZ.sub(lambda o: '%s="%s"' % (o.group(1), C.get(o.group(2)) or o.group(2)), yeni)
            return "'%s'" % yeni.replace('\\', '\\\\').replace("'", "\\'") if yeni != v else m.group(0)
        if v in KORU or not ((' ' in v and _dogal(v)) or TEK_KELIME.match(v) or v in JS_KELIME_IZIN):
            # boşlukla biten tek kelime ('Davetiyeler ' + sayı + ...): yalnızca sözlükte birebir karşılığı varsa çevrilir
            if not (v != v.strip() and TEK_KELIME.match(v.strip()) and C.get(v)):
                return m.group(0)
        t = C.get(v)
        return "'%s'" % t.replace('\\', '\\\\').replace("'", "\\'") if t else m.group(0)
    return JS_STR.sub(jsr, x)


def _c(t, C):
    a, ic, b = KENAR.match(t).groups()
    v = C.get(ic)
    return a + v + b if v else t


def cevir(s, C):
    p = _parca(s)
    for i, x in enumerate(p):
        if i % 2:
            if x.startswith('<script') and 'ld+json' in x[:80]:
                def jr(m):
                    v = C.get(json.loads('"%s"' % m.group(2)).strip())
                    return '"%s": %s' % (m.group(1), json.dumps(v, ensure_ascii=False)) if v else m.group(0)
                x = LD_RE.sub(jr, x)
            elif x.startswith('<script'):
                x = _js_cevir(x, C)
            p[i] = x
            continue
        x = METIN_RE.sub(lambda m: '>%s<' % html.escape(_c(html.unescape(m.group(1)), C), quote=False), x)
        x = OZ_RE.sub(lambda m: '%s="%s"' % (m.group(1), html.escape(_c(html.unescape(m.group(2)), C))), x)
        p[i] = x
    return ''.join(p)


ESLEME = None  # panelde değişen yazılar: eski Türkçe -> yeni Türkçe (ceviri_esleme.py)


def sozluk(dil, kok='ceviri_tr'):
    global ESLEME
    yol = os.path.join(kok, '%s.json' % dil)
    C = json.load(open(yol, encoding='utf-8')) if os.path.exists(yol) else {}
    if kok == 'ceviri_tr':
        import ceviri_esleme
        if ESLEME is None:
            ESLEME = ceviri_esleme.ciftler(metinler)
        ceviri_esleme.uygula(C, ESLEME)
        import ceviriler  # panelden gelen çeviriler (otomatik ya da elle) en son uygulanır
        for a, b in ceviriler.ciftler(dil, metinler):
            C[a] = b
        _hazir_basliklar(C, dil)
    return C


# ---------- sayfa üretimi ----------
SITE = 'https://www.istanbulprintlab.com'


def hazir_yollar(kok='content'):
    """Türkçe hazır ürün kodu -> yabancı dil adresi (tüm dillerde aynı)"""
    y = os.path.join(kok, 'hazir_yabanci_yol.json')
    Y = json.load(open(y, encoding='utf-8'))['yollar'] if os.path.exists(y) else {}
    # Panelden eklenen hazır ürün: adı bütün dillere çevrildiyse yabancı sayfası kendi Türkçe adresiyle açılır.
    for kod, u, c in _panel_hazir(kok):
        if kod not in Y and all(c.get(d) for d in diller.DILLER if d != 'tr'):
            Y[kod] = kod
    return Y


def _panel_hazir(kok='content'):
    """(kod, ürün, adının çevirileri) — çevirisi panelden (content/ceviriler.json) gelen hazır ürünler"""
    c, f = os.path.join(kok, 'ceviriler.json'), os.path.join(os.path.dirname(os.path.abspath(kok)), 'siparis', 'src', 'fiyatlar.json')
    if not (os.path.exists(c) and os.path.exists(f)):
        return []
    C = json.load(open(c, encoding='utf-8'))
    return [(k, u, C[u['ad']]) for k, u in json.load(open(f, encoding='utf-8'))['urunler'].items()
            if u.get('tur') == 'hazir' and isinstance(C.get(u.get('ad')), dict)]


SURE_KALIP = ('%d iş günü içinde kargoda', '%d iş günü içinde kargoda · Türkiye içi kargo ücretsiz', 'Onaydan sonra %d iş günü içinde kargoda; Türkiye içi kargo ücretsiz', 'Onaydan sonra %d iş gününde kargoda',
              'Siparişiniz onaylandıktan sonra %d iş günü içinde kargoya verilir. Türkiye içinde kargo ücretsizdir.', '%d iş gününde hazır', '%d iş gününde hazır · atölyeden teslim veya nakliye',
              "%d iş gününde hazır; Kadıköy'deki atölyemizden teslim ya da nakliye (kargoyla gönderilmez)", 'Onaydan sonra %d iş gününde hazır',
              'Rengi seçin, kartla ödeyin; %d iş günü içinde kargoda.', 'Rengi ve üzerindeki yazıyı seçin, kartla ödeyin; %d iş günü içinde kargoda.', 'Rengi seçin, kartla ödeyin; %d iş gününde hazır.')
SURE_SON = [k % n for k in SURE_KALIP[-3:] for n in range(3, 31)]


def _sureler(C):
    """Hazırlanma süresi panelden değişince (5–20 iş günü) teslim yazıları 7 günlük çeviriden türetilir; çeviri beklemez."""
    for k in SURE_KALIP:
        v = C.get(k % 7)
        for n in range(5, 21):
            if v and v.count('7') == 1:
                C.setdefault(k % n, v.replace('7', str(n)))


def _hazir_basliklar(C, dil):
    """Hazır ürünün (yeni ya da adı/ölçüsü panelden değişen) sayfa/sipariş başlığı ve Google açıklaması, adının ve ölçüsünün çevirisinden kurulur."""
    _sureler(C)
    ornek, on_ad = 'Masaüstü sipariş panosu — Sipariş | IstanbulPrintLab', 'Masaüstü sipariş panosu'
    kuyruk = C[ornek][len(C[on_ad]):] if C.get(ornek) and C.get(on_ad) and C[ornek].startswith(C[on_ad]) else ' | IstanbulPrintLab'
    if not os.path.exists('siparis/src/fiyatlar.json'):
        return
    for u in json.load(open('siparis/src/fiyatlar.json', encoding='utf-8'))['urunler'].values():
        ad = C.get(u.get('ad')) if u.get('tur') == 'hazir' and not u.get('kendi_sayfasi') else None
        if not ad:
            continue
        nokta = '۔ ' if dil == 'ur' else '. '
        C.setdefault(u['ad'] + ' | IstanbulPrintLab', ad + ' | IstanbulPrintLab')
        C.setdefault(u['ad'] + ' — Sipariş | IstanbulPrintLab', ad + kuyruk)
        for son in SURE_SON:
            if C.get(son):
                C.setdefault('%s. %s' % (u['ad'], son), ad + nokta + C[son])
                olcu = u.get('olcu', '')
                C.setdefault('%s: %s. %s' % (u['ad'], olcu, son), '%s: %s%s%s' % (ad, C.get(olcu) or olcu, nokta, C[son]))


def _tr_en_haritasi(dist):
    """Türkçe yol -> İngilizce yol (İngilizce sayfalardaki hreflang="tr" etiketinden)"""
    import glob
    h = {}
    for f in glob.glob('%s/en/**/index.html' % dist, recursive=True):
        m = re.search(r'<link rel="alternate" hreflang="tr" href="%s([^"]*)">' % re.escape(SITE), open(f, encoding='utf-8').read())
        if m:
            h[m.group(1)] = f[len(dist):].replace('index.html', '')
    return h


def _sayi(x, dil):
    """dile göre sayı biçimi (rakamlar Latin)"""
    v = ('{:,.2f}'.format(x) if abs(x - round(x)) > 0.004 else '{:,.0f}'.format(x))
    if dil in ('en', 'ar', 'ur', 'fa'):
        return v
    if dil in ('ru', 'fr'):
        return v.replace(',', '\u00a0').replace('.', ',')
    return v.replace(',', ' ').replace('.', ',').replace(' ', '.')


YD_CARPAN = 1.2
ONEK = {'en': 'from ', 'ru': 'от ', 'de': 'ab ', 'fr': 'dès ', 'es': 'desde ', 'it': 'da ', 'ar': 'من ', 'ur': 'از ', 'fa': 'از '}
FX_JS = ('<script>(function(){var L=document.querySelectorAll("[data-tl]");if(!L.length)return;var UO=/^(ar|fa|ur)$/.test(window.IPL_DIL||"");'
         'var fm=function(v){return v<100?v.toFixed(2):Math.round(v).toLocaleString("en-US")};fetch("/api/kur",{cache:"no-store"}).then(function(r){if(!r.ok)throw 0;return r.text()})'
         '.then(function(x){var d=new DOMParser().parseFromString(x,"application/xml"),g=function(c){var e=d.querySelector(\'Currency[CurrencyCode="\'+c+\'"] ForexSelling\');return e?parseFloat(e.textContent):0};'
         'var E=g("EUR"),U=g("USD");if(!(E>0&&U>0))return;document.querySelectorAll(".tlp").forEach(function(el){var t=+el.dataset.tl;if(!t||el.dataset.fxok)return;el.dataset.fxok=1;var b=document.createElement("span");b.className="fxp";b.setAttribute("dir","ltr");b.textContent=" ≈ "+(UO?"$"+fm(t/U)+" · €"+fm(t/E):"€"+fm(t/E)+" · $"+fm(t/U));el.appendChild(b)});L.forEach(function(el){var t=+el.dataset.tl,a=el.querySelector("span");if(!a||el.dataset.fxok)return;el.dataset.fxok=1;'
         'var tl=a.textContent,m=tl.match(/[\\d.,]+\\s*₺/),on=m?tl.replace(m[0],"").trim():"",e="€"+fm(t/E),u="$"+fm(t/U);'
         'if(on&&UO){el.insertBefore(document.createTextNode(on+" "),a);a.textContent="≈ "+u+" · "+e}else a.textContent=(on?on+" ":"")+"≈ "+(UO?u+" · "+e:e+" · "+u);a.setAttribute("dir","ltr");var s=document.createElement("span");s.className="fx";s.textContent=(m?m[0]:tl);el.appendChild(s)});var NT={"en": "EUR and USD prices are indicative. You can pay by card in Turkish lira (TRY), US dollars or euros; the exact amount is shown on the payment page.", "de": "Euro- und Dollarpreise sind Richtwerte. Sie können per Karte in türkischen Lira (TRY), US-Dollar oder Euro bezahlen; der genaue Betrag steht auf der Zahlungsseite.", "fr": "Les prix en euros et en dollars sont indicatifs. Vous pouvez payer par carte en livres turques (TRY), en dollars américains ou en euros ; le montant exact figure sur la page de paiement.", "es": "Los precios en euros y dólares son orientativos. Puede pagar con tarjeta en liras turcas (TRY), dólares estadounidenses o euros; el importe exacto aparece en la página de pago.", "it": "I prezzi in euro e dollari sono indicativi. Può pagare con carta in lire turche (TRY), dollari USA o euro; l’importo esatto è indicato nella pagina di pagamento.", "ru": "Цены в евро и долларах ориентировочные. Оплатить картой можно в турецких лирах (TRY), долларах США или евро; точная сумма указана на странице оплаты.", "ar": "الأسعار بالدولار الأمريكي واليورو تقديرية. يمكنك الدفع بالبطاقة بالليرة التركية (TRY) أو بالدولار الأمريكي أو باليورو، ويظهر المبلغ الدقيق في صفحة الدفع.", "fa": "قیمت‌های دلار و یورو تقریبی است. می‌توانید با کارت به لیر ترکیه (TRY)، دلار آمریکا یا یورو پرداخت کنید؛ مبلغ دقیق در صفحه پرداخت نمایش داده می‌شود.", "ur": "یورو اور ڈالر کی قیمتیں تخمینی ہیں۔ آپ کارڈ سے ترکی لیرا (TRY)، امریکی ڈالر یا یورو میں ادائیگی کر سکتے ہیں؛ درست رقم ادائیگی کے صفحے پر دکھائی جاتی ہے۔"};var nt=document.querySelector(".ukart-not");if(nt&&NT[window.IPL_DIL]){var q=document.createElement("span");q.style.display="block";q.style.marginTop="6px";q.textContent=NT[window.IPL_DIL];nt.appendChild(q)}}).catch(function(){})})();</script>'
         '<style>.ukart small .fx{display:block;font-size:12.5px;opacity:.75;margin-top:2px}html[dir=rtl] .ukart small span[dir=ltr]{unicode-bidi:isolate}.ukart small span[dir=ltr]{white-space:normal}.fxp{white-space:nowrap;color:var(--mute);font-weight:500}.tlp{unicode-bidi:isolate}@media (max-width:760px){.ukart small span:first-child{font-size:15px}}</style>')


def kart_fiyatlari(s, dil, C=None):
    """Ana sayfa ürün kartları: yurt dışı fiyatı (KDV hariç Türkiye fiyatı x1,2, KDV yok) ve euro/dolar karşılığı"""
    def f(m):
        tl = float(m.group(1).replace('.', '')) * YD_CARPAN
        ek = html.unescape(m.group(2))
        onek = ONEK.get(dil, '') if "'den" in ek else ''
        temel = ek.replace("'den", '').strip()
        birim = (C or {}).get(temel) or re.sub(r"\+ KDV\s*", '', temel).strip()
        return '<small data-tl="%.2f"><span>%s%s ₺</span>%s' % (tl, onek, _sayi(tl, dil), (' <span>%s</span>' % birim) if birim else '')
    s = re.sub(r'<small><span>([\d.]+) ₺</span> <span>([^<]*)</span>', f, s)

    return s.replace('</body>', FX_JS + '</body>', 1)


def one_cikan_fiyatlari(s):
    """Çeviriden SONRA: öne çıkan kartlardaki TL tutarlarına €/$ için işaret"""
    # Öne çıkan ürün kartlarındaki sabit fiyatlar: TL tutarının yanına yaklaşık €/$ (tarayıcıda, günlük kurla)
    def sayi_coz(x):
        x = x.replace('\u00a0', '').replace(' ', '')
        m = re.match(r'^(.*?)[.,](\d{2})$', x)
        tam, kurus = (m.group(1), m.group(2)) if m else (x, '0')
        return float(re.sub(r'[^\d]', '', tam) + '.' + kurus)

    def p(m):
        ic = re.sub(r'([\d][\d.,\u00a0 ]*\d|\d) ₺', lambda t: '<span class="tlp" dir="ltr" data-tl="%.2f">%s</span>' % (sayi_coz(t.group(1)), t.group(0)), m.group(2))
        return m.group(1) + ic + '</p>'
    s = re.sub(r'(<p class="price"[^>]*>)(.*?)</p>', p, s, flags=re.S)
    # alt bilgide telefon tıklanır bağlantı (RTL'de yönü doğru kalır), adres soldan sağa yalıtılır
    s = s.replace('<p class="muted">+90 532 523 73 64<br>', '<p class="muted"><a href="tel:+905325237364" style="color:inherit">+90 532 523 73 64</a><br>')
    s = s.replace('<p class="muted">Dispanser Sk. No:50/A, Fikirtepe Mah.<br>', '<p class="muted"><bdi dir="ltr">Dispanser Sk. No:50/A, Fikirtepe Mah.</bdi><br>')
    return s


# Yabancı dillerde karşılığı olmayan, Türkiye'ye özel sayfalar (yerel rehberler, İstanbul semt sayfaları, Türk tüketici
# hukuku belgeleri): bu bağlantılar yabancı dil sayfalarından çıkarılır; birkaçı İngilizce karşılığına yönlenir.
YALNIZ_TR = ['/hakkimizda/#malzeme-secici', '/hakkimizda/#rehber', '/rehber/', '/istanbul/',
             '/cerez-politikasi/']
YABANCI_GORSEL = ()  # Karan Bey kararı (3 Ara): yabancı dillerde de orijinal görseller
ESLE_YABANCI = {'/rehber/baski-dosyasi-hazirlama/': '/en/shipping-and-payment/#files',
                # 2 Oca 2027: bu rehberler artık dokuz dilde var
                '/rehber/cam-filmi-secimi/': '/en/guides/choosing-window-film/',
                '/rehber/baski-terimleri-sozlugu/': '/en/guides/printing-glossary/',
                '/rehber/ucretsiz-baski-sablonlari/': '/en/guides/free-print-templates/',
                # yabancı dillerde ön bilgilendirme formu kendi dilinde; sözleşme ve iade bu formun ilgili bölümüne gider
                '/mesafeli-satis-sozlesmesi/': '/en/pre-information-form/#contract',
                '/iade-ve-degisim/': '/en/pre-information-form/#returns'}


ADET = {'en': 'pcs', 'de': 'Stk.', 'fr': 'pcs', 'es': 'uds.', 'it': 'pz', 'ru': 'шт.', 'ar': 'قطعة', 'fa': 'عدد', 'ur': 'عدد'}
GIZLILIK = {'en': 'privacy policy', 'de': 'Datenschutz', 'fr': 'confidentialité', 'es': 'privacidad', 'it': 'privacy', 'ru': 'конфиденциальность',
            'ar': 'سياسة الخصوصية', 'fa': 'حریم خصوصی', 'ur': 'رازداری پالیسی'}


def yalniz_tr_temizle(s):
    for y in YALNIZ_TR:
        s = re.sub(r'<a\b[^>]*href="%s"[^>]*>.*?</a>\n?' % re.escape(y), '', s, flags=re.S)
    return s


def uret(dist, diller_, yerel, rtl_css):
    """Yeni tasarım sayfalarını (ana sayfa, sipariş panelleri, ödeme) her dile çevirir.
    diller: {kod: (ad, yon)} — 'en' dahil. Dönüş: {dil: çevirisi eksik metin sayısı}"""
    import glob, shutil
    harita = _tr_en_haritasi(dist)
    HZ = hazir_yollar()
    kaynaklar = ['index.html', 'odeme/index.html'] + sorted(f[len(dist) + 1:] for f in glob.glob('%s/siparis/*/index.html' % dist))
    kaynaklar += ['%s/index.html' % k for k in sorted(HZ) if os.path.exists(os.path.join(dist, k, 'index.html'))]
    for k, y in HZ.items():  # başka sayfalardan gelen bağlantılar da yabancı adrese gitsin
        harita.setdefault('/%s/' % k, '/en/%s/' % y)
    eksik = {}
    EN = sozluk('en')
    for dil, (ad, yon) in diller_.items():
        C = sozluk(dil) if dil == 'en' else dict(EN, **sozluk(dil))  # bir dilde eksik kalan metin Türkçe değil İngilizce görünür
        # Panelden yeni eklenen hesaplayıcılı ürünün adı bu dile (ya da İngilizceye) çevrilmemişse sayfası ve kartı bu dilde çıkmaz.
        gizli = set()
        for k in kaynaklar:
            if k.startswith('siparis/') or k.replace('/index.html', '') in HZ:
                t = re.search(r'<title>(.*?)</title>', open(os.path.join(dist, k), encoding='utf-8').read(), re.S)
                if t and not C.get(html.unescape(t.group(1)).strip()):
                    gizli.add(k)
        if gizli:
            print('  %s: çevirisi olmayan yeni ürün sayfası bu dilde gizlendi: %s' % (dil, ', '.join(sorted(gizli))))
        for k in [x for x in kaynaklar if x not in gizli]:
            s = open(os.path.join(dist, k), encoding='utf-8').read()
            for t in metinler(s):
                if not C.get(t):
                    eksik.setdefault(dil, set()).add(t)
            if k == 'index.html':
                # panelden eklenen, Türkçe hizmet sayfasına giden kartlar yabancı dillerde gösterilmez
                s = re.sub(r'<a class="ukart"[^>]*\sdata-yalniz-tr[^>]*>.*?</a>\n?', '', s, flags=re.S)
                for g in gizli:
                    s = re.sub(r'<a class="ukart"[^>]*href="/%s"[^>]*>.*?</a>\n?' % re.escape(g.replace('index.html', '')), '', s, flags=re.S)
                s = kart_fiyatlari(s, dil, C)
                # Körfez/yurtdışı alıcısı için butik tabela vitrini, hızlı baskı kartlarından önce (yalnız yabancı diller)
                vitrin = open(os.path.join(os.path.dirname(os.path.abspath(dist)), 'content', 'yabanci_vitrin.html'), encoding='utf-8').read()
                s = re.sub(r'<p class="fiiller"[^>]*>.*?</p>\n?', '', s, count=1, flags=re.S)  # 1 Seç → 2 Ölç → 3 Öde: butik tabela ile karışmasın
                s = s.replace('<section class="wrap" id="hizli-siparis"', vitrin + '\n<section class="wrap" id="hizli-siparis"', 1)
                for t in metinler(vitrin):
                    if not C.get(t):
                        eksik.setdefault(dil, set()).add(t)
            if k == 'index.html':  # öne çıkan kartlar: yabancı dilde yurt dışı fiyat metni (KDV'siz) çevrilir
                s = re.sub(r'(<p class="price"[^>]*?) data-ceviri="([^"]*)"([^>]*>).*?</p>', lambda m: m.group(1) + m.group(3) + html.unescape(m.group(2)) + '</p>', s, flags=re.S)
            s = cevir(s, C)
            if k == 'index.html':
                s = one_cikan_fiyatlari(s)
            kodu = k.replace('/index.html', '')
            if kodu in HZ:   # /siparis/<kod>/ çerçevesi bu dilin panelini açsın
                s = s.replace('src="/siparis/%s/' % kodu, 'src="/%s/siparis/%s/' % (dil, kodu))
            yol = '/' + k.replace('index.html', '')
            # hazır ürünlerin yabancı dildeki adresi çevrilmiş slug; kanonik ve og:url buna işaret etmeli
            oz_yol = ('/%s/' % HZ[kodu]) if kodu in HZ else yol
            # dil, yön, dil değişkeni
            s = re.sub(r'<html lang="tr"', '<html lang="%s" dir="%s"' % (dil, yon), s, count=1)
            s = s.replace('<head>', '<head>\n<script>window.IPL_DIL=%s;window.IPL_YEREL=%s;</script>' % (json.dumps(dil), json.dumps(yerel.get(dil, 'en-GB'))), 1)
            if yon == 'rtl':
                s = s.replace('</head>', rtl_css + '</head>', 1)
            # adresler: kendi adresi, panel ve ödeme bu dilde; karşılığı olan sayfalara o dilin sayfası
            s = s.replace('href="%s%s"' % (SITE, yol), 'href="%s/%s%s"' % (SITE, dil, oz_yol)).replace('content="%s%s"' % (SITE, yol), 'content="%s/%s%s"' % (SITE, dil, oz_yol))
            s = s.replace("'/siparis/'+", "'/%s/siparis/'+" % dil).replace('src="/odeme/odeme.js"', 'src="/%s/odeme/odeme.js"' % dil)
            s = yalniz_tr_temizle(s)
            # panel özetindeki adet birimi ve KVKK bağlantı yazısı (JS içinde kaldığı için sözlükten geçmiyordu)
            s = s.replace("+' adet'", "+' %s'" % ADET.get(dil, 'pcs')).replace('>KVKK</a>', '>%s</a>' % GIZLILIK.get(dil, 'Privacy'))
            s = re.sub(r'(<[^>]*\sdata-yd)\shidden', r'\1', s)  # yurtdışı teklif alanları yabancı dillerde görünür
            for kod in YABANCI_GORSEL:  # Türkçe yazılı ürün görselleri yabancı dillerde yazısız/İngilizce olanla değişir
                s = s.replace('/img/urun/%s-' % kod, '/img/urun/yabanci/%s-' % kod)
            def bag(m):
                p = m.group(2)
                yalin, _, ek = p.partition('#')
                if yalin in ESLE_YABANCI:
                    return '%s="%s"' % (m.group(1), ESLE_YABANCI[yalin].replace('/en/', '/%s/' % dil, 1) if not diller.yalniz_en(ESLE_YABANCI[yalin], dil) else ESLE_YABANCI[yalin])
                if yalin in harita:
                    hedef = harita[yalin] if diller.yalniz_en(harita[yalin], dil) else harita[yalin].replace('/en/', '/%s/' % dil, 1)
                    return '%s="%s%s"' % (m.group(1), hedef, ('#' + ek) if ek else '')
                if yalin == '/':
                    return '%s="/%s/%s"' % (m.group(1), dil, ('#' + ek) if ek else '')
                return m.group(0)
            s = re.sub(r'(href)="(/[^"]*)"', bag, s)
            s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', s)
            if k == 'index.html':  # dil bağlantıları için Türkçe karşılığı
                s = s.replace('</head>', '<link rel="alternate" hreflang="tr" href="%s/">\n</head>' % SITE, 1)
            elif kodu in HZ:  # hazır ürünler: dil grubu bu geri bağlantıdan kuruluyor
                s = s.replace('</head>', '<link rel="alternate" hreflang="tr" href="%s%s">\n</head>' % (SITE, yol), 1)
            hedef = os.path.join(dist, dil, (HZ[kodu] + '/index.html') if kodu in HZ else k)
            os.makedirs(os.path.dirname(hedef), exist_ok=True)
            open(hedef, 'w', encoding='utf-8').write(s)
        # ödeme betiği
        js = open(os.path.join(dist, 'odeme', 'odeme.js'), encoding='utf-8').read()
        open(os.path.join(dist, dil, 'odeme', 'odeme.js'), 'w', encoding='utf-8').write(cevir('<script>' + js + '</script>', C)[8:-9])
        for t in metinler('<script>' + js + '</script>'):
            if not C.get(t):
                eksik.setdefault(dil, set()).add(t)
    return {d: len(v) for d, v in eksik.items()}
