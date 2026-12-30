// Sepette adet değiştirme (Aralık 2026): talebin adedi, tutarı ve atölyeye giden özet metni BİRLİKTE değişir.
// Yalnız tek adet alanı olan ürünlerde açıktır; kartvizit/davetiye (paket) ve çok parçalı işlerde ürün sayfasından değiştirilir.
import { motor, fiyatlar } from './uretilen/siparis-motor.mjs';

export const adetTam = (v) => { const n = Number(String(v == null ? '' : v).trim()); return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 0; };

export function adetDegisir(k) {
  const h = k && k.hesap, u = h && fiyatlar.urunler[h.kod];
  return !!(u && h.odenebilir && h.girdi && adetTam(h.girdi.adet) && !h.girdi.ekParcalar && !['kartvizit', 'davetiye'].includes(u.tur));
}

// Dönüş: { girdi, tutar (KDV dahil, TL) } ya da { hata }
export function adetHesapla(k, adet) {
  const girdi = { ...k.hesap.girdi, adet: String(adet) };
  let r;
  try { r = motor.hesapla(fiyatlar, k.hesap.kod, girdi); } catch (_) { r = null; }
  if (!r || r.durum !== 'tamam') return { hata: (r && r.durum === 'teklif' && r.mesaj) || 'Bu adet için fiyat hesaplanamadı.' };
  const tutar = Number(r.urunToplam || r.toplam); // ürünün kendi tutarı; en az sipariş tutarı ve kargo sepet toplamında eklenir
  if (!(tutar >= 1) || tutar > 1000000) return { hata: 'Bu adet için bize WhatsApp\'tan yazın.' };
  return { girdi, tutar };
}

export const tlYazi = (x) => Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';

// Özet metni: "Adet" satırı yeni adede çevrilir, eski adede göre yazılmış "Ön hesaplama" bölümü çıkarılır, en üste uyarı yazılır.
export function ozetAdet(ozet, ilk, yeni, tutar) {
  const bloklar = String(ozet || '').replace(/^ADET SEPETTE DEĞİŞTİ[^\n]*\n\n?/, '').split('\n\n').filter((b) => !/^Ön hesaplama:/.test(b))
    .map((b) => b.split('\n').map((s) => (/^•\s*(Adet\b|Set sayısı)/i.test(s) && s.includes(':') ? s.slice(0, s.lastIndexOf(':') + 1) + ' ' + yeni : s)).join('\n'));
  return 'ADET SEPETTE DEĞİŞTİ: ' + yeni + ' ADET ÜRETİN (ilk seçim ' + ilk + ' idi). Güncel tutar: ' + tlYazi(tutar) + '\n\n' + bloklar.join('\n\n');
}
