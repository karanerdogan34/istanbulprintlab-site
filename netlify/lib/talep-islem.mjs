// Talep işlemleri (fonksiyonlar ve zamanlanmış kontrol ortak kullanır): bildirim mailleri ve dosya sonucunun kaydı.
import { talepOku, talepGuncelle, mailMetni } from './talep.mjs';
import { dosyaBilgisi, mailGonder } from './google.mjs';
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
  const konu = 'Yeni sipariş talebi ' + k.no + ' — ' + k.urunAd + ' — ' + k.telefon;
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
  if (d.durum === 'tamam' && sessiz(k)) return talepGuncelle(no, (e) => ({ ...e, mail: { ...e.mail, dosya: 'sessiz' } }));
  const konu = (d.durum === 'tamam' ? 'Dosya geldi ' : 'DOSYA YÜKLENEMEDİ ') + no + ' — ' + k.urunAd + ' — ' + k.telefon;
  try { await mailGonder({ konu, metin: mailMetni(k) }); } catch (e) {
    console.error('Dosya maili gönderilemedi:', no, e && e.message);
    await saglikBildir(false, 'Mail gönderilemedi: ' + (e && e.message));
    if (!k.mail.dosyaYedek && await yedekMail(konu + ' (YEDEK KANAL)', mailMetni(k))) await talepGuncelle(no, (x) => ({ ...x, mail: { ...x.mail, dosyaYedek: true } }));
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

