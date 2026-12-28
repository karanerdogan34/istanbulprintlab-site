// Hesaplayıcı: Drive'a yüklenen dosyanın durumu ve sonucu.
//   { durum: 1 }  → yükleme oturumunda kaç bayt alındığını sunucu sorar (tarayıcı Range başlığını okuyamazsa); süresi dolmuşsa yeni oturum açar
//   { id }        → dosya bitti: gerçekten bizim klasörümüzde, bu talebin numarasıyla ve beyan edilen boyutta olduğu doğrulanır, ikinci mail gider
//   { bilgi: 1 }  → dosya gönderme sayfası: ürünün adı, seçimleri ve dosya durumu
//   { yeniDosya } → dosyasını ödemeden sonra gönderen müşteri: yükleme adresi açılır
//   { hata }      → yükleme başarısız: "DOSYA YÜKLENEMEDİ" maili
// Gönderilemeyen mailler ve sonucu hiç bildirilmeyen yüklemeler talep-kontrol (zamanlanmış) tarafından tamamlanır.
import crypto from 'node:crypto';
import { json } from '../lib/ortak.mjs';
import { talepOku, talepGuncelle, anahtarDogru, kotaAyir, NO_DESENI } from '../lib/talep.mjs';
import { oturumDurumu, yuklemeOturumu } from '../lib/google.mjs';
import { dosyaSonucla, dosyaDogrula, dosyaBilgisiCoz, yuklemeAdresi } from '../lib/talep-islem.mjs';

export default async (req) => {
  const url = new URL(req.url), kaynak = req.headers.get('origin');
  if (req.method !== 'POST' || !kaynak || kaynak !== url.origin || !(req.headers.get('content-type') || '').startsWith('application/json')) return json({ message: 'İzin yok' }, 403);
  let g;
  try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  const no = String(g.no || '');
  if (!NO_DESENI.test(no) || !(await anahtarDogru(no, g.anahtar))) return json({ message: 'İzin yok' }, 403);
  const k = await talepOku(no);
  // Dosyası sipariş sırasında yüklenemeyen müşteri: ürün yine sepete girer, dosya ödemeden sonra istenir
  if (k && g.sonra) { const v = await talepGuncelle(no, (e) => ((e.dosya || {}).durum === 'tamam' || e.dosyaSonra ? null : { ...e, dosyaSonra: true, dosya: { durum: 'yok', denenen: (e.dosya || {}).ad || '' }, mail: { ...e.mail, dosya: false } })); return json({ tamam: true, dosyaSonra: !!v.dosyaSonra }); }
  if (k && g.bilgi) return json({ kod: (k.hesap || {}).kod || '', girdi: (k.hesap || {}).girdi || {}, urunAd: k.urunAd, secim: k.secim || [], gorsel: k.gorsel || '', durum: (k.dosya && k.dosya.durum) || 'yok', ad: (k.dosya && k.dosya.ad) || '', dosyaSonra: !!k.dosyaSonra, odendi: !!k.odendi });
  if (k && g.yeniDosya) {
    if (!k.dosyaSonra) return json({ message: 'Bu sipariş için dosya beklenmiyor. Sorunuz varsa WhatsApp\'tan yazın.' }, 409);
    if (k.dosya && k.dosya.durum === 'tamam') return json({ tamam: true, bitti: true });
    const c = dosyaBilgisiCoz(g.yeniDosya), uyari = String(g.uyari || '').replace(/[<>\u0000-\u001F]/g, ' ').slice(0, 300);
    if (c.hata) return json({ message: c.hata }, c.kod);
    if (c.dosya.durum !== 'yukleniyor') return json({ message: 'Dosya seçin.' }, 400);
    // Aynı dosya yeniden seçildiyse yarım kalan yükleme sürer; başka dosya seçildiyse yeni oturum açılır
    const ayni = k.dosya && k.dosya.oturum && k.dosya.ad === c.dosya.ad && k.dosya.boyut === c.dosya.boyut && k.dosya.durum === 'yukleniyor';
    if (!ayni && !(await kotaAyir(c.dosya.boyut))) return json({ message: 'Dosyanız şu an siteden alınamıyor. Lütfen WhatsApp\'tan gönderin.', wa: true }, 503);
    try {
      const v = ayni ? k : await talepGuncelle(no, (e) => (e.dosya && e.dosya.durum === 'tamam' ? null : { ...e, dosya: c.dosya, not: uyari ? 'Dosya kontrolü: ' + uyari : e.not, mail: { ...e.mail, dosya: false, dosyaYedek: false } }));
      if (v.dosya.durum === 'tamam') return json({ tamam: true, bitti: true });
      const y = await yuklemeAdresi(v, url.origin);
      if (!y.yukleme) return json({ message: 'Dosyanız şu an siteden alınamıyor. Lütfen tekrar deneyin ya da WhatsApp\'tan gönderin.', wa: true }, 503);
      return json({ yukleme: y.yukleme });
    } catch (e) { console.error('Sonradan gelen dosya:', no, e && e.message); return json({ message: 'Dosya şu an alınamadı. Lütfen tekrar deneyin.' }, 503); }
  }
  if (!k || !k.dosya || !k.dosya.oturum) return json({ message: 'Talep bulunamadı' }, 404);
  if (k.dosya.durum === 'tamam') return json({ tamam: true, bitti: true });

  try {
    if (g.durum) {
      const d = await oturumDurumu(k.dosya.oturum, k.dosya.boyut);
      if (d.gecersiz) { // oturumun süresi dolmuş: yeni oturum, yükleme baştan. Yalnızca kilidi alan istek Google'da oturum açar.
        const eski = k.dosya.oturum, simdi = Date.now(), kimlik = crypto.randomUUID();
        const kl = await talepGuncelle(no, (e) => (e.dosya.oturum !== eski || (e.dosya.kilit && simdi - e.dosya.kilit.t < 20000) ? null : { ...e, dosya: { ...e.dosya, kilit: { t: simdi, id: kimlik } } }));
        if (kl.dosya.oturum !== eski) return json({ yeni: kl.dosya.oturum, sonraki: 0 });
        if (!kl.dosya.kilit || kl.dosya.kilit.id !== kimlik) return json({ message: 'Geçici hata' }, 503); // diğer istek yeniliyor; tarayıcı birazdan tekrar sorar
        const o = await yuklemeOturumu({ ad: no + ' - ' + k.dosya.ad, boyut: k.dosya.boyut, tur: k.dosya.tur, aciklama: k.urunAd + ' · ' + k.telefon, origin: url.origin });
        const s = await talepGuncelle(no, (e) => (e.dosya.oturum !== eski ? null : { ...e, dosya: { ...e.dosya, oturum: o.adres, klasor: o.klasorId, kilit: null } }));
        return json({ yeni: s.dosya.oturum, sonraki: 0 });
      }
      if (!d.bitti) return json({ sonraki: d.sonraki });
      if (!d.id) return json({ message: 'Geçici hata' }, 503);
      g = { id: d.id };
    }
    if (g.id) {
      const f = await dosyaDogrula(k, g.id);
      if (!f) return json({ message: 'Dosya doğrulanamadı' }, 409);
      await dosyaSonucla(no, f);
      return json({ tamam: true, bitti: true });
    }
    if (g.hata) {
      // Önce Drive'a sor: tarayıcı hata sansa da dosya tamamlanmış olabilir
      // Önce Drive'a sor; sorulamazsa (geçici hata) durum değiştirilmez, 503 döner ve talep-kontrol sonra tamamlar
      const d = await oturumDurumu(k.dosya.oturum, k.dosya.boyut);
      const f = d.bitti && d.id ? await dosyaDogrula(k, d.id) : null;
      if (!f && d.bitti) return json({ tamam: false }); // dosya Drive'da ama bu talebe uymuyor/doğrulanamadı: talep-kontrol bakar
      await dosyaSonucla(no, f || { hata: g.hata });
      return json({ tamam: !!f, bitti: !!f });
    }
  } catch (e) {
    console.error('Dosya durumu işlenemedi:', no, e && e.message);
    return json({ message: 'Geçici hata' }, 503);
  }
  return json({ message: 'Geçersiz istek' }, 400);
};
