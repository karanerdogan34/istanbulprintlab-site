"""Yeni düzeninin yabancı dil sayfalarına uygulanması (Aralık 2026, Karan Bey: "yabancı dil sayfaları yeni tasarıma").

Türkçe sayfalardaki tema (gw_tema) ve ürün sayfası düzeni (gw_urun) yabancı dil sayfalarına da uygulanır.
Yabancı dillerde Türkçe sitenin sepeti, araması ve "çok satanlar" şeridi yok (bunlar Türkçe ürünlere gider);
kargo dünyaya, ödeme ürün sayfasından doğrudan yapılır. Duyuru şeridi sayfanın kendi (çevrilmiş) şerit yazısını
ve dünyaya kargo / WhatsApp mesajını dönüşümlü gösterir.
"""
import html
import json
import os
import re

DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')

# Türkçe arayüz metni -> dil
T = {
 'Önceki slayt': dict(en='Previous slide', de='Vorherige Folie', fr='Diapositive précédente', es='Diapositiva anterior', it='Diapositiva precedente', ru='Предыдущий слайд', ar='الشريحة السابقة', fa='اسلاید قبلی', ur='پچھلی سلائیڈ'),
 'Sonraki slayt': dict(en='Next slide', de='Nächste Folie', fr='Diapositive suivante', es='Diapositiva siguiente', it='Diapositiva successiva', ru='Следующий слайд', ar='الشريحة التالية', fa='اسلاید بعدی', ur='اگلی سلائیڈ'),
 'Slayt': dict(en='Slide', de='Folie', fr='Diapositive', es='Diapositiva', it='Diapositiva', ru='Слайд', ar='شريحة', fa='اسلاید', ur='سلائیڈ'),
 'Önceki ürünler': dict(en='Previous products', de='Vorherige Produkte', fr='Produits précédents', es='Productos anteriores', it='Prodotti precedenti', ru='Предыдущие товары', ar='المنتجات السابقة', fa='محصولات قبلی', ur='پچھلی مصنوعات'),
 'Sonraki ürünler': dict(en='Next products', de='Nächste Produkte', fr='Produits suivants', es='Productos siguientes', it='Prodotti successivi', ru='Следующие товары', ar='المنتجات التالية', fa='محصولات بعدی', ur='اگلی مصنوعات'),
 'Önceki duyuru': dict(en='Previous announcement', de='Vorherige Meldung', fr='Annonce précédente', es='Anuncio anterior', it='Annuncio precedente', ru='Предыдущее объявление', ar='الإعلان السابق', fa='اطلاعیه قبلی', ur='پچھلا اعلان'),
 'Sonraki duyuru': dict(en='Next announcement', de='Nächste Meldung', fr='Annonce suivante', es='Anuncio siguiente', it='Annuncio successivo', ru='Следующее объявление', ar='الإعلان التالي', fa='اطلاعیه بعدی', ur='اگلا اعلان'),
 'Menüyü kapat': dict(en='Close menu', de='Menü schließen', fr='Fermer le menu', es='Cerrar menú', it='Chiudi menu', ru='Закрыть меню', ar='إغلاق القائمة', fa='بستن منو', ur='مینو بند کریں'),
 'Önceki fotoğraf': dict(en='Previous photo', de='Vorheriges Foto', fr='Photo précédente', es='Foto anterior', it='Foto precedente', ru='Предыдущее фото', ar='الصورة السابقة', fa='عکس قبلی', ur='پچھلی تصویر'),
 'Sonraki fotoğraf': dict(en='Next photo', de='Nächstes Foto', fr='Photo suivante', es='Foto siguiente', it='Foto successiva', ru='Следующее фото', ar='الصورة التالية', fa='عکس بعدی', ur='اگلی تصویر'),
 'Özellikler': dict(en='Specifications', de='Eigenschaften', fr='Caractéristiques', es='Características', it='Caratteristiche', ru='Характеристики', ar='المواصفات', fa='مشخصات', ur='خصوصیات'),
 'PayTR ile güvenli ödeme': dict(en='Secure payment with PayTR', de='Sichere Zahlung mit PayTR', fr='Paiement sécurisé avec PayTR', es='Pago seguro con PayTR', it='Pagamento sicuro con PayTR', ru='Безопасная оплата через PayTR', ar='دفع آمن عبر PayTR', fa='پرداخت امن با PayTR', ur='PayTR کے ذریعے محفوظ ادائیگی'),
 'E-posta': dict(en='Email', de='E-Mail', fr='E-mail', es='Correo electrónico', it='E-mail', ru='Эл. почта', ar='البريد الإلكتروني', fa='ایمیل', ur='ای میل'),
 'Dünyaya kargo': dict(en='We ship worldwide', de='Versand weltweit', fr='Livraison dans le monde entier', es='Envíos a todo el mundo', it='Spedizioni in tutto il mondo', ru='Доставка по всему миру', ar='نشحن إلى جميع أنحاء العالم', fa='ارسال به سراسر جهان', ur='دنیا بھر میں ترسیل'),
 "WhatsApp'tan yazın": dict(en='Message us on WhatsApp', de='Schreiben Sie uns auf WhatsApp', fr='Écrivez-nous sur WhatsApp', es='Escríbanos por WhatsApp', it='Scriveteci su WhatsApp', ru='Напишите нам в WhatsApp', ar='راسلنا عبر واتساب', fa='در واتساپ به ما پیام دهید', ur='واٹس ایپ پر لکھیں'),
}


def t(metin, dil):
    return T[metin][dil]


RTL_EK = ('<style id="gw-rtl">html[dir=rtl] body.uf,html[dir=rtl] body.uf h1,html[dir=rtl] body.uf h2,html[dir=rtl] body.uf h3,html[dir=rtl] body.uf h4,'
          'html[dir=rtl] body.uf h5,html[dir=rtl] body.uf h6,html[dir=rtl] body.uf .h1,html[dir=rtl] body.uf .h2,html[dir=rtl] body.uf .gwu-acik summary'
          '{font-family:"Noto Naskh Arabic","Vazirmatn","Segoe UI",Tahoma,Arial,sans-serif}'
          'html[dir=rtl] body.uf .topbar .gw-ok svg,html[dir=rtl] body.uf .gwu-ok svg{transform:scaleX(-1)}</style>')


DIS_EK = ('<style id="gw-dis">'
          'body.uf .topbar .gw-msj{align-items:center}'
          # yabancı dil menüsü düz bağlantılardan oluşur (Türkçedeki açılır menü yok): uzun adlar iki satıra kırılmasın
          'body.uf header.site .nav>a{white-space:nowrap}body.uf header.site .nav{min-width:0;overflow:hidden}'
          # menü bu dilde sığmıyorsa (uzun adlar) masaüstünde de telefon menüsü düğmesi kullanılır
          'body.uf.gw-dar header.site nav.nav.hide-sm{display:none!important}body.uf.gw-dar header.site #menuBtn{display:inline-grid!important}body.uf.gw-dar header.site>.wrap>.row{grid-column:3}'
          # masaüstünde menü düğmesiyle açılan menü, telefondaki gibi soldan açılan çekmece
          'body.uf.gw-dar #mobileNav{position:fixed;inset:0 auto 0 0;width:88vw;max-width:420px;z-index:90;background:var(--paper);overflow-y:auto;padding:64px 24px 32px;display:block!important;transform:translateX(-100%);transition:transform .34s ease,visibility 0s linear .34s;visibility:hidden;border:0;border-radius:0;box-shadow:none}body.uf.gw-dar #mobileNav:not([hidden]){transform:none;visibility:visible;transition:transform .34s ease}body.uf.gw-dar .gw-karart{position:fixed;inset:0;background:rgba(0,0,0,.3);z-index:55;opacity:0;visibility:hidden;transition:opacity .34s,visibility 0s linear .34s}body.uf.gw-dar .gw-karart.on{opacity:1;visibility:visible;transition:opacity .34s}body.uf.gw-dar #mobileNav>a,body.uf.gw-dar #mobileNav summary{font-family:Petrona,Georgia,serif;font-weight:600;font-size:20px}body.uf.gw-dar .gw-kapat{position:absolute;top:16px;right:16px;background:none;border:0;color:var(--ink);padding:8px;cursor:pointer'
          '@media (min-width:1000px) and (max-width:1399.98px){body.uf header.site .nav>a{font-size:15px;padding-left:7px;padding-right:7px}}'
          '</style>')


# Yabancı dil: duyuru yazısı sağdaki telefon/dil seçicinin altına girmesin; menü sığmazsa menü düğmesine geç
DIS_JS = (";(function(){var w=document.querySelector('body.uf .topbar>.wrap'),d=w&&w.querySelector('.gw-duyuru'),g=w&&w.querySelector('.gw-sag'),"
          "nv=document.querySelector('body.uf header.site nav.nav');"
          "function ayar(){if(d&&g){var sg=g.offsetWidth;d.style.maxWidth=sg?Math.max(260,w.clientWidth-2*sg-48)+'px':''}"
          "if(nv){var B=document.body;B.classList.remove('gw-dar');if(window.innerWidth>=1000){var lg=document.querySelector('body.uf header.site .logo img'),rw=document.querySelector('body.uf header.site>.wrap>.row'),"
          "dar=nv.scrollWidth>nv.clientWidth+2||(lg&&lg.getBoundingClientRect().width<lg.naturalWidth/lg.naturalHeight*50-4)||(rw&&nv.getBoundingClientRect().right>rw.getBoundingClientRect().left+2)||(rw&&rw.offsetHeight>60);"
          "if(dar)B.classList.add('gw-dar')}}}"
          "ayar();window.addEventListener('resize',ayar);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(ayar)})();")


def _serit(s):
    """Sayfanın kendi (çevrilmiş) şerit yazısı: ilk span'in düz metni."""
    m = re.search(r'<div class="topbar"><div class="wrap">\s*<span[^>]*>(.*?)</span>\s*<span class="row"', s, re.S)
    if not m:
        return ''
    x = re.sub(r'<span class="ayr"[^>]*></span>', ' · ', m.group(1))
    x = re.sub(r'<[^>]+>', '', x)
    return re.sub(r'\s+', ' ', x).strip().replace(' ·  · ', ' · ').replace(' · ·', ' ·')


def tema(dist):
    import json
    import gw_tema as G
    import cok_dil as K
    EN = K.sozluk('en')
    n = 0
    for dil in DILLER:
        C = EN if dil == 'en' else dict(EN, **K.sozluk(dil))
        for kok, _, dosyalar in os.walk(os.path.join(dist, dil)):
            for ad in dosyalar:
                if not ad.endswith('.html'):
                    continue
                yol = os.path.join(kok, ad)
                s = open(yol, encoding='utf-8').read()
                if not re.search(r'<body[^>]*class="[^"]*\buf\b', s):
                    continue
                # şerit yazısı parçalara bölünür (dönüşümlü kısa mesajlar; sağdaki telefon/dil seçiciyle çakışmasın)
                M = [x.strip() for x in _serit(s).split(' · ') if x.strip()] + ['<a href="https://wa.me/905325237364">' + t("WhatsApp'tan yazın", dil) + '</a>']
                js = G.JS.replace('MESAJLAR', json.dumps(M, ensure_ascii=False)).replace('})();</script>', DIS_JS + '})();</script>')
                for a in ('Önceki duyuru', 'Sonraki duyuru', 'Menüyü kapat'):
                    js = js.replace("'%s'" % a, "'%s'" % t(a, dil).replace("'", "\\'")).replace('"%s"' % a, '"%s"' % t(a, dil))
                # arama katmanının yazıları sözlükten (panelden düzenlenebilir metinler)
                for a in ('Aranıyor', 'Sonuç bulunamadı. Başka bir kelime deneyin.', 'Ürünler',
                          'Arama şu an yapılamadı.', 'Bu kelimeyle rehber bulundu; tümünü görmek için Enter tuşuna basın.'):
                    k = C.get(a)
                    if k:
                        js = js.replace("'%s'" % a, "'%s'" % k.replace("'", "\\'")).replace('"%s"' % a, '"%s"' % k)
                # site içi arama: her dil kendi dizinini okur, "tümünü gör" o dilin arama sayfasına gider
                js = js.replace("fetch('/arama-dizini.json')", "fetch('/%s/arama-dizini.json')" % dil)
                # arama kutusunun formu, yazıları ve ekran okuyucu etiketleri
                js = js.replace('action="/arama/"', 'action="/%s/search/"' % dil)
                for et in ('Ne arıyorsunuz?', 'Ara', 'Aramayı kapat'):
                    k = C.get(et)
                    if k:
                        js = js.replace('aria-label="%s"' % et, 'aria-label="%s"' % k).replace('placeholder="%s"' % et, 'placeholder="%s"' % k)
                js = js.replace('/arama/?q=', '/%s/search/?q=' % dil)
                js = js.replace('<span>Ürünler</span>', '<span>%s</span>' % C.get('Ürünler', 'Ürünler'))
                js = js.replace("Tümünü gör ('+r.length+')", C.get('Tümünü gör', 'Tümünü gör').replace("'", "\\'") + " ('+r.length+')")
                # Türkçe ürünlere giden "çok satanlar" şeridi yabancı dilde yok
                a = js.find('var oc=null;')
                if a > 0:
                    b = js.find("}).observe(mn,{attributes:true,attributeFilter:['hidden']});", a)
                    js = js[:a] + js[b + len("}).observe(mn,{attributes:true,attributeFilter:['hidden']});"):]
                s2 = re.sub(r'<link id="gw-font"[^>]*>|<style id="gw-tema">.*?</style>|<style id="gw-rtl">.*?</style>|<style id="gw-dis">.*?</style>|<script id="gw-js">.*?</script>', '', s, flags=re.S)
                s2 = s2.replace('</head>', G.FONT + G.CSS + DIS_EK + (RTL_EK if dil in ('ar', 'fa', 'ur') else '') + '\n</head>', 1).replace('</body>', js + '\n</body>', 1)
                if 'class="gw-odeme"' not in s2:
                    s2 = s2.replace('<div class="wrap base">', '<div class="wrap base"><span class="gw-odeme"><b>VISA</b><b>Mastercard</b><b>TROY</b><span>%s</span></span>' % t('PayTR ile güvenli ödeme', dil), 1)
                if 'class="gw-sosyal"' not in s2:
                    sos = G.SOSYAL.replace('aria-label="E-posta"', 'aria-label="%s"' % t('E-posta', dil))
                    s2 = re.sub(r'(<footer>.*?info@istanbulprintlab\.com</p>)', lambda m: m.group(1) + sos, s2, count=1, flags=re.S)
                if s2 != s:
                    open(yol, 'w', encoding='utf-8').write(s2)
                    n += 1
    return n


def urun(dist):
    import glob
    import gw_urun as U
    n = 0
    for dil in DILLER:
        for p in glob.glob(os.path.join(dist, dil, '**', 'index.html'), recursive=True):
            s = open(p, encoding='utf-8').read()
            if '<body class="uf"' not in s or 'class="wrap pdp' not in s or 'id="gwu-css"' in s:
                continue
            s = re.sub(r'<p class="hs-kalite" style="[^"]*"', '<p class="hs-kalite"', s)  # Türkçedeki gibi açıklamanın altına taşınsın
            s, ok = U._donustur(s, None)
            if not ok:
                continue
            s = s.replace('<div class="gwu-acik"></div>', '')
            s = s.replace(' Özellikler<span class="gwu-arti"', ' %s<span class="gwu-arti"' % t('Özellikler', dil))
            # sipariş çerçevesi de Yeni yazı tipleriyle (sepet yalnız Türkçede; çerçeve dili IPL_DIL'den anlar)
            s = re.sub(r'(<iframe data-sp src="/%s/siparis/[a-z0-9-]+/\?gomulu=1)(")' % dil, r'\1&amp;gw=1\2', s, 1)
            js = U.JS
            for a in ('Önceki fotoğraf', 'Sonraki fotoğraf'):
                js = js.replace("'%s'" % a, "'%s'" % t(a, dil).replace("'", "\\'"))
            s = s.replace('</head>', U.CSS + '\n</head>', 1).replace('</body>', js + '\n</body>', 1)
            open(p, 'w', encoding='utf-8').write(s)
            n += 1
    return n


# ---- yabancı dil ana sayfası: Türkçedeki yeni (Yeni) ana sayfa düzeni ----
# Yabancı sayfaya özel bölümler (butik vitrin, İstanbul ziyareti, ülke kargo, o dilin Google yorumları)
# eski gövdeden alınır, yeni gövdeye taşınır; böylece ulke_kargo/yorum adımları yeniden çalıştırılmak zorunda kalmaz.
OZEL = ('butik', 'istanbul-ziyaret', 'kargo-ulkeler', 'google-yorumlar')


def _bolum(govde, kimlik):
    m = re.search(r'<section[^>]*\bid="%s".*?</section>\n?' % re.escape(kimlik), govde, re.S)
    return m.group(0) if m else ''


# koleksiyon kartlarındaki "X ₺'den başlayan / m²" yazısı: yurt dışı fiyatı (KDV hariç TL x1,2, KDV yok)
BIRIM = {'m²': dict(en='m²', de='m²', fr='m²', es='m²', it='m²', ru='м²', ar='م²', fa='مترمربع', ur='م²'),
         'metre': dict(en='metre', de='Meter', fr='mètre', es='metro', it='metro', ru='метр', ar='متر', fa='متر', ur='میٹر'),
         'tabaka': dict(en='sheet', de='Bogen', fr='feuille', es='hoja', it='foglio', ru='лист', ar='لوح', fa='ورق', ur='شیٹ'),
         'adet': dict(en='piece', de='Stück', fr='pièce', es='unidad', it='pezzo', ru='шт.', ar='قطعة', fa='عدد', ur='عدد')}


def _kol_fiyat(g, dil, carpan=1.2):
    import cok_dil as K

    def f(m):
        tl = float(m.group(1).replace('.', '').replace(',', '.')) * carpan
        birim = m.group(2)
        ek = (' / ' + BIRIM[birim][dil]) if birim in BIRIM else ''
        return ('<span class="kol-fiyat">%s<span class="tlp" dir="ltr" data-tl="%.2f">%s ₺</span>%s</span>'
                % (K.ONEK.get(dil, ''), tl, K._sayi(tl, dil), ek))
    # Türkçe kaynakta "<small>+ KDV</small>" vardır; yurt dışında KDV yok, o parça atılır
    g = re.sub(r'<span class="kol-fiyat">([\d.,]+) ₺(?:&#x27;|\')den başlayan\s*(?:<small\b.*?</small>)?\s*(?:/\s*([^<]*?))?\s*</span>', f, g, flags=re.S)

    def d(m):   # "den başlayan" olmayan sabit fiyatlı kartlar (hazır ürünler)
        tl = float(m.group(1).replace('.', '').replace(',', '.')) * carpan
        return ('<span class="kol-fiyat"><span class="tlp" dir="ltr" data-tl="%.2f">%s ₺</span></span>'
                % (tl, K._sayi(tl, dil)))
    return re.sub(r'<span class="kol-fiyat">([\d.,]+) ₺\s*(?:<small\b.*?</small>)?\s*</span>', d, g, flags=re.S)



def _yabanci_gorsel(s, dist):
    """Ürün görselini yabancı dil sürümüyle değiştirir — yalnız o dosyanın yabancı sürümü varsa.
    (Eskiden ürünün bir görseli yabancı klasöründe varsa o ürünün bütün görselleri yabancı yola
    çevriliyor, karşılığı olmayanlar kırık çıkıyordu.)"""
    kok = os.path.join(dist, 'img', 'urun', 'hazir', 'yabanci')

    def g(m):
        dosya = m.group(1)
        return ('/img/urun/hazir/yabanci/' + dosya) if os.path.exists(os.path.join(kok, dosya)) else m.group(0)

    return re.sub(r'/img/urun/hazir/([A-Za-z0-9._-]+\.(?:webp|jpg|jpeg|png))', g, s)


def ana(dist):
    """Türkçe ana sayfadaki yeni düzeni çevirip yabancı dil ana sayfalarına uygular."""
    import cok_dil as K
    tr = open(os.path.join(dist, 'index.html'), encoding='utf-8').read()
    if 'id="gwa-css"' not in tr:
        return 0
    a = tr.find('<main'); a = tr.find('>', a) + 1; b = tr.find('</main>', a)
    kaynak = tr[a:b]
    bas = ''.join(re.findall(r'<style id="(?:gwa-css|kol-css)">.*?</style>', tr, re.S))
    son = ''.join(re.findall(r'<script id="(?:gwa-js|kol-js)">.*?</script>', tr, re.S))
    harita = K._tr_en_haritasi(dist)
    for kod, yol in K.hazir_yollar().items():
        harita.setdefault('/%s/' % kod, '/en/%s/' % yol)
    import diller
    EN = K.sozluk('en')
    n = 0
    for dil in DILLER:
        p = os.path.join(dist, dil, 'index.html')
        if not os.path.exists(p):
            continue
        s = open(p, encoding='utf-8').read()
        if 'id="gwa-css"' in s or '<body class="uf"' not in s:
            continue
        C = EN if dil == 'en' else dict(EN, **K.sozluk(dil))
        ea = s.find('<main'); ea = s.find('>', ea) + 1; eb = s.find('</main>', ea)
        if ea <= 0 or eb < 0:
            continue
        eski = s[ea:eb]
        g = kaynak
        g = re.sub(r'<a class="ukart"[^>]*\sdata-yalniz-tr[^>]*>.*?</a>\n?', '', g, flags=re.S)
        g = K.yalniz_tr_temizle(g)
        # Türkçe müşteri yorumları yabancı sayfada gösterilmez: o dilin kendi (çevrildiği belirtilen)
        # Google yorumları bölümü eski gövdeden taşınır
        g = re.sub(r'<section class="wrap gwa-bolum"><div class="gwa-yorum".*?</section>\n?', '', g, flags=re.S)
        # yurt dışı fiyatları KDV'siz gösterilir: Türkçedeki "KDV dahildir" notu yabancı sayfada olmaz
        g = re.sub(r'<p class="(?:gwa-kdv|kol-kdv)"[^>]*>.*?</p>\n?', '', g, flags=re.S)
        g = re.sub(r'\s*Fiyatlarımıza KDV <span class="ayrk">dahildir<span class="ayr"[^>]*></span></span>\s*', ' ', g)
        g = g.replace('Fiyatlarımıza KDV dahildir. ', '').replace('Fiyatlarımıza KDV dahildir.', '')
        g = K.kart_fiyatlari(g, dil, C)
        g = K.cevir(g, C)
        g = _kol_fiyat(g, dil)
        g = K.one_cikan_fiyatlari(g)

        def bag(m):
            yalin, _, ek = m.group(2).partition('#')
            if yalin == '/hazir-urunler/':  # bu dilin koleksiyon sayfası hemen sonra üretilir
                return '%s="/%s/%s/"' % (m.group(1), dil, KOLEKSIYON['hazir-urunler'])
            if yalin in K.ESLE_YABANCI:
                h = K.ESLE_YABANCI[yalin]
                return '%s="%s"' % (m.group(1), h if diller.yalniz_en(h, dil) else h.replace('/en/', '/%s/' % dil, 1))
            if yalin in harita:
                h = harita[yalin]
                h = h if diller.yalniz_en(h, dil) else h.replace('/en/', '/%s/' % dil, 1)
                return '%s="%s%s"' % (m.group(1), h, ('#' + ek) if ek else '')
            if yalin == '/':
                return '%s="/%s/%s"' % (m.group(1), dil, ('#' + ek) if ek else '')
            return m.group(0)
        g = re.sub(r'(href)="(/[^"]*)"', bag, g)
        # Türkçe baskı koleksiyonunun yabancı dil karşılığı yok: aynı sayfadaki öne çıkan baskılar şeridine gider
        g = g.replace('href="/baski/"', 'href="/%s/#hizmetler"' % dil)
        g = g.replace("'/siparis/'+", "'/%s/siparis/'+" % dil)
        # yabancı sayfaya özel bölümler korunur
        vitrin = _bolum(eski, 'butik')
        if vitrin:
            g = g.replace('<section class="wrap gwa-bolum" id="hizmetler"', vitrin + '<section class="wrap gwa-bolum" id="hizmetler"', 1)
        tasi = ''.join(_bolum(eski, k) for k in OZEL[1:])
        if tasi:
            if '<section class="wrap" id="sss"' in g:
                g = g.replace('<section class="wrap" id="sss"', tasi + '<section class="wrap" id="sss"', 1)
            else:
                g += tasi
        s2 = s[:ea] + g + s[eb:]
        if 'id="gwa-css"' not in s2:
            s2 = s2.replace('</head>', bas + '\n</head>', 1)
        s2 = s2.replace('</body>', son + '\n</body>', 1)
        # ekran okuyucu etiketleri (slayt ve ürün okları) sayfanın dilinde olmalı
        for et in ('Önceki slayt', 'Sonraki slayt', 'Önceki ürünler', 'Sonraki ürünler'):
            s2 = s2.replace('aria-label="%s"' % et, 'aria-label="%s"' % t(et, dil))
        s2 = re.sub(r'aria-label="Slayt (\d+)"', lambda m: 'aria-label="%s %s"' % (t('Slayt', dil), m.group(1)), s2)
        open(p, 'w', encoding='utf-8').write(s2)
        n += 1
    return n


# ---- yabancı dil hazır ürün sayfaları: fiyat şeridi ve kırıntı yolu ----
BIRIM_ADET = {'en': 'piece', 'de': 'Stück', 'fr': 'pièce', 'es': 'unidad', 'it': 'pezzo',
              'ru': 'шт.', 'ar': 'قطعة', 'fa': 'عدد', 'ur': 'عدد'}


def hazir(dist, carpan=1.2):
    """Hazır ürünlerin yabancı dil sayfalarında fiyat yurt dışı fiyatıdır (KDV hariç TL x1,2, KDV yok)
    ve kırıntı yolundaki ürün adı ile 'hazır ürünler' bağlantısı o dile çevrilir."""
    import glob
    import cok_dil as K
    yollar = K.hazir_yollar()
    if not yollar:
        return 0
    EN = K.sozluk('en')
    n = 0
    for dil in DILLER:
        C = EN if dil == 'en' else dict(EN, **K.sozluk(dil))
        for kod, yol in yollar.items():
            yer = os.path.join(dist, dil, yol, 'index.html')
            if not os.path.exists(yer):
                continue
            s = open(yer, encoding='utf-8').read()

            onek = K.ONEK.get(dil, '')  # birden çok ölçüde "en düşük fiyattan başlar"

            def fiyat(m):
                tl = float(m.group(1).replace('.', '').replace(',', '.')) * carpan
                return ('<p class="hs-fiyat">%s<b><span class="tlp" dir="ltr" data-tl="%.2f">%s ₺</span></b> / %s'
                        % (onek if m.group(2) else '', tl, K._sayi(tl, dil), BIRIM_ADET.get(dil, 'piece')))
            s2 = re.sub(r'<p class="hs-fiyat"><b>([\d.,]+) ₺(&#x27;den|\'den)?</b>\s*\+ KDV\s*/ adet', fiyat, s, 1)

            def kisaca_fiyat(m):
                # "Kısaca" tablosundaki fiyat satırı da sayfanın üstündeki yurt dışı fiyatıyla aynı olmalı
                tl = float(m.group(1).replace('.', '').replace(',', '.')) * carpan
                return ('<td>%s<span class="tlp" dir="ltr" data-tl="%.2f">%s ₺</span> / %s</td>'
                        % (onek if m.group(2) else '', tl, K._sayi(tl, dil), BIRIM_ADET.get(dil, 'piece')))
            s2 = re.sub(r'<td>([\d.,]+) ₺(&#x27;den|\'den)? \+ KDV / adet</td>', kisaca_fiyat, s2, 1)
            # kırıntı yolu: hazır ürünler bağlantısı ve ürün adı
            s2 = s2.replace('href="/hazir-urunler/"', 'href="/%s/#hizmetler"' % dil)
            # betik çalışmazsa açılan sipariş bağlantısı da bu dilin paneline gitsin
            s2 = s2.replace('href="/siparis/%s/"' % kod, 'href="/%s/siparis/%s/"' % (dil, kod))
            # üzerinde Türkçe yazı olan ürün çizimi yabancı dillerde İngilizce yazılısıyla değişir
            # (yalnız o ürünün yabancı sürümü varsa; yoksa görsel aynı kalır)
            s2 = _yabanci_gorsel(s2, dist)

            def kirinti(m):
                ad = m.group(1).strip()
                return '/ %s</div>' % (C.get(ad) or ad)
            s2 = re.sub(r'/ ([^<>/]+)</div>', kirinti, s2, 1)
            if s2 != s:
                open(yer, 'w', encoding='utf-8').write(s2)
                n += 1
    return n


# ---- yabancı dil koleksiyon sayfaları ve yeni menü ----
KOLEKSIYON = {'baski': 'printing', 'hazir-urunler': 'ready-made-signs', 'tum-urunler': 'all-products'}

# koleksiyon betiği: ürün sayacı ve "N ürünü göster" düğmesi
SAYAC = {'en': ('products', 'Show %s products'), 'de': ('Produkte', '%s Produkte anzeigen'),
         'fr': ('produits', 'Afficher %s produits'), 'es': ('productos', 'Mostrar %s productos'),
         'it': ('prodotti', 'Mostra %s prodotti'), 'ru': ('товаров', 'Показать %s'),
         'ar': ('منتجًا', 'عرض %s'), 'fa': ('محصول', 'نمایش %s'), 'ur': ('مصنوعات', '%s دکھائیں')}


def _sayac(g, dil):
    bi, gos = SAYAC.get(dil, SAYAC['en'])
    eski = ("var bi=(gov&&gov.dataset.birim)||'ürün';if(say)say.textContent=n+' '+bi;"
            "var fs=document.querySelector('.kol-fsonuc');if(fs)fs.textContent=n+' '+(bi==='ürün'?'ürünü':'sonucu')+' göster';")
    yeni = ("var bi=%s;if(say)say.textContent=n+' '+bi;"
            "var fs=document.querySelector('.kol-fsonuc');if(fs)fs.textContent=%s.replace('%%s',n);"
            % (json.dumps(bi, ensure_ascii=False), json.dumps(gos, ensure_ascii=False)))
    return g.replace(eski, yeni)


def _harita(dist):
    """Türkçe yol -> yabancı dil yolu (İngilizce adresler; dil değiştirilerek kullanılır)"""
    import cok_dil as K
    h = K._tr_en_haritasi(dist)
    for kod, yol in K.hazir_yollar().items():
        h.setdefault('/%s/' % kod, '/en/%s/' % yol)
    for tr, yol in KOLEKSIYON.items():
        h['/%s/' % tr] = '/en/%s/' % yol
    return h


def _baglar(g, dil, harita):
    """sayfa içi bağlantıları o dilin karşılığına çevirir (sorgu ve çapa korunur)"""
    import cok_dil as K
    import diller

    def bag(m):
        yol = m.group(2)
        yalin = yol.split('?')[0].split('#')[0]
        ek = yol[len(yalin):]
        if yalin in K.ESLE_YABANCI:
            h = K.ESLE_YABANCI[yalin]
            return '%s="%s"' % (m.group(1), h if diller.yalniz_en(h, dil) else h.replace('/en/', '/%s/' % dil, 1))
        if yalin in harita:
            h = harita[yalin]
            h = h if diller.yalniz_en(h, dil) else h.replace('/en/', '/%s/' % dil, 1)
            return '%s="%s%s"' % (m.group(1), h, ek)
        if yalin == '/':
            return '%s="/%s/%s"' % (m.group(1), dil, ek)
        return m.group(0)
    return re.sub(r'(href)="(/[^"]*)"', bag, g)


DIL_KOD = {'en': 'EN', 'de': 'DE', 'fr': 'FR', 'es': 'ES', 'it': 'IT', 'ru': 'RU', 'ar': 'AR', 'fa': 'FA', 'ur': 'UR'}


def _dilsec(g, dil, yol_tr='/', yol_dil=None, kalip=None):
    """Dil seçici: Türkçe kaynaktan geldiği için üstte 'Türkçe' yazar; bu dile çevrilir."""
    m = re.search(r'<details class="dilsec">.*?</details>', g, re.S)
    if not m:
        return g
    blok = m.group(0)
    adlar = dict(re.findall(r'<a href="[^"]*" hreflang="([a-z]{2})"[^>]*>([^<]+)</a>', blok))
    ad = adlar.get(dil, dil.upper())
    yeni = blok
    yeni = re.sub(r'(<span class="ad"[^>]*>)[^<]*(</span>)', lambda x: x.group(1) + ad + x.group(2), yeni, 1)
    yeni = re.sub(r'(<span class="kod"[^>]*>)[^<]*(</span>)', lambda x: x.group(1) + DIL_KOD.get(dil, dil.upper()) + x.group(2), yeni, 1)
    yeni = yeni.replace(' aria-current="true"', '')

    def ba(x):
        kod = x.group(2)
        if kod == 'tr':
            hedef = yol_tr
        elif kod == dil:
            hedef = yol_dil or '/%s/' % dil
        elif kalip:
            hedef = kalip % kod
        else:
            hedef = x.group(1)
        im = ' aria-current="true"' if kod == dil else ''
        return '<a href="%s" hreflang="%s" lang="%s"%s' % (hedef, kod, kod, im)
    yeni = re.sub(r'<a href="([^"]*)" hreflang="([a-z]{2})" lang="[a-z]{2}"', ba, yeni)
    return g[:m.start()] + yeni + g[m.end():]


def _takvim_karti(g):
    """2027 takvimi yabancı dillerde sitede satılmaz (sipariş WhatsApp/teklif): kart fiyatsız ve indirimsiz görünür."""
    def f(m):
        a = re.sub(r'<em [^>]*ukart-kmp[^>]*>.*?</em>', '', m.group(0), flags=re.S)
        a = re.sub(r'data-fiyat="[^"]*"', 'data-fiyat="0"', a, count=1)
        a = re.sub(r'<span class="kol-fiyat">.*?</span>(?=(?:<span class="kol-not">[^<]*</span>)?</a>)', '<span class="kol-fiyat">Ürünleri inceleyin</span>', a, count=1, flags=re.S)
        a = re.sub(r'<span class="kol-not">[^<]*</span>', '', a)
        return a
    return re.sub(r'<a class="kol-kart" href="/2027-ajanda-takvim/".*?</a>', f, g, flags=re.S)


def _yabanci_parca(g, dil, C, harita, fiyat=True, yol_tr='/', yol_dil=None, kalip=None):
    """Türkçe bir parçayı o dile çevirir: Türkçeye özel bağlantılar, KDV notu, fiyatlar, bağlantılar"""
    import cok_dil as K
    g = re.sub(r'<a class="ukart"[^>]*\sdata-yalniz-tr[^>]*>.*?</a>\n?', '', g, flags=re.S)
    g = K.yalniz_tr_temizle(g)
    g = _takvim_karti(g)
    g = re.sub(r'<p class="(?:gwa-kdv|kol-kdv)"[^>]*>.*?</p>\n?', '', g, flags=re.S)
    g = re.sub(r'\s*Fiyatlarımıza KDV <span class="ayrk">dahildir<span class="ayr"[^>]*></span></span>\s*', ' ', g)
    g = g.replace('Fiyatlarımıza KDV dahildir. Başlangıç fiyatı.', 'Başlangıç fiyatı.')
    g = g.replace('Fiyatlarımıza KDV dahildir. ', '').replace('Fiyatlarımıza KDV dahildir.', '')
    if fiyat:
        g = _kol_fiyat(g, dil)
    g = K.cevir(g, C)
    if fiyat:
        g = K.one_cikan_fiyatlari(g)
    g = _baglar(g, dil, harita)
    g = g.replace("'/siparis/'+", "'/%s/siparis/'+" % dil)
    g = _dilsec(g, dil, yol_tr, yol_dil, kalip)
    return g


def arama_sayfasi(dist, diller_yon=None):
    """Türkçe /arama/ sayfasının yabancı dil sürümleri: /<dil>/search/ (noindex, site haritasına eklenmez)."""
    import cok_dil as K
    kaynak = os.path.join(dist, 'arama', 'index.html')
    if not os.path.exists(kaynak):
        return 0
    harita = _harita(dist)
    EN = K.sozluk('en')
    YON = dict(diller_yon or {})
    n = 0
    for dil in DILLER:
        C = EN if dil == 'en' else dict(EN, **K.sozluk(dil))
        yon = YON.get(dil, 'rtl' if dil in ('ar', 'fa', 'ur') else 'ltr')
        s = open(kaynak, encoding='utf-8').read()
        s = _yabanci_parca(s, dil, C, harita, yol_tr='/arama/', yol_dil='/%s/search/' % dil, kalip='/%s/search/')
        s = re.sub(r'<html lang="tr"', '<html lang="%s" dir="%s"' % (dil, yon), s, count=1)
        s = s.replace('<head>', '<head>\n<script>window.IPL_DIL=%s;</script>' % ('"%s"' % dil), 1)
        s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', s)
        # kanonik, og:url ve og:title Türkçe /arama/ sayfasını gösteriyordu; kendi sayfasına çevrilir
        kendi = 'https://www.istanbulprintlab.com/%s/search/' % dil
        s = s.replace('<link rel="canonical" href="https://www.istanbulprintlab.com/arama/">',
                      '<link rel="canonical" href="%s">' % kendi)
        s = s.replace('<meta property="og:url" content="https://www.istanbulprintlab.com/arama/">',
                      '<meta property="og:url" content="%s">' % kendi)
        if C.get('Arama'):
            s = s.replace('<meta property="og:title" content="Arama | IstanbulPrintLab">',
                          '<meta property="og:title" content="%s | IstanbulPrintLab">' % C['Arama'])
        s = s.replace('<meta property="og:locale" content="tr_TR">',
                      '<meta property="og:locale" content="%s">' % YEREL.get(dil, dil))
        hedef = os.path.join(dist, dil, 'search')
        os.makedirs(hedef, exist_ok=True)
        open(os.path.join(hedef, 'index.html'), 'w', encoding='utf-8').write(s)
        n += 1
    return n


def koleksiyon(dist, diller_yon=None):
    """Türkçe koleksiyon sayfalarının (baskı, hazır ürünler, tüm ürünler) yabancı dil sürümleri"""
    import glob
    import cok_dil as K
    import diller
    harita = _harita(dist)
    EN = K.sozluk('en')
    YON = dict(diller_yon or {})
    n = 0
    for dil in DILLER:
        C = EN if dil == 'en' else dict(EN, **K.sozluk(dil))
        yon = YON.get(dil, 'rtl' if dil in ('ar', 'fa', 'ur') else 'ltr')
        for tr, yol in KOLEKSIYON.items():
            kaynak = os.path.join(dist, tr, 'index.html')
            if not os.path.exists(kaynak):
                continue
            s = open(kaynak, encoding='utf-8').read()
            s = _yabanci_parca(s, dil, C, harita, yol_tr='/%s/' % tr, yol_dil='/%s/%s/' % (dil, yol), kalip='/%%s/%s/' % yol)
            s = _sayac(s, dil)
            # sayacın sayfadaki ilk değeri de ('37 ürün') o dilde yazılır; betik sonra güncelliyor
            s = re.sub(r'(<span class="kol-say"[^>]*>)(\d+) ürün</span>',
                       lambda m: '%s%s %s</span>' % (m.group(1), m.group(2), SAYAC.get(dil, SAYAC['en'])[0]), s, count=1)
            s = _yabanci_gorsel(s, dist)
            # kırıntı yolundaki son başlık
            s = re.sub(r'/ ([^<>/]+)</div>', lambda m: '/ %s</div>' % (C.get(m.group(1).strip()) or m.group(1).strip()), s, 1)
            s = re.sub(r'<html lang="tr"', '<html lang="%s" dir="%s"' % (dil, yon), s, count=1)
            s = s.replace('<head>', '<head>\n<script>window.IPL_DIL=%s;</script>' % ('"%s"' % dil), 1)
            s = s.replace('href="%s/%s/"' % (K.SITE, tr), 'href="%s/%s/%s/"' % (K.SITE, dil, yol))
            s = s.replace('content="%s/%s/"' % (K.SITE, tr), 'content="%s/%s/%s/"' % (K.SITE, dil, yol))
            s = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?', '', s)
            s = s.replace('</head>', '<link rel="alternate" hreflang="tr" href="%s/%s/">\n</head>' % (K.SITE, tr), 1)
            if yon == 'rtl':
                # "içeriğe geç" bağlantısı soldan -9999px ile gizleniyor; RTL'de bu, sayfayı
                # yatayda 10.000 px taşırıp içeriği görünür alanın dışına itiyordu (yukarı gizlenir)
                s = s.replace('style="position:absolute;left:-9999px;top:8px" onfocus="this.style.left=\'8px\'" onblur="this.style.left=\'-9999px\'"',
                              'style="position:absolute;inset-inline-start:8px;top:-9999px" onfocus="this.style.top=\'8px\'" onblur="this.style.top=\'-9999px\'"', 1)
            if 'data-tl' in s and 'ForexSelling' not in s:
                s = s.replace('</body>', K.FX_JS + '</body>', 1)
            hedef = os.path.join(dist, dil, yol, 'index.html')
            os.makedirs(os.path.dirname(hedef), exist_ok=True)
            open(hedef, 'w', encoding='utf-8').write(s)
            n += 1
    return n


def menu(dist):
    """Türkçedeki yeni üst menüyü (ve telefon menüsünü) yabancı dil sayfalarına taşır"""
    import glob
    import cok_dil as K
    tr = open(os.path.join(dist, 'index.html'), encoding='utf-8').read()
    hm = re.search(r'<header class="site".*?</header>', tr, re.S)
    mm = re.search(r'<div id="mobileNav".*?</div>\s*</div>\s*</div>', tr, re.S)
    if not hm:
        return 0
    harita = _harita(dist)
    EN = K.sozluk('en')
    n = 0
    for dil in DILLER:
        C = EN if dil == 'en' else dict(EN, **K.sozluk(dil))
        yeni = _yabanci_parca(hm.group(0), dil, C, harita, fiyat=False)
        # sepet ve arama yalnız Türkçede
        yeni = re.sub(r'<a[^>]*href="/sepet/"[^>]*>.*?</a>\n?', '', yeni, flags=re.S)
        yeni = re.sub(r'<a[^>]*href="/arama/"[^>]*>.*?</a>\n?', '', yeni, flags=re.S)
        ymm = _yabanci_parca(mm.group(0), dil, C, harita, fiyat=False) if mm else ''
        hazir_adres = '/%s/%s/' % (dil, KOLEKSIYON['hazir-urunler'])
        hazir_bag = '<a href="%s">%s</a>' % (hazir_adres, C.get('Hazır ürünler', 'Ready-made products')) if os.path.exists(os.path.join(dist, dil, KOLEKSIYON['hazir-urunler'])) else ''
        for yer in glob.glob(os.path.join(dist, dil, '**', 'index.html'), recursive=True):
            s = open(yer, encoding='utf-8').read()
            f = s.find('<footer')  # sayfa altındaki ilk listenin başına "Hazır ürünler"
            if f > 0 and hazir_bag and 'href="%s"' % hazir_adres not in s[f:]:
                y = re.sub(r'(<nav[^>]*><b[^>]*>[^<]*</b>)', lambda m: m.group(1) + hazir_bag, s[f:], count=1)
                if y != s[f:]:
                    s = s[:f] + y
                    open(yer, 'w', encoding='utf-8').write(s)
            if '<body class="uf"' not in s:
                continue
            e = re.search(r'<header class="site".*?</header>', s, re.S)
            if not e:
                continue
            s2 = s[:e.start()] + yeni + s[e.end():]
            if ymm:
                em = re.search(r'<div id="mobileNav".*?</div>\s*</div>\s*</div>', s2, re.S)
                if em:
                    s2 = s2[:em.start()] + ymm + s2[em.end():]
            if s2 != s:
                open(yer, 'w', encoding='utf-8').write(s2)
                n += 1
    return n


def site_haritasi(dist):
    """Koleksiyon sayfalarının yabancı dil adreslerini site haritasına hreflang olarak ekler."""
    import cok_dil as K
    yer = os.path.join(dist, 'sitemap.xml')
    if not os.path.exists(yer):
        return 0
    s = open(yer, encoding='utf-8').read()
    n = 0
    for tr, yol in KOLEKSIYON.items():
        loc = '%s/%s/' % (K.SITE, tr)
        m = re.search(r'<url><loc>%s</loc>.*?</url>' % re.escape(loc), s, re.S)
        if not m or '/%s/' % yol in m.group(0):
            continue
        diller = [d for d in DILLER if os.path.exists(os.path.join(dist, d, yol, 'index.html'))]
        ek = ''.join('<xhtml:link rel="alternate" hreflang="%s" href="%s/%s/%s/"/>' % (d, K.SITE, d, yol)
                     for d in diller)
        s = s[:m.end() - len('</url>')] + ek + s[m.end() - len('</url>'):]
        # her dilin sayfası haritada kendi <loc> satırıyla da yer alsın
        hepsi = ('<xhtml:link rel="alternate" hreflang="tr" href="%s"/>' % loc) + ek + \
                ('<xhtml:link rel="alternate" hreflang="x-default" href="%s"/>' % loc)
        yeni = ''.join('  <url><loc>%s/%s/%s/</loc><changefreq>weekly</changefreq><priority>0.6</priority>%s</url>\n'
                       % (K.SITE, d, yol, hepsi)
                       for d in diller if ('<loc>%s/%s/%s/</loc>' % (K.SITE, d, yol)) not in s)
        if yeni:
            s = s.replace('</urlset>', yeni + '</urlset>')
        n += 1
    if n:
        open(yer, 'w', encoding='utf-8').write(s)
    return n

YEREL = {'en': 'en_US', 'de': 'de_DE', 'fr': 'fr_FR', 'es': 'es_ES', 'it': 'it_IT', 'ru': 'ru_RU', 'ar': 'ar_AR', 'fa': 'fa_IR', 'ur': 'ur_PK'}

ETIKET = ('Gerçek işlerimizden', 'Tabaka yerleşimi', 'Rulo yerleşimi', 'Ara', 'Aramayı kapat', 'Ne arıyorsunuz?')

# Sayfa gövdesinde ve betiklerinde ziyaretçinin gördüğü Türkçe metinler. Uzun olan önce gelir ki
# kısa olan uzunun içini bozmasın. Sözlükte karşılığı yoksa o metne dokunulmaz.
METIN = ('Seçimleriniz tamam. Sepete ekleyip diğer ürünlerinizle birlikte tek seferde ödeyebilirsiniz.',
         'Tabelanın yan görünüşü: toz boyalı alüminyum gövde ve duvar braketi',
         'Yuvarlak bayrak tabela 40 cm, dükkân cephesine takılırken',
         'Seçimleriniz tamam. Ödemenizi hemen yapabilirsiniz.',
         'Kutusundan çıkan set: tabela, braket ve ahşap vidaları',
         'Rengi ve üzerinde ne yazacağını seçin.',
         'Rengi seçip onay kutusunu işaretleyin.',
         'Bilgilerinizi yazıp onay kutusunu işaretleyin.',
         'Beyaz yuvarlak bayrak tabela, duvara takılı',
         'Bina cephesinde yuvarlak bayrak tabela',
         ': önceki fotoğraf',
         ': sonraki fotoğraf',
         "WhatsApp'tan sor",
         'Bu kelimeyle rehber bulundu; tümünü görmek için Enter tuşuna basın.',
         'Arama şu an yapılamadı. Sayfayı yenileyin.',
         'Sonuç bulunamadı. Başka bir kelimeyle deneyin ya da',
         'Sonuç bulunamadı. Başka bir kelime deneyin.',
         'IstanbulPrintLab ürünlerinde arama.',
         'Aramak istediğiniz ürünü yazın.',
         'Bu seçimlere uyan sonuç yok.',
         'Bu seçimlere uyan ürün yok.',
         'Ürün ara, ör. sticker, branda, cam',
         'Arama şu an yapılamadı.',
         'Ölçü gönderin, teklif alın',
         'Uygulama ve projeler',
         'Filtreleri temizleyin',
         "WhatsApp'tan yazın",
         'Tüm baskı ürünleri',
         'Fiyat için dokunun',
         'Devamını göster',
         'Daha az göster',
         'Ada göre, A–Z',
         'Ada göre, Z–A',
         'Hazır ürünler',
         'En alakalı',
         'Rehberler',
         'Aranıyor')


def _koru(s):
    """data-ipl çeviri verisi ve JSON-LD Türkçe kaynak metni taşır; çeviriden korunur."""
    sakla = []

    def al(m):
        sakla.append(m.group(0))
        return '\x00%d\x00' % (len(sakla) - 1)
    s = re.sub(r'data-ipl="[^"]*"', al, s)
    s = re.sub(r'<script type="application/ld\+json">.*?</script>', al, s, flags=re.S)
    return s, sakla


def _geri(s, sakla):
    for i, v in enumerate(sakla):
        s = s.replace('\x00%d\x00' % i, v)
    return s


RENK_AD = ('Beyaz', 'Siyah', 'Pembe')
# yalnız renk listesinden oluşan metinlerde çevrilenler (ör. "Siyah, Pirinç" ya da "Pirinç ray, siyah harf / ...")
RENK_LISTE = ('Pirinç ray, siyah harf', 'Siyah ray, siyah harf', 'Siyah ray, pirinç harf', 'Siyah ray, ahşap harf', 'Siyah ray, beyaz harf',
              'Beyaz ray, ahşap harf', 'Beyaz ray, beyaz harf', 'Siyah harf, beyaz ray', 'Beyaz harf, siyah ray',
              'Beyaz', 'Siyah', 'Pembe', 'Adaçayı', 'Adaçayı (yalnız 30×30 cm)', 'Mavi', 'Pirinç', 'Ceviz', 'Meşe')
try:  # panelden eklenen yeni renk adları da çevrilir (çevirisi content/ceviriler.json'da)
    with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'siparis', 'src', 'fiyatlar.json'), encoding='utf-8') as _f:
        _EK = {r for u in json.load(_f)['urunler'].values() if u.get('tur') == 'hazir' for r in (u.get('renkler') or []) if isinstance(r, str)}
except Exception:
    _EK = set()
RENK_LISTE = tuple(sorted(set(RENK_LISTE) | _EK, key=lambda r: -len(r)))
_RL = '(?:%s)' % '|'.join(map(re.escape, RENK_LISTE))


def _renk_cevir(s, C):
    """Renk adlarını yalnız görünen metinde (etiket ve >metin< arası) çevirir.
    Sipariş yapılandırmasındaki ve betikteki renk değerleri Türkçe kalır; sipariş kaydı atölyede okunacak."""
    kars = [(r, C[r]) for r in RENK_AD if C.get(r)]
    if not kars:
        return s

    def cev(t):
        if re.fullmatch(r'\s*%s(?:(?:, | / )%s)*\s*' % (_RL, _RL), t):
            return re.sub(_RL, lambda m: C.get(m.group(0)) or m.group(0), t)
        for r, k in kars:
            t = re.sub(r'(?<![0-9A-Za-zÇĞİÖŞÜçğıöşü])%s(?![0-9A-Za-zÇĞİÖŞÜçğıöşü])' % r, k.replace('\\', '\\\\'), t)
        return t

    parca = re.split(r'(<script\b.*?</script>|<style\b.*?</style>)', s, flags=re.S)
    for i in range(0, len(parca), 2):  # betik ve stil dışındaki bölümler
        parca[i] = re.sub(r'>([^<>]+)<', lambda m: '>' + cev(m.group(1)) + '<', parca[i])
        parca[i] = re.sub(r'(aria-label|alt|title)="([^"]*)"', lambda m: '%s="%s"' % (m.group(1), cev(m.group(2))), parca[i])
    return ''.join(parca)


def etiketleri_cevir(dist):
    """Yabancı sayfalarda kalan ekran okuyucu etiketlerini (aria-label, placeholder) sayfanın diline çevirir."""
    import cok_dil as K
    EN = K.sozluk('en')
    n = 0
    for dil in DILLER:
        kok = os.path.join(dist, dil)
        if not os.path.isdir(kok):
            continue
        C = EN if dil == 'en' else dict(EN, **K.sozluk(dil))
        kes = C.get('kesim şablonu')
        for yol, _k, dosyalar in os.walk(kok):
            for ad in dosyalar:
                if not ad.endswith('.html'):
                    continue
                f = os.path.join(yol, ad)
                s = open(f, encoding='utf-8').read(); o = s
                s, sakla = _koru(s)
                # kart ok düğmelerinin etiketi "<ürün adı>: önceki fotoğraf" biçiminde kuruluyor;
                # sondaki parça aşağıda çevriliyor ama ürün adı Türkçe kalıyordu
                s = re.sub(r'aria-label="([^"]+?): (önceki|sonraki) fotoğraf"',
                           lambda m: 'aria-label="%s: %s fotoğraf"' % (C.get(html.unescape(m.group(1))) or m.group(1), m.group(2)), s)
                for mt in METIN:
                    k = C.get(mt)
                    if k:
                        s = s.replace(mt, k)
                s = _renk_cevir(s, C)
                # betikteki değişken metinler: sepet, menü geri düğmesi, sonuç sayacı
                if C.get('Sepet') and C.get('ürün'):
                    s = s.replace("n?'Sepet, '+n+' ürün':'Sepet'", "n?'%s, '+n+' %s':'%s'" % (C['Sepet'], C['ürün'], C['Sepet']))
                if C.get('Geri'):
                    s = s.replace("' Geri</button>'", "' %s</button>'" % C['Geri'])
                    s = s.replace("+' Geri</button>", "+' %s</button>" % C['Geri'])
                if C.get('Arama'):
                    s = s.replace("aria-label','Arama'", "aria-label','%s'" % C['Arama'])
                if C.get('ürün'):
                    s = s.replace("dataset.birim)||'ürün'", "dataset.birim)||'%s'" % C['ürün'])
                    s = s.replace('data-birim="ürün"', 'data-birim="%s"' % C.get('Ürünler', C['ürün']))
                if C.get('Sonuçlar'):
                    s = s.replace('data-birim="sonuç"', 'data-birim="%s"' % C['Sonuçlar'])
                # sayaç da etiket biçiminde: "Ergebnisse: 5"
                s = s.replace("if(say)say.textContent=n+' '+bi;", "if(say)say.textContent=bi+': '+n;")
                # arama sayfasının statik başlığı ve kırıntı yolu
                if C.get('Arama'):
                    s = s.replace('<title>Arama | IstanbulPrintLab</title>', '<title>%s | IstanbulPrintLab</title>' % C['Arama'])
                    s = s.replace('</a> / Arama</div>', '</a> / %s</div>' % C['Arama'])
                # arama sonuç sayfasının başlığı ve sonuç satırı
                if C.get('arama sonuçları'):
                    s = s.replace('\'"\'+q+\'" araması | IstanbulPrintLab\'', '\'"\'+q+\'" — %s | IstanbulPrintLab\'' % C['arama sonuçları'])
                s = s.replace('\'"\'+q+\'" için \'+parca.join(\', \')+\' bulundu.\'', '\'"\'+q+\'" — \'+parca.join(\', \')')
                # sayım: "Produkte: 4" biçimi — Rusça ve Arapçada sayıya göre çekim sorunu çıkmasın
                for tr_k, sayi, etiket in (("nu+' ürün'", 'nu', 'Ürünler'), ("ny+' uygulama'", 'ny', 'Uygulama ve projeler'),
                                           ("g.length+' rehber'", 'g.length', 'Rehberler')):
                    if C.get(etiket):
                        s = s.replace(tr_k, "'%s: '+%s" % (C[etiket], sayi))
                if C.get('sonucu göster'):
                    s = s.replace("n+' '+(bi==='ürün'?'ürünü':'sonucu')+' göster'", "'%s ('+n+')'" % C['sonucu göster'])
                # arama düğmesi: her dilin kendi sonuç sayfasına (eski gizleme kararı kalktı)
                if 'class="iconbtn gw-ara-btn"' not in s and C.get('Ara'):
                    m = re.search(r'(<a href="/%s/order-status/" class="iconbtn[^"]*"[^>]*>.*?</a>)' % dil, s, re.S)
                    if m:
                        dugme = ('<a href="/%s/search/" class="iconbtn gw-ara-btn" aria-label="%s">'
                                 '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" '
                                 'stroke="currentColor" stroke-width="1.5" stroke-linecap="round">'
                                 '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg></a>'
                                 % (dil, C['Ara']))
                        s = s[:m.end(1)] + dugme + s[m.end(1):]
                # paylaşım dili: yabancı sayfada tr_TR kalmamalı
                if YEREL.get(dil):
                    s = s.replace('<meta property="og:locale" content="tr_TR">',
                                  '<meta property="og:locale" content="%s">' % YEREL[dil])
                s = _geri(s, sakla)
                for et in ETIKET:
                    k = C.get(et)
                    if k:
                        s = s.replace('aria-label="%s"' % et, 'aria-label="%s"' % k)
                        s = s.replace('placeholder="%s"' % et, 'placeholder="%s"' % k)
                if kes:
                    s = s.replace('mm kesim şablonu', 'mm %s' % kes)
                if s != o:
                    open(f, 'w', encoding='utf-8').write(s); n += 1
    return n
