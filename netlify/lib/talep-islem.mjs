// Talep işlemleri (fonksiyonlar ve zamanlanmış kontrol ortak kullanır): bildirim mailleri ve dosya sonucunun kaydı.
import crypto from 'node:crypto';
import { talepOku, talepGuncelle, mailMetni } from './talep.mjs';
import { dosyaBilgisi, mailGonder, yuklemeOturumu } from './google.mjs';
import { yedekMail, saglikBildir } from './saglik.mjs';

// Sipariş akışı (Aralık 2026): kartla ödenebilir standart siparişte talep anında mail gitmez; info@ adresine tek mail,
// ödeme alınınca "ÖDENDİ – baskıya hazırla" olarak gelir (odendi-mail.mjs). Ödenmeyen deneme panelde "yarım kalan" olarak durur.
// Müşteri ödeyemezse (dosya yüklenemedi, online ödeme kapalı, fiyat teklife düştü) talep kaybolmasın diye normal mail gider.
export function sessiz(k) {
  return !!(k && k.hesap && k.hesap.odenebilir && !k.odemeYok && ['yok', 'yukleniyor', 'tamam'].includes((k.dosya || {}).durum || 'yok'));
}

// İlk bildirim maili (talep düşer düşmez); gönderildiyse tekrar gönderilmez. zorla: ödenebilir siparişte de gönder.
export async function ilkMail(no, { zorla = false } = {}) {
  const k = await talepOku(no);
  if (!k || k.mail.ilk) return;
  if (!zorla && sessiz(k)) return;
  const konu = 'Yeni sipariş talebi ' + k.no + ' — ' + k.urunAd + (k.telefon ? ' — ' + k.telefon : '');
  try {
    await mailGonder({ konu, metin: mailMetni(k) });
  } catch (e) {
    // Google maili gidemedi: talep kaybolmasın diye aynı bildirim Google'dan bağımsız yedek kanaldan bir kez gönderilir.
    // Talep "gönderilmedi" kalır; bağlantı düzelince zamanlanmış kontrol asıl maili de gönderir.
    await saglikBildir(false, 'Mail gönderilemedi: ' + (e && e.message));
    if (!k.mail.yedek && await yedekMail(konu + ' (YEDEK KANAL)', mailMetni(k))) await talepGuncelle(no, (x) => ({ ...x, mail: { ...x.mail, yedek: true } }));
    throw e;
  }
  await talepGuncelle(no, (e) => ({ ...e, mail: { ...e.mail, ilk: true } }));
}


const temiz = (s, n) => String(s || '').replace(/[<>\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// Dosya sonucunu kaydeder ve ikinci maili gönderir (talep-kontrol da kullanır)
export async function dosyaSonucla(no, sonuc) {
  let k = await talepGuncelle(no, (e) => {
    if (!e.dosya || e.dosya.durum === 'tamam' || (sonuc.hata && e.dosya.durum === 'hata')) return null;
    return { ...e, dosya: sonuc.id ? { ...e.dosya, durum: 'tamam', id: sonuc.id, link: sonuc.link } : { ...e.dosya, durum: 'hata', hata: temiz(sonuc.hata, 200) } };
  });
  if (!k || k.mail.dosya || !['tamam', 'hata'].includes(k.dosya.durum)) return k;
  // Kayıt hatası yukarı iletilir (çağıran 503 döner); mail hatası kaydı bozmaz, talep-kontrol tekrar dener.
  const d = k.dosya;
  // Ödenebilir siparişte dosyanın gelmesi mail sebebi değildir (mail ödeme alınınca gelir); yüklenemediyse mail gider.
  if (d.durum === 'tamam' && sessiz(k) && !k.odendi) return talepGuncelle(no, (e) => ({ ...e, mail: { ...e.mail, dosya: 'sessiz' } }));
  // Sepetli siparişte telefon henüz yok ve dosya ödemeden sonra istenecek: aranacak kimse olmadığı için mail atılmaz
  if (d.durum === 'hata' && !k.telefon && !k.odendi && k.hesap && k.hesap.odenebilir) return talepGuncelle(no, (e) => ({ ...e, mail: { ...e.mail, dosya: 'sessiz' } }));
  const tel = k.telefon || (k.odendi && k.odendi.telefon) || '';
  const konu = (k.odendi ? 'ÖDENMİŞ SİPARİŞ ' + (k.odendi.siparisNo || '') + ' — ' : '') + (d.durum === 'tamam' ? 'Dosya geldi ' : 'DOSYA YÜKLENEMEDİ ') + no + ' — ' + k.urunAd + (tel ? ' — ' + tel : '');
  const metin = (k.odendi && d.durum === 'tamam' ? 'Ödemesi alınmış siparişin dosyası geldi. Dosyayı kontrol edip baskıya hazırlayabilirsiniz.\n\n' : '') + mailMetni(k, tel);
  try { await mailGonder({ konu, metin }); } catch (e) {
    console.error('Dosya maili gönderilemedi:', no, e && e.message);
    await saglikBildir(false, 'Mail gönderilemedi: ' + (e && e.message));
    if (!k.mail.dosyaYedek && await yedekMail(konu + ' (YEDEK KANAL)', metin)) await talepGuncelle(no, (x) => ({ ...x, mail: { ...x.mail, dosyaYedek: true } }));
    return k;
  }
  return talepGuncelle(no, (e) => ({ ...e, mail: { ...e.mail, ilk: true, dosya: true } }));
}

// Drive'daki dosyanın bu talebe ait olduğunu doğrular. null = dosya uygun değil (kalıcı); geçici Drive hatası istisna fırlatır.
export async function dosyaDogrula(k, id) {
  const f = await dosyaBilgisi(id);
  const uygun = f && !f.trashed && (f.parents || []).includes(k.dosya.klasor) && String(f.name || '').startsWith(k.no + ' - ') && Number(f.size) === Number(k.dosya.boyut);
  return uygun ? { id: f.id, link: f.webViewLink || ('https://drive.google.com/file/d/' + f.id + '/view') } : null;
}


// Tarayıcının bildirdiği dosya (ad, boyut, tür) kabul edilebilir mi? { dosya } ya da { hata, kod }
export const AZAMI_DOSYA = 300 * 1048576; // 300 MB
const UZANTILAR = ['pdf', 'ai', 'eps', 'svg', 'dxf', 'dwg', 'cdr', 'png', 'jpg', 'jpeg', 'tif', 'tiff', 'psd', 'zip', 'heic', 'heif', 'webp', 'gif', 'bmp', 'avif', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp', 'indd', 'idml', 'pub', 'key', 'pages', 'plt', 'skp', 'rar', '7z'];
export function dosyaBilgisiCoz(x) {
  if (!x || !x.ad) return { dosya: { durum: 'yok' } };
  const ad = temiz(x.ad, 150).replace(/[\\/:*?"|]/g, '_'), uz = (ad.split('.').pop() || '').toLowerCase(), boyut = Math.floor(Number(x.boyut));
  if (!UZANTILAR.includes(uz)) return { hata: 'Bu dosya türü baskıda kullanılamıyor. Tasarımınızı PDF, resim ya da ZIP olarak gönderin.', kod: 400 };
  if (!(boyut > 0)) return { hata: 'Dosya okunamadı, tekrar seçin.', kod: 400 };
  if (boyut > AZAMI_DOSYA) return { hata: 'Dosya 300 MB\'tan büyük. Lütfen dosyayı WhatsApp\'tan ya da WeTransfer ile gönderin.', kod: 413 };
  return { dosya: { ad, boyut, tur: temiz(x.tur, 100) || 'application/octet-stream', durum: 'yukleniyor' } };
}

// Dosya için Drive'a doğrudan yükleme oturumu (dosya Netlify'dan geçmez). Aynı talep için var olan oturum yeniden kullanılır. Dönüş: { k, yukleme }
export async function yuklemeAdresi(k, origin) {
  let yukleme = null;
  if (k.dosya && ['yukleniyor', 'baglanti'].includes(k.dosya.durum)) {
    if (k.dosya.oturum) yukleme = k.dosya.oturum;
    else {
      // Google'da oturumu yalnızca kilidi alan istek açar (eş zamanlı istekler Drive'da fazladan oturum açamaz); kilit 20 sn sonra düşer.
      const simdi = Date.now(), kimlik = crypto.randomUUID();
      const kilitli = await talepGuncelle(k.no, (e) => (e.dosya.oturum || (e.dosya.kilit && simdi - e.dosya.kilit.t < 20000) ? null : { ...e, dosya: { ...e.dosya, kilit: { t: simdi, id: kimlik } } }));
      if (kilitli.dosya.oturum) yukleme = kilitli.dosya.oturum;
      else if (!kilitli.dosya.kilit || kilitli.dosya.kilit.id !== kimlik) {
        // Başka istek oturumu açıyor: en fazla 12 sn bekle, açılırsa aynısını kullan
        for (let i = 0; i < 12 && !yukleme; i++) { await new Promise((r) => setTimeout(r, 1000)); const v = await talepOku(k.no); if (v && v.dosya.oturum) { yukleme = v.dosya.oturum; k = v; } }
      } else {
        try {
          // Toplam 12 sn sınır: müşteri beklemesin; aşılırsa tarayıcı aynı kimlikle tekrar sorar
          const o = await Promise.race([
            yuklemeOturumu({ ad: k.no + ' - ' + k.dosya.ad, boyut: k.dosya.boyut, tur: k.dosya.tur, aciklama: k.urunAd + ' · ' + k.telefon, origin: origin }),
            new Promise((_, red) => setTimeout(() => red(new Error('Drive yanıt vermedi (12 sn)')), 12000)),
          ]);
          k = await talepGuncelle(k.no, (e) => (e.dosya.oturum ? null : { ...e, dosya: { ...e.dosya, durum: 'yukleniyor', oturum: o.adres, klasor: o.klasorId, kilit: null } }));
          yukleme = k.dosya.oturum;
        } catch (e) {
          console.error('Drive yükleme oturumu açılamadı:', k.no, e && e.message);
          await saglikBildir(false, 'Drive yükleme oturumu açılamadı: ' + (e && e.message)).catch(() => {});
          k = await talepGuncelle(k.no, (x) => (x.dosya.oturum ? null : { ...x, dosya: { ...x.dosya, durum: 'baglanti', kilit: null } }));
          yukleme = k.dosya.oturum || null;
        }
      }
    }
  }
  return { k, yukleme };
}
