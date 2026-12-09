// Döviz kuru (USD, EUR): TCMB günlük "döviz satış" kuru. Kayıt 'sistem/kur' anahtarında saklanır.
// - Kayıt 6 saatten yeniyse doğrudan kullanılır; eskiyse TCMB'den yenilenir.
// - TCMB'ye ulaşılamazsa en fazla 4 günlük son kayıt kullanılır (hafta sonu / bayram: TCMB yeni kur yayımlamaz).
// - Hiç geçerli kur yoksa döviz ile ödeme kapanır (müşteri TL ile öder) — tahmini kurla tahsilat yapılmaz.
// Döviz tutarı = TL tutarı ÷ TCMB satış kuru × (1 + pay); yani uygulanan kur = TCMB kuru ÷ (1 + pay) → müşteri pay kadar fazla döviz öder.
// Pay, fiyatlar.json genel.doviz_pay (varsayılan %3): PayTR yabancı kartta
// parayı 21 gün sonra yatırdığı için bu sürede oluşabilecek kur farkına karşı.
import { sistemOku, sistemYaz } from './kayit.mjs';
import { fiyatlar } from './uretilen/siparis-motor.mjs';

export const PARALAR = ['USD', 'EUR'];
const TAZE_MS = 6 * 3600e3, EN_ESKI_MS = 4 * 86400e3;

export function kurPayi() {
  const p = Number(fiyatlar && fiyatlar.genel && fiyatlar.genel.doviz_pay);
  return Number.isFinite(p) && p >= 0 && p <= 0.2 ? p : 0.03;
}

// TCMB today.xml içinden USD ve EUR "ForexSelling" değerini okur.
export function tcmbCoz(xml) {
  const s = String(xml || '');
  const tarih = (s.match(/Tarih="([0-9.]+)"/) || [])[1] || '';
  const oku = (kod) => {
    const blok = (s.match(new RegExp('<Currency[^>]*CurrencyCode="' + kod + '"[\\s\\S]*?</Currency>')) || [])[0] || '';
    const v = parseFloat(((blok.match(/<ForexSelling>([0-9.,]+)<\/ForexSelling>/) || [])[1] || '').replace(',', '.'));
    return Number.isFinite(v) && v > 1 && v < 10000 ? v : null;
  };
  const USD = oku('USD'), EUR = oku('EUR');
  return USD && EUR ? { USD, EUR, tarih } : null;
}

async function tcmbGetir() {
  const r = await fetch('https://www.tcmb.gov.tr/kurlar/today.xml', { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (IstanbulPrintLab kur)' } });
  if (!r.ok) throw new Error('TCMB HTTP ' + r.status);
  const k = tcmbCoz(await r.text());
  if (!k) throw new Error('TCMB yanıtı okunamadı');
  return k;
}

// Dönüş: { USD, EUR (TCMB), tarih, alindi, pay, satis: { USD, EUR } (uygulanan kur) } ya da null (döviz kapalı)
export async function kurOku({ getir = tcmbGetir, simdi = Date.now() } = {}) {
  let kayit = await sistemOku('kur').catch(() => null);
  const yas = kayit && kayit.alindi ? simdi - Date.parse(kayit.alindi) : Infinity;
  if (!(yas < TAZE_MS)) {
    try {
      const k = await getir();
      kayit = { ...k, kaynak: 'TCMB', alindi: new Date(simdi).toISOString() };
      await sistemYaz('kur', kayit).catch((e) => console.error('Kur kaydedilemedi:', e && e.message));
    } catch (e) {
      console.error('TCMB kuru alınamadı:', e && e.message);
      if (!(yas < EN_ESKI_MS)) return null;
    }
  }
  if (!kayit || !kayit.USD || !kayit.EUR) return null;
  const pay = kurPayi(), yuvarla = (x) => Math.round(x / (1 + pay) * 10000) / 10000; // uygulanan kur (1 döviz = ? TL)
  return { USD: kayit.USD, EUR: kayit.EUR, tarih: kayit.tarih || '', alindi: kayit.alindi, pay, satis: { USD: yuvarla(kayit.USD), EUR: yuvarla(kayit.EUR) } };
}

// TL kuruş → döviz sent (yukarı yuvarlanır; müşteriden asla TL karşılığından az alınmaz)
export const dovizKurus = (tlKurus, satisKuru) => Math.ceil(Number(tlKurus) / Number(satisKuru) - 1e-9);
