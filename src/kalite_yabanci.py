"""Yabancı dil ürün sayfalarına, Türkçe sayfalardaki kalite satırının (hs-kalite) çevirisini ekler.
Türkçe kaynak: build.py hesap_seridi() içindeki kalite sözlüğü. Rehber makaleleri yalnız Türkçe olduğu için bağlantı yok."""
import glob, html, os, re

# yabancı sayfa adı -> Türkçe ürün anahtarı
SAYFA = {'printed-vinyl': 'folyo-baski', 'stickers': 'sticker-etiket-baski', 'banners': 'branda-baski',
         'poster-printing': 'afis-baski', 'mesh-banners': 'mesh-baski', 'one-way-vision': 'one-way-vision-baski',
         'posters-framed-prints': 'poster-baski', 'display-boards': 'foreks-baski', 'foam-boards': 'fotoblok-baski',
         'custom-wallpaper': 'duvar-kagidi-baski', 'kids-room-wallpaper': 'duvar-kagidi-baski',
         'cut-vinyl-lettering': 'folyo-yazi-kesim', 'uv-dtf-transfers': 'soguk-dtf-baski', 'office-window-film': 'ofis-cam-filmi'}

# her ürünün satırı parçalardan kurulur (UV DTF'de GREENGUARD yok: sertifika yalnız CS250 mürekkep için)
SIRA = {'folyo-baski': ['oracal3m', 'MUR', 'cjv', 'lam', 'yil7'],
        'sticker-etiket-baski': ['stk', 'oracal', 'MUR', 'lam', 'yil7'],
        'branda-baski': ['branda', 'MUR', 'yil3'],
        'afis-baski': ['afis', 'MUR', 'keskin'],
        'mesh-baski': ['mesh', 'MUR', 'uzak'],
        'one-way-vision-baski': ['GGic', 'net', 'owv', 'MUR', 'lam'],
        'poster-baski': ['renk', 'MUR', 'saten'],
        'foreks-baski': ['MUR', 'ince', 'levha', 'lam'],
        'fotoblok-baski': ['MUR', 'ince', 'levha', 'lam'],
        'duvar-kagidi-baski': ['GG', 'cocuk', 'MUR', 'pvc'],
        'folyo-yazi-kesim': ['kesimfolyo', 'kesim', 'bant'],
        'soguk-dtf-baski': ['uv', 'uvnet'],
        'ofis-cam-filmi': ['ofis', 'net']}

P = {
 'en': dict(MUR='original Mimaki ink from Japan', GG='GREENGUARD Gold certified, low-emission ink', GGic='Suitable for indoor spaces: GREENGUARD Gold certified, low-emission ink',
            oracal3m='Original Oracal vinyl (3M on request)', yil7='7 years outdoors when laminated, per Oracal data', cjv='printed on a Mimaki CJV200-160B', lam='Oracal Oraguard when laminated',
            stk='Mimaki CJV200-160B print-and-cut machine: even very fine text prints sharp', oracal='original Oracal vinyl',
            branda='Durable European banner material for outdoor use', yil3='in our experience, 3 years or more outdoors, depending on conditions',
            afis='Durable European banner material or economical blueback paper', keskin='sharp, legible text',
            mesh='Durable mesh banner that lets the wind through', uzak='legible from a distance', net='sharp print',
            owv='original Oracal one way vision', renk='Colour-managed printing for the closest match to your screen', saten='240 g/m² satin paper',
            ince='crisp detail, even in fine text', levha='premium-grade boards', cocuk="suitable for interiors, including children's rooms", pvc='PVC-free option',
            kesimfolyo='Original Oracal cutting vinyl (3M on request)', kesim='clean, precise cutting on a Mimaki', bant='application tape included',
            uv='Printed on a professional Mimaki UV DTF printer', uvnet='sharp results in small text and fine details',
            ofis='Printed films use original Mimaki ink from Japan: GREENGUARD Gold certified, low chemical emissions'),
 'de': dict(MUR='originale Mimaki-Tinte aus Japan', GG='GREENGUARD Gold zertifizierte, emissionsarme Tinte', GGic='Für Innenräume geeignet: GREENGUARD Gold zertifizierte, emissionsarme Tinte',
            oracal3m='Original Oracal-Folie (3M auf Anfrage)', yil7='laminiert laut Oracal 7 Jahre im Außenbereich', cjv='gedruckt auf einer Mimaki CJV200-160B', lam='bei Laminierung: Oracal Oraguard',
            stk='Mimaki CJV200-160B Druck- und Schneidemaschine: auch sehr feine Schrift wird scharf gedruckt', oracal='Originalfolie von Oracal',
            branda='Robustes europäisches Bannermaterial für den Außenbereich', yil3='nach unserer Erfahrung je nach Bedingungen 3 Jahre und länger im Freien',
            afis='Robustes europäisches Bannermaterial oder günstiges Blueback-Papier', keskin='scharfe, gut lesbare Schrift',
            mesh='Robustes, winddurchlässiges Mesh-Banner', uzak='auch aus der Ferne gut lesbar', net='scharfer Druck',
            owv='originale Oracal One-Way-Vision-Folie', renk='Farbkalibrierter Druck für die größtmögliche Nähe zur Bildschirmfarbe', saten='Satinpapier 240 g/m²',
            ince='auch feine Schrift scharf', levha='erstklassige Platten', cocuk='für Innenräume geeignet, auch für Kinderzimmer', pvc='PVC-freie Option',
            kesimfolyo='Original Oracal-Plotterfolie (3M auf Anfrage)', kesim='sauberer, präziser Schnitt auf einer Mimaki', bant='Übertragungsfolie inklusive',
            uv='Gedruckt auf einem professionellen Mimaki UV-DTF-Drucker', uvnet='scharfe Ergebnisse bei kleiner Schrift und feinen Details',
            ofis='Bedruckte Folien mit originaler Mimaki-Tinte aus Japan: GREENGUARD Gold zertifiziert, geringe chemische Emissionen'),
 'fr': dict(MUR="encre Mimaki d'origine importée du Japon", GG='Encre certifiée GREENGUARD Gold, à faibles émissions', GGic='Adaptée aux espaces intérieurs : encre certifiée GREENGUARD Gold, à faibles émissions',
            oracal3m="Vinyle Oracal d'origine (3M sur demande)", yil7='pelliculé : 7 ans en extérieur selon Oracal', cjv='imprimé sur une Mimaki CJV200-160B', lam='en cas de lamination : Oracal Oraguard',
            stk='Machine d’impression-découpe Mimaki CJV200-160B : même les textes très fins sont nets', oracal="vinyle Oracal d'origine",
            branda='Bâche européenne résistante pour l’extérieur', yil3='d’après notre expérience, 3 ans ou plus en extérieur selon les conditions',
            afis='Bâche européenne résistante ou papier blueback économique', keskin='textes nets et lisibles',
            mesh='Bâche microperforée résistante qui laisse passer le vent', uzak='lisible de loin', net='impression nette',
            owv="vitrophanie one way vision Oracal d'origine", renk='Impression calibrée pour la couleur la plus proche de votre écran', saten='papier satiné 240 g/m²',
            ince='net même pour les petits textes', levha='panneaux de première qualité', cocuk='adapté aux intérieurs, chambres d’enfants comprises', pvc='option sans PVC',
            kesimfolyo="Vinyle de découpe Oracal d'origine (3M sur demande)", kesim='découpe propre et précise sur Mimaki', bant='tape de transfert inclus',
            uv='Imprimé sur une imprimante Mimaki UV DTF professionnelle', uvnet='résultat net pour les petits textes et les détails fins',
            ofis="Films imprimés avec de l'encre Mimaki d'origine du Japon : certifiée GREENGUARD Gold, faibles émissions chimiques"),
 'es': dict(MUR='tinta Mimaki original importada de Japón', GG='Tinta con certificación GREENGUARD Gold y bajas emisiones', GGic='Apta para interiores: tinta con certificación GREENGUARD Gold y bajas emisiones',
            oracal3m='Vinilo Oracal original (3M bajo pedido)', yil7='laminado: 7 años en exterior según Oracal', cjv='impreso en una Mimaki CJV200-160B', lam='si se lamina: Oracal Oraguard',
            stk='Máquina de impresión y corte Mimaki CJV200-160B: incluso los textos muy finos salen nítidos', oracal='vinilo original Oracal',
            branda='Lona europea resistente para exteriores', yil3='según nuestra experiencia, 3 años o más en exterior, según las condiciones',
            afis='Lona europea resistente o papel blueback económico', keskin='textos nítidos y legibles',
            mesh='Lona microperforada resistente que deja pasar el viento', uzak='legible a distancia', net='impresión nítida',
            owv='vinilo one way vision original de Oracal', renk='Impresión con gestión del color para el color más cercano a su pantalla', saten='papel satinado de 240 g/m²',
            ince='nítido incluso en textos finos', levha='placas de primera calidad', cocuk='apto para interiores, incluidas habitaciones infantiles', pvc='opción sin PVC',
            kesimfolyo='Vinilo de corte Oracal original (3M bajo pedido)', kesim='corte limpio y preciso en Mimaki', bant='cinta de transferencia incluida',
            uv='Impreso en una impresora Mimaki UV DTF profesional', uvnet='resultado nítido en textos pequeños y detalles finos',
            ofis='Láminas impresas con tinta Mimaki original de Japón: certificación GREENGUARD Gold, bajas emisiones químicas'),
 'it': dict(MUR='inchiostro Mimaki originale importato dal Giappone', GG='Inchiostro certificato GREENGUARD Gold a basse emissioni', GGic='Adatto agli ambienti interni: inchiostro certificato GREENGUARD Gold a basse emissioni',
            oracal3m='Vinile Oracal originale (3M su richiesta)', yil7="laminato: 7 anni all'esterno secondo Oracal", cjv='stampato su una Mimaki CJV200-160B', lam='se laminato: Oracal Oraguard',
            stk='Macchina da stampa e taglio Mimaki CJV200-160B: anche i testi molto sottili risultano nitidi', oracal='vinile originale Oracal',
            branda='Telo europeo resistente per esterni', yil3='secondo la nostra esperienza, 3 anni o più all’aperto, a seconda delle condizioni',
            afis='Telo europeo resistente o carta blueback economica', keskin='testi nitidi e leggibili',
            mesh='Telo mesh resistente che lascia passare il vento', uzak='leggibile da lontano', net='stampa nitida',
            owv='pellicola one way vision originale Oracal', renk='Stampa con gestione colore per il colore più vicino al suo schermo', saten='carta satinata da 240 g/m²',
            ince='nitido anche nei testi sottili', levha='pannelli di prima qualità', cocuk='adatto agli interni, comprese le camerette', pvc='opzione senza PVC',
            kesimfolyo='Vinile da taglio Oracal originale (3M su richiesta)', kesim='taglio pulito e preciso su Mimaki', bant='nastro di trasferimento incluso',
            uv='Stampato su una stampante Mimaki UV DTF professionale', uvnet='risultato nitido nei testi piccoli e nei dettagli fini',
            ofis='Pellicole stampate con inchiostro Mimaki originale dal Giappone: certificato GREENGUARD Gold, basse emissioni chimiche'),
 'ru': dict(MUR='оригинальные чернила Mimaki из Японии', GG='Чернила с сертификатом GREENGUARD Gold и низким уровнем эмиссии', GGic='Подходит для помещений: чернила с сертификатом GREENGUARD Gold и низким уровнем эмиссии',
            oracal3m='Оригинальная плёнка Oracal (3M по запросу)', yil7='с ламинацией — 7 лет на улице по данным Oracal', cjv='печать на Mimaki CJV200-160B', lam='при ламинации — Oracal Oraguard',
            stk='Печатно-режущий плоттер Mimaki CJV200-160B: даже очень мелкий текст печатается чётко', oracal='оригинальная плёнка Oracal',
            branda='Прочный европейский баннер для улицы', yil3='по нашему опыту, 3 года и более на улице, в зависимости от условий',
            afis='Прочный европейский баннер или экономичная бумага blueback', keskin='чёткий, читаемый текст',
            mesh='Прочная баннерная сетка, пропускающая ветер', uzak='читается издалека', net='чёткая печать',
            owv='оригинальная перфорированная плёнка Oracal One Way Vision', renk='Печать с калибровкой цвета — максимально близко к цвету на экране', saten='сатиновая бумага 240 г/м²',
            ince='чётко даже в мелком тексте', levha='листы первого сорта', cocuk='подходит для помещений, включая детские комнаты', pvc='вариант без ПВХ',
            kesimfolyo='Оригинальная плоттерная плёнка Oracal (3M по запросу)', kesim='чистая, точная резка на Mimaki', bant='монтажная плёнка в комплекте',
            uv='Печать на профессиональном UV DTF-принтере Mimaki', uvnet='чёткий результат в мелком тексте и тонких деталях',
            ofis='Печатные плёнки с оригинальными чернилами Mimaki из Японии: сертификат GREENGUARD Gold, низкая химическая эмиссия'),
 'ar': dict(MUR='حبر Mimaki أصلي مستورد من اليابان', GG='حبر حاصل على شهادة GREENGUARD Gold ومنخفض الانبعاثات', GGic='مناسب للأماكن الداخلية: حبر حاصل على شهادة GREENGUARD Gold ومنخفض الانبعاثات',
            oracal3m='فينيل Oracal أصلي (3M عند الطلب)', yil7='مع التغليف: 7 سنوات في الخارج وفق بيانات Oracal', cjv='طباعة على Mimaki CJV200-160B', lam='عند التغليف: Oracal Oraguard',
            stk='آلة طباعة وقص Mimaki CJV200-160B: حتى النصوص الدقيقة جدًا تُطبع بوضوح', oracal='فينيل Oracal أصلي',
            branda='قماش بنر أوروبي متين للاستخدام الخارجي', yil3='بحسب خبرتنا، يدوم 3 سنوات أو أكثر في الخارج حسب الظروف',
            afis='قماش بنر أوروبي متين أو ورق blueback اقتصادي', keskin='نصوص واضحة وسهلة القراءة',
            mesh='بنر شبكي متين يسمح بمرور الرياح', uzak='مقروء من مسافة بعيدة', net='طباعة واضحة',
            owv='ملصق one way vision أصلي من Oracal', renk='طباعة بمعايرة الألوان لأقرب لون إلى ما تراه على الشاشة', saten='ورق ساتان 240 غ/م²',
            ince='واضح حتى في النصوص الدقيقة', levha='ألواح من الدرجة الأولى', cocuk='مناسب للأماكن الداخلية بما فيها غرف الأطفال', pvc='خيار خالٍ من PVC',
            kesimfolyo='فينيل قص Oracal أصلي (3M عند الطلب)', kesim='قص نظيف ودقيق على Mimaki', bant='شريط النقل مشمول',
            uv='مطبوع على طابعة Mimaki UV DTF احترافية', uvnet='نتيجة واضحة في النصوص الصغيرة والتفاصيل الدقيقة',
            ofis='أفلام مطبوعة بحبر Mimaki أصلي من اليابان: حاصل على شهادة GREENGUARD Gold وانبعاثات كيميائية منخفضة'),
 'fa': dict(MUR='جوهر اصل Mimaki وارداتی از ژاپن', GG='جوهر دارای گواهی GREENGUARD Gold با انتشار کم', GGic='مناسب فضاهای داخلی: جوهر دارای گواهی GREENGUARD Gold با انتشار کم',
            oracal3m='وینیل اصل Oracal \u200f(3M با استعلام)', yil7='با لمینت: ۷ سال در فضای باز طبق داده\u200cهای Oracal', cjv='چاپ با Mimaki CJV200-160B', lam='در صورت لمینت: Oracal Oraguard',
            stk='دستگاه چاپ و برش Mimaki CJV200-160B: حتی متن‌های بسیار ریز هم واضح چاپ می‌شوند', oracal='وینیل اصل Oracal',
            branda='بنر اروپایی بادوام برای فضای باز', yil3='بر اساس تجربهٔ ما، بسته به شرایط ۳ سال یا بیشتر در فضای باز',
            afis='بنر اروپایی بادوام یا کاغذ blueback اقتصادی', keskin='متن‌های واضح و خوانا',
            mesh='بنر مش بادوام که باد از آن عبور می‌کند', uzak='خوانا از فاصلهٔ دور', net='چاپ واضح',
            owv='برچسب one way vision اصل Oracal', renk='چاپ با کالیبراسیون رنگ برای نزدیک‌ترین رنگ به صفحه‌نمایش', saten='کاغذ ساتن ۲۴۰ گرم بر متر مربع',
            ince='واضح حتی در متن‌های ریز', levha='ورق‌های درجه یک', cocuk='مناسب فضاهای داخلی، از جمله اتاق کودک', pvc='گزینهٔ بدون PVC',
            kesimfolyo='وینیل برشی اصل Oracal \u200f(3M با استعلام)', kesim='برش تمیز و دقیق با Mimaki', bant='نوار انتقال همراه است',
            uv='چاپ با چاپگر حرفه‌ای UV DTF از Mimaki', uvnet='نتیجهٔ واضح در متن‌های کوچک و جزئیات ریز',
            ofis='فیلم‌های چاپی با جوهر اصل Mimaki از ژاپن: دارای گواهی GREENGUARD Gold، انتشار شیمیایی کم'),
 'ur': dict(MUR='جاپان سے درآمد شدہ اصلی Mimaki سیاہی', GG='GREENGUARD Gold سرٹیفائیڈ، کم اخراج والی سیاہی', GGic='اندرونی جگہوں کے لیے موزوں: GREENGUARD Gold سرٹیفائیڈ، کم اخراج والی سیاہی',
            oracal3m='اصلی Oracal وینائل (3M درخواست پر)', yil7='لیمینیشن کے ساتھ: Oracal کے مطابق باہر 7 سال', cjv='Mimaki CJV200-160B پر پرنٹ', lam='لیمینیشن کی صورت میں: Oracal Oraguard',
            stk='Mimaki CJV200-160B پرنٹ اور کٹ مشین: بہت باریک تحریر بھی صاف پرنٹ ہوتی ہے', oracal='اصلی Oracal وینائل',
            branda='بیرونی استعمال کے لیے پائیدار یورپی بینر میٹریل', yil3='ہمارے تجربے کے مطابق، حالات کے لحاظ سے باہر 3 سال یا اس سے زیادہ',
            afis='پائیدار یورپی بینر میٹریل یا کفایتی blueback کاغذ', keskin='صاف اور پڑھنے میں آسان تحریر',
            mesh='ہوا گزارنے والا پائیدار میش بینر', uzak='دور سے پڑھا جا سکے', net='صاف پرنٹ',
            owv='اصلی Oracal one way vision', renk='رنگوں کی کیلیبریشن کے ساتھ پرنٹ، اسکرین کے قریب ترین رنگ کے لیے', saten='240 گرام فی مربع میٹر ساٹن کاغذ',
            ince='باریک تحریر میں بھی صاف', levha='اعلیٰ درجے کے بورڈ', cocuk='بچوں کے کمروں سمیت اندرونی جگہوں کے لیے موزوں', pvc='PVC سے پاک آپشن',
            kesimfolyo='اصلی Oracal کٹنگ وینائل (3M درخواست پر)', kesim='Mimaki پر صاف اور درست کٹنگ', bant='ٹرانسفر ٹیپ شامل',
            uv='پروفیشنل Mimaki UV DTF پرنٹر پر پرنٹ', uvnet='چھوٹی تحریر اور باریک تفصیلات میں صاف نتیجہ',
            ofis='پرنٹ شدہ فلموں میں جاپان کی اصلی Mimaki سیاہی: GREENGUARD Gold سرٹیفائیڈ، کم کیمیائی اخراج'),
}

STIL = 'margin:12px 0 0;font-size:14px;line-height:1.45;padding:8px 12px;border-left:3px solid #3E5843;background:#FAF2E6;max-width:720px'


def satir(dil, anahtar):
    p = P[dil]
    s = ' · '.join(p[k] for k in SIRA[anahtar])
    return s[0].upper() + s[1:]


def ekle(dist):
    n = 0
    for dil in P:
        for sayfa, anahtar in SAYFA.items():
            f = '%s/%s/%s/index.html' % (dist, dil, sayfa)
            if not os.path.exists(f):
                continue
            s = open(f, encoding='utf-8').read()
            if 'class="hs-kalite"' in s:
                continue
            k = '<p class="hs-kalite" style="%s%s">%s</p>' % (STIL, ';border-left:0;border-right:3px solid #3E5843' if dil in ('ar', 'fa', 'ur') else '', html.escape(satir(dil, anahtar)))
            s2, m = re.subn(r'(<p class="lead"[^>]*>.*?</p>)', lambda mm: mm.group(1) + k, s, count=1, flags=re.S)
            if m:
                open(f, 'w', encoding='utf-8').write(s2)
                n += 1
    return n
