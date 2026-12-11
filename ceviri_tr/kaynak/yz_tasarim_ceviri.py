# -*- coding: utf-8 -*-
"""Yapay zekâ ile tasarla: bekleme ekranı ve hata mesajlarının 9 dile çevirisi (Aralık 2026). Çalıştırınca ceviri_tr/<dil>.json dosyalarına eklenir."""
import json, os

D = ['en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur']
W = '(+90 532 523 73 64)'
T = {
'Tasarım hazırlanıyor…': ['Preparing your design…', 'Ihr Design wird erstellt…', 'Création de votre design…', 'Preparando su diseño…', 'Preparazione del design…', 'Готовим ваш дизайн…', 'جارٍ إعداد تصميمك…', 'در حال آماده‌سازی طرح شما…', 'آپ کا ڈیزائن تیار ہو رہا ہے…'],
'Değişiklik yapılıyor…': ['Applying your change…', 'Änderung wird umgesetzt…', 'Modification en cours…', 'Aplicando el cambio…', 'Applicazione della modifica…', 'Вносим изменение…', 'جارٍ تطبيق التعديل…', 'در حال اعمال تغییر…', 'تبدیلی کی جا رہی ہے…'],
'Genellikle 15–40 saniye sürer. Lütfen sayfayı kapatmayın.': ['This usually takes 15–40 seconds. Please keep this page open.', 'Das dauert meist 15–40 Sekunden. Bitte schließen Sie die Seite nicht.', 'Cela prend généralement 15 à 40 secondes. Merci de ne pas fermer la page.', 'Suele tardar 15–40 segundos. Por favor, no cierre la página.', 'Di solito richiede 15–40 secondi. Non chiuda la pagina.', 'Обычно это занимает 15–40 секунд. Пожалуйста, не закрывайте страницу.', 'يستغرق ذلك عادةً 15–40 ثانية. يُرجى عدم إغلاق الصفحة.', 'معمولاً ۱۵ تا ۴۰ ثانیه طول می‌کشد. لطفاً صفحه را نبندید.', 'اس میں عموماً 15 سے 40 سیکنڈ لگتے ہیں۔ براہِ کرم صفحہ بند نہ کریں۔'],
"Tasarım zamanında hazırlanamadı. Lütfen tekrar deneyin ya da WhatsApp'tan (+90 532 523 73 64) bize yazın.": [
 'The design could not be prepared in time. Please try again or message us on WhatsApp ' + W + '.',
 'Das Design konnte nicht rechtzeitig erstellt werden. Bitte versuchen Sie es erneut oder schreiben Sie uns auf WhatsApp ' + W + '.',
 "Le design n'a pas pu être préparé à temps. Veuillez réessayer ou nous écrire sur WhatsApp " + W + '.',
 'No se pudo preparar el diseño a tiempo. Inténtelo de nuevo o escríbanos por WhatsApp ' + W + '.',
 'Non è stato possibile preparare il design in tempo. Riprovi oppure ci scriva su WhatsApp ' + W + '.',
 'Не удалось вовремя подготовить дизайн. Попробуйте ещё раз или напишите нам в WhatsApp ' + W + '.',
 'تعذّر إعداد التصميم في الوقت المحدد. يُرجى المحاولة مرة أخرى أو مراسلتنا عبر واتساب ' + W + '.',
 'طرح به‌موقع آماده نشد. لطفاً دوباره تلاش کنید یا در واتس‌اپ ' + W + ' به ما پیام دهید.',
 'ڈیزائن وقت پر تیار نہیں ہو سکا۔ براہِ کرم دوبارہ کوشش کریں یا واٹس ایپ ' + W + ' پر ہمیں پیغام بھیجیں۔'],
'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.': ['Could not connect. Please check your internet connection and try again.', 'Keine Verbindung möglich. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.', 'Connexion impossible. Vérifiez votre connexion Internet et réessayez.', 'No se pudo conectar. Compruebe su conexión a internet e inténtelo de nuevo.', 'Connessione non riuscita. Controlli la connessione a internet e riprovi.', 'Не удалось подключиться. Проверьте интернет-соединение и попробуйте ещё раз.', 'تعذّر الاتصال. يُرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.', 'اتصال برقرار نشد. لطفاً اینترنت خود را بررسی کنید و دوباره تلاش کنید.', 'رابطہ نہیں ہو سکا۔ براہِ کرم اپنا انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔'],
"Yapay zekâ ile tasarım şu an kapalı. Tasarımınızı WhatsApp'tan (+90 532 523 73 64) birlikte hazırlayalım.": [
 "AI design is currently unavailable. Let's prepare your design together on WhatsApp " + W + '.',
 'Das KI-Design ist derzeit nicht verfügbar. Lassen Sie uns Ihr Design gemeinsam über WhatsApp ' + W + ' erstellen.',
 "La création par IA est momentanément indisponible. Préparons votre design ensemble sur WhatsApp " + W + '.',
 'El diseño con IA no está disponible en este momento. Preparemos su diseño juntos por WhatsApp ' + W + '.',
 'Il design con IA al momento non è disponibile. Prepariamo insieme il suo design su WhatsApp ' + W + '.',
 'Дизайн с ИИ сейчас недоступен. Давайте подготовим ваш дизайн вместе в WhatsApp ' + W + '.',
 'التصميم بالذكاء الاصطناعي غير متاح حاليًا. لنُعدّ تصميمك معًا عبر واتساب ' + W + '.',
 'طراحی با هوش مصنوعی فعلاً در دسترس نیست. بیایید طرح شما را با هم در واتس‌اپ ' + W + ' آماده کنیم.',
 'مصنوعی ذہانت سے ڈیزائن فی الحال دستیاب نہیں۔ آئیے واٹس ایپ ' + W + ' پر مل کر آپ کا ڈیزائن تیار کریں۔'],
'Önce ön yüzü onaylayın.': ['Please approve the front side first.', 'Bitte bestätigen Sie zuerst die Vorderseite.', "Veuillez d'abord valider le recto.", 'Primero apruebe la cara delantera.', 'Approvi prima il fronte.', 'Сначала подтвердите лицевую сторону.', 'يُرجى اعتماد الوجه الأمامي أولًا.', 'لطفاً ابتدا روی کار را تأیید کنید.', 'براہِ کرم پہلے سامنے کا رخ منظور کریں۔'],
'Ne tasarlamak istediğinizi birkaç kelimeyle yazın.': ['Describe what you would like in a few words.', 'Beschreiben Sie in ein paar Worten, was Sie möchten.', 'Décrivez en quelques mots ce que vous souhaitez.', 'Describa en pocas palabras lo que desea.', 'Descriva in poche parole cosa desidera.', 'Опишите в нескольких словах, что вы хотите.', 'اكتب ما تريد تصميمه في بضع كلمات.', 'در چند کلمه بنویسید چه طرحی می‌خواهید.', 'چند الفاظ میں لکھیں کہ آپ کیا ڈیزائن کروانا چاہتے ہیں۔'],
'Değiştirilecek tasarım bulunamadı. Lütfen tekrar deneyin.': ['The design to change could not be found. Please try again.', 'Das zu ändernde Design wurde nicht gefunden. Bitte versuchen Sie es erneut.', 'Le design à modifier est introuvable. Veuillez réessayer.', 'No se encontró el diseño que desea cambiar. Inténtelo de nuevo.', 'Il design da modificare non è stato trovato. Riprovi.', 'Не удалось найти дизайн для изменения. Попробуйте ещё раз.', 'تعذّر العثور على التصميم المراد تعديله. يُرجى المحاولة مرة أخرى.', 'طرحی که باید تغییر کند پیدا نشد. لطفاً دوباره تلاش کنید.', 'جس ڈیزائن میں تبدیلی کرنی ہے وہ نہیں ملا۔ براہِ کرم دوبارہ کوشش کریں۔'],
"Bugünkü yapay zekâ tasarım hakkınız doldu. Yarın devam edebilir ya da WhatsApp'tan (+90 532 523 73 64) bize yazabilirsiniz; tasarımı birlikte tamamlayalım.": [
 "You have used today's AI design limit. You can continue tomorrow or message us on WhatsApp " + W + " and we'll finish the design together.",
 'Ihr heutiges KI-Design-Kontingent ist aufgebraucht. Sie können morgen weitermachen oder uns auf WhatsApp ' + W + ' schreiben – wir stellen das Design gemeinsam fertig.',
 "Vous avez atteint la limite de création par IA pour aujourd'hui. Vous pouvez continuer demain ou nous écrire sur WhatsApp " + W + ' ; nous terminerons le design ensemble.',
 'Ha alcanzado el límite de diseño con IA de hoy. Puede continuar mañana o escribirnos por WhatsApp ' + W + ' y terminaremos el diseño juntos.',
 'Ha raggiunto il limite giornaliero di design con IA. Può continuare domani oppure scriverci su WhatsApp ' + W + ': completeremo il design insieme.',
 'Дневной лимит дизайна с ИИ исчерпан. Продолжите завтра или напишите нам в WhatsApp ' + W + ' — завершим дизайн вместе.',
 'لقد استنفدت حد التصميم بالذكاء الاصطناعي لهذا اليوم. يمكنك المتابعة غدًا أو مراسلتنا عبر واتساب ' + W + ' لنكمل التصميم معًا.',
 'سهمیهٔ امروز طراحی با هوش مصنوعی شما تمام شد. می‌توانید فردا ادامه دهید یا در واتس‌اپ ' + W + ' به ما پیام دهید تا طرح را با هم کامل کنیم.',
 'آج کی مصنوعی ذہانت ڈیزائن کی حد پوری ہو گئی ہے۔ آپ کل جاری رکھ سکتے ہیں یا واٹس ایپ ' + W + ' پر ہمیں لکھیں؛ ہم مل کر ڈیزائن مکمل کریں گے۔'],
"Yapay zekâ tasarım şu an çok yoğun. Tasarımınızı WhatsApp'tan (+90 532 523 73 64) birlikte hazırlayalım.": [
 "AI design is very busy right now. Let's prepare your design together on WhatsApp " + W + '.',
 'Das KI-Design ist gerade stark ausgelastet. Lassen Sie uns Ihr Design gemeinsam über WhatsApp ' + W + ' erstellen.',
 "La création par IA est très sollicitée en ce moment. Préparons votre design ensemble sur WhatsApp " + W + '.',
 'El diseño con IA está muy ocupado en este momento. Preparemos su diseño juntos por WhatsApp ' + W + '.',
 'Il design con IA è molto richiesto in questo momento. Prepariamo insieme il suo design su WhatsApp ' + W + '.',
 'Сервис дизайна с ИИ сейчас перегружен. Давайте подготовим ваш дизайн вместе в WhatsApp ' + W + '.',
 'خدمة التصميم بالذكاء الاصطناعي مزدحمة جدًا الآن. لنُعدّ تصميمك معًا عبر واتساب ' + W + '.',
 'طراحی با هوش مصنوعی اکنون بسیار شلوغ است. بیایید طرح شما را با هم در واتس‌اپ ' + W + ' آماده کنیم.',
 'مصنوعی ذہانت ڈیزائن اس وقت بہت مصروف ہے۔ آئیے واٹس ایپ ' + W + ' پر مل کر آپ کا ڈیزائن تیار کریں۔'],
'Tasarım hazırlanamadı. Lütfen biraz sonra tekrar deneyin.': ['The design could not be prepared. Please try again in a moment.', 'Das Design konnte nicht erstellt werden. Bitte versuchen Sie es gleich noch einmal.', "Le design n'a pas pu être préparé. Veuillez réessayer dans un instant.", 'No se pudo preparar el diseño. Inténtelo de nuevo en un momento.', 'Non è stato possibile preparare il design. Riprovi tra poco.', 'Не удалось подготовить дизайн. Попробуйте ещё раз чуть позже.', 'تعذّر إعداد التصميم. يُرجى المحاولة مرة أخرى بعد قليل.', 'طرح آماده نشد. لطفاً کمی بعد دوباره تلاش کنید.', 'ڈیزائن تیار نہیں ہو سکا۔ براہِ کرم تھوڑی دیر بعد دوبارہ کوشش کریں۔'],
'Bu isteği tasarlayamıyoruz. Lütfen isteğinizi değiştirip tekrar deneyin.': ["We can't design this request. Please change your request and try again.", 'Diese Anfrage können wir nicht gestalten. Bitte ändern Sie Ihre Anfrage und versuchen Sie es erneut.', 'Nous ne pouvons pas réaliser cette demande. Veuillez la modifier et réessayer.', 'No podemos diseñar esta solicitud. Modifíquela e inténtelo de nuevo.', 'Non possiamo realizzare questa richiesta. La modifichi e riprovi.', 'Мы не можем выполнить этот запрос. Измените запрос и попробуйте ещё раз.', 'لا يمكننا تصميم هذا الطلب. يُرجى تعديل طلبك والمحاولة مرة أخرى.', 'نمی‌توانیم این درخواست را طراحی کنیم. لطفاً درخواست خود را تغییر دهید و دوباره تلاش کنید.', 'ہم یہ درخواست ڈیزائن نہیں کر سکتے۔ براہِ کرم اپنی درخواست تبدیل کر کے دوبارہ کوشش کریں۔'],
'Tasarım hazırlanamadı. İsteğinizi biraz daha açık yazıp tekrar deneyin.': ['The design could not be prepared. Please describe your request a little more clearly and try again.', 'Das Design konnte nicht erstellt werden. Bitte beschreiben Sie Ihren Wunsch etwas genauer und versuchen Sie es erneut.', "Le design n'a pas pu être préparé. Décrivez votre demande un peu plus précisément et réessayez.", 'No se pudo preparar el diseño. Describa su solicitud con un poco más de claridad e inténtelo de nuevo.', 'Non è stato possibile preparare il design. Descriva la richiesta in modo un po’ più chiaro e riprovi.', 'Не удалось подготовить дизайн. Опишите запрос чуть подробнее и попробуйте ещё раз.', 'تعذّر إعداد التصميم. يُرجى كتابة طلبك بوضوح أكبر قليلًا والمحاولة مرة أخرى.', 'طرح آماده نشد. لطفاً درخواست خود را کمی واضح‌تر بنویسید و دوباره تلاش کنید.', 'ڈیزائن تیار نہیں ہو سکا۔ براہِ کرم اپنی درخواست کچھ زیادہ واضح لکھ کر دوبارہ کوشش کریں۔'],
'Zeminsiz basılır; damalı alan baskıda boştur. Beyaz alanlar beyaz mürekkeple basılır.': [
 'Printed without a background; the checkered area stays empty. White areas are printed with white ink.',
 'Wird ohne Hintergrund gedruckt; die karierte Fläche bleibt leer. Weiße Flächen werden mit weißer Tinte gedruckt.',
 "Imprimé sans fond ; la zone en damier reste vide. Les zones blanches sont imprimées à l'encre blanche.",
 'Se imprime sin fondo; la zona a cuadros queda vacía. Las zonas blancas se imprimen con tinta blanca.',
 "Stampato senza sfondo; l'area a scacchi resta vuota. Le aree bianche sono stampate con inchiostro bianco.",
 'Печатается без фона; клетчатая область остаётся пустой. Белые участки печатаются белыми чернилами.',
 'يُطبع بدون خلفية؛ المنطقة المربّعة تبقى فارغة. تُطبع المناطق البيضاء بحبر أبيض.',
 'بدون زمینه چاپ می‌شود؛ بخش شطرنجی خالی می‌ماند. بخش‌های سفید با جوهر سفید چاپ می‌شوند.',
 'پس منظر کے بغیر چھپتا ہے؛ خانے دار حصہ خالی رہتا ہے۔ سفید حصے سفید سیاہی سے چھپتے ہیں۔'],
'Açık zeminde göster': ['Show on a light background', 'Auf hellem Hintergrund zeigen', 'Afficher sur fond clair', 'Mostrar sobre fondo claro', 'Mostra su sfondo chiaro', 'Показать на светлом фоне', 'العرض على خلفية فاتحة', 'نمایش روی زمینهٔ روشن', 'ہلکے پس منظر پر دکھائیں'],
'Koyu zeminde göster': ['Show on a dark background', 'Auf dunklem Hintergrund zeigen', 'Afficher sur fond foncé', 'Mostrar sobre fondo oscuro', 'Mostra su sfondo scuro', 'Показать на тёмном фоне', 'العرض على خلفية داكنة', 'نمایش روی زمینهٔ تیره', 'گہرے پس منظر پر دکھائیں'],
'Tasarımınızı tamamlayıp onaylayın.': ['Complete and approve your design.', 'Stellen Sie Ihr Design fertig und bestätigen Sie es.', 'Terminez et validez votre design.', 'Complete y apruebe su diseño.', 'Completi e approvi il suo design.', 'Завершите и утвердите ваш дизайн.', 'أكمل تصميمك ووافق عليه.', 'طرح خود را کامل و تأیید کنید.', 'اپنا ڈیزائن مکمل کر کے منظور کریں۔'],
'Tasarımınız baskıya hazır. Ödemenizi hemen yapabilirsiniz.': ['Your design is ready for printing. You can pay right away.', 'Ihr Design ist druckfertig. Sie können sofort bezahlen.', 'Votre design est prêt pour l’impression. Vous pouvez payer tout de suite.', 'Su diseño está listo para imprimir. Puede pagar ahora mismo.', 'Il suo design è pronto per la stampa. Può pagare subito.', 'Ваш дизайн готов к печати. Вы можете оплатить прямо сейчас.', 'تصميمك جاهز للطباعة. يمكنك الدفع فورًا.', 'طرح شما آمادهٔ چاپ است. می‌توانید همین حالا پرداخت کنید.', 'آپ کا ڈیزائن چھپائی کے لیے تیار ہے۔ آپ ابھی ادائیگی کر سکتے ہیں۔'],
'✓ Tasarımınız baskıya hazır. Ödemenizi hemen yapabilirsiniz.': ['✓ Your design is ready for printing. You can pay right away.', '✓ Ihr Design ist druckfertig. Sie können sofort bezahlen.', '✓ Votre design est prêt pour l’impression. Vous pouvez payer tout de suite.', '✓ Su diseño está listo para imprimir. Puede pagar ahora mismo.', '✓ Il suo design è pronto per la stampa. Può pagare subito.', '✓ Ваш дизайн готов к печати. Вы можете оплатить прямо сейчас.', '✓ تصميمك جاهز للطباعة. يمكنك الدفع فورًا.', '✓ طرح شما آمادهٔ چاپ است. می‌توانید همین حالا پرداخت کنید.', '✓ آپ کا ڈیزائن چھپائی کے لیے تیار ہے۔ آپ ابھی ادائیگی کر سکتے ہیں۔'],
}

if __name__ == '__main__':
    kok = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    for i, dil in enumerate(D):
        yol = os.path.join(kok, '%s.json' % dil)
        C = json.load(open(yol, encoding='utf-8'))
        for tr, L in T.items():
            assert len(L) == 9, tr
            C[tr] = L[i]
        json.dump(C, open(yol, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(dil, len(T))
