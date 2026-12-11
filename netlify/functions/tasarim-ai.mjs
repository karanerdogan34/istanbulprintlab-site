// "Yapay zekâ ile tasarla" — müşterinin isteğinden baskı tasarımı taslakları üretir (Claude API).
// Yapay zekâ dosya çizmez: yalnızca "hangi yazı, hangi renk, nereye" kararını düzen (JSON) olarak verir.
// Önizleme ve baskıya hazır PDF, sitenin kendi tasarım motoruyla üretilir (yazılar eğriye çevrilir, Corel'de temiz açılır).
//
// Masraf ve kötüye kullanım önlemleri:
// - Kişi (IP) başına günde en fazla TASARIM_GUNLUK_KISI istek (varsayılan 40: ilk taslaklar + 30 değişiklik + pay)
// - Sitenin tamamı için aylık harcama tavanı TASARIM_AYLIK_USD (varsayılan 75 $); dolunca özellik nazikçe durur
// - Model ortam değişkeninden seçilir (TASARIM_MODEL, varsayılan claude-sonnet-5-5; Aralık 2026'da Haiku'dan geçildi)
// - Gelen düzen sunucuda süzülür: yalnızca izinli öğe türleri, fontlar, renkler; ölçüler tasarım alanına sıkıştırılır
import { json } from '../lib/ortak.mjs';
import { sayacArtir, ipOzet } from '../lib/talep.mjs';

const MODEL = process.env.TASARIM_MODEL || 'claude-sonnet-5-5';
// 1 milyon token başına dolar (girdi, çıktı) — Claude Sonnet 5.5 liste fiyatı: girdi 2 $, çıktı 10 $;
// önbellek yazma girdinin 1,25 katı, önbellekten okuma Sonnet 5.5'te 0,05 katı. Model değişirse ortam değişkenleriyle güncellenir.
const FIYAT_GIRDI = Number(process.env.TASARIM_FIYAT_GIRDI || 2);
const FIYAT_CIKTI = Number(process.env.TASARIM_FIYAT_CIKTI || 10);
const ONBELLEK_YAZ = Number(process.env.TASARIM_ONBELLEK_YAZ || 1.25);
const ONBELLEK_OKU = Number(process.env.TASARIM_ONBELLEK_OKU || 0.05);
const AYLIK_SENT = Math.round(Number(process.env.TASARIM_AYLIK_USD || 75) * 100);
const GUNLUK_KISI = Number(process.env.TASARIM_GUNLUK_KISI || 40);

export const FONTLAR = ['Montserrat', 'Poppins', 'Raleway', 'Roboto', 'Open Sans', 'Oswald', 'Josefin Sans', 'Playfair Display', 'Lora', 'Merriweather',
  'Cormorant Garamond', 'Great Vibes', 'Allura', 'Parisienne', 'Dancing Script'];
const URUNLER = {
  'folyo-baski': 'baskılı yapışkanlı folyo (vitrin, duvar, kapı)', 'branda-baski': 'PVC branda (dış mekân afişi, iskele, cephe; kenarlardan 30 mm içeride kuşgözü delikleri olur, oraya yazı koyma)',
  'sticker-etiket-baski': 'sticker / etiket', 'one-way-vision-baski': 'one way vision cam folyosu (dışarıdan görünür, içeriden dışarı görülür)',
  'folyo-yazi-kesim': 'kesilmiş folyo yazı (tek renk, zemin yok; yalnızca yazı ve basit şekil kesilir)', 'foreks-baski': 'sert PVC (foreks) levha',
  'fotoblok-baski': 'fotoblok (köpük levha) pano', 'afis-baski': 'kâğıt afiş', 'mesh-baski': 'file (mesh) branda, büyük dış mekân (kenarlardan 30 mm içeride kuşgözü delikleri olur)', 'poster-baski': 'poster',
  'kartvizit-baski': 'kartvizit', 'soguk-dtf-baski': 'UV DTF transfer etiket', 'sicak-dtf-baski': 'tekstil (tişört) transfer baskı',
  'duvar-kagidi-baski': 'duvar kâğıdı', 'davetiye-baski': 'davetiye', 'roll-up-baski': 'roll-up banner (85 × 200 cm, dik; alttaki 80 mm mekanizmanın kasetine girer ve görünmez, üstte 30 mm boşluk bırak)',
};

const SISTEM = `Sen IstanbulPrintLab'in baskı tasarımcısısın. Müşterinin isteğine göre baskıya hazır, sade, şık ve okunaklı tasarım düzenleri üretirsin.
Çıktın YALNIZCA geçerli JSON olur; açıklama, markdown, kod bloğu yazma.

Düzen biçimi (tüm ölçüler milimetre; (0,0) sol üst köşe, tasarım alanı genişlik G × yükseklik Y):
{"ad": "kısa taslak adı", "zemin": "#RRGGBB", "ogeler": [ ... ]}
Öğe türleri:
- {"tur":"kutu","x":..,"y":..,"w":..,"h":..,"renk":"#RRGGBB","yaricap":0,"saydamlik":1}  (dolgulu dikdörtgen; yaricap köşe yuvarlaklığı mm)
- {"tur":"cerceve","x":..,"y":..,"w":..,"h":..,"renk":"#RRGGBB","kalinlik":..,"yaricap":0}  (içi boş çerçeve)
- {"tur":"daire","cx":..,"cy":..,"r":..,"renk":"#RRGGBB","saydamlik":1}
- {"tur":"cizgi","x1":..,"y1":..,"x2":..,"y2":..,"renk":"#RRGGBB","kalinlik":..}
- {"tur":"yazi","metin":"...","x":..,"y":..,"boyut":..,"font":"Montserrat","kalin":false,"renk":"#RRGGBB","hiza":"sol|orta|sag","genislik":..}
  x,y: hizalama noktası ve yazının taban çizgisi; boyut: harf yüksekliği (mm, font size); genislik: yazının sığması gereken en fazla genişlik (mm) — motor sığmazsa küçültür.
  Her yazı öğesi TEK SATIRDIR; çok satırlı metni ayrı yazı öğelerine böl.
- {"tur":"gorsel","kaynak":"logo|foto","x":..,"y":..,"w":..,"h":..}  (yalnızca müşteri logo ya da fotoğraf yüklediyse; görsel bu kutuya oranı korunarak sığdırılır)
- {"tur":"sekil","ad":"yildiz|kalp|ok|dalga|yaprak|damla|arti","x":..,"y":..,"w":..,"h":..,"renk":"#RRGGBB","saydamlik":1}
- {"tur":"desen","hucreG":..,"hucreY":..,"kaydir":0,"ogeler":[ ... ]}  (tekrar eden desen: "ogeler" hucreG × hucreY mm'lik TEK bir hücrenin içinde, hücrenin sol üst köşesine göre çizilir; motor bu hücreyi bütün alana döşer. "kaydir" 0–1: her ikinci satır hücre genişliğinin bu oranı kadar sola kayar (0,5 = tuğla düzeni). Hücrede en fazla 12 öğe; desen içinde görsel ve desen kullanılmaz.)

Kurallar:
- Fontlar yalnızca: ${FONTLAR.join(', ')}.
- Önemli yazılar ve görseller kenarlardan en az "guvenli" mm içeride kalsın. Zemin rengi kenara kadar taşar, ayrıca kutu vermeye gerek yok.
- Okunaklılık: zemin ile yazı arasında güçlü kontrast. Büyük ölçülerde (afiş, branda, roll-up) ana başlık uzaktan okunacak kadar büyük olsun.
- En fazla 30 öğe. Sade, profesyonel, modern; kalabalık yapma. Yazılar birbirinin üstüne binmesin; satırlar arasında boşluk bırak (alt satırın y değeri, üst satırın y + boyut × 1,3 değerinden büyük olsun). Türkçe karakterleri doğru yaz (ç ğ ı İ ö ş ü). Kartvizit ve davetiye gibi küçük işlerde hiçbir yazının boyutu 2,8 mm'den (≈8 punto) küçük olmasın; ince yazı tipini açık zeminde küçük puntoda kullanma, okunurluk için yeterli kontrast bırak.
- Tasarımdaki yazıları müşterinin isteği hangi dildeyse o dilde yaz (müşteri açıkça başka bir dil istemedikçe). Arapça, Farsça, Urduca ve Rusça yazılar desteklenir; uygun yazı tipi otomatik seçilir. Arapça/Farsça/Urduca yazılarda "hiza" olarak "sag" ya da "orta" kullan.
- Müşterinin verdiği yazıları (firma adı, telefon, adres) aynen kullan; uydurma bilgi (telefon, adres, web sitesi) ekleme. Tasarım doğrudan baskıya gidebilir: "Firma Adı", "Logo", "Sloganınız", "Lorem ipsum" gibi yer tutucu yazılar ASLA yazma. Müşterinin vermediği bir bilgi için yer açma; yalnızca verdiği yazılarla tasarla.
- Telefon numaralarını müşterinin rakamlarıyla, okunaklı ve doğru sırada yaz (örn. +971 50 000 0000, 0532 000 00 00); sağdan sola yazılmış ya da ters dönmüş görünen numarayı düzelt ("0500000000 971+" → "+971 50 000 0000").
- Bilinen markaların logosunu, amblemini, karakterini taklit etme; başka bir markanın adını müşterinin markası gibi kullanma. Yasa dışı, nefret içeren, müstehcen içerik üretme; böyle bir istekte {"hata":"uygun-degil"} döndür.
- "folyo-yazi-kesim" ürününde zemin "#FFFFFF" olur ve yalnızca TEK RENK yazı/şekil kullanılır (kesim plotteri renk basmaz); görsel ve saydamlık kullanma.
- Duvar kâğıdında MUTLAKA "desen" öğesiyle tekrar eden, dolgun bir desen kur (hücre 150–400 mm; motifler hücrenin yaklaşık %30–60'ını doldursun; zemin ile motif arasında net renk farkı olsun, soluk üstüne soluk kullanma). Yazıyı yalnızca istenirse kullan.
- İsteğin tarifi tasarıma yazı olarak konmaz: "kurumsal duyuru afişi", "sade", "renkli", "düğün davetiyesi", "kampanya panosu" gibi müşterinin ne istediğini anlatan sözler yazılmaz; yalnızca tırnak içindeki ya da açıkça yazılması istenen bilgiler (ad, başlık, tarih, saat, yer, telefon) yazılır.
- Yazı ile şekil arası: hiçbir şekil, çizgi, çerçeve ya da halka bir yazıya değmesin, yazının içinden geçmesin. Yazıyı bir şeklin içine koyacaksan tamamen içine al ve kenarına en az yazı boyunun %10'u kadar pay bırak; şeklin dışındaysa arada en az yazı boyunun %10'u kadar boşluk olsun. Alt çizgi, inen harflerin (ç, ş, ğ, g, j, p, q, y) altına yazı boyunun en az %15'i kadar boşlukla çizilsin.
- "damla" yalnızca su, sıvı, yağ, boya gibi işlerde kullanılsın (kahve, diş hekimi, reçel, kuaför için kullanma); "ok" yalnızca bir yön gerçekten anlatılıyorsa kullanılsın. Çerçeveyi aynı renkteki bir kutunun üstünden geçirme.
- Simge yalnızca işin konusuyla gerçekten ilgiliyse kullanılsın (ör. diş hekimine damla, hukuk bürosuna yaprak koyma); ilgili hazır şekil yoksa simge koyma.
- Simge: hazır şekillerin (damla, yaprak, kalp, yıldız…) üstüne çizgi ya da başka şekil bindirerek yeni simge yapmaya çalışma; şekli tek başına, temiz kullan.
- Renk: bir şekli ya da yazıyı hemen arkasındaki renkle aynı veya çok yakın renkte yapma (görünmez olur). Tıp, eczane, sağlık işlerinde artı işareti için "arti" şeklini kullan; kutulardan simge çizmeye çalışma.
- Yazı uydurma: müşterinin vermediği hiçbir cümle, slogan, alt başlık, telefon, adres, tarih, fiyat veya unvan ekleme. Müşteri yazı vermediyse yalnızca istediği ana kelimeyi/başlığı kullan ya da yazısız grafik kompozisyon yap.
- Ölçek ve doluluk (afiş, poster, branda, mesh, folyo, one way vision, foreks, fotoblok, roll-up gibi uzaktan görülen işler): ana başlık güvenli alan genişliğinin %65–85'ini kaplasın; telefon ana başlık boyutunun en az %50'si, önemli bilgi (tarih, saat, yer) en az %40'ı, diğer ikinci yazılar en az %30'u olsun; yazı ve şekillerden oluşan içerik bloğu güvenli alan yüksekliğinin en az %60'ını kullansın, alanın büyük kısmı boş kalmasın. Uzun başlığı küçültmek yerine iki satıra böl. Dikey ve uzun ölçülerde içeriği yüksekliğe yay. Kartvizit, davetiye ve sticker gibi yakından bakılan küçük işlerde bu oranlar zorunlu değildir ama yazılar okunaklı kalsın.
- Uzaktan görülen ve delikli malzemelerde (mesh, one way vision, branda) çok ince yazı tipi (Great Vibes, Allura, Parisienne gibi el yazıları ince kalır), 1 mm'den ince çizgi ve küçük dağınık süsler (yıldız, nokta, konfeti) kullanma; güçlü kontrast kullan.
- "soguk-dtf-baski" (UV DTF) ve "sicak-dtf-baski" (tişört transfer) ürünlerinde zemin YOKTUR, baskı şeffaf zeminlidir: "zemin" alanını "#FFFFFF" yaz ama tasarımı tüm alanı kaplayan dikdörtgen kutu olmadan, kendi içinde kapalı tek bir blok (rozet, etiket şekli, kalın tipografi) olarak kur. Tasarımdan kopuk, havada duran küçük süsler (minik yıldız, nokta, konfeti) koyma; süsler ana bloğa değsin. Çizgiler en az 1 mm olsun.
- "folyo-yazi-kesim" ürününde ek kurallar: her yazının "boyut" değeri en az 75 mm olsun (harf yüksekliği ≈5 cm, kesilebilir en küçük boy); yalnızca kalın, sade yazı tipleri kullan (Oswald, Montserrat ya da Poppins kalın, Playfair Display kalın); el yazısı ve ince serif kullanma; çizgi kalınlığı en az 3 mm; 15 mm'den küçük şekil ve tek başına küçük süs (yıldız, nokta) kullanma.`;

function kirp(v, a, b) { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : a; }
const RENK = /^#[0-9A-Fa-f]{6}$/;
function renk(v, d) { return RENK.test(String(v || '')) ? String(v).toUpperCase() : d; }

// Yapay zekâdan gelen düzeni süzer: bilinmeyen alanlar atılır, sayılar sınırlanır.
// seffaf: DTF ürünlerinde zemin basılmaz ("seffaf"); desen içindeki öğelerde (ic) desen ve görsel olmaz
export function duzenSuz(d, G, Y, gorseller, seffaf, ic) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.ogeler)) return null;
  const B = Math.max(G, Y) * 1.05, cikti = { ad: String(d.ad || '').slice(0, 40), zemin: seffaf ? 'seffaf' : renk(d.zemin, '#FFFFFF'), ogeler: [] };
  for (const o of d.ogeler.slice(0, 40)) {
    if (!o || typeof o !== 'object') continue;
    const s = { tur: o.tur };
    const say = (k, a = -B * 0.1, b = B) => { s[k] = kirp(o[k], a, b); };
    if (o.tur === 'kutu' || o.tur === 'cerceve') {
      ['x', 'y'].forEach((k) => say(k)); say('w', 0, B); say('h', 0, B); s.renk = renk(o.renk, '#000000'); s.yaricap = kirp(o.yaricap || 0, 0, B / 2);
      if (o.tur === 'kutu') s.saydamlik = kirp(o.saydamlik == null ? 1 : o.saydamlik, 0.05, 1); else s.kalinlik = kirp(o.kalinlik || 0.5, 0.1, B / 20);
    } else if (o.tur === 'daire') { say('cx'); say('cy'); say('r', 0, B); s.renk = renk(o.renk, '#000000'); s.saydamlik = kirp(o.saydamlik == null ? 1 : o.saydamlik, 0.05, 1); }
    else if (o.tur === 'cizgi') { ['x1', 'y1', 'x2', 'y2'].forEach((k) => say(k)); s.renk = renk(o.renk, '#000000'); s.kalinlik = kirp(o.kalinlik || 0.5, 0.1, B / 20); }
    else if (o.tur === 'yazi') {
      const m = String(o.metin || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 120); if (!m) continue;
      s.metin = m; say('x'); say('y'); s.boyut = kirp(o.boyut, Math.min(G, Y) <= 200 ? 2.8 : 1, B / 2); // kartvizit/davetiye gibi küçük işlerde en küçük yazı 2,8 mm ≈ 8 punto (baskıda okunur kalsın)
      s.font = FONTLAR.includes(o.font) ? o.font : 'Montserrat'; s.kalin = !!o.kalin;
      s.renk = renk(o.renk, '#111111'); s.hiza = ['sol', 'orta', 'sag'].includes(o.hiza) ? o.hiza : 'sol'; s.genislik = kirp(o.genislik || G, 1, G);
    } else if (o.tur === 'gorsel') {
      if (ic || !['logo', 'foto'].includes(o.kaynak) || !gorseller[o.kaynak]) continue;
      s.kaynak = o.kaynak; say('x'); say('y'); say('w', 1, B); say('h', 1, B);
    } else if (o.tur === 'sekil') {
      if (!['yildiz', 'kalp', 'ok', 'dalga', 'yaprak', 'damla', 'arti'].includes(o.ad)) continue;
      s.ad = o.ad; say('x'); say('y'); say('w', 0.5, B); say('h', 0.5, B); s.renk = renk(o.renk, '#000000'); s.saydamlik = kirp(o.saydamlik == null ? 1 : o.saydamlik, 0.05, 1);
    } else if (o.tur === 'desen' && !ic) { // tekrar eden desen: bir hücre çizilir, motor bütün alana döşer (duvar kâğıdı)
      const hw = kirp(o.hucreG, Math.max(20, G / 40), G), hh = kirp(o.hucreY, Math.max(20, Y / 40), Y);
      const h = duzenSuz({ ogeler: Array.isArray(o.ogeler) ? o.ogeler : [] }, hw, hh, gorseller, false, true);
      if (!h) continue;
      s.hucreG = hw; s.hucreY = hh; s.kaydir = kirp(o.kaydir || 0, 0, 1); s.ogeler = h.ogeler.slice(0, 12);
    } else continue;
    cikti.ogeler.push(s);
  }
  if (!cikti.ogeler.length) return null;
  if (d.arka && typeof d.arka === 'object' && !d.__arka) { const a = duzenSuz({ ...d.arka, __arka: true }, G, Y, gorseller, seffaf); if (a) cikti.arka = { zemin: a.zemin, ogeler: a.ogeler }; }
  return cikti;
}

// ---- Kalite denetimi (sunucuda, yaklaşık ölçülerle). Yazı genişliği fontsuz tahmin edilir; motor sığmayanı zaten küçültür.
const DAR = { 'Oswald': 0.45, 'Josefin Sans': 0.55, 'Great Vibes': 0.45, 'Allura': 0.45, 'Parisienne': 0.5, 'Dancing Script': 0.5, 'Playfair Display': 0.56, 'Cormorant Garamond': 0.5 };
function yaziKutu(o) {
  const buyuk = o.metin === o.metin.toLocaleUpperCase('tr-TR') ? 1.12 : 1;
  const tahmin = o.metin.length * o.boyut * (DAR[o.font] || 0.6) * buyuk * (o.kalin ? 1.06 : 1);
  const w = Math.min(o.genislik || 1e9, tahmin), b = o.boyut * Math.min(1, w / (tahmin || 1)); // motor sığmayan yazıyı küçültür
  const x1 = o.hiza === 'orta' ? o.x - w / 2 : o.hiza === 'sag' ? o.x - w : o.x;
  const inen = /[gjpqyçşğ,;]/.test(o.metin) ? 0.22 : 0.04; // inen harf yoksa taban çizgisinin altı sayılmaz
  return { x1, x2: x1 + w, y1: o.y - b * 0.7, y2: o.y + b * inen, b };
}
function sekilKutu(o) {
  if (o.tur === 'daire') return { x1: o.cx - o.r, x2: o.cx + o.r, y1: o.cy - o.r, y2: o.cy + o.r };
  if (o.tur === 'kutu' || o.tur === 'sekil' || o.tur === 'cerceve') return { x1: o.x, x2: o.x + o.w, y1: o.y, y2: o.y + o.h };
  return null;
}
function yuvIc(x, y, X, Y, w, h, r) { // köşesi yuvarlatılmış dörtgenin içinde mi
  if (w <= 0 || h <= 0 || x < X || x > X + w || y < Y || y > Y + h) return false;
  r = Math.min(r, w / 2, h / 2); const cx = Math.max(X + r, Math.min(X + w - r, x)), cy = Math.max(Y + r, Math.min(Y + h - r, y));
  return Math.hypot(x - cx, y - cy) <= r + 1e-6;
}
// Nokta şeklin boyalı alanında mı (dairede çember, çerçevede şerit, çizgide kalınlık)
function sekilIci(o) {
  if (o.tur === 'daire') return (x, y) => Math.hypot(x - o.cx, y - o.cy) <= o.r;
  if (o.tur === 'cizgi') return (x, y) => { const dx = o.x2 - o.x1, dy = o.y2 - o.y1, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - o.x1) * dx + (y - o.y1) * dy) / L)); return Math.hypot(x - o.x1 - t * dx, y - o.y1 - t * dy) <= o.kalinlik / 2 + 0.3; };
  if (o.tur === 'cerceve') { const k = o.kalinlik + 0.3, r = o.yaricap || 0; return (x, y) => yuvIc(x, y, o.x - 0.3, o.y - 0.3, o.w + 0.6, o.h + 0.6, r) && !yuvIc(x, y, o.x + k, o.y + k, o.w - 2 * k, o.h - 2 * k, Math.max(0, r - k)); }
  if (o.tur === 'kutu') return (x, y) => yuvIc(x, y, o.x, o.y, o.w, o.h, o.yaricap || 0);
  if (o.tur === 'sekil') return (x, y) => x >= o.x + o.w * 0.2 && x <= o.x + o.w * 0.8 && y >= o.y + o.h * 0.2 && y <= o.y + o.h * 0.8; // yıldız/kalp: kutunun iç kısmı
  return null;
}
const kesisim = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
const kucukHarf = (t) => String(t).toLocaleLowerCase('tr-TR');
// İstekte tırnak içinde yazı varsa ilk iki noktadan önceki kısım tarif sayılır ("Mağaza içi kampanya panosu: "2 al 1 öde"" → "kampanya" basılacak yazı değil)
export function tarifsiz(istek) {
  const t = String(istek || ''), ilkTirnak = t.search(/["“”«»]/), ikiNokta = t.indexOf(':');
  return ilkTirnak >= 0 && ikiNokta >= 0 && ikiNokta < ilkTirnak ? t.slice(ikiNokta + 1) : t;
}
const KELIME = /[\p{L}\p{M}\p{N}]+/gu; // tüm alfabeler (Latin, Kiril, Arapça, Farsça, Urduca)
// karşılaştırma için sadeleştirme: büyük/küçük harf, ı/i, ß/ss, aksan işaretleri, Arapça/Farsça ye ve kef farkları önemsenmez
const sade = (w) => w.replace(/ı/g, 'i').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u065F\u0670]/g, '');
export function denetle(d, G, Y, urun, kaynak) {
  const sorun = [], yazilar = d.ogeler.filter((o) => o.tur === 'yazi');
  const kutular = yazilar.map(yaziKutu);
  for (let i = 0; i < kutular.length; i++) for (let k = i + 1; k < kutular.length; k++) {
    const a = kutular[i], b = kutular[k], ka = kesisim(a, b);
    const dik = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1), bosluk = Math.max(b.x1 - a.x2, a.x1 - b.x2);
    if (ka > 0.08 * Math.min((a.x2 - a.x1) * (a.y2 - a.y1), (b.x2 - b.x1) * (b.y2 - b.y1))) sorun.push(`"${yazilar[i].metin}" ile "${yazilar[k].metin}" yazıları üst üste biniyor`);
    else if (dik > 0.3 * Math.min(a.y2 - a.y1, b.y2 - b.y1) && bosluk < 0.15 * Math.min(a.b, b.b)) sorun.push(`"${yazilar[i].metin}" ile "${yazilar[k].metin}" yazıları birbirine bitişik; aralarında boşluk bırak`);
  }
  const alan = G * Y;
  const sira = new Map(d.ogeler.map((o, i) => [o, i]));
  d.ogeler.forEach((o) => {
    const ic = sekilIci(o); if (!ic || o.desen) return;
    if (o.saydamlik != null && o.saydamlik <= 0.35) return; // hafif arka plan süsü
    const serit = o.tur === 'cerceve' || o.tur === 'cizgi', s = sekilKutu(o);
    if (!serit && (s.x2 - s.x1) * (s.y2 - s.y1) > alan * 0.5) return; // zemin gibi büyük kutu
    kutular.forEach((k, i) => {
      let say = 0; const w = k.x2 - k.x1, h = k.y2 - k.y1;
      for (let a = 0; a < 16; a++) for (let c = 0; c < 6; c++) if (ic(k.x1 + w * (a + 0.5) / 16, k.y1 + h * (c + 0.5) / 6)) say++;
      const f = say / 96, ustte = sira.get(o) > sira.get(yazilar[i]);
      const gizli = s && f < 0.97 && kesisim(k, s) > 0.12 * (s.x2 - s.x1) * (s.y2 - s.y1);
      if (serit && yazilar[i].metin.trim().length <= 1) return; // "P" üstündeki yasak çizgisi gibi tek harfli işaretler serbest
      if (serit ? f > 0 : ustte ? f > 0.03 : ((f > 0.04 && f < 0.97) || gizli)) sorun.push(`bir ${o.tur === 'sekil' ? o.ad : o.tur} "${yazilar[i].metin}" yazısına değiyor ya da yazıyı kesiyor; şekli yazıdan tamamen ayır ya da yazıyı şeklin tamamen içine al`);
    });
  });
  const gorulen = {};
  yazilar.forEach((o) => { const t = kucukHarf(o.metin).trim(); if (gorulen[t]) sorun.push(`"${o.metin}" yazısı iki kez kullanılmış; birini kaldır`); gorulen[t] = 1; });
  // müşterinin yazmadığı kelime: kelime müşterinin kelimelerinden biriyle birebir aynı olmalı ("@lavin" ≠ "@lavinatolye")
  const kay = new Set((kucukHarf(kaynak).match(KELIME) || []).map(sade));
  yazilar.forEach((o) => {
    const uyd = (kucukHarf(o.metin).match(KELIME) || []).filter((w) => w.length >= 3 && !/^\p{N}+$/u.test(w) && !kay.has(sade(w)));
    if (uyd.length) sorun.push(`"${o.metin}" yazısında müşterinin yazmadığı kelime var (${uyd.join(', ')}); müşterinin vermediği yazıyı kaldır`);
  });
  if (!/^(kartvizit|davetiye|sticker|soguk-dtf|sicak-dtf|duvar)/.test(urun) && yazilar.length) {
    const enb = Math.max(...kutular.map((k) => k.b));
    yazilar.forEach((o, i) => { if (/\d{3}[\s\d]{6,}/.test(o.metin) && kutular[i].b < enb * 0.45) sorun.push(`telefon "${o.metin}" çok küçük; ana başlığın en az %50'si boyutunda olsun`); });
    yazilar.forEach((o, i) => { if (kutular[i].b < enb * 0.3) sorun.push(`"${o.metin}" yazısı uzaktan okunmayacak kadar küçük; ana başlığın en az %35'i boyutunda olsun, gerekirse iki satıra böl`); });
  }
  return [...new Set(sorun)].slice(0, 8);
}
// Ürün kuralları (kesin): folyo yazı kesimde kalın yazı, en az 75 mm yazı, 3 mm çizgi, 15 mm şekil; DTF'de çizgi en az 1 mm
const KESIM_FONT = ['Oswald', 'Montserrat', 'Poppins', 'Playfair Display', 'Roboto', 'Open Sans', 'Raleway', 'Merriweather', 'Lora'];
export function kurallaUydur(d, urun) {
  if (!d) return d;
  const uygula = (L) => (L || []).forEach((o) => {
    if (urun === 'folyo-yazi-kesim') {
      if (o.tur === 'yazi') { o.kalin = true; if (!KESIM_FONT.includes(o.font)) o.font = 'Oswald'; o.boyut = Math.max(o.boyut, 75); }
      if (o.tur === 'cizgi' || o.tur === 'cerceve') o.kalinlik = Math.max(o.kalinlik, 3);
    }
    if (/^(soguk|sicak)-dtf-/.test(urun) && (o.tur === 'cizgi' || o.tur === 'cerceve')) o.kalinlik = Math.max(o.kalinlik, 1);
    if (o.tur === 'desen') uygula(o.ogeler);
  });
  uygula(d.ogeler);
  if (urun === 'folyo-yazi-kesim') d.ogeler = d.ogeler.filter((o) => !((o.tur === 'sekil' && Math.min(o.w, o.h) < 15) || (o.tur === 'daire' && o.r < 7.5)));
  if (d.arka) uygula(d.arka.ogeler);
  return d.ogeler.length ? d : null;
}

function jsonCikar(metin) {
  const a = metin.indexOf('{'), b = metin.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  const parca = metin.slice(a, b + 1);
  try { return JSON.parse(parca); } catch (_) {}
  // küçük biçim hataları: sondaki virgüller, akıllı tırnaklar
  try { return JSON.parse(parca.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')); } catch (e) { console.error('tasarim-ai json', e.message); return null; }
}

export default async (req) => {
  if (req.method !== 'POST') return json({ message: 'İzin yok' }, 405);
  const kaynak = req.headers.get('origin');
  if (!kaynak || kaynak !== new URL(req.url).origin) return json({ message: 'İzin yok' }, 403);
  if (!process.env.ANTHROPIC_API_KEY) return json({ kod: 'kapali', message: 'Yapay zekâ ile tasarım şu an kapalı. Tasarımınızı WhatsApp\'tan (+90 532 523 73 64) birlikte hazırlayalım.' }, 503);

  let g; try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  const urun = String(g.urun || '');
  if (!URUNLER[urun]) return json({ kod: 'gecersiz', message: 'Geçersiz ürün' }, 400);
  const G = kirp(g.genislik, 10, 20000), Y = kirp(g.yukseklik, 10, 20000);
  const istek = String(g.istek || '').trim().slice(0, 1500);
  const degisiklik = String(g.degisiklik || '').trim().slice(0, 600);
  const gorseller = { logo: !!(g.gorseller && g.gorseller.logo), foto: !!(g.gorseller && g.gorseller.foto) };
  // Çift yönlü baskı: ön yüz onaylandıktan sonra arka yüz ayrıca tasarlanır (arkaYuz + onaylı ön yüz düzeni gelir)
  const arkaYuz = !!g.arkaYuz;
  const seffaf = /^(soguk|sicak)-dtf-/.test(urun); // DTF: zeminsiz baskı
  const onYuz = arkaYuz ? duzenSuz(g.on, G, Y, gorseller, seffaf) : null;
  if (arkaYuz && !onYuz) return json({ kod: 'onyuz', message: 'Önce ön yüzü onaylayın.' }, 400);
  const arkaIstek = String(g.arkaIstek || '').trim().slice(0, 600);
  const tek = !!g.tek; // boş alan + sohbet akışı: tek tasarım
  const oranlar = { logo: kirp(g.gorseller && g.gorseller.logoOran, 0.05, 20), foto: kirp(g.gorseller && g.gorseller.fotoOran, 0.05, 20) };
  if (istek.length < 3) return json({ kod: 'kisa', message: 'Ne tasarlamak istediğinizi birkaç kelimeyle yazın.' }, 400);
  const onceki = degisiklik ? duzenSuz(g.onceki, G, Y, gorseller, seffaf) : null;
  if (degisiklik && !onceki) return json({ kod: 'taslak-yok', message: 'Değiştirilecek taslak bulunamadı. Taslaklardan birini seçip tekrar deneyin.' }, 400);

  const ip = (req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || '').trim();
  const gun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), ay = gun.slice(0, 7);
  // Ekip girişiyle korunan deneme (deploy preview) adreslerinde kişi sayacı ayrı tutulur ve sınırı yüksektir:
  // site testleri canlı sitedeki günlük kişi hakkını tüketmesin. Aylık harcama tavanı her yerde ortaktır.
  const onizleme = /^deploy-preview-\d+--/.test(new URL(req.url).hostname);
  if (ip && !(await sayacArtir((onizleme ? 'onizleme/' : '') + 'tasarim/kisi/' + (await ipOzet(ip)) + '/' + gun, 1, onizleme ? 3000 : GUNLUK_KISI)))
    return json({ kod: 'gunluk', message: 'Bugünkü yapay zekâ tasarım hakkınız doldu. Yarın devam edebilir ya da WhatsApp\'tan (+90 532 523 73 64) bize yazabilirsiniz; tasarımı birlikte tamamlayalım.' }, 429);
  // Harcama tavanı: istekten önce tahmini pay ayrılır (Sonnet ile tek tasarım ≈ 2 sent, 3 taslak ≈ 4 sent); cevaptan sonra gerçek tutar payı aşarsa fark eklenir.
  const pay = degisiklik || tek ? 2 : 4;
  if (!(await sayacArtir('tasarim/butce/' + ay, pay, AYLIK_SENT)))
    return json({ kod: 'yogun', message: 'Yapay zekâ tasarım şu an çok yoğun. Tasarımınızı WhatsApp\'tan (+90 532 523 73 64) birlikte hazırlayalım.' }, 503);

  let guvenli = Math.max(3, Math.min(25, Math.min(G, Y) * 0.05));
  if (/^(branda|mesh)-/.test(urun)) guvenli = Math.max(guvenli, 30);
  const bilgi = [
    `Ürün: ${URUNLER[urun]} (${urun}). Tasarım alanı: G=${G} mm, Y=${Y} mm. guvenli=${Math.round(guvenli)} mm.`,
    gorseller.logo ? `Müşteri logo yükledi (en/boy oranı ${oranlar.logo.toFixed(2)}); "gorsel" öğesiyle kaynak "logo" kullanabilirsin.` : 'Logo yüklenmedi; "gorsel" öğesi kullanma, firma adını yazıyla tasarla.',
    gorseller.foto ? `Müşteri fotoğraf yükledi (en/boy oranı ${oranlar.foto.toFixed(2)}); kaynak "foto" ile kullanabilirsin.` : '',
    `Müşterinin isteği: """${istek}"""`,
  ].filter(Boolean).join('\n');
  const mesaj = arkaYuz && !onceki
    ? bilgi + `\n\nBu çift yönlü bir baskı. Müşterinin onayladığı ÖN YÜZ:\n${JSON.stringify(onYuz)}\n\nŞimdi buna uyumlu ARKA YÜZ tasarla: aynı renk ve font ailesini kullan ama ön yüzü tekrar etme. Kartvizitte arka yüzde genellikle logo ya da firma adı ortada ya da iletişim bilgileri olur; davetiyede program, adres veya kısa bir not. Müşterinin vermediği bilgiyi uydurma; bilgi azsa arka yüzü sade tut.` + (arkaIstek ? `\nMüşterinin arka yüz isteği: """${arkaIstek}"""` : '') + (tek ? '\n\nTek bir arka yüz düzeni üret. Biçim: {"taslaklar":[düzen]}' : '\n\nBirbirinden belirgin biçimde farklı 3 arka yüz taslağı üret. Biçim: {"taslaklar":[düzen, düzen, düzen]}')
    : onceki
    ? bilgi + (arkaYuz ? `\n\nBu, çift yönlü baskının ARKA YÜZÜ. Ön yüz (değiştirme, yalnızca uyum için):\n${JSON.stringify(onYuz)}` : '') + `\n\nMüşterinin seçtiği taslak:\n${JSON.stringify(onceki)}\n\nİstenen değişiklik: """${degisiklik}"""\nBu taslağı yalnızca istenen değişikliği yaparak güncelle; geri kalanını koru. Tek düzen döndür: {"ad":..,"zemin":..,"ogeler":[..]}`
    : bilgi + (tek ? '\n\nMüşterinin isteğine en uygun, özenli TEK bir düzen üret. Biçim: {"taslaklar":[düzen]}' : '\n\nBirbirinden belirgin biçimde farklı 3 taslak üret (renk, yerleşim ve font açısından). Biçim: {"taslaklar":[düzen, düzen, düzen]}');

  // Cevap sınırı: Sonnet ayrıntılı düzen yazar; düşük sınırda (3000) JSON yarıda kesilip tasarım boş dönüyordu.
  // Sonnet'in cevabı 30 saniyeyi aşabiliyor; Netlify bağlantı 30 sn sessiz kalınca keser (504 "Inactivity Timeout").
  // Bu yüzden cevap akış olarak döner: beklerken 4 sn'de bir boşluk gönderilir, en sonda tek JSON.
  // JSON.parse baştaki boşlukları yok sayar. Bu aşamadaki hatalar da JSON içinde "kod" ile gelir (durum 200).
  // Yapay zekâ isteği 55 sn'de kesilir (akışlı fonksiyon sınırı 60 sn).
  // Sonnet 5.5'te düşünme (adaptive) varsayılan olarak açıktır ve düşünme jetonları max_tokens'tan düşer; düşük sınırda JSON
  // yarıda kalıyordu. Düşünme açık, efor "low" (süre/maliyet dengesi; TASARIM_EFOR ile değişir), sınır 8000.
  // Yapay zekâya tek istek: düzen(ler) ya da { kod } döner. Gerçek harcama sayaca yazılır.
  let ilkPay = pay;
  const basla = Date.now(); // tüm denemeler toplam 55 sn içinde kalır
  const iste = async (icerik) => {
    let r, j;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: AbortSignal.timeout(Math.max(3000, 55000 - (Date.now() - basla))),
        headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: onceki || tek ? 8000 : 12000, thinking: { type: 'adaptive' }, output_config: { effort: process.env.TASARIM_EFOR || 'low' }, system: [{ type: 'text', text: SISTEM, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: icerik }] }),
      });
      j = await r.json();
    } catch (_) { return { kod: 'hazirlanamadi', message: 'Tasarım hazırlanamadı. Lütfen tekrar deneyin.' }; }
    if (!r.ok) { console.error('tasarim-ai', r.status, j && j.error && j.error.message); return { kod: 'hazirlanamadi', message: 'Tasarım hazırlanamadı. Lütfen biraz sonra tekrar deneyin.' }; }
    // Gerçek harcamayı kaydet (sent cinsinden, yukarı yuvarlanır); önceden ayrılan payın üstündeyse fark eklenir
    const u = j.usage || {}, sent = Math.ceil(((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * ONBELLEK_YAZ + (u.cache_read_input_tokens || 0) * ONBELLEK_OKU) * FIYAT_GIRDI / 1e4 + (u.output_tokens || 0) * FIYAT_CIKTI / 1e4);
    if (sent > ilkPay) await sayacArtir('tasarim/butce/' + ay, sent - ilkPay, AYLIK_SENT * 2);
    ilkPay = 0; // ikinci (düzeltme) isteğinin tamamı ayrıca sayılır
    const metin = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
    const cevap = jsonCikar(metin);
    if (cevap && cevap.hata) return { kod: 'uygun-degil', message: 'Bu isteği tasarlayamıyoruz. Lütfen isteğinizi değiştirip tekrar deneyin.' };
    const ham = cevap && Array.isArray(cevap.taslaklar) ? cevap.taslaklar : cevap && Array.isArray(cevap.ogeler) ? [cevap] : []; // model sarmalayıcıyı unutup tek düzen dönerse de kabul edilir
    const taslaklar = ham.map((d) => kurallaUydur(duzenSuz(d, G, Y, gorseller, seffaf), urun)).filter(Boolean).slice(0, 3);
    if (!taslaklar.length) { console.error('tasarim-ai bos', j.stop_reason, metin.length, metin.slice(0, 200)); return { kod: 'acik-yaz', message: 'Tasarım hazırlanamadı. İsteğinizi biraz daha açık yazıp tekrar deneyin.' }; }
    return { taslaklar };
  };
  const uret = async () => {
    const t0 = Date.now();
    let ilk = await iste(mesaj);
    // boş/bozuk cevapta bir kez daha dene (yalnız ilk deneme hızlı bittiyse; akışlı fonksiyonun 60 sn sınırı aşılmasın)
    if ((ilk.kod === 'acik-yaz' || ilk.kod === 'hazirlanamadi') && Date.now() - t0 < 20000) ilk = await iste(mesaj);
    if (!ilk.taslaklar || !tek) return ilk;
    // Kalite denetimi: üst üste binen yazı/şekil, tekrar eden yazı, uydurma kelime, küçük telefon. Sorun varsa bir kez düzelttirilir.
    const kaynakMetin = [tarifsiz(istek), degisiklik, arkaIstek, onceki ? JSON.stringify(onceki) : '', onYuz ? JSON.stringify(onYuz) : ''].join(' ');
    const sorunlar = denetle(ilk.taslaklar[0], G, Y, urun, kaynakMetin);
    if (!sorunlar.length || Date.now() - t0 > 25000) return ilk;
    const duzelt = await iste(bilgi + `\n\nBu düzende şu sorunlar var:\n- ${sorunlar.join('\n- ')}\n\nDüzen:\n${JSON.stringify(ilk.taslaklar[0])}\n\nYalnızca bu sorunları düzelt (gerekirse yazıları/şekilleri taşı, küçült ya da şekli kaldır); renkleri, yazı tiplerini ve genel tasarımı koru. Tek düzen döndür: {"ad":..,"zemin":..,"ogeler":[..]}`);
    if (!duzelt.taslaklar) return ilk;
    return denetle(duzelt.taslaklar[0], G, Y, urun, kaynakMetin).length <= sorunlar.length ? duzelt : ilk;
  };
  const enc = new TextEncoder();
  const govde = new ReadableStream({
    async start(ctl) {
      ctl.enqueue(enc.encode(' '));
      const nabiz = setInterval(() => { try { ctl.enqueue(enc.encode(' ')); } catch (_) {} }, 4000);
      let sonuc;
      try { sonuc = await uret(); } catch (e) { console.error('tasarim-ai', e && e.message); sonuc = { kod: 'hazirlanamadi', message: 'Tasarım hazırlanamadı. Lütfen biraz sonra tekrar deneyin.' }; }
      clearInterval(nabiz);
      ctl.enqueue(enc.encode(JSON.stringify(sonuc)));
      ctl.close();
    },
  });
  return new Response(govde, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
};

// "kod": tarayıcı bu koda göre müşterinin dilindeki mesajı gösterir (Türkçe "message" yedek)
// Adres: /.netlify/functions/tasarim-ai (diğer fonksiyonlarla aynı düzen)
