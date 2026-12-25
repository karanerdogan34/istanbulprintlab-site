// Yönetim: tek bir sipariş talebini kalıcı siler (deneme kayıtları için). Ödemesi alınmış talep hiçbir şekilde silinmez.
//   POST { no, onay: no }  → onay alanı aynı numarayı taşımalıdır (yanlış satıra basmaya karşı)
import { OTURUM, cerezOku, coz, json } from '../lib/ortak.mjs';
import { talepOku, talepSil, NO_DESENI } from '../lib/talep.mjs';
import { linkOku, linkAtomik } from '../lib/kayit.mjs';

export default async (req) => {
  const kaynak = req.headers.get('origin');
  if (req.method !== 'POST' || !kaynak || kaynak !== new URL(req.url).origin || req.headers.get('x-yonetim') !== '1') return json({ message: 'İzin yok' }, 403);
  const cerez = cerezOku(req, OTURUM);
  if (!cerez || !coz(cerez)) return json({ message: 'Önce yönetim uygulamasına giriş yapın.' }, 401);
  let g;
  try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  const no = String(g.no || '');
  if (!NO_DESENI.test(no) || g.onay !== no) return json({ message: 'Talep numarası doğrulanamadı.' }, 400);
  try {
    const k = await talepOku(no);
    if (!k) return json({ message: 'Talep bulunamadı; zaten silinmiş olabilir.' }, 404);
    if (k.odendi) return json({ message: 'Ödemesi alınmış sipariş silinemez.' }, 409);
    if (k.odeme && k.odeme.linkId) {
      const l = await linkOku(k.odeme.linkId);
      if (l && l.durum === 'odendi') return json({ message: 'Ödemesi alınmış sipariş silinemez.' }, 409);
      if (l && l.durum === 'bekliyor') {
        const r = await linkAtomik(k.odeme.linkId, (x) => {
          if (x.durum !== 'bekliyor' || (x.sonDenemeZaman && Date.now() - Date.parse(x.sonDenemeZaman) < 35 * 60e3)) return null;
          return { ...x, durum: 'iptal', iptal: { zaman: new Date().toISOString(), neden: 'talep silindi' } };
        });
        if (!r.tamam) return json({ message: 'Bu talebin ödeme sayfası açık olabilir; 35 dakika sonra tekrar deneyin.' }, 409);
      }
    }
    return (await talepSil(no)) ? json({ tamam: true, no }) : json({ message: 'Silinemedi, tekrar deneyin.' }, 503);
  } catch (e) {
    console.error('Talep silinemedi:', no, e && e.message);
    return json({ message: 'Silinemedi, biraz sonra tekrar deneyin.' }, 503);
  }
};
