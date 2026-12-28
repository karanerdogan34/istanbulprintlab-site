// Yönetim: hesaplayıcıdan gelen sipariş talepleri (mail gelmese bile hepsi burada görünür) ve Google bağlantı durumu.
import { OTURUM, cerezOku, coz, json } from '../lib/ortak.mjs';
import { sonTalepler, telefonDuzelt } from '../lib/talep.mjs';
import { linkOku } from '../lib/kayit.mjs';
import { sessiz } from '../lib/talep-islem.mjs';
import { baglantiDurumu } from '../lib/google.mjs';
import { saglikOku } from '../lib/saglik.mjs';

export default async (req) => {
  const kaynak = req.headers.get('origin');
  const ayniSite = kaynak && kaynak === new URL(req.url).origin;
  if (req.method !== 'POST' || !ayniSite || req.headers.get('x-yonetim') !== '1') return json({ message: 'İzin yok' }, 403);
  const cerez = cerezOku(req, OTURUM);
  if (!cerez || !coz(cerez)) return json({ message: 'Önce yönetim uygulamasına giriş yapın.' }, 401);
  try {
    const [L, google, saglik] = await Promise.all([sonTalepler(), baglantiDurumu(), saglikOku()]);
    // Ödeme durumu: ödenen / yarım kalan (ödenebilir ama ödenmemiş) / teklif-talep. Talepte işaret yoksa bağlantıdan bakılır.
    const linkDurum = {};
    await Promise.all(L.filter((k) => !k.odendi && k.odeme && k.odeme.linkId).map(async (k) => { const l = await linkOku(k.odeme.linkId).catch(() => null); linkDurum[k.no] = l && l.durum; }));
    const durum = (k) => (k.odendi || linkDurum[k.no] === 'odendi' ? 'odendi' : k.hesap && k.hesap.odenebilir ? (sessiz(k) ? 'yarim' : 'sorunlu') : 'talep');
    if (google.bagli && saglik && saglik.ok === false) { google.calismiyor = true; google.hata = saglik.hata; google.ilkHata = saglik.ilkHata; }
    if (saglik) google.sonKontrol = saglik.zaman;
    return json({ google, talepler: L.map((k) => ({
      no: k.no, zaman: k.zaman, urunAd: k.urunAd, sayfa: k.sayfa, dosyaSonra: !!k.dosyaSonra, telefon: k.telefon || (k.odendi && k.odendi.telefon) || '', tel: telefonDuzelt(k.telefon || (k.odendi && k.odendi.telefon)), ad: k.ad, not: k.not,
      ozet: k.ozet, toplam: k.toplam, durum: durum(k), odemeAcildi: !!(k.odeme && k.odeme.link), odemeYok: k.odemeYok || null, hatirlatma: !!(k.izin && k.izin.hatirlatma), test: !!(k.odendi && k.odendi.test), dosya: k.dosya ? { ad: k.dosya.ad, boyut: k.dosya.boyut, durum: k.dosya.durum, link: k.dosya.link } : null, mail: k.mail, asama: k.asama || null,
    })) });
  } catch (e) {
    console.error('Talep listesi okunamadı:', e && e.message);
    return json({ message: 'Talepler okunamadı, biraz sonra tekrar deneyin.' }, 503);
  }
};
