"""Yabancı ürün sayfalarında yurt dışı müşterisinin soruları: kargo, teslim süresi, gümrük, para birimi, dosya.

Metinler elle yazıldı (makine çevirisi değil). Kurallar site ile aynı: kargo ücreti siparişten sonra adrese göre bildirilir ve
ayrıca ödenir; sert levhalar kargoyla gönderilmez (Karan Bey, 24 Ara 2026); gümrük vergisi alıcıya aittir; kartla TRY, USD, EUR.
yabanci_urun.py bu soruları ürünün kendi sorularının altına ekler; FAQPage şeması görünen metinden kurulur.
"""
BASLIK = {'en': 'Frequently asked questions', 'de': 'Häufige Fragen', 'fr': 'Questions fréquentes', 'es': 'Preguntas frecuentes', 'it': 'Domande frequenti',
          'ru': 'Частые вопросы', 'ar': 'الأسئلة الشائعة', 'fa': 'پرسش‌های پرتکرار', 'ur': 'اکثر پوچھے جانے والے سوالات'}

LEVHA = ('display-boards', 'foam-boards', 'standing-cutouts')   # kargoyla gönderilmeyen ürünler
GUN3 = ('invitations',)                                          # 3 iş günü
TEKLIF = ('office-window-film',)                                 # fiyatı teklifle
# dosya sorusu yalnız ürünün kendi sorularında dosya bilgisi olmayan sayfalara eklenir
DOSYA = {'printed-vinyl': 'dosya', 'mesh-banners': 'dosya', 'one-way-vision': 'dosya', 'posters-framed-prints': 'dosya', 'display-boards': 'dosya',
         'custom-wallpaper': 'dosya', 'stickers': 'tur', 'cut-vinyl-lettering': 'vektor', 'uv-dtf-transfers': 'dtf', 'dtf-heat-transfers': 'dtf'}

S = {
 'en': {
  'kargo': ('Do you ship to my country?', 'Yes. We print in our workshop in Kadıköy, Istanbul and ship worldwide. After you order, we compare couriers and tell you the shipping cost to your address; you pay it separately, before the parcel leaves.'),
  'levha': ('Can you ship boards abroad?', 'No. Rigid boards get damaged in transit, so we do not send them by courier. You can collect them from our workshop in Kadıköy or have them delivered within Türkiye by freight. If you need a print abroad, we can print the same artwork on vinyl, poster paper or banner and ship that.'),
  'sure': ('How long does an order from abroad take?', 'Standard jobs are ready to ship 1–2 business days after file and payment approval; laminated and large jobs take a little longer. Transit time depends on the courier and your country, and we tell you together with the shipping price.'),
  'sure3': ('How long does an order from abroad take?', 'Invitations are ready to ship 3 business days after approval. Transit time depends on the courier and your country, and we tell you together with the shipping price.'),
  'gumruk': ('Will I pay customs duty or import tax?', 'That depends on your country. Import duty and tax are not included in our price; the courier normally collects them on delivery.'),
  'para': ('Which currencies can I pay in?', 'You can pay by card in Turkish lira, US dollars or euros through PayTR. The € and $ amounts on this page are approximate; the payment page shows the exact amount.'),
  'dosya': ('Which file formats do you accept?', 'PDF is best. We also accept AI, EPS, SVG, CDR, TIFF, PNG and JPG. Set up the file at actual size in CMYK, convert text to outlines and use images of at least 150 dpi. The site checks your file as soon as you upload it.'),
  'tur': ('Which file formats do you accept?', 'PDF is best. We also accept AI, EPS, SVG, CDR, TIFF, PNG and JPG. The site checks your file as soon as you upload it.'),
  'vektor': ('Which file formats do you accept?', 'For cutting we need a vector file: PDF, AI, EPS, SVG, CDR or DXF with the text converted to outlines. If you only have an image, send it on WhatsApp and we will tell you whether it can be cut.'),
  'dtf': ('Which file formats do you accept?', 'A PNG with a transparent background or a PDF works best; TIFF and JPG are fine too. Upload a single design and we repeat it for the quantity you order. If there is a background, the site can remove it.')},
 'de': {
  'kargo': ('Versenden Sie in mein Land?', 'Ja. Wir drucken in unserer Werkstatt in Kadıköy, Istanbul, und versenden weltweit. Nach Ihrer Bestellung vergleichen wir Kurierdienste und nennen Ihnen die Versandkosten an Ihre Adresse; Sie bezahlen sie separat, bevor das Paket abgeht.'),
  'levha': ('Können Sie Platten ins Ausland versenden?', 'Nein. Starre Platten werden unterwegs beschädigt, deshalb gehen sie nicht als Paket raus. Sie können sie in unserer Werkstatt in Kadıköy abholen oder innerhalb der Türkei per Spedition liefern lassen. Für das Ausland drucken wir dasselbe Motiv auf Folie, Posterpapier oder Banner und versenden es.'),
  'sure': ('Wie lange dauert eine Bestellung aus dem Ausland?', 'Standardaufträge sind 1–2 Werktage nach Freigabe von Datei und Zahlung versandfertig; laminierte und große Aufträge brauchen etwas länger. Die Laufzeit hängt vom Kurier und von Ihrem Land ab; wir nennen sie zusammen mit den Versandkosten.'),
  'sure3': ('Wie lange dauert eine Bestellung aus dem Ausland?', 'Einladungen sind 3 Werktage nach der Freigabe versandfertig. Die Laufzeit hängt vom Kurier und von Ihrem Land ab; wir nennen sie zusammen mit den Versandkosten.'),
  'gumruk': ('Fallen Zoll oder Einfuhrsteuern an?', 'Das hängt von Ihrem Land ab. Zoll und Einfuhrsteuern sind in unserem Preis nicht enthalten; in der Regel erhebt sie der Kurier bei der Zustellung.'),
  'para': ('In welchen Währungen kann ich zahlen?', 'Sie zahlen per Karte über PayTR in türkischen Lira, US-Dollar oder Euro. Die Beträge in € und $ auf dieser Seite sind Richtwerte; den genauen Betrag zeigt die Zahlungsseite.'),
  'dosya': ('Welche Dateiformate nehmen Sie an?', 'Am besten eignet sich PDF. Wir nehmen auch AI, EPS, SVG, CDR, TIFF, PNG und JPG. Legen Sie die Datei in Originalgröße und CMYK an, wandeln Sie Texte in Pfade um und verwenden Sie Bilder mit mindestens 150 dpi. Die Website prüft Ihre Datei sofort nach dem Hochladen.'),
  'tur': ('Welche Dateiformate nehmen Sie an?', 'Am besten eignet sich PDF. Wir nehmen auch AI, EPS, SVG, CDR, TIFF, PNG und JPG. Die Website prüft Ihre Datei sofort nach dem Hochladen.'),
  'vektor': ('Welche Dateiformate nehmen Sie an?', 'Zum Schneiden brauchen wir eine Vektordatei: PDF, AI, EPS, SVG, CDR oder DXF, Texte in Pfade umgewandelt. Haben Sie nur ein Bild, senden Sie es per WhatsApp; wir sagen Ihnen, ob es sich schneiden lässt.'),
  'dtf': ('Welche Dateiformate nehmen Sie an?', 'Am besten eignet sich ein PNG mit transparentem Hintergrund oder ein PDF; TIFF und JPG gehen auch. Laden Sie ein einzelnes Motiv hoch, wir vervielfältigen es für Ihre Stückzahl. Einen vorhandenen Hintergrund kann die Website entfernen.')},
 'fr': {
  'kargo': ('Livrez-vous dans mon pays ?', 'Oui. Nous imprimons dans notre atelier de Kadıköy, à Istanbul, et expédions dans le monde entier. Après votre commande, nous comparons les transporteurs et vous indiquons les frais de port jusqu’à votre adresse ; vous les réglez séparément, avant le départ du colis.'),
  'levha': ('Pouvez-vous expédier des panneaux à l’étranger ?', 'Non. Les panneaux rigides s’abîment pendant le transport, nous ne les envoyons donc pas en colis. Vous pouvez les retirer à notre atelier de Kadıköy ou les faire livrer en Turquie par transporteur. Pour l’étranger, nous pouvons imprimer le même visuel sur vinyle, papier affiche ou bâche et vous l’expédier.'),
  'sure': ('Combien de temps prend une commande depuis l’étranger ?', 'Les travaux standards sont prêts à partir 1 à 2 jours ouvrés après validation du fichier et du paiement ; les travaux pelliculés ou de grande taille demandent un peu plus de temps. Le délai d’acheminement dépend du transporteur et de votre pays ; nous vous l’indiquons avec les frais de port.'),
  'sure3': ('Combien de temps prend une commande depuis l’étranger ?', 'Les invitations sont prêtes à partir 3 jours ouvrés après validation. Le délai d’acheminement dépend du transporteur et de votre pays ; nous vous l’indiquons avec les frais de port.'),
  'gumruk': ('Aurai-je des droits de douane ou des taxes à payer ?', 'Cela dépend de votre pays. Les droits et taxes d’importation ne sont pas compris dans notre prix ; en général, le transporteur les perçoit à la livraison.'),
  'para': ('Dans quelles devises puis-je payer ?', 'Vous payez par carte via PayTR, en livres turques, en dollars américains ou en euros. Les montants en € et en $ de cette page sont indicatifs ; la page de paiement affiche le montant exact.'),
  'dosya': ('Quels formats de fichier acceptez-vous ?', 'Le PDF est le plus sûr. Nous acceptons aussi AI, EPS, SVG, CDR, TIFF, PNG et JPG. Préparez le fichier à taille réelle en CMJN, vectorisez les textes et utilisez des images d’au moins 150 dpi. Le site contrôle votre fichier dès son envoi.'),
  'tur': ('Quels formats de fichier acceptez-vous ?', 'Le PDF est le plus sûr. Nous acceptons aussi AI, EPS, SVG, CDR, TIFF, PNG et JPG. Le site contrôle votre fichier dès son envoi.'),
  'vektor': ('Quels formats de fichier acceptez-vous ?', 'La découpe demande un fichier vectoriel : PDF, AI, EPS, SVG, CDR ou DXF, textes vectorisés. Si vous n’avez qu’une image, envoyez-la sur WhatsApp et nous vous dirons si elle peut être découpée.'),
  'dtf': ('Quels formats de fichier acceptez-vous ?', 'Un PNG à fond transparent ou un PDF convient le mieux ; TIFF et JPG sont aussi acceptés. Envoyez un seul motif, nous le répétons selon la quantité commandée. S’il y a un fond, le site peut le retirer.')},
 'es': {
  'kargo': ('¿Envían a mi país?', 'Sí. Imprimimos en nuestro taller de Kadıköy, Estambul, y enviamos a todo el mundo. Después de su pedido comparamos empresas de mensajería y le indicamos el coste del envío a su dirección; lo paga aparte, antes de que salga el paquete.'),
  'levha': ('¿Pueden enviar planchas al extranjero?', 'No. Las planchas rígidas se dañan en el transporte, por eso no las enviamos por mensajería. Puede recogerlas en nuestro taller de Kadıköy o recibirlas dentro de Turquía por transporte de carga. Para el extranjero podemos imprimir el mismo diseño en vinilo, papel de póster o lona y enviárselo.'),
  'sure': ('¿Cuánto tarda un pedido desde el extranjero?', 'Los trabajos estándar están listos para enviar 1–2 días hábiles después de aprobar el archivo y el pago; los laminados y los de gran tamaño tardan algo más. El tiempo de transporte depende de la mensajería y de su país; se lo indicamos junto con el precio del envío.'),
  'sure3': ('¿Cuánto tarda un pedido desde el extranjero?', 'Las invitaciones están listas para enviar 3 días hábiles después de la aprobación. El tiempo de transporte depende de la mensajería y de su país; se lo indicamos junto con el precio del envío.'),
  'gumruk': ('¿Tendré que pagar aduana o impuestos de importación?', 'Depende de su país. Los aranceles e impuestos de importación no están incluidos en nuestro precio; normalmente los cobra la mensajería en la entrega.'),
  'para': ('¿En qué monedas puedo pagar?', 'Puede pagar con tarjeta a través de PayTR en liras turcas, dólares estadounidenses o euros. Los importes en € y $ de esta página son orientativos; la página de pago muestra el importe exacto.'),
  'dosya': ('¿Qué formatos de archivo aceptan?', 'Lo mejor es PDF. También aceptamos AI, EPS, SVG, CDR, TIFF, PNG y JPG. Prepare el archivo a tamaño real en CMYK, convierta los textos a trazados y use imágenes de al menos 150 ppp. La web revisa su archivo en cuanto lo sube.'),
  'tur': ('¿Qué formatos de archivo aceptan?', 'Lo mejor es PDF. También aceptamos AI, EPS, SVG, CDR, TIFF, PNG y JPG. La web revisa su archivo en cuanto lo sube.'),
  'vektor': ('¿Qué formatos de archivo aceptan?', 'Para cortar necesitamos un archivo vectorial: PDF, AI, EPS, SVG, CDR o DXF con los textos convertidos a trazados. Si solo tiene una imagen, envíela por WhatsApp y le diremos si se puede cortar.'),
  'dtf': ('¿Qué formatos de archivo aceptan?', 'Lo mejor es un PNG con fondo transparente o un PDF; también sirven TIFF y JPG. Suba un solo diseño y nosotros lo repetimos según la cantidad. Si tiene fondo, la web puede quitarlo.')},
 'it': {
  'kargo': ('Spedite nel mio paese?', 'Sì. Stampiamo nel nostro laboratorio di Kadıköy, a Istanbul, e spediamo in tutto il mondo. Dopo l’ordine confrontiamo i corrieri e Le comunichiamo il costo di spedizione al Suo indirizzo; lo paga a parte, prima che il pacco parta.'),
  'levha': ('Potete spedire i pannelli all’estero?', 'No. I pannelli rigidi si danneggiano durante il trasporto, quindi non li spediamo con il corriere. Può ritirarli nel nostro laboratorio di Kadıköy o riceverli in Turchia con trasporto merci. Per l’estero possiamo stampare la stessa grafica su vinile, carta poster o telo e spedirla.'),
  'sure': ('Quanto tempo richiede un ordine dall’estero?', 'I lavori standard sono pronti per la spedizione 1–2 giorni lavorativi dopo l’approvazione del file e del pagamento; quelli laminati o di grande formato richiedono un po’ di più. I tempi di trasporto dipendono dal corriere e dal paese; li comunichiamo insieme al costo di spedizione.'),
  'sure3': ('Quanto tempo richiede un ordine dall’estero?', 'Gli inviti sono pronti per la spedizione 3 giorni lavorativi dopo l’approvazione. I tempi di trasporto dipendono dal corriere e dal paese; li comunichiamo insieme al costo di spedizione.'),
  'gumruk': ('Dovrò pagare dazi o tasse di importazione?', 'Dipende dal Suo paese. Dazi e tasse di importazione non sono compresi nel nostro prezzo; di solito li riscuote il corriere alla consegna.'),
  'para': ('In quali valute posso pagare?', 'Può pagare con carta tramite PayTR in lire turche, dollari USA o euro. Gli importi in € e $ di questa pagina sono indicativi; la pagina di pagamento mostra l’importo esatto.'),
  'dosya': ('Quali formati di file accettate?', 'Il migliore è il PDF. Accettiamo anche AI, EPS, SVG, CDR, TIFF, PNG e JPG. Prepari il file a grandezza reale in CMYK, converta i testi in tracciati e usi immagini di almeno 150 dpi. Il sito controlla il file appena lo carica.'),
  'tur': ('Quali formati di file accettate?', 'Il migliore è il PDF. Accettiamo anche AI, EPS, SVG, CDR, TIFF, PNG e JPG. Il sito controlla il file appena lo carica.'),
  'vektor': ('Quali formati di file accettate?', 'Per il taglio serve un file vettoriale: PDF, AI, EPS, SVG, CDR o DXF con i testi convertiti in tracciati. Se ha solo un’immagine, ce la mandi su WhatsApp e Le diremo se si può tagliare.'),
  'dtf': ('Quali formati di file accettate?', 'Il migliore è un PNG con sfondo trasparente o un PDF; vanno bene anche TIFF e JPG. Carichi una sola grafica: la ripetiamo noi in base alla quantità. Se c’è uno sfondo, il sito può toglierlo.')},
 'ru': {
  'kargo': ('Доставляете ли вы в мою страну?', 'Да. Мы печатаем в мастерской в Кадыкёе, Стамбул, и отправляем заказы по всему миру. После заказа сравниваем курьерские службы и сообщаем стоимость доставки по вашему адресу; она оплачивается отдельно, до отправки посылки.'),
  'levha': ('Можно ли отправить щиты за границу?', 'Нет. Жёсткие щиты повреждаются в пути, поэтому посылкой мы их не отправляем. Их можно забрать в нашей мастерской в Кадыкёе или получить в Турции грузовой перевозкой. Для другой страны напечатаем тот же макет на плёнке, постерной бумаге или баннере и отправим вам.'),
  'sure': ('Сколько времени занимает заказ из другой страны?', 'Стандартные заказы готовы к отправке через 1–2 рабочих дня после подтверждения файла и оплаты; ламинированные и крупные — чуть дольше. Срок доставки зависит от курьерской службы и страны; мы сообщаем его вместе со стоимостью доставки.'),
  'sure3': ('Сколько времени занимает заказ из другой страны?', 'Приглашения готовы к отправке через 3 рабочих дня после подтверждения. Срок доставки зависит от курьерской службы и страны; мы сообщаем его вместе со стоимостью доставки.'),
  'gumruk': ('Нужно ли платить таможенную пошлину или налог?', 'Это зависит от вашей страны. Ввозные пошлины и налоги не входят в нашу цену; обычно их взимает курьерская служба при доставке.'),
  'para': ('В какой валюте можно оплатить?', 'Оплата картой через PayTR в турецких лирах, долларах США или евро. Суммы в € и $ на этой странице ориентировочные; точная сумма указана на странице оплаты.'),
  'dosya': ('Какие форматы файлов вы принимаете?', 'Лучше всего PDF. Также принимаем AI, EPS, SVG, CDR, TIFF, PNG и JPG. Готовьте файл в натуральную величину в CMYK, переводите текст в кривые, изображения — не менее 150 dpi. Сайт проверяет файл сразу после загрузки.'),
  'tur': ('Какие форматы файлов вы принимаете?', 'Лучше всего PDF. Также принимаем AI, EPS, SVG, CDR, TIFF, PNG и JPG. Сайт проверяет файл сразу после загрузки.'),
  'vektor': ('Какие форматы файлов вы принимаете?', 'Для резки нужен векторный файл: PDF, AI, EPS, SVG, CDR или DXF, текст в кривых. Если есть только картинка, пришлите её в WhatsApp — скажем, можно ли её вырезать.'),
  'dtf': ('Какие форматы файлов вы принимаете?', 'Лучше всего PNG с прозрачным фоном или PDF; подойдут и TIFF, и JPG. Загрузите один рисунок, а мы размножим его на нужное количество. Если есть фон, сайт может его удалить.')},
 'ar': {
  'kargo': ('هل تشحنون إلى بلدي؟', 'نعم. نطبع في ورشتنا في كاديكوي بإسطنبول ونشحن إلى جميع أنحاء العالم. بعد الطلب نقارن شركات الشحن ونبلغكم بتكلفة التوصيل إلى عنوانكم، وتدفعونها منفصلة قبل خروج الطرد.'),
  'levha': ('هل يمكن شحن الألواح إلى خارج تركيا؟', 'لا. تتضرر الألواح الصلبة أثناء النقل، لذلك لا نرسلها كطرود. يمكنكم استلامها من ورشتنا في كاديكوي أو توصيلها داخل تركيا بالنقل البري. وللخارج يمكننا طباعة التصميم نفسه على فينيل أو ورق بوستر أو بنر وشحنه إليكم.'),
  'sure': ('كم يستغرق الطلب من خارج تركيا؟', 'تكون الأعمال القياسية جاهزة للشحن خلال 1–2 يوم عمل بعد اعتماد الملف والدفع، وتحتاج الأعمال المغلّفة والكبيرة وقتًا أطول قليلًا. مدة التوصيل تعتمد على شركة الشحن وبلدكم، ونبلغكم بها مع سعر الشحن.'),
  'sure3': ('كم يستغرق الطلب من خارج تركيا؟', 'تكون الدعوات جاهزة للشحن بعد 3 أيام عمل من الاعتماد. مدة التوصيل تعتمد على شركة الشحن وبلدكم، ونبلغكم بها مع سعر الشحن.'),
  'gumruk': ('هل سأدفع جمارك أو ضريبة استيراد؟', 'يعتمد ذلك على بلدكم. الرسوم الجمركية وضرائب الاستيراد غير مشمولة في سعرنا، وعادةً تحصّلها شركة الشحن عند التسليم.'),
  'para': ('بأي عملة يمكنني الدفع؟', 'يمكنكم الدفع بالبطاقة عبر PayTR بالليرة التركية أو الدولار الأمريكي أو اليورو. المبالغ باليورو والدولار في هذه الصفحة تقريبية، وتعرض صفحة الدفع المبلغ الدقيق.'),
  'dosya': ('ما صيغ الملفات التي تقبلونها؟', 'الأفضل PDF. ونقبل أيضًا AI وEPS وSVG وCDR وTIFF وPNG وJPG. جهّزوا الملف بالمقاس الحقيقي وبنظام CMYK، وحوّلوا النصوص إلى مسارات، واستخدموا صورًا بدقة 150 نقطة في البوصة على الأقل. يفحص الموقع ملفكم فور رفعه.'),
  'tur': ('ما صيغ الملفات التي تقبلونها؟', 'الأفضل PDF. ونقبل أيضًا AI وEPS وSVG وCDR وTIFF وPNG وJPG. يفحص الموقع ملفكم فور رفعه.'),
  'vektor': ('ما صيغ الملفات التي تقبلونها؟', 'يحتاج القص إلى ملف متجه: PDF أو AI أو EPS أو SVG أو CDR أو DXF مع تحويل النصوص إلى مسارات. إن لم يكن لديكم سوى صورة فأرسلوها عبر واتساب ونخبركم إن كان يمكن قصّها.'),
  'dtf': ('ما صيغ الملفات التي تقبلونها؟', 'الأفضل ملف PNG بخلفية شفافة أو PDF، ونقبل TIFF وJPG أيضًا. ارفعوا تصميمًا واحدًا ونكرره نحن حسب الكمية. وإن كانت له خلفية فيمكن للموقع إزالتها.')},
 'fa': {
  'kargo': ('به کشور من ارسال می‌کنید؟', 'بله. در کارگاهمان در کادیکوی استانبول چاپ می‌کنیم و به سراسر جهان می‌فرستیم. پس از سفارش، شرکت‌های حمل را مقایسه می‌کنیم و هزینهٔ ارسال تا نشانی شما را می‌گوییم؛ آن را جداگانه و پیش از ارسال بسته می‌پردازید.'),
  'levha': ('ورق‌ها را به خارج از ترکیه می‌فرستید؟', 'خیر. ورق‌های سخت در مسیر آسیب می‌بینند، برای همین با پست نمی‌فرستیم. می‌توانید آن‌ها را از کارگاه ما در کادیکوی تحویل بگیرید یا داخل ترکیه با باربری دریافت کنید. برای خارج از کشور می‌توانیم همان طرح را روی وینیل، کاغذ پوستر یا بنر چاپ کنیم و بفرستیم.'),
  'sure': ('سفارش از خارج چقدر طول می‌کشد؟', 'کارهای استاندارد ۱ تا ۲ روز کاری پس از تأیید فایل و پرداخت آمادهٔ ارسال است؛ کارهای لمینت‌شده و بزرگ کمی بیشتر زمان می‌برد. زمان رسیدن به شرکت حمل و کشور شما بستگی دارد و آن را همراه هزینهٔ ارسال می‌گوییم.'),
  'sure3': ('سفارش از خارج چقدر طول می‌کشد؟', 'کارت‌های دعوت ۳ روز کاری پس از تأیید آمادهٔ ارسال است. زمان رسیدن به شرکت حمل و کشور شما بستگی دارد و آن را همراه هزینهٔ ارسال می‌گوییم.'),
  'gumruk': ('باید عوارض گمرکی یا مالیات واردات بپردازم؟', 'به کشور شما بستگی دارد. عوارض و مالیات واردات در قیمت ما نیست و معمولاً شرکت حمل هنگام تحویل دریافت می‌کند.'),
  'para': ('با چه ارزی می‌توانم بپردازم؟', 'می‌توانید با کارت از طریق PayTR به لیر ترکیه، دلار آمریکا یا یورو بپردازید. مبلغ‌های € و $ در این صفحه تقریبی است؛ مبلغ دقیق در صفحهٔ پرداخت نشان داده می‌شود.'),
  'dosya': ('چه فرمت‌هایی را می‌پذیرید؟', 'بهترین گزینه PDF است. AI، EPS، SVG، CDR، TIFF، PNG و JPG هم می‌پذیریم. فایل را در اندازهٔ واقعی و CMYK آماده کنید، متن‌ها را به منحنی تبدیل کنید و تصویر با دست‌کم ۱۵۰ dpi به کار ببرید. سایت فایل را بلافاصله پس از بارگذاری بررسی می‌کند.'),
  'tur': ('چه فرمت‌هایی را می‌پذیرید؟', 'بهترین گزینه PDF است. AI، EPS، SVG، CDR، TIFF، PNG و JPG هم می‌پذیریم. سایت فایل را بلافاصله پس از بارگذاری بررسی می‌کند.'),
  'vektor': ('چه فرمت‌هایی را می‌پذیرید؟', 'برای برش فایل برداری لازم است: PDF، AI، EPS، SVG، CDR یا DXF با متن‌های تبدیل‌شده به منحنی. اگر فقط تصویر دارید، در واتساپ بفرستید تا بگوییم قابل برش است یا نه.'),
  'dtf': ('چه فرمت‌هایی را می‌پذیرید؟', 'بهترین گزینه PNG با پس‌زمینهٔ شفاف یا PDF است؛ TIFF و JPG هم قابل قبول است. یک طرح بارگذاری کنید، تکرار آن به تعداد سفارش با ماست. اگر پس‌زمینه داشته باشد، سایت می‌تواند آن را حذف کند.')},
 'ur': {
  'kargo': ('کیا آپ میرے ملک میں بھیجتے ہیں؟', 'جی ہاں۔ ہم استنبول کے علاقے کادی کوئے میں اپنی ورکشاپ میں پرنٹ کرتے ہیں اور دنیا بھر میں بھیجتے ہیں۔ آرڈر کے بعد ہم کورئیر کمپنیوں کا موازنہ کر کے آپ کے پتے تک ترسیل کا خرچ بتاتے ہیں؛ یہ پارسل روانہ ہونے سے پہلے الگ ادا ہوتا ہے۔'),
  'levha': ('کیا آپ بورڈ بیرونِ ملک بھیج سکتے ہیں؟', 'نہیں۔ سخت بورڈ راستے میں خراب ہو جاتے ہیں، اس لیے ہم انہیں کورئیر سے نہیں بھیجتے۔ آپ انہیں ہماری کادی کوئے ورکشاپ سے لے سکتے ہیں یا ترکی کے اندر مال بردار گاڑی سے منگوا سکتے ہیں۔ بیرونِ ملک کے لیے ہم وہی ڈیزائن وینائل، پوسٹر کاغذ یا بینر پر پرنٹ کر کے بھیج سکتے ہیں۔'),
  'sure': ('بیرونِ ملک سے آرڈر میں کتنا وقت لگتا ہے؟', 'معیاری کام فائل اور ادائیگی کی منظوری کے 1–2 کاروباری دن بعد روانگی کے لیے تیار ہوتے ہیں؛ لیمینیٹڈ اور بڑے کاموں میں کچھ زیادہ وقت لگتا ہے۔ پہنچنے کا وقت کورئیر اور آپ کے ملک پر منحصر ہے؛ ہم ترسیل کے خرچ کے ساتھ بتا دیتے ہیں۔'),
  'sure3': ('بیرونِ ملک سے آرڈر میں کتنا وقت لگتا ہے؟', 'دعوت نامے منظوری کے 3 کاروباری دن بعد روانگی کے لیے تیار ہوتے ہیں۔ پہنچنے کا وقت کورئیر اور آپ کے ملک پر منحصر ہے؛ ہم ترسیل کے خرچ کے ساتھ بتا دیتے ہیں۔'),
  'gumruk': ('کیا کسٹم ڈیوٹی یا درآمدی ٹیکس دینا ہوگا؟', 'یہ آپ کے ملک پر منحصر ہے۔ درآمدی ڈیوٹی اور ٹیکس ہماری قیمت میں شامل نہیں؛ عام طور پر کورئیر ترسیل کے وقت وصول کرتا ہے۔'),
  'para': ('میں کس کرنسی میں ادائیگی کر سکتا ہوں؟', 'آپ PayTR کے ذریعے کارڈ سے ترکی لیرا، امریکی ڈالر یا یورو میں ادائیگی کر سکتے ہیں۔ اس صفحے پر € اور $ کی رقوم تخمینی ہیں؛ درست رقم ادائیگی کے صفحے پر نظر آتی ہے۔'),
  'dosya': ('آپ کون سے فائل فارمیٹ لیتے ہیں؟', 'PDF سب سے بہتر ہے۔ ہم AI، EPS، SVG، CDR، TIFF، PNG اور JPG بھی لیتے ہیں۔ فائل اصل سائز اور CMYK میں بنائیں، تحریر کو آؤٹ لائن میں بدلیں اور کم از کم 150 dpi کی تصاویر رکھیں۔ سائٹ اپ لوڈ ہوتے ہی فائل جانچ لیتی ہے۔'),
  'tur': ('آپ کون سے فائل فارمیٹ لیتے ہیں؟', 'PDF سب سے بہتر ہے۔ ہم AI، EPS، SVG، CDR، TIFF، PNG اور JPG بھی لیتے ہیں۔ سائٹ اپ لوڈ ہوتے ہی فائل جانچ لیتی ہے۔'),
  'vektor': ('آپ کون سے فائل فارمیٹ لیتے ہیں؟', 'کٹائی کے لیے ویکٹر فائل چاہیے: PDF، AI، EPS، SVG، CDR یا DXF، جس میں تحریر آؤٹ لائن میں بدلی گئی ہو۔ اگر صرف تصویر ہے تو واٹس ایپ پر بھیجیں، ہم بتا دیں گے کہ کٹ سکتی ہے یا نہیں۔'),
  'dtf': ('آپ کون سے فائل فارمیٹ لیتے ہیں؟', 'شفاف پس منظر والی PNG یا PDF سب سے بہتر ہے؛ TIFF اور JPG بھی چلتی ہیں۔ ایک ڈیزائن اپ لوڈ کریں، آرڈر کی تعداد کے مطابق ہم خود دہراتے ہیں۔ پس منظر ہو تو سائٹ اسے ہٹا سکتی ہے۔')},
}


def sorular(dil, yab):
    """[(soru, cevap)] — düz metin; HTML kaçışı gerektiren karakter yok"""
    m = S[dil]
    L = [DOSYA[yab]] if yab in DOSYA else []
    if yab in LEVHA:
        L += ['levha']
    elif yab in TEKLIF:
        L += ['kargo', 'gumruk']
    else:
        L += ['kargo', 'sure3' if yab in GUN3 else 'sure', 'gumruk']
    if yab not in TEKLIF and yab != 'standing-cutouts':
        L += ['para']
    return [m[k] for k in L]
