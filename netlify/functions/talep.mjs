// Hesaplayıcı: sipariş talebini kaydeder, info@ adresine bildirim maili atar, dosya varsa Drive'a doğrudan yükleme adresi verir.
// Talep, dosya yüklenmeden ÖNCE kaydedilir: müşteri sayfayı kapatsa ya da WhatsApp'ı açmasa bile telefon ve seçimler bize ulaşır.
// Mail ya da Drive hatası talebi düşürmez; gönderilemeyen mailleri talep-kontrol (zamanlanmış) tekrar dener.
import { json } from '../lib/ortak.mjs';
import { talepYeniYaz, istemciNoDegistir, talepOku, istemciSahiplen, yeniNo, talepAnahtari, sinirAsildi, kotaAyir, telefonDuzelt } from '../lib/talep.mjs';
import { ilkMail, yuklemeAdresi, dosyaBilgisiCoz } from '../lib/talep-islem.mjs';

const temiz = (s, n) => String(s || '').replace(/[<>\u0000-\u0008\u000B-\u001F]/g, ' ').trim().slice(0, n);
const tekSatir = (s, n) => temiz(s, n).replace(/\s+/g, ' ');
// Doğrudan ödeme için hesaplayıcı girdisi (ürün kodu ve seçimler). Tutar sonra sunucuda yeniden hesaplanır; burada yalnız saklanır.
function hesapBilgisi(g) {
  const kod = String(g.urunKod || '');
  if (!/^[a-z0-9-]{2,40}$/.test(kod) || !g.girdi || typeof g.girdi !== 'object' || Array.isArray(g.girdi)) return null;
  const girdi = {};
  for (const [a, v] of Object.entries(g.girdi).slice(0, 30)) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,30}$/.test(a)) continue;
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) girdi[a] = typeof v === 'string' ? v.slice(0, 200) : v;
    else if (typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v).length < 2000) girdi[a] = v; // yazı kesimde ölçüm nesnesi
  }
  return { kod, girdi, odenebilir: g.odenebilir === true };
}

export default async (req, context) => {
  const url = new URL(req.url), kaynak = req.headers.get('origin');
  if (req.method !== 'POST' || !kaynak || kaynak !== url.origin || !(req.headers.get('content-type') || '').startsWith('application/json')) return json({ message: 'İzin yok' }, 403);
  let g;
  try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  if (g.web) return json({ message: 'İzin yok' }, 403); // gizli tuzak alanı: insanlar görmez, botlar doldurur

  const istemci = String(g.istemci || '');
  if (!/^[a-z0-9-]{16,64}$/.test(istemci)) return json({ message: 'Geçersiz istek' }, 400);
  const telefon = tekSatir(g.telefon, 25), rakam = telefonDuzelt(telefon);
  // Sepete eklenen, kartla ödenebilir üründe telefon ödeme sayfasında istenir (Karan Bey, 28 Ara 2026); teklif gereken işte yine zorunludur.
  const hesap = hesapBilgisi(g), telefonsuz = !rakam && g.sepet === true && !!hesap && hesap.odenebilir;
  if (!telefonsuz && (rakam.length < 10 || rakam.length > 15)) return json({ message: 'Size ulaşabilmemiz için telefon numaranızı yazın.', alan: 'telefon' }, 400);

  // Dosya bilgisi kayıttan önce doğrulanır (yanlış dosya talebi düşürmesin diye yalnız tür ve boyut reddedilir)
  const dc = dosyaBilgisiCoz(g.dosya);
  if (dc.hata) return json({ message: dc.hata, ...(dc.kod === 413 ? { buyuk: true } : {}) }, dc.kod);
  let dosya = dc.dosya;

  // Aynı tıklama ikinci kez gelirse (çift dokunma, bağlantı kopması) yeni talep açılmaz: istemci kimliğini ilk alan kazanır.
  // Hız sınırı kimlik alınmadan önce uygulanır; böylece reddedilen bir istek kimliği kilitlemez.
  const onceki = await istemciSahiplen.oku(istemci);
  if (!onceki) {
    const ip = (req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || '').trim();
    if (ip && await sinirAsildi(ip)) return json({ message: 'Çok sayıda talep gönderildi. Lütfen biraz sonra tekrar deneyin ya da +90 532 523 73 64 numarasından bize ulaşın.' }, 429);
  }
  const sahip = onceki ? { yeni: false, no: onceki.no } : await istemciSahiplen(istemci, yeniNo());
  let k = sahip.no && !sahip.yeni ? await talepOku(sahip.no) : null;
  if (!k) {
    // Yeni talep — ya da kimlik alınmış ama kayıt yazılamamış (yarım kalmış önceki deneme): bu isteğin verisiyle kaydı oluştur
    if (dosya.durum === 'yukleniyor' && !(await kotaAyir(dosya.boyut))) dosya = { ...dosya, durum: 'kota' };
    const sayfa = (() => { try { const s = new URL(String(g.sayfa || '')); return s.origin === url.origin ? s.origin + s.pathname : url.origin; } catch (_) { return url.origin; } })();
    const veri = {
      zaman: new Date().toISOString(),
      urunAd: tekSatir(g.urunAd, 120) || 'Ürün', sayfa,
      telefon, ad: tekSatir(g.ad, 80), not: tekSatir(g.not, 500),
      ozet: temiz(g.ozet, 5000), toplam: tekSatir(g.toplam, 40),
      dosya, mail: { ilk: false, dosya: false }, istemci,
      hesap,
      dosyaSonra: g.dosyaSonra === true && dosya.durum === 'yok', // dosyayı ödemeden sonra gönderecek
      secim: (Array.isArray(g.secim) ? g.secim : []).slice(0, 24).map((x) => tekSatir(x, 160)).filter(Boolean), // ödeme sayfasında gösterilen seçimler
      gorsel: /^\/img\/[A-Za-z0-9_\/.-]{1,200}\.(webp|jpe?g|png)(\?v=[a-z0-9]+)?$/.test(String(g.gorsel || '')) ? String(g.gorsel) : '',
      // KVKK: yarım kalan siparişte hatırlatma araması yalnızca müşteri bu kutuyu işaretlediyse yapılır
      izin: { hatirlatma: g.hatirlatmaIzni === true && !telefonsuz, zaman: new Date().toISOString() },
    };
    let no = sahip.no;
    for (let i = 0; i < 4 && !k; i++) {
      if (await talepYeniYaz(no, { no, ...veri })) k = { no, ...veri };
      else { const v = await talepOku(no); if (v && v.istemci === istemci) k = v; } // aynı tıklamanın eş zamanlı isteği az önce yazdı
      if (!k) { no = yeniNo(); await istemciNoDegistir(istemci, no); } // numara çakışması: yeni numara
    }
    if (!k) return json({ message: 'Talep kaydedilemedi, lütfen tekrar deneyin.' }, 503);
  }

  // Dosya için Drive'a doğrudan yükleme oturumu (dosya Netlify'dan geçmez). Aynı talep için var olan oturum yeniden kullanılır.
  const y = await yuklemeAdresi(k, url.origin);
  k = y.k; const yukleme = y.yukleme;

  // İlk bildirim maili yanıtı bekletmez (müşteri hemen talep numarasını görür); gönderilemezse talep-kontrol tekrar dener.
  if (!k.mail.ilk) {
    const is = ilkMail(k.no).catch((e) => console.error('Talep maili gönderilemedi:', k.no, e && e.message));
    if (context && typeof context.waitUntil === 'function') context.waitUntil(is); else await is;
  }

  return json({ no: k.no, anahtar: await talepAnahtari(k.no), yukleme, dosyaAlinamaz: k.dosya.durum === 'baglanti' || k.dosya.durum === 'kota' });
};
