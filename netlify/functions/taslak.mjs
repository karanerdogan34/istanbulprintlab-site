// Yönetim paneli taslağı ve yayın geçmişi sunucuda (Netlify Blobs): panel hangi cihazdan açılırsa açılsın aynı taslak görünür.
// - Yalnızca giriş yapmış site sahibi (yönetim oturum çerezi + aynı site + özel başlık).
// - Taslak sürümlüdür: yazarken "taban" sürüm gönderilir; arada başka cihaz yazdıysa 409 döner, panel kullanıcıya sorar.
// - Fotoğraflar ayrı anahtarlarda durur; taslakta artık geçmeyen fotoğraflar her yazışta silinir.
import { getStore } from '@netlify/blobs';
import { OTURUM, cerezOku, coz, json } from '../lib/ortak.mjs';

const DOSYA = /^\/img\/yuklenen\/(projeler|urunler|vakalar|anasayfa|sayfalar|galeri)\/[a-z0-9-]+\.jpg$|^\/img\/yuklenen\/logo\/[a-z0-9-]+\.png$|^\/img\/yuklenen\/hero\/[a-z0-9-]+\.(jpg|mp4)$/;
const EN_BUYUK_TASLAK = 3 * 1024 * 1024;
const EN_BUYUK_DOSYA = 4 * 1024 * 1024; // base64 ile ~5,4 MB; Netlify istek sınırının altında
const depo = () => getStore({ name: 'panel-taslak', consistency: 'strong' });

async function oku(S) {
  const t = await S.get('taslak', { type: 'json' });
  return t && Array.isArray(t.islemler) ? t : { surum: 0, islemler: [], zaman: 0, cihaz: '' };
}

export default async (req) => {
  const kaynak = req.headers.get('origin');
  if (req.method !== 'POST' || !kaynak || kaynak !== new URL(req.url).origin || req.headers.get('x-yonetim') !== '1') return json({ message: 'İzin yok' }, 403);
  const cerez = cerezOku(req, OTURUM);
  if (!cerez || !coz(cerez)) return json({ message: 'Giriş gerekli' }, 401);
  let g; try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  const S = depo();
  const bas = { 'Cache-Control': 'no-store' };
  switch (g && g.islem) {
    case 'oku': {
      const t = await oku(S);
      const gecmis = (await S.get('gecmis', { type: 'json' })) || [];
      return json({ ...t, gecmis }, 200, bas);
    }
    case 'yaz': {
      if (!Array.isArray(g.islemler) || !Array.isArray(g.dosyalar) || !Number.isInteger(g.taban)) return json({ message: 'Geçersiz istek' }, 400);
      const metin = JSON.stringify(g.islemler);
      if (metin.length > EN_BUYUK_TASLAK) return json({ message: 'Taslak çok büyük; önce bir kısmını yayınlayın.' }, 413);
      const t = await oku(S);
      if (t.surum !== g.taban) return json({ kod: 'cakisma', ...t }, 409, bas);
      const yeni = { surum: t.surum + 1, islemler: g.islemler, zaman: Date.now(), cihaz: String(g.cihaz || '').slice(0, 60) };
      await S.setJSON('taslak', yeni);
      // Taslakta artık geçmeyen fotoğraflar silinir.
      const kullanilan = new Set(g.dosyalar.map(String));
      const { blobs } = await S.list({ prefix: 'dosya:' });
      await Promise.all(blobs.filter((b) => !kullanilan.has(b.key.slice(6))).map((b) => S.delete(b.key)));
      return json({ surum: yeni.surum, zaman: yeni.zaman }, 200, bas);
    }
    case 'dosyaYaz': {
      const yol = String(g.yol || '');
      if (!DOSYA.test(yol) || typeof g.veri !== 'string') return json({ message: 'Geçersiz dosya' }, 400);
      const b = Buffer.from(g.veri, 'base64');
      if (!b.length || b.length > EN_BUYUK_DOSYA) return json({ message: 'Dosya çok büyük' }, 413);
      await S.set('dosya:' + yol, b, { metadata: { tur: yol.endsWith('.png') ? 'image/png' : yol.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg' } });
      return json({ tamam: true }, 200, bas);
    }
    case 'dosyaOku': {
      const yol = String(g.yol || '');
      if (!DOSYA.test(yol)) return json({ message: 'Geçersiz dosya' }, 400);
      const b = await S.get('dosya:' + yol, { type: 'arrayBuffer' });
      if (!b) return json({ message: 'Dosya bulunamadı' }, 404, bas);
      return json({ veri: Buffer.from(b).toString('base64'), tur: yol.endsWith('.png') ? 'image/png' : yol.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg' }, 200, bas);
    }
    case 'gecmisYaz': {
      const G = Array.isArray(g.gecmis) ? g.gecmis.slice(-30) : null;
      if (!G || G.some((x) => !x || !/^[0-9a-f]{40}$/.test(String(x.sha || '')))) return json({ message: 'Geçersiz istek' }, 400);
      await S.setJSON('gecmis', G);
      return json({ tamam: true }, 200, bas);
    }
    default:
      return json({ message: 'Geçersiz istek' }, 400);
  }
};
