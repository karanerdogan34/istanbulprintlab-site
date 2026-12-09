# -*- coding: utf-8 -*-
"""Döviz ile ödeme (ödeme sayfası) yeni metinlerinin 9 dile çevirisi. Çalıştırınca ceviri_tr/<dil>.json dosyalarına eklenir."""
import json, os

D = ['en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur']
T = {
'Ödeme para birimi': [
 'Payment currency', 'Zahlungswährung', 'Devise de paiement', 'Moneda de pago', 'Valuta di pagamento', 'Валюта оплаты', 'عملة الدفع', 'ارز پرداخت', 'ادائیگی کی کرنسی'],
'Dövizle ödemelerde tek çekim yapılır; taksit yoktur. Döviz tutarı günlük döviz kuru esas alınarak hesaplanır ve ödeme anında güncellenir.': [
 'Payments in foreign currency are taken in a single payment; there are no instalments. The amount is calculated from the daily exchange rate and updated at the moment of payment.',
 'Zahlungen in Fremdwährung erfolgen als Einmalzahlung; Ratenzahlung ist nicht möglich. Der Betrag wird nach dem tagesaktuellen Wechselkurs berechnet und beim Bezahlen aktualisiert.',
 'Les paiements en devise se font en une seule fois ; pas de paiement échelonné. Le montant est calculé selon le taux de change du jour et mis à jour au moment du paiement.',
 'Los pagos en divisa se realizan en un solo pago; no hay plazos. El importe se calcula con el tipo de cambio del día y se actualiza en el momento del pago.',
 'I pagamenti in valuta estera avvengono in un’unica soluzione; non sono previste rate. L’importo è calcolato in base al tasso di cambio del giorno e aggiornato al momento del pagamento.',
 'Оплата в валюте производится одним платежом, без рассрочки. Сумма рассчитывается по дневному обменному курсу и обновляется в момент оплаты.',
 'تُدفع المبالغ بالعملة الأجنبية دفعة واحدة دون تقسيط. يُحسب المبلغ وفق سعر الصرف اليومي ويُحدَّث لحظة الدفع.',
 'پرداخت ارزی به‌صورت یک‌جا انجام می‌شود و قسطی نیست. مبلغ بر اساس نرخ روزانهٔ ارز محاسبه و هنگام پرداخت به‌روز می‌شود.',
 'غیر ملکی کرنسی میں ادائیگی یکمشت ہوتی ہے؛ قسطیں نہیں ہیں۔ رقم روزانہ شرحِ تبادلہ کی بنیاد پر حساب ہوتی ہے اور ادائیگی کے وقت اپ ڈیٹ ہوتی ہے۔'],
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
