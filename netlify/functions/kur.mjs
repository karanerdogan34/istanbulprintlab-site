// Günlük döviz kuru (USD, EUR) — herkese açık, yalnız kur bilgisi döner. Döviz ile ödeme çalışıyor mu diye kontrol için.
import { json } from '../lib/ortak.mjs';
import { kurOku } from '../lib/kur.mjs';

export default async () => {
  const k = await kurOku().catch(() => null);
  if (!k) return json({ durum: 'kapali', mesaj: 'Kur alınamadı; döviz ile ödeme şu an kapalı (TL ile ödeme açık).' }, 503);
  return json({ durum: 'acik', tarih: k.tarih, alindi: k.alindi, tcmb: { USD: k.USD, EUR: k.EUR }, pay: k.pay, satis: k.satis });
};
