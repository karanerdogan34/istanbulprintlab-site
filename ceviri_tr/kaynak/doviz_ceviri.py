# -*- coding: utf-8 -*-
"""Döviz ile ödeme (ödeme sayfası) yeni metinlerinin 9 dile çevirisi. Çalıştırınca ceviri_tr/<dil>.json dosyalarına eklenir."""
import json, os

D = ['en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur']
T = {
'Ödeme para birimi': [
 'Payment currency', 'Zahlungswährung', 'Devise de paiement', 'Moneda de pago', 'Valuta di pagamento', 'Валюта оплаты', 'عملة الدفع', 'ارز پرداخت', 'ادائیگی کی کرنسی'],
"Dövizle ödemelerde tek çekim yapılır; taksit yoktur. Döviz tutarı, TCMB'nin yayımladığı son döviz kuru ve fiyatlandırma payımız esas alınarak hesaplanır; ödemeden önce kesinleşir.": [
 'Payments in foreign currency are taken in a single payment; there are no instalments. The amount is calculated from the latest exchange rate published by the Central Bank of the Republic of Türkiye (CBRT) plus our pricing margin, and is confirmed before payment.',
 'Zahlungen in Fremdwährung erfolgen als Einmalzahlung; Ratenzahlung ist nicht möglich. Der Betrag wird auf Basis des zuletzt von der Zentralbank der Republik Türkei (TCMB) veröffentlichten Wechselkurses zuzüglich unseres Preisaufschlags berechnet und vor der Zahlung festgelegt.',
 'Les paiements en devise se font en une seule fois ; pas de paiement échelonné. Le montant est calculé sur la base du dernier taux de change publié par la Banque centrale de Turquie (TCMB), majoré de notre marge tarifaire, et confirmé avant le paiement.',
 'Los pagos en divisa se realizan en un solo pago; no hay plazos. El importe se calcula con el último tipo de cambio publicado por el Banco Central de Turquía (TCMB) más nuestro margen de precio, y se confirma antes del pago.',
 'I pagamenti in valuta estera avvengono in un’unica soluzione; non sono previste rate. L’importo è calcolato in base all’ultimo tasso di cambio pubblicato dalla Banca centrale della Turchia (TCMB) più il nostro margine di prezzo, e viene confermato prima del pagamento.',
 'Оплата в валюте производится одним платежом, без рассрочки. Сумма рассчитывается по последнему курсу Центрального банка Турции (TCMB) с учётом нашей ценовой надбавки и фиксируется до оплаты.',
 'تُدفع المبالغ بالعملة الأجنبية دفعة واحدة دون تقسيط. يُحسب المبلغ وفق آخر سعر صرف أعلنه البنك المركزي التركي (TCMB) مضافًا إليه هامش التسعير لدينا، ويُثبَّت قبل الدفع.',
 'پرداخت ارزی به‌صورت یک‌جا انجام می‌شود و قسطی نیست. مبلغ بر اساس آخرین نرخ ارز اعلام‌شده توسط بانک مرکزی ترکیه (TCMB) به‌علاوهٔ حاشیهٔ قیمت‌گذاری ما محاسبه و پیش از پرداخت قطعی می‌شود.',
 'غیر ملکی کرنسی میں ادائیگی یکمشت ہوتی ہے؛ قسطیں نہیں ہیں۔ رقم ترکی کے مرکزی بینک (TCMB) کی جاری کردہ تازہ ترین شرحِ تبادلہ اور ہمارے قیمتی مارجن کی بنیاد پر حساب ہوتی ہے اور ادائیگی سے پہلے طے ہو جاتی ہے۔'],
' Uygulanan kur: 1 ': [' Applied rate: 1 ', ' Angewandter Kurs: 1 ', ' Taux appliqué : 1 ', ' Tipo aplicado: 1 ', ' Tasso applicato: 1 ', ' Применённый курс: 1 ', ' السعر المطبّق: 1 ', ' نرخ اعمال‌شده: ۱ ', ' لاگو شرح: 1 '],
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
