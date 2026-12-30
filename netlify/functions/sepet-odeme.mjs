// Sepet: birden çok sipariş talebini tek ödemeyle öder (G&W düzeni, Aralık 2026).
// Her kalem, ürün sayfasında kaydedilmiş (ve dosyası yüklenmiş) bir taleptir; tarayıcı yalnız talep no + anahtar gönderir.
// Tutarlar sunucuda, tek ürün ödemesindeki fiyat motoruyla yeniden hesaplanır; tarayıcının yazdığı tutara bakılmaz.
// En az sipariş tutarı (KDV dahil 999 ₺) sepetin TOPLAMINA bir kez uygulanır; laminasyon dahil, kargo hariç (Karan Bey, 28 Ara 2026).
// Kargo sepet başına bir kez: kargolanan kalemlerin KDV dahil toplamı eşiğin altındaysa tek kargo ücreti, üstündeyse ücretsiz
// (hiçbir durumda kalemlerin tek tek ödenmesinden fazla tutmaz).
//   POST { kalemler: [{no, anahtar}], onizleme: true }  → kalem tutarları, kargo, toplam (hiçbir şey yazılmaz)
//   POST { kalemler: [{no, anahtar}] }                  → imzalı ödeme bağlantısı (/odeme/?l=…)
//   POST { adet: {no, anahtar, adet} }                  → talebin adedini değiştirir (tutar sunucuda yeniden hesaplanır)
import crypto from 'node:crypto';
import { json } from '../lib/ortak.mjs';
import { ayarlar, linkImzala, SITE } from '../lib/paytr.mjs';
import { linkOku, linkYaz, linkAtomik, sonDenemeBasarisiz } from '../lib/kayit.mjs';
import { talepOku, talepGuncelle, anahtarDogru, NO_DESENI, yeniNo } from '../lib/talep.mjs';
import { fiyatlar } from '../lib/uretilen/siparis-motor.mjs';
import { tutarHesapla, odemeAcilamadi } from './talep-odeme.mjs';
import { adetDegisir, adetHesapla, adetTam, ozetAdet, tlYazi } from '../lib/adet.mjs';

const GUN = 86400e3;
const EN_FAZLA = 8;
const KILIT_MS = 2 * 60e3; // odeme-baslat ile aynı: açık bir ödeme penceresi olan bağlantı iptal edilmez
const ADET_KILIT_MS = 35 * 60e3; // PayTR ödeme penceresi 30 dk açık kalabilir: o sürede eski adetle ödeme gelebilir, adet değiştirilmez
const DOSYASIZ = new Set(['folyo-yazi-kesim']);
const NEDEN = {
  'uygun-degil': 'Bu ürün teklifle fiyatlandırılıyor; sepetten çıkarın, talebiniz bize ulaştı.',
  teklif: 'Bu ürün teklifle fiyatlandırılıyor; sepetten çıkarın, talebiniz bize ulaştı.',
  urun: 'Bu ürün artık satışta değil; sepetten çıkarın.',
  hesap: 'Bu ürünün fiyatı hesaplanamadı; sepetten çıkarıp yeniden ekleyin.',
};

async function kalemOku(x) {
  const no = String((x && x.no) || '');
  if (!NO_DESENI.test(no) || !(await anahtarDogru(no, x.anahtar))) return { no, hata: 'Bu ürün doğrulanamadı; sepetten çıkarın.' };
  const k = await talepOku(no);
  if (!k) return { no, hata: 'Bu ürün bulunamadı; sepetten çıkarın.' };
  const dosyaGerekli = !((DOSYASIZ.has(k.hesap && k.hesap.kod) || ((fiyatlar.urunler[k.hesap && k.hesap.kod] || {}).tur === 'hazir')) && k.hesap.girdi && !k.dosya.ad); // hazır üründe logo isteğe bağlı
  const dosyaBekliyor = !!k.dosyaSonra && !['tamam', 'yukleniyor'].includes((k.dosya || {}).durum); // müşteri dosyayı ödemeden sonra gönderecek
  if (dosyaGerekli && !dosyaBekliyor && (!k.dosya || k.dosya.durum !== 'tamam')) return { no, hata: 'Bu ürünün dosyası henüz yüklenmedi.' };
  const t = tutarHesapla(k);
  if (!t.kurus) return { no, hata: NEDEN[t.neden] || 'Bu ürün için online ödeme açılamadı.' };
  let odendi = false, bekleyen = null;
  if (k.odeme && k.odeme.linkId) {
    const l = await linkOku(k.odeme.linkId);
    if (l && l.durum === 'odendi') odendi = true;
    else if (l && l.durum === 'bekliyor') bekleyen = { id: k.odeme.linkId, link: k.odeme.link, kayit: l };
  }
  if (odendi) return { no, hata: 'Bu ürünün ödemesi alınmış; sepetten çıkarın.', odendi: true };
  return { no, k, t, bekleyen, dosyaBekliyor, mal: t.urunKurus };
}

// Sepet kargosu: kalemlerin tek tek kargo ücretlerinden hiçbir zaman fazla değil
function kargoHesapla(kalemler) {
  const G = fiyatlar.genel || {};
  const esik = Math.round(Number(G.kargo_ucretsiz_esik || 0) * 100), ucret = Math.round(Number(G.kargo_ucreti || 0) * 100);
  const gonderilen = kalemler.filter((x) => !x.t.nakliye && !x.t.yurtdisi);
  const ucretli = gonderilen.some((x) => (x.t.kargoKurus || 0) > 0);
  const malToplam = gonderilen.reduce((s, x) => s + x.mal, 0);
  if (!ucretli) return { kargo: 0, kalan: 0 };
  return esik && malToplam >= esik ? { kargo: 0, kalan: 0 } : { kargo: ucret, kalan: esik ? esik - malToplam : 0 };
}

// En az tutarın altında kalan sepet, ürün bedeli olarak en az tutara tamamlanır. Yalnız takvim varsa (asgari_yok) tamamlama yoktur.
function asgariFark(kalemler) {
  const G = fiyatlar.genel || {}, mal = kalemler.reduce((s, x) => s + x.mal, 0);
  if (!mal || kalemler.every((x) => x.t.asgariYok)) return 0;
  const carpan = kalemler[0].t.yurtdisi ? (G.yurtdisi_carpan || 1.2) : 1 + (G.kdv_orani || 0);
  return Math.max(0, Math.round(Number(G.asgari_baski || 0) * carpan * 100) - mal);
}
const gosterim = (x) => ({ talep: x.no, ad: x.k.urunAd, secim: (x.k.secim || []).filter((s) => !/^(Adet\b|Set sayısı)/i.test(s)), gorsel: x.k.gorsel || '', adet: String(x.k.hesap.girdi.adet || '1'), kurus: x.mal, dosyaSonra: x.dosyaBekliyor });

async function adetDegistir(x) {
  const no = String((x && x.no) || ''), yeni = adetTam(x && x.adet);
  if (!NO_DESENI.test(no) || !(await anahtarDogru(no, x.anahtar))) return json({ message: 'Bu ürün doğrulanamadı.' }, 403);
  if (!yeni) return json({ message: 'Adet 1 veya daha büyük bir tam sayı olmalı.' }, 400);
  const k = await talepOku(no);
  if (!k) return json({ message: 'Bu ürün bulunamadı; sepetten çıkarın.' }, 404);
  if (!adetDegisir(k)) return json({ message: 'Bu ürünün adedi ürün sayfasından değiştirilir.' }, 409);
  const h = adetHesapla(k, yeni);
  if (h.hata) return json({ message: h.hata }, 409);
  if (String(k.hesap.girdi.adet) === String(yeni)) return json({ no, adet: yeni });
  if (k.odendi) return json({ message: 'Bu ürünün ödemesi alınmış; adedi değiştirilemez.' }, 409);
  // Eski adetle açılmış ödeme bağlantısı önce iptal edilir: eski tutarla ödeme gelemesin
  if (k.odeme && k.odeme.linkId) {
    const r = await linkAtomik(k.odeme.linkId, (l) => {
      if (l.durum !== 'bekliyor') return null;
      if (l.sonDenemeZaman && Date.now() - Date.parse(l.sonDenemeZaman) < ADET_KILIT_MS) return null;
      return { ...l, durum: 'iptal', iptal: { zaman: new Date().toISOString(), neden: 'adet' } };
    });
    if (!r.tamam && r.kayit) {
      if (r.kayit.durum === 'odendi') return json({ message: 'Bu ürünün ödemesi alınmış; adedi değiştirilemez.' }, 409);
      if (r.kayit.durum === 'bekliyor') return json({ message: 'Bu ürün için az önce ödeme sayfası açıldı. Adedi değiştirmek için ürünü sepetten çıkarıp yeniden ekleyin.' }, 409);
    }
  }
  const y = await talepGuncelle(no, (e) => {
    if (e.odendi || !e.hesap || !e.hesap.girdi) return null;
    const ilk = (e.adetDegisti && e.adetDegisti.ilk) || String(e.hesap.girdi.adet);
    return { ...e, hesap: { ...e.hesap, girdi: { ...e.hesap.girdi, adet: String(yeni) } }, toplam: tlYazi(h.tutar), ozet: ozetAdet(e.ozet, ilk, yeni, h.tutar), adetDegisti: { ilk, zaman: new Date().toISOString() } };
  });
  if (!y || String(y.hesap.girdi.adet) !== String(yeni)) return json({ message: 'Adet değiştirilemedi. Sayfayı yenileyip tekrar deneyin.' }, 409);
  return json({ no, adet: yeni });
}

export default async (req) => {
  const url = new URL(req.url), kaynak = req.headers.get('origin');
  if (req.method !== 'POST' || !kaynak || kaynak !== url.origin || !(req.headers.get('content-type') || '').startsWith('application/json')) return json({ message: 'İzin yok' }, 403);
  let g;
  try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  if (g.adet && typeof g.adet === 'object') {
    try { return await adetDegistir(g.adet); } catch (e) { console.error('Sepette adet:', e && e.message); return json({ message: 'Adet şu an değiştirilemedi. Lütfen tekrar deneyin.' }, 503); }
  }
  const ham = Array.isArray(g.kalemler) ? g.kalemler : [];
  if (!ham.length) return json({ message: 'Sepetiniz boş.' }, 400);
  if (ham.length > EN_FAZLA) return json({ message: 'Bir ödemede en fazla ' + EN_FAZLA + ' ürün olabilir.' }, 400);
  const nolar = [...new Set(ham.map((x) => String((x && x.no) || '')))];
  if (nolar.length !== ham.length) return json({ message: 'Sepette aynı ürün iki kez var; birini çıkarın.' }, 400);

  const okunan = await Promise.all(ham.map(kalemOku));
  const hatali = okunan.filter((x) => x.hata);
  const iyi = okunan.filter((x) => !x.hata);
  const kh = iyi.length ? kargoHesapla(iyi) : { kargo: 0, kalan: 0 }, kargo = kh.kargo;
  const urunler = iyi.reduce((s, x) => s + x.mal, 0), fark = asgariFark(iyi), mal = urunler + fark;
  const yd = iyi.some((x) => x.t.yurtdisi), yi = iyi.some((x) => !x.t.yurtdisi);
  const ozet = {
    kalemler: okunan.map((x) => (x.hata ? { no: x.no, hata: x.hata, odendi: !!x.odendi } : { no: x.no, kurus: x.mal, dosyaSonra: x.dosyaBekliyor, ad: x.k.urunAd, nakliye: !!x.t.nakliye, adet: x.k.hesap.girdi.adet, adetOlur: adetDegisir(x.k) })),
    kargoKurus: kargo, toplamKurus: mal + kargo, urunlerKurus: urunler, asgariFarkKurus: fark, ucretsizKargoyaKalanKurus: kh.kalan,
    nakliye: iyi.some((x) => x.t.nakliye), yurtdisi: yd, kargoAyrica: iyi.some((x) => x.t.kargoAyrica),
  };
  if (g.onizleme) return json(ozet);

  if (hatali.length) return json({ ...ozet, message: 'Sepetteki bazı ürünler ödenemiyor; işaretli ürünleri çıkarın.' }, 409);
  if (yd && yi) return json({ ...ozet, message: 'Yurt içi ve yurt dışı siparişler aynı ödemede birleştirilemez.' }, 409);
  const a = ayarlar();
  if (!a) { await Promise.all(iyi.map((x) => odemeAcilamadi(x.no, 'online ödeme kapalı'))); return json({ message: 'Online ödeme şu an kullanılamıyor. Talepleriniz bize ulaştı; size dönüş yapacağız.' }, 503); }

  const kume = [...nolar].sort().join(',');
  // 1) Aynı sepet için daha önce açılmış, hâlâ geçerli bağlantı varsa aynısı kullanılır (çift tıklama, sayfa yenileme)
  const ortak = iyi[0].bekleyen;
  if (ortak && iyi.every((x) => x.bekleyen && x.bekleyen.id === ortak.id) && ortak.kayit.siparis && ortak.kayit.siparis.kume === kume
      && ortak.kayit.k === mal + kargo && ortak.kayit.b > Date.now() + 3600e3 && ortak.link) return json({ link: ortak.link, kurus: mal + kargo });

  // 2) Eş zamanlı iki istek iki bağlantı açmasın: sepetin ilk talebine kısa süreli kilit
  const ilk = [...nolar].sort()[0], id = crypto.randomBytes(12).toString('hex'), simdi = Date.now();
  let kilit;
  try {
    kilit = await talepGuncelle(ilk, (e) => ((e.sepetKilit && simdi - e.sepetKilit.t < 30000) ? null : { ...e, sepetKilit: { t: simdi, id } }));
  } catch (_) { return json({ message: 'Ödeme sayfası şu an açılamadı. Lütfen tekrar deneyin.' }, 503); }
  if (!kilit || !kilit.sepetKilit || kilit.sepetKilit.id !== id) return json({ message: 'Ödeme sayfası hazırlanıyor, lütfen birkaç saniye sonra tekrar deneyin.' }, 409);

  try {
    // 3) Kalemlerin eski, ödenmemiş bağlantıları iptal edilir: aynı ürün iki ayrı bağlantıyla ödenemesin
    for (const x of iyi) {
      if (!x.bekleyen) continue;
      const bitti = await sonDenemeBasarisiz(x.bekleyen.kayit) ? x.bekleyen.kayit.sonDeneme : null;
      const r = await linkAtomik(x.bekleyen.id, (l) => {
        if (l.durum !== 'bekliyor') return null;
        if (l.sonDenemeZaman && l.sonDeneme !== bitti && Date.now() - Date.parse(l.sonDenemeZaman) < KILIT_MS) return null;
        return { ...l, durum: 'iptal', iptal: { zaman: new Date().toISOString(), neden: 'sepet' } };
      });
      if (!r.tamam && r.kayit) {
        if (r.kayit.durum === 'odendi') return json({ message: 'Sepetteki bir ürünün ödemesi az önce alındı; sayfayı yenileyin.' }, 409);
        if (r.kayit.durum === 'bekliyor') return json({ message: 'Bu ürünler için az önce bir ödeme sayfası açıldı. Lütfen o pencereden devam edin ya da 2 dakika sonra tekrar deneyin.' }, 409);
      }
    }

    // 4) Tek ödeme bağlantısı
    const sepetNo = 'S' + yeniNo().slice(1);
    const aciklama = iyi.map((x) => x.k.urunAd).join(', ').slice(0, 100); // müşterinin tanıyacağı ürün adları
    const veri = { i: id, n: sepetNo, a: aciklama, k: mal + kargo, t: 12, b: Date.now() + 3 * GUN };
    if (kargo > 0) veri.kg = kargo;
    if (yd) { veri.yd = 1; veri.a = ('Yurt dışı · ' + veri.a).slice(0, 100); }
    if (ozet.kargoAyrica) veri.a = ('Kargo hariç · ' + veri.a).slice(0, 100);
    if (ozet.nakliye) veri.ny = 1;
    const telefon = ((iyi.find((x) => x.k.telefon) || { k: {} }).k.telefon) || ''; // sepetli siparişte telefon ödeme sayfasından gelir
    await linkYaz(id, { ...veri, durum: 'bekliyor', olusturma: new Date().toISOString(), test: a.test === '1', kaynak: 'sepet',
      siparis: { sepet: sepetNo, kume, telefon, asgariFarkKurus: fark, gosterim: iyi.map(gosterim), kalemler: iyi.map((x) => ({
        talep: x.no, urun: x.k.hesap.kod, urunAd: x.k.urunAd, girdi: x.k.hesap.girdi, kurus: x.mal, tekKargoKurus: x.t.kargoKurus || 0,
        dosyaId: (x.k.dosya && x.k.dosya.id) || null, dosyaAd: (x.k.dosya && x.k.dosya.ad) || null })) } });
    const link = SITE + '/odeme/?l=' + linkImzala(a, veri);
    await Promise.all(iyi.map((x) => talepGuncelle(x.no, (e) => ({ ...e, odeme: { linkId: id, link, kurus: x.mal, sepet: sepetNo, zaman: new Date().toISOString() } }))
      .catch((e) => console.error('Talebe sepet bağlantısı yazılamadı:', x.no, e && e.message))));
    return json({ link, kurus: mal + kargo, sepetNo });
  } finally {
    await talepGuncelle(ilk, (e) => (e.sepetKilit && e.sepetKilit.id === id ? { ...e, sepetKilit: null } : null)).catch(() => {});
  }
};
