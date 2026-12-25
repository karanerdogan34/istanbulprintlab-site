// "ÖDENDİ – baskıya hazırla" maili (Aralık 2026 sipariş akışı).
// Standart (kartla ödenebilir) siparişlerde talep anında mail gitmez; info@ adresine tek mail, PayTR ödeme bildirimi
// sitede "başarılı" olarak işlendiğinde gider. Tetikleyici müşterinin "ödeme başarılı" sayfası DEĞİL, PayTR bildirimidir
// (bildirim-isle.mjs). Mail gönderilemezse ödeme kontrolü (10 dk'da bir) tekrar dener; aynı ödeme için mail bir kez gider.
import { linkOku, linkAtomik, sonDenemeler } from './kayit.mjs';
import { talepOku, talepGuncelle, mailMetni, telefonDuzelt } from './talep.mjs';
import { mailGonder } from './google.mjs';
import { yedekMail, saglikBildir } from './saglik.mjs';

const tl = (kurus) => (Number(kurus || 0) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';

// Ödenen bağlantının taleplerini "ödendi" olarak işaretler (panelde "yarım kalan"dan çıkar)
async function talepleriIsaretle(l, oid, zaman) {
  const s = l.siparis || {};
  const nolar = s.kalemler ? s.kalemler.map((x) => x.talep) : s.talep ? [s.talep] : [];
  const talepler = [];
  for (const no of nolar) {
    try {
      const k = await talepGuncelle(no, (e) => (e.odendi ? null : { ...e, odendi: { zaman, oid, linkId: l.i, test: !!l.test } }));
      talepler.push(k || (await talepOku(no)));
    } catch (e) { console.error('Talep ödendi olarak işaretlenemedi:', no, e && e.message); const k = await talepOku(no).catch(() => null); if (k) talepler.push(k); }
  }
  return talepler.filter(Boolean);
}

function metinKur(l, d, talepler) {
  const s = l.siparis || {}, r = d.sonuc || {};
  const tel = telefonDuzelt(s.telefon || (talepler[0] && talepler[0].telefon) || '');
  const ust = [
    'ÖDEME ALINDI — BASKIYA HAZIRLAYIN',
    'Baskıdan önce dosyayı kontrol edin; sorun varsa baskıya başlamadan müşteriyi arayın. Aynı sipariş no ile ikinci mail gelirse ikinci kez üretmeyin (panelden kontrol edin).',
    r.test ? '*** BU BİR TEST ÖDEMESİDİR — PARA ÇEKİLMEDİ, ÜRETİME ALMAYIN ***' : null,
    '',
    'Sipariş: ' + (s.sepet || d.siparisNo || l.n) + (s.kalemler ? '  (' + s.kalemler.length + ' ürün)' : ''),
    'Ödenen: ' + tl(r.toplam != null ? r.toplam : l.k) + (l.kg ? '  (kargo ' + tl(l.kg) + ' dahil)' : '') + (r.taksit && r.taksit !== '1' && r.taksit !== '0' ? '  · ' + r.taksit + ' taksit' : ''),
    'PayTR sipariş no: ' + (d.oid || ''),
    tel ? 'Telefon: +' + tel + '   Aramak için: tel:+' + tel : null,
    l.ny ? 'DİKKAT: Kargoyla gönderilmeyen ürün var (atölyeden teslim / nakliye).' : null,
    l.yd ? 'DİKKAT: Yurt dışı sipariş — kargo ücreti ayrıca bildirilecek.' : null,
    /Kargo hariç/.test(l.a || '') ? 'DİKKAT: Kargo ücreti ayrıca bildirilecek.' : null,
    '',
  ];
  // Ödenen bağlantıdaki adet ile talepteki adet ayrışırsa (sepette adet değişikliğiyle ödeme çakışması) atölye uyarılır
  const odenenAdet = (no) => { const x = s.kalemler ? s.kalemler.find((y) => y.talep === no) : s.talep === no ? s : null; return x && x.girdi && x.girdi.adet; };
  for (const k of talepler) {
    const o = odenenAdet(k.no), t = k.hesap && k.hesap.girdi && k.hesap.girdi.adet;
    if (o && t && String(o) !== String(t)) ust.push('DİKKAT: ' + k.no + ' için ÖDENEN ADET ' + o + ', talepte ' + t + ' yazıyor. Üretmeden önce müşteriyi arayın.', '');
  }
  const govde = talepler.length
    ? talepler.map((k, i) => (talepler.length > 1 ? '════ ÜRÜN ' + (i + 1) + ' / ' + talepler.length + ' ════\n' : '') + mailMetni(k)).join('\n\n')
    : 'Açıklama: ' + (l.a || '') + '\n(Bu ödeme bağlantısı yönetimden üretilmiş; sipariş ayrıntısı bağlantıyı oluştururken yazılanlardır.)';
  return ust.filter((x) => x !== null).join('\n') + govde + '\n\nTüm ödemeler: https://www.istanbulprintlab.com/yonetim/odemeler/';
}

// linkId: ödenen bağlantı; d: başarılı deneme kaydı. Hata fırlatmaz.
export async function odendiMaili(linkId, d) {
  try {
    const l = await linkOku(linkId);
    if (!l || l.durum !== 'odendi' || (l.mail && l.mail.odendi)) return;
    // Aynı anda iki kaynak (bildirim + kontrol) gelirse mail iki kez gitmesin: 2 dakikalık gönderim kilidi
    const kilit = Date.now();
    const r = await linkAtomik(linkId, (x) => ((x.mail && (x.mail.odendi || (x.mail.kilit && kilit - x.mail.kilit < 120e3))) ? null : { ...x, mail: { ...(x.mail || {}), kilit } }));
    if (!r.tamam) return;
    const zaman = (d.sonuc && d.sonuc.zaman) || new Date().toISOString();
    const talepler = await talepleriIsaretle({ ...l, i: linkId }, d.oid, zaman);
    const s = l.siparis || {}, tel = telefonDuzelt(s.telefon || (talepler[0] && talepler[0].telefon) || '');
    const urun = talepler.length === 1 ? talepler[0].urunAd : talepler.length ? talepler.length + ' ürün' : (l.a || 'Ödeme');
    const konu = ((d.sonuc && d.sonuc.test) ? 'TEST — ' : '') + 'ÖDENDİ – baskıya hazırla — ' + (s.sepet || d.siparisNo || l.n) + ' — ' + urun + ' — ' + tl(l.k) + (tel ? ' — +' + tel : '');
    const metin = metinKur(l, d, talepler);
    try {
      await mailGonder({ konu, metin });
    } catch (e) {
      await saglikBildir(false, 'Ödendi maili gönderilemedi: ' + (e && e.message));
      if (!(l.mail && l.mail.yedek) && await yedekMail(konu + ' (YEDEK KANAL)', metin)) await linkAtomik(linkId, (x) => ({ ...x, mail: { ...(x.mail || {}), yedek: true } }));
      throw e;
    }
    await linkAtomik(linkId, (x) => ({ ...x, mail: { ...(x.mail || {}), odendi: true, zaman: new Date().toISOString() } }));
  } catch (e) { console.error('Ödendi maili:', linkId, e && e.message); }
}

// Zamanlanmış kontrol: ödenmiş ama maili gitmemiş siparişler (son 200 deneme)
export async function eksikOdendiMailleri() {
  let n = 0;
  const L = await sonDenemeler(200);
  for (const d of L.filter((x) => x.durum === 'basarili' && x.linkId)) {
    const l = await linkOku(d.linkId).catch(() => null);
    if (l && l.durum === 'odendi' && !(l.mail && l.mail.odendi)) { await odendiMaili(d.linkId, d); n++; }
  }
  return n;
}
