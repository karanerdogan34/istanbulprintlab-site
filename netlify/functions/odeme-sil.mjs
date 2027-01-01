// Yönetim: TEST ödeme kayıtlarını kalıcı siler. Gerçek ödeme kaydı hiçbir şekilde silinmez: fatura bilgisi ve sözleşme onayının kanıtı odur.
//   POST { oidler: [PayTR no, ...], onay: kayıt sayısı }  → onay sayısı listeyle aynı olmalıdır (eksik / hatalı isteğe karşı)
import { OTURUM, cerezOku, coz, json } from '../lib/ortak.mjs';
import { denemeOku, denemeSil } from '../lib/kayit.mjs';

const AZAMI = 50, ACIK_MS = 35 * 60e3;

// Silinebilir mi? Hem ödeme başlarken mağaza test modundaydı hem de (sonuç geldiyse) PayTR sonucu "test" diye bildirdi.
export function silinemezNedeni(d) {
  if (d.test !== true) return 'gerçek ödeme kaydı';
  if (d.sonuc && d.sonuc.toplam != null && d.sonuc.test !== true) return 'PayTR bu ödemeyi test olarak bildirmedi';
  if (d.durum === 'baslatildi' && Date.now() - Date.parse(d.zaman) < ACIK_MS) return 'ödeme sayfası hâlâ açık olabilir, 35 dakika sonra deneyin';
  return '';
}

export default async (req) => {
  const kaynak = req.headers.get('origin');
  if (req.method !== 'POST' || !kaynak || kaynak !== new URL(req.url).origin || req.headers.get('x-yonetim') !== '1') return json({ message: 'İzin yok' }, 403);
  const cerez = cerezOku(req, OTURUM);
  if (!cerez || !coz(cerez)) return json({ message: 'Önce yönetim uygulamasına giriş yapın.' }, 401);
  let g;
  try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  const L = Array.isArray(g && g.oidler) ? [...new Set(g.oidler.map(String))] : [];
  if (!L.length || L.length > AZAMI || L.some((x) => !/^[A-Za-z0-9]{1,64}$/.test(x)) || g.onay !== L.length) return json({ message: 'Silinecek kayıtlar doğrulanamadı.' }, 400);
  const silinen = [], silinmeyen = [];
  for (const oid of L) {
    try {
      const d = await denemeOku(oid);
      if (!d) { silinen.push(oid); continue; } // zaten silinmiş
      const neden = silinemezNedeni(d);
      if (neden) { silinmeyen.push({ oid, neden }); continue; }
      await denemeSil(oid);
      if (await denemeOku(oid)) silinmeyen.push({ oid, neden: 'silinemedi, tekrar deneyin' }); else silinen.push(oid);
    } catch (e) {
      console.error('Test ödemesi silinemedi:', oid, e && e.message);
      silinmeyen.push({ oid, neden: 'silinemedi, tekrar deneyin' });
    }
  }
  return json({ silinen, silinmeyen }, silinen.length ? 200 : 409);
};
