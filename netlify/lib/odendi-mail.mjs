// "ÖDENDİ – baskıya hazırla" maili (Aralık 2026 sipariş akışı).
// Standart (kartla ödenebilir) siparişlerde talep anında mail gitmez; info@ adresine tek mail, PayTR ödeme bildirimi
// sitede "başarılı" olarak işlendiğinde gider. Tetikleyici müşterinin "ödeme başarılı" sayfası DEĞİL, PayTR bildirimidir
// (bildirim-isle.mjs). Mail gönderilemezse ödeme kontrolü (10 dk'da bir) tekrar dener; aynı ödeme için mail bir kez gider.
import { linkOku, linkAtomik, sonDenemeler } from './kayit.mjs';
import { talepOku, talepGuncelle, talepAnahtari, mailMetni, telefonDuzelt } from './talep.mjs';
import { SITE } from './paytr.mjs';
import { mailGonder } from './google.mjs';
import { yedekMail, saglikBildir } from './saglik.mjs';

const tl = (kurus) => (Number(kurus || 0) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';

// Ödenen tutarı ödeme para birimiyle yazar (yurt dışı siparişler USD / EUR ile ödenebilir)
const para = (kurus, birim) => (birim && birim !== 'TL' ? tl(kurus).replace(' ₺', ' ' + birim) : tl(kurus));

// Teslimat ve fatura bilgileri: kargo çıktısı ve fatura için panele girmeye gerek kalmasın (müşterinin ödeme sayfasında yazdıkları).
// T.C. kimlik numarası maile yazılmaz, yalnız panelde görünür. Yedek kanalda (Netlify formu) kişisel bilgi hiç yazılmaz.
function teslimatFatura(d, tel, kisisel) {
  const m = d.musteri || {}, f = d.fatura || {};
  if (!m.adres && !f.tur) return [];
  if (!kisisel) return ['Teslimat adresi ve fatura bilgisi: https://www.istanbulprintlab.com/yonetim/odemeler/', ''];
  return [
    '════ TESLİMAT VE FATURA ════',
    'Alıcı: ' + (m.ad || '-'),
    tel ? 'Telefon: +' + tel : null,
    'E-posta: ' + (m.eposta || '-'),
    'Adres: ' + (m.adres || '-'),
    f.tur === 'kurumsal'
      ? 'Fatura: KURUMSAL\n  Unvan: ' + f.unvan + '\n  Vergi dairesi: ' + f.vergiDairesi + '\n  Vergi no: ' + f.vkn
      : 'Fatura: Bireysel, ' + (m.ad || '-') + ' adına' + (f.tckn ? ' (müşteri T.C. kimlik numarasını yazdı; numara yönetim > Ödemeler sayfasında)' : ' (T.C. kimlik numarası yazılmadı)'),
    '', '',
  ];
}

const dosyaBekliyor = (k) => !!(k && k.dosyaSonra && !['tamam', 'yukleniyor'].includes((k.dosya || {}).durum));
// Dosyası ödemeden sonra gelecek ürünler ve müşterinin dosya göndereceği adresler: [{ ad, link }]
export async function bekleyenDosyalar(l) {
  const s = (l && l.siparis) || {}, nolar = s.kalemler ? s.kalemler.map((x) => x.talep) : s.talep ? [s.talep] : [], L = [];
  for (const no of nolar) { const k = await talepOku(no).catch(() => null); if (dosyaBekliyor(k)) L.push({ ad: k.urunAd, link: SITE + '/dosya-gonder/#t=' + no + '.' + (await talepAnahtari(no)) }); }
  return L;
}
// Ödemesi alınmış, dosyası beklenen siparişte müşteriye tek mail: dosya gönderme bağlantısı.
export async function musteriDosyaMaili(linkId, l, d) {
  const eposta = d && d.musteri && d.musteri.eposta, L = eposta ? await bekleyenDosyalar(l) : [];
  if (!L.length) return;
  const no = (l.siparis || {}).sepet || d.siparisNo;
  await mailGonder({ kime: eposta, konu: 'Lütfen baskı dosyanızı yükleyin (sipariş ' + no + ')', metin: [
    'Merhaba ' + (d.musteri.ad || '') + ',', '',
    'Ödemeniz bize ulaştı, teşekkür ederiz. Sipariş numaranız: ' + no, '',
    'Siparişinizin baskı dosyası henüz bize ulaşmadı. Lütfen baskı dosyanızı aşağıdaki bağlantıdan, telefonunuzdan ya da bilgisayarınızdan yükleyin:', '',
    ...L.map((x) => x.ad + ':\n' + x.link + '\n'),
    'Dosyanızı baskıdan önce kontrol ediyoruz. Baskıyı etkileyecek bir sorun görürsek başlamadan önce sizi ararız.', '',
    'Hazır bir dosyanız yoksa, dosyanızı oluşturmak için bizimle iletişime geçin. WhatsApp\'tan yazabilir ya da arayabilirsiniz: +90 532 523 73 64', 'https://wa.me/905325237364?text=' + encodeURIComponent('Merhaba, ' + no + ' numaralı siparişim için baskı dosyası hazırlatmak istiyorum.'), '', 'IstanbulPrintLab', 'www.istanbulprintlab.com'].join('\n') });
}

// Ödenen bağlantının taleplerini "ödendi" olarak işaretler (panelde "yarım kalan"dan çıkar)
async function talepleriIsaretle(l, oid, zaman, telefon) {
  const s = l.siparis || {};
  const nolar = s.kalemler ? s.kalemler.map((x) => x.talep) : s.talep ? [s.talep] : [];
  const talepler = [];
  for (const no of nolar) {
    try {
      const k = await talepGuncelle(no, (e) => (e.odendi ? null : { ...e, odendi: { zaman, oid, linkId: l.i, test: !!l.test, telefon: telefon || '', siparisNo: s.sepet || l.n || '' } }));
      talepler.push(k || (await talepOku(no)));
    } catch (e) { console.error('Talep ödendi olarak işaretlenemedi:', no, e && e.message); const k = await talepOku(no).catch(() => null); if (k) talepler.push(k); }
  }
  return talepler.filter(Boolean);
}

export function metinKur(l, d, talepler, kisisel = true) {
  const s = l.siparis || {}, r = d.sonuc || {};
  const m = d.musteri || {}, tel = telefonDuzelt(m.telefon || s.telefon || (talepler[0] && talepler[0].telefon) || '');
  const bekleyen = talepler.filter(dosyaBekliyor);
  const cekilen = r.toplam != null ? r.toplam : d.kurus != null ? d.kurus : l.k, fark = d.kurus != null ? cekilen - d.kurus : 0;
  const ust = [
    bekleyen.length ? 'ÖDEME ALINDI — DOSYA BEKLENİYOR' : 'ÖDEME ALINDI — BASKIYA HAZIRLAYIN',
    bekleyen.length ? 'Müşteri şu ürünlerin dosyasını ödemeden sonra gönderecek: ' + bekleyen.map((k) => k.no + ' ' + k.urunAd).join(', ') + '. Dosya gönderme bağlantısı müşteriye mail atıldı; dosya gelince ayrı mail gelir.' : null,
    'Baskıdan önce dosyayı kontrol edin; sorun varsa baskıya başlamadan müşteriyi arayın. Aynı sipariş no ile ikinci mail gelirse ikinci kez üretmeyin (panelden kontrol edin).',
    r.test ? '*** BU BİR TEST ÖDEMESİDİR — PARA ÇEKİLMEDİ, ÜRETİME ALMAYIN ***' : null,
    '',
    'Sipariş: ' + (s.sepet || d.siparisNo || l.n) + (s.kalemler ? '  (' + s.kalemler.length + ' ürün)' : ''),
    'Sipariş tutarı: ' + tl(l.k) + (l.kg ? '  (kargo ' + tl(l.kg) + ' dahil)' : ''),
    'Karttan çekilen: ' + para(cekilen, d.para) + (r.taksit && r.taksit !== '1' && r.taksit !== '0' ? '  · ' + r.taksit + ' taksit' : '') + (fark > 0 ? '  · ' + para(fark, d.para) + ' taksit farkı dahil' : ''),
    'PayTR sipariş no: ' + (d.oid || ''),
    tel ? 'Telefon: +' + tel + (m.ad ? '  (' + m.ad + ')' : '') + '   Aramak için: tel:+' + tel : null,
    m.not ? 'MÜŞTERİNİN NOTU: ' + m.not : null,
    s.asgariFarkKurus ? 'En az sipariş tutarına tamamlama: ' + tl(s.asgariFarkKurus) : null,
    l.ny ? 'DİKKAT: Kargoyla gönderilmeyen ürün var (atölyeden teslim / nakliye).' : null,
    l.yd ? 'DİKKAT: Yurt dışı sipariş — kargo ücreti ayrıca bildirilecek.' : null,
    /Kargo hariç/.test(l.a || '') ? 'DİKKAT: Kargo ücreti ayrıca bildirilecek.' : null,
    '',
    ...teslimatFatura(d, tel, kisisel),
  ];
  // Ödenen bağlantıdaki adet ile talepteki adet ayrışırsa (sepette adet değişikliğiyle ödeme çakışması) atölye uyarılır
  const odenenAdet = (no) => { const x = s.kalemler ? s.kalemler.find((y) => y.talep === no) : s.talep === no ? s : null; return x && x.girdi && x.girdi.adet; };
  for (const k of talepler) {
    const o = odenenAdet(k.no), t = k.hesap && k.hesap.girdi && k.hesap.girdi.adet;
    if (o && t && String(o) !== String(t)) ust.push('DİKKAT: ' + k.no + ' için ÖDENEN ADET ' + o + ', talepte ' + t + ' yazıyor. Üretmeden önce müşteriyi arayın.', '');
  }
  const govde = talepler.length
    ? talepler.map((k, i) => (talepler.length > 1 ? '════ ÜRÜN ' + (i + 1) + ' / ' + talepler.length + ' ════\n' : '') + mailMetni(k, m.telefon)).join('\n\n')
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
    const telefon = (d.musteri || {}).telefon || '';
    const talepler = await talepleriIsaretle({ ...l, i: linkId }, d.oid, zaman, telefon);
    const s = l.siparis || {}, tel = telefonDuzelt(telefon || s.telefon || (talepler[0] && talepler[0].telefon) || '');
    const urun = talepler.length === 1 ? talepler[0].urunAd : talepler.length ? talepler.length + ' ürün' : (l.a || 'Ödeme');
    const konu = ((d.sonuc && d.sonuc.test) ? 'TEST — ' : '') + (talepler.some(dosyaBekliyor) ? 'ÖDENDİ – dosya bekleniyor — ' : 'ÖDENDİ – baskıya hazırla — ') + (s.sepet || d.siparisNo || l.n) + ' — ' + urun + ' — ' + tl(l.k) + (tel ? ' — +' + tel : '');
    const metin = metinKur(l, d, talepler);
    try {
      await mailGonder({ konu, metin });
    } catch (e) {
      await saglikBildir(false, 'Ödendi maili gönderilemedi: ' + (e && e.message));
      if (!(l.mail && l.mail.yedek) && await yedekMail(konu + ' (YEDEK KANAL)', metinKur(l, d, talepler, false))) await linkAtomik(linkId, (x) => ({ ...x, mail: { ...(x.mail || {}), yedek: true } }));
      throw e;
    }
    await linkAtomik(linkId, (x) => ({ ...x, mail: { ...(x.mail || {}), odendi: true, zaman: new Date().toISOString(), musteri: talepler.some(dosyaBekliyor) ? 'bekliyor' : 'yok' } }));
    await musteriMailiDene(linkId, d);
  } catch (e) { console.error('Ödendi maili:', linkId, e && e.message); }
}

// Müşteriye dosya maili: bir kez; gidemezse ödeme kontrolü yeniden dener (müşteri bağlantıyı başarı sayfasında da görür)
async function musteriMailiDene(linkId, d) {
  const r = await linkAtomik(linkId, (x) => (x.mail && x.mail.musteri === 'bekliyor' && !(x.mail.musteriKilit && Date.now() - x.mail.musteriKilit < 120e3) ? { ...x, mail: { ...x.mail, musteriKilit: Date.now() } } : null));
  if (!r.tamam) return;
  try { await musteriDosyaMaili(linkId, await linkOku(linkId), d); await linkAtomik(linkId, (x) => ({ ...x, mail: { ...x.mail, musteri: 'gitti' } })); }
  catch (e) { console.error('Müşteriye dosya maili:', linkId, e && e.message); }
}

// Zamanlanmış kontrol: ödenmiş ama maili gitmemiş siparişler (son 200 deneme)
export async function eksikOdendiMailleri() {
  let n = 0;
  const L = await sonDenemeler(200);
  for (const d of L.filter((x) => x.durum === 'basarili' && x.linkId)) {
    const l = await linkOku(d.linkId).catch(() => null);
    if (l && l.durum === 'odendi' && !(l.mail && l.mail.odendi)) { await odendiMaili(d.linkId, d); n++; }
    else if (l && l.durum === 'odendi' && l.mail && l.mail.musteri === 'bekliyor') await musteriMailiDene(d.linkId, d);
  }
  return n;
}
