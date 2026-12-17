"""G&W düzeninin yabancı dil sayfalarına uygulanması (Aralık 2026, Karan Bey: "yabancı dil sayfaları yeni tasarıma").

Türkçe sayfalardaki tema (gw_tema) ve ürün sayfası düzeni (gw_urun) yabancı dil sayfalarına da uygulanır.
Yabancı dillerde Türkçe sitenin sepeti, araması ve "çok satanlar" şeridi yok (bunlar Türkçe ürünlere gider);
kargo dünyaya, ödeme ürün sayfasından doğrudan yapılır. Duyuru şeridi sayfanın kendi (çevrilmiş) şerit yazısını
ve dünyaya kargo / WhatsApp mesajını dönüşümlü gösterir.
"""
import os
import re

DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')

# Türkçe arayüz metni -> dil
T = {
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
          'body.uf .gw-ara-btn{display:none!important}'  # arama Türkçe ürünleri bulur; yabancı dilde gösterilmez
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
    n = 0
    for dil in DILLER:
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
            # sipariş çerçevesi de G&W yazı tipleriyle (sepet yalnız Türkçede; çerçeve dili IPL_DIL'den anlar)
            s = re.sub(r'(<iframe data-sp src="/%s/siparis/[a-z0-9-]+/\?gomulu=1)(")' % dil, r'\1&amp;gw=1\2', s, 1)
            js = U.JS
            for a in ('Önceki fotoğraf', 'Sonraki fotoğraf'):
                js = js.replace("'%s'" % a, "'%s'" % t(a, dil).replace("'", "\\'"))
            s = s.replace('</head>', U.CSS + '\n</head>', 1).replace('</body>', js + '\n</body>', 1)
            open(p, 'w', encoding='utf-8').write(s)
            n += 1
    return n
