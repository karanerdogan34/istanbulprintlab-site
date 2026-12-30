# -*- coding: utf-8 -*-
"""Yabancı dil sayfalarında İngilizce kalan fotoğraf açıklamaları (ekran okuyucu ve görsel arama için)."""
import glob, html, re

DIL = ('de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')
T = {
 'mesh_bina': ('Mesh-Banner rund um ein Gebäude', 'Bâche mesh enveloppant un bâtiment', 'Lona microperforada que envuelve un edificio', 'Telo mesh che avvolge un edificio', 'Сетчатый баннер вокруг здания', 'بانر شبكي يلف مبنى', 'بنر مش دور یک ساختمان', 'عمارت کے گرد لپٹا ہوا میش بینر'),
 'mesh_cephe': ('Mesh-Banner an einer Baustellenfassade', 'Bâche mesh sur une façade en chantier', 'Lona microperforada en una fachada en obras', 'Telo mesh su una facciata in cantiere', 'Сетчатый баннер на фасаде стройки', 'بانر شبكي على واجهة قيد الإنشاء', 'بنر مش روی نمای در حال ساخت', 'زیرِ تعمیر عمارت کے سامنے میش بینر'),
 'orman': ('Dschungeltapete mit Tieren für ein Kinderzimmer, in drei nummerierten Bahnen gedruckt', 'Papier peint jungle avec animaux pour chambre d’enfant, imprimé en trois lés numérotés', 'Papel pintado de selva con animales para habitación infantil, impreso en tres tiras numeradas', 'Carta da parati giungla con animali per cameretta, stampata in tre teli numerati', 'Детские обои с джунглями и животными, напечатанные тремя пронумерованными полосами', 'ورق جدران لغرفة أطفال برسوم الغابة والحيوانات مطبوع في ثلاث لوحات مرقمة', 'کاغذ دیواری جنگل و حیوانات برای اتاق کودک، چاپ‌شده در سه قطعهٔ شماره‌دار', 'بچوں کے کمرے کے لیے جنگل اور جانوروں والا وال پیپر، تین نمبر شدہ حصوں میں چھپا ہوا'),
 'owv_cephe': ('One-Way-Vision-Folie an einer Glasfassade', 'Film one way vision sur une façade vitrée', 'Vinilo one way vision en una fachada de cristal', 'Pellicola one way vision su una facciata in vetro', 'Плёнка one way vision на стеклянном фасаде', 'فيلم رؤية أحادية الاتجاه على واجهة زجاجية', 'فیلم وان‌وی ویژن روی نمای شیشه‌ای', 'شیشے کے فرنٹ پر ون وے وژن فلم'),
 'owv_magaza': ('One-Way-Vision-Folie an einer Ladenfassade', 'Film one way vision sur une façade de magasin', 'Vinilo one way vision en la fachada de una tienda', 'Pellicola one way vision sulla facciata di un negozio', 'Плёнка one way vision на фасаде магазина', 'فيلم رؤية أحادية الاتجاه على واجهة متجر', 'فیلم وان‌وی ویژن روی نمای فروشگاه', 'دکان کے فرنٹ پر ون وے وژن فلم'),
 'owv_montaj': ('One-Way-Vision-Folie wird montiert', 'Pose d’un film one way vision', 'Instalación de vinilo one way vision', 'Posa della pellicola one way vision', 'Монтаж плёнки one way vision', 'تركيب فيلم الرؤية أحادية الاتجاه', 'نصب فیلم وان‌وی ویژن', 'ون وے وژن فلم لگائی جا رہی ہے'),
 'hastane': ('Bedruckte Folie an einer Krankenhausfassade', 'Habillage imprimé sur une façade d’hôpital', 'Revestimiento impreso en la fachada de un hospital', 'Rivestimento stampato sulla facciata di un ospedale', 'Печатная плёнка на фасаде больницы', 'تغطية مطبوعة على واجهة مستشفى', 'پوشش چاپی روی نمای بیمارستان', 'ہسپتال کے فرنٹ پر چھپی ہوئی فلم'),
 'rollup': ('Zwei in unserer Werkstatt gedruckte Roll-ups, 85 × 200 cm', 'Deux roll-up de 85 × 200 cm imprimés dans notre atelier', 'Dos roll-ups de 85 × 200 cm impresos en nuestro taller', 'Due roll-up 85 × 200 cm stampati nel nostro laboratorio', 'Два ролл-апа 85 × 200 см, напечатанные в нашей мастерской', 'لافتتا رول أب بمقاس 85 × 200 سم مطبوعتان في ورشتنا', 'دو رول‌آپ ۸۵ × ۲۰۰ سانتی‌متری چاپ‌شده در کارگاه ما', 'ہماری ورکشاپ میں چھپے 85 × 200 سینٹی میٹر کے دو رول اپ بینر'),
 'folyo_vitrin': ('Bedruckte Klebefolie an Schaufenstern', 'Vinyle adhésif imprimé sur des vitrines', 'Vinilo adhesivo impreso en escaparates', 'Vinile adesivo stampato su vetrine', 'Самоклеящаяся плёнка с печатью на витринах', 'فينيل لاصق مطبوع على واجهات متاجر', 'وینیل چسبی چاپی روی ویترین', 'دکان کے شیشوں پر چھپا ہوا چپکنے والا وائنل'),
 'folyo_avm': ('Bedruckte Folie an der Fassade eines Einkaufszentrums', 'Vinyle imprimé sur la façade d’un centre commercial', 'Vinilo impreso en la fachada de un centro comercial', 'Vinile stampato sulla facciata di un centro commerciale', 'Плёнка с печатью на фасаде торгового центра', 'فينيل مطبوع على واجهة مركز تسوق', 'وینیل چاپی روی نمای مرکز خرید', 'شاپنگ مال کے فرنٹ پر چھپا ہوا وائنل'),
 'otopark': ('Bedrucktes Banner an der Wand eines Parkhauses', 'Bâche imprimée le long du mur d’un parking', 'Lona impresa en la pared de un aparcamiento', 'Striscione stampato lungo la parete di un parcheggio', 'Баннер с печатью вдоль стены парковки', 'بانر مطبوع على جدار موقف سيارات', 'بنر چاپی روی دیوار پارکینگ', 'پارکنگ کی دیوار پر چھپا ہوا بینر'),
 'branda_montaj': ('Montage eines bedruckten Banners', 'Pose d’une bâche imprimée', 'Instalación de una lona impresa', 'Installazione di uno striscione stampato', 'Монтаж баннера с печатью', 'تركيب بانر مطبوع', 'نصب بنر چاپی', 'چھپے ہوئے بینر کی تنصیب'),
 'yol': ('Werbebanner am Straßenrand', 'Bâche publicitaire en bord de route', 'Lona publicitaria junto a la carretera', 'Striscione pubblicitario a bordo strada', 'Рекламный баннер у дороги', 'بانر إعلاني على جانب الطريق', 'بنر تبلیغاتی کنار جاده', 'سڑک کنارے اشتہاری بینر'),
 'santiye': ('Bauzaunbanner mit Projektvisualisierung', 'Bâche de palissade avec visuel du projet', 'Lona de valla de obra con la imagen del proyecto', 'Striscione da cantiere con l’immagine del progetto', 'Баннер на ограждении с изображением проекта', 'بانر سياج موقع بناء بصورة المشروع', 'بنر حصار کارگاه با تصویر پروژه', 'منصوبے کی تصویر والا تعمیراتی باڑ کا بینر'),
 'cerceve': ('Gerahmtes Banner an der Fassade eines Einkaufszentrums', 'Bâche imprimée encadrée sur la façade d’un centre commercial', 'Lona impresa enmarcada en la fachada de un centro comercial', 'Striscione incorniciato sulla facciata di un centro commerciale', 'Баннер в раме на фасаде торгового центра', 'بانر مطبوع بإطار على واجهة مركز تسوق', 'بنر چاپی قاب‌دار روی نمای مرکز خرید', 'شاپنگ مال کے فرنٹ پر فریم والا بینر'),
 'poster': ('Farbige Poster kommen aus unserem Mimaki-Drucker', 'Affiches en couleur à la sortie de notre imprimante Mimaki', 'Pósteres a todo color saliendo de nuestra impresora Mimaki', 'Poster a colori in uscita dalla nostra stampante Mimaki', 'Цветные постеры выходят из нашего принтера Mimaki', 'ملصقات ملونة تخرج من طابعة ميماكي لدينا', 'پوسترهای رنگی در حال خروج از چاپگر میماکی ما', 'ہمارے میماکی پرنٹر سے نکلتے رنگین پوسٹر'),
}
E = {  # İngilizce açıklama: (işin adı, çeviri)
 'Türk Telekom: mesh banner wrapped around a building': ('Türk Telekom', 'mesh_bina'),
 'İstasyon24: 8 × 6 m mesh banner on a construction facade': ('İstasyon24', 'mesh_cephe'),
 'Mesh banner on a construction facade': ('', 'mesh_cephe'),
 "Custom jungle wallpaper with animals designed for a child's room and printed in three numbered panels": ('', 'orman'),
 'Hospitadent: one way vision film on a glass facade': ('Hospitadent', 'owv_cephe'),
 'One way vision on a building facade': ('', 'owv_cephe'),
 'Medicana: printed covering on a hospital glass facade at dusk': ('Medicana', 'hastane'),
 'Printed covering on a hospital facade': ('', 'hastane'),
 'Mango: one way vision film on a store glass facade': ('Mango', 'owv_magaza'),
 'One way vision on a store facade': ('', 'owv_magaza'),
 'Doğa Koleji: one way vision film being installed on a glass facade': ('Doğa Koleji', 'owv_montaj'),
 'One way vision installation': ('', 'owv_montaj'),
 'Two 85 × 200 cm roll-up banners printed in our workshop': ('', 'rollup'),
 'Printed self-adhesive vinyl on shop windows': ('', 'folyo_vitrin'),
 'Printed vinyl on a shopfront window': ('', 'folyo_vitrin'),
 'Istanbul Shopping Fest: printed vinyl on a mall facade': ('Istanbul Shopping Fest', 'folyo_avm'),
 'Printed vinyl on a mall glass facade': ('', 'folyo_avm'),
 'Viaport Venezia car park: printed banner along the wall': ('Viaport Venezia', 'otopark'),
 'Printed banner along a car park wall': ('', 'otopark'),
 'İstasyon24 project: printed banner being installed': ('İstasyon24', 'branda_montaj'),
 'Printed banner installation': ('', 'branda_montaj'),
 'LC Waikiki: roadside advertising banner': ('LC Waikiki', 'yol'),
 'Roadside advertising banner': ('', 'yol'),
 'Acat Yapı A2 Residence: construction hoarding banner with project visual': ('Acat Yapı A2 Residence', 'santiye'),
 'Hoarding banner with project visual': ('', 'santiye'),
 'Olivium mall: framed printed banner, produced and installed': ('Olivium', 'cerceve'),
 'Framed printed banner on a mall facade': ('', 'cerceve'),
 'Full-colour posters coming off our Mimaki printer': ('', 'poster'),
}


def uygula(dist):
    n = 0
    for i, dil in enumerate(DIL):
        for f in glob.glob('%s/%s/**/index.html' % (dist, dil), recursive=True):
            s = o = open(f, encoding='utf-8').read()

            def d(m):
                # sağdan sola dillerde ölçülerin çevresine görünmez yön işaretleri konuyor; eşleştirirken yok sayılır
                k = re.sub('[\u2066\u2067\u2068\u2069\u200e\u200f]', '', html.unescape(m.group(2)))
                if k not in E:
                    return m.group(0)
                ad, t = E[k]
                return '%s="%s"' % (m.group(1), html.escape((ad + ': ' if ad else '') + T[t][i], quote=True))
            s = re.sub(r'\b(alt|data-alt|aria-label)="([^"]{15,})"', d, s)
            if s != o:
                open(f, 'w', encoding='utf-8').write(s); n += 1
    return n
