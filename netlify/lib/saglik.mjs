// Google bağlantısının sağlığı ve Google'dan BAĞIMSIZ yedek bildirim kanalı.
//
// Neden: Sipariş mailleri ve dosyalar info@ Google hesabıyla gönderiliyor. Bu bağlantı koparsa (ör. info@ şifresi
// değişince Google bağlantıyı iptal eder) mail gitmez ve kimse fark etmez. Bunu önlemek için:
//  • Yedek kanal: sitenin kendi "yayin-durumu" Netlify formuna gönderim yapılır; Netlify bu formun gönderimlerini
//    info@ adresine kendi sunucusundan e-posta olarak iletir. Google bağlantısı kopsa bile bu yol çalışır.
//  • Sağlık durumu: her Google hatası ve 15 dakikalık zamanlanmış kontrol sonucu kaydedilir; yönetim panelindeki
//    "Talepler" sayfası gerçek durumu gösterir. Bağlantı koptuğunda hemen, sürerse 6 saatte bir uyarı maili gider;
//    düzelince "düzeldi" maili gider.
import { ayarDepo } from './google.mjs';

const SITE = () => (process.env.URL || 'https://www.istanbulprintlab.com').replace(/\/$/, '');
const TEKRAR_UYARI = 6 * 3600e3;

// Netlify formuna gönderim (Netlify e-postayla info@ adresine iletir). Başarısızsa false döner, hata fırlatmaz.
export async function formGonder({ durum, aciklama = '-', sebep = '-', ayrinti = '-' }) {
  if (process.env.IPL_TEST_BELLEK === '1') { (globalThis.__formlar = globalThis.__formlar || []).push({ durum, aciklama, sebep, ayrinti }); return true; }
  try {
    const r = await fetch(SITE() + '/yayin-durumu/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0 (compatible; IPLSistem/1.0)', Referer: SITE() + '/yayin-durumu/' },
      body: new URLSearchParams({ 'form-name': 'yayin-durumu', durum, aciklama, sebep, degisiklik: '-', ayrinti }).toString(),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok;
  } catch (e) {
    console.error('Yedek bildirim gönderilemedi:', e && e.message);
    return false;
  }
}

// Google maili gidemediğinde sipariş bildirimini yedek kanaldan gönderir
export function yedekMail(konu, metin) {
  return formGonder({
    durum: konu,
    aciklama: 'Bu bildirim yedek kanaldan geldi, çünkü sitenin Google (info@) bağlantısı şu an mail gönderemiyor. Talep kaybolmadı; ayrıntılar aşağıda. Yönetim > Talepler sayfasından "Google bağlantısını yenile"ye basın.',
    ayrinti: metin,
  });
}

export async function saglikOku() {
  try { return (await ayarDepo().get('google-saglik', { type: 'json' })) || null; } catch (_) { return null; }
}

// Sonucu kaydeder; durum değiştiyse (ya da kopukluk 6 saattir sürüyorsa) yedek kanaldan uyarır.
export async function saglikBildir(ok, hata) {
  const d = ayarDepo(), simdi = Date.now();
  let onceki = null;
  try { onceki = await d.get('google-saglik', { type: 'json' }); } catch (_) {}
  const yeni = { ok, zaman: new Date(simdi).toISOString(), hata: ok ? '' : String(hata || 'bilinmeyen hata').slice(0, 300), uyari: onceki && onceki.uyari || 0, ilkHata: ok ? '' : (onceki && onceki.ok === false && onceki.ilkHata) || new Date(simdi).toISOString() };
  if (!ok && (!onceki || onceki.ok !== false || simdi - (onceki.uyari || 0) > TEKRAR_UYARI)) {
    const gitti = await formGonder({
      durum: 'ACİL: SİTENİN GOOGLE BAĞLANTISI KOPTU',
      aciklama: 'Site sipariş maillerini gönderemiyor ve müşteri dosyalarını Drive\'a alamıyor. Talepler yine kaydediliyor ve size bu yedek kanaldan bildiriliyor. ÇÖZÜM: istanbulprintlab.com/yonetim/talepler/ sayfasını açıp "Google bağlantısını yenile"ye basın, info@ hesabıyla izin verin.',
      sebep: yeni.hata,
      ayrinti: 'Kopma başlangıcı: ' + yeni.ilkHata + '\nSon deneme: ' + yeni.zaman + '\nSorun sürerse bu uyarı 6 saatte bir tekrar gelir.',
    });
    if (gitti) yeni.uyari = simdi;
  }
  if (ok && onceki && onceki.ok === false) {
    await formGonder({ durum: 'DÜZELDİ: Sitenin Google bağlantısı yeniden çalışıyor', aciklama: 'Sipariş mailleri ve dosya yüklemeleri normale döndü. Kopukluk sırasında gelen taleplerin mailleri otomatik olarak tekrar gönderilir.', sebep: '-', ayrinti: 'Kopma başlangıcı: ' + (onceki.ilkHata || '-') + '\nDüzelme: ' + yeni.zaman });
    yeni.uyari = 0;
  }
  try { await d.setJSON('google-saglik', yeni); } catch (e) { console.error('Sağlık durumu yazılamadı:', e && e.message); }
  return yeni;
}
