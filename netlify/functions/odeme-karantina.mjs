// Yönetim: aktarıcının karantinaya aldığı (site tarafından reddedilmiş) bildirimleri elle yeniden işler.
// Örn. geçici bir kod hatası yüzünden reddedilen gerçek PayTR bildirimi bu düğmeyle kurtarılır. PayTR imzası yine doğrulanır.
import { OTURUM, cerezOku, coz, json } from '../lib/ortak.mjs';
import { ayarlar, AKTARICI, aktariciBasliklari } from '../lib/paytr.mjs';
import { bildirimIsle } from '../lib/bildirim-isle.mjs';
import { sistemOku, sistemYaz } from '../lib/kayit.mjs';

export default async (req) => {
  const kaynak = req.headers.get('origin');
  const ayniSite = kaynak && kaynak === new URL(req.url).origin;
  if (req.method !== 'POST' || !ayniSite || req.headers.get('x-yonetim') !== '1') return json({ message: 'İzin yok' }, 403);
  const cerez = cerezOku(req, OTURUM);
  if (!cerez || !coz(cerez)) return json({ message: 'Önce yönetim uygulamasına giriş yapın.' }, 401);
  const a = ayarlar();
  if (!a) return json({ message: 'Ödeme ayarları eksik.' }, 500);
  try {
    const yol = '/bekleyenler.php?tur=karantina';
    const r = await fetch(AKTARICI + yol, { headers: aktariciBasliklari(a, 'GET', yol), signal: AbortSignal.timeout(10000) });
    if (!r.ok) return json({ message: 'Aktarıcıya ulaşılamadı (HTTP ' + r.status + ').' }, 502);
    const kayitlar = (await r.json()).kayitlar || [];
    let istek = {};
    try { istek = await req.json(); } catch (_) {}
    const kabul = [], kalan = [], ayrinti = [];
    for (const k of kayitlar) {
      const p = Object.fromEntries(new URLSearchParams(String(k.govde || '')));
      const s = await bildirimIsle(a, p, { kaynak: 'karantina' });
      (s.kod === 200 ? kabul : kalan).push(Number(k.id));
      // Ne olduğunu panelde gösterebilmek için: ödeme numarası, durumu ve reddedilme sebebi.
      ayrinti.push({
        id: Number(k.id),
        siparis: String(p.merchant_oid || '').slice(0, 64),
        durum: String(p.status || ''),
        tutar: String(p.total_amount || ''),
        test: String(p.test_mode) === '1',
        zaman: String(k.zaman || k.tarih || ''),
        sonuc: s.kod === 200 ? 'islendi' : s.metin
      });
    }
    // "temizle": panelde gösterilen kayıtlar (yalnızca o numaralar) kapatılır. Aktarıcıda "red" kaydı yeniden karantinaya koyar;
    // karantinadan çıkaran komut "kabul"dür. Sitede ödeme kaydı oluşmaz: bildirim yukarıda zaten reddedildi.
    const secili = istek && istek.temizle === true && Array.isArray(istek.idler) ? istek.idler.map(Number) : [];
    const dusurulecek = kalan.filter((id) => secili.includes(id));
    let temizlenen = 0;
    if (kabul.length || dusurulecek.length) {
      const yol2 = '/onay.php', govde = JSON.stringify({ kabul: kabul.concat(dusurulecek), red: [] });
      const o = await fetch(AKTARICI + yol2, { method: 'POST', body: govde, headers: { 'Content-Type': 'application/json', ...aktariciBasliklari(a, 'POST', yol2, govde) }, signal: AbortSignal.timeout(10000) });
      if (!o.ok) return json({ message: 'Aktarıcı işlemi kabul etmedi (HTTP ' + o.status + '). Hiçbir kayıt silinmedi.' }, 502);
      if (dusurulecek.length) {
        // "silindi" demeden önce listeyi yeniden okuyup gerçekten çıktığını doğrula
        const r3 = await fetch(AKTARICI + yol, { headers: aktariciBasliklari(a, 'GET', yol), signal: AbortSignal.timeout(10000) });
        if (!r3.ok) return json({ message: 'Silme sonucu doğrulanamadı; sayfayı yenileyip tekrar bakın.' }, 502);
        const j3 = await r3.json(), duran = (j3.kayitlar || []).map((k) => Number(k.id));
        temizlenen = dusurulecek.filter((id) => !duran.includes(id)).length;
        const k0 = await sistemOku('kontrol').catch(() => null); // üstteki uyarı 10 dakika beklemeden güncellensin
        if (k0 && k0.aktarici) await sistemYaz('kontrol', { ...k0, aktarici: { ...k0.aktarici, karantina: Number(j3.karantina) || 0 } }).catch(() => {});
      }
    }
    return json({ toplam: kayitlar.length, kurtarilan: kabul.length, reddedilen: kalan.length, temizlenen, ayrinti });
  } catch (e) {
    console.error('Karantina yeniden deneme:', e && e.message);
    return json({ message: 'İşlem tamamlanamadı, biraz sonra tekrar deneyin.' }, 503);
  }
};
