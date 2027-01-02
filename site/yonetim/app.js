/* IstanbulPrintLab Yönetim — telefondan fotoğraf yönetimi.
   Akış: Fotoğraf ekle → nereye → açıklama → hazır; değişiklikler telefonda birikir; tek "Yayınla" = tek commit = tek yayın.
   Güvenlik: GitHub anahtarı tarayıcıya hiç gelmez; tüm istekler sitenin kendi aracısından (/.netlify/functions/gh) geçer.
   Bütünlük: bir değişiklik bile uygulanamıyorsa hiçbir şey yayınlanmaz; sonucu belirsiz yayın, doğrulanmadan tekrarlanmaz.
   Kalıcı silme yok: "Sayfadan kaldır" fotoğrafı sayfadan çıkarır, dosya arşivde kalır. */
(() => {
'use strict';

const REPO = 'karanerdogan34/istanbulprintlab-site';
const DAL = 'main';
const SITE = 'https://www.istanbulprintlab.com';
const ARACI = '/.netlify/functions/gh';
const UZUN_KENAR = 2000;
const EN_FAZLA_SECIM = 8;            // pilot güvenlik sınırı (iPhone belleği)
const EN_BUYUK_DOSYA = 40 * 1024 * 1024;

// ---------- küçük yardımcılar ----------
const $ = (s, k = document) => k.querySelector(s);
const kok = $('#uygulama');
const kacir = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
function bildir(m, sure = 2600) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const gv = !!document.querySelector('#gv-kok');
  if (gv && /^(Telefona kaydedildi|Kaydedildi)/.test(m)) { m = 'Taslağa kaydedildi'; sure = 2000; }
  const t = document.createElement('div'); t.className = 'toast' + (gv ? ' alt' : ''); t.textContent = m; document.body.appendChild(t);
  document.addEventListener('pointerdown', () => t.remove(), { once: true });
  setTimeout(() => t.remove(), sure);
}
function slug(s) {
  return String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'foto';
}
function blobB64(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
}
// Yalnızca sitenin kendi sayfa yolları bağlantı olabilir.
const siteYolu = (y) => (/^\/[A-Za-z0-9._~\/-]*$/.test(y || '') ? SITE + y : SITE + '/');

// ---------- kalıcı taslak (IndexedDB) ----------
const DB = (() => {
  let db;
  const ac = () => db ? Promise.resolve(db) : new Promise((res, rej) => {
    const r = indexedDB.open('ipl-yonetim', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('dosya'); };
    r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => rej(r.error);
  });
  // f(depolar) içinde yapılan tüm yazmalar tek işlemdir: ya hepsi kaydedilir ya hiçbiri.
  const islem = (depolar, mod, f) => ac().then((d) => new Promise((res, rej) => {
    const t = d.transaction(depolar, mod);
    const S = Object.fromEntries([].concat(depolar).map((n) => [n, t.objectStore(n)]));
    const istek = f(S);
    t.oncomplete = () => res(istek ? istek.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Kayıt iptal edildi'));
  }));
  return {
    al: (depo, k) => islem(depo, 'readonly', (S) => S[depo].get(k)),
    toplu: (f) => islem(['kv', 'dosya'], 'readwrite', f),
  };
})();

// ---------- durum ----------
const D = {
  giris: null,          // null: bilinmiyor, false: giriş gerekli, true: giriş yapılmış
  albumler: [],         // {id, tur, ad, yol, alan, klasor, sayfa, oid, veri}
  islemler: [],         // bekleyen değişiklikler (taslak)
  onizleme: {},         // yerel fotoğraf yolu → blob URL
  sonYayin: null,       // {sha, zaman, durum}
  ekran: { ad: 'ana' },
  ara: '',
  sonKullanilan: [],
  kayitHatasi: false,   // taslak telefona kaydedilemiyorsa yeni değişiklik alınmaz
};

// ---------- sunucudaki taslak (her cihazdan aynı) ----------
async function sunucu(islem, veri = {}) {
  let r;
  try { r = await fetch('/.netlify/functions/taslak', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Yonetim': '1' }, body: JSON.stringify({ islem, ...veri }) }); }
  catch (_) { throw Object.assign(new Error('İnternet bağlantısı yok ya da zayıf.'), { ag: true }); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 409) throw Object.assign(new Error('Taslak başka bir cihazda değişmiş.'), { cakisma: j });
  if (!r.ok) throw Object.assign(new Error(j.message || ('Sunucu hatası ' + r.status)), { durum: r.status });
  return j;
}
const CIHAZ = (() => { try { let c = localStorage.getItem('ipl_cihaz'); if (!c) { c = (/iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android telefon' : 'Bilgisayar') + ' · ' + Math.random().toString(36).slice(2, 6); localStorage.setItem('ipl_cihaz', c); } return c; } catch (_) { return 'Bu cihaz'; } })();
const taslakDosyalari = (L) => [...new Set(L.flatMap((i) => [...(i.tur === 'ekle' && !i.tasindi ? [i.gorsel] : []), ...islemDosyalari(i)]).filter(Boolean))];
const b64Blob = (b64, tur) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let n = 0; n < s.length; n++) u[n] = s.charCodeAt(n); return new Blob([u], { type: tur }); };
let esitleniyor = null;
// Telefondaki taslağı sunucuya yazar (önce yeni fotoğraflar). Başarısızsa taslak telefonda kalır, sonra tekrar denenir.
async function sunucuyaYaz() {
  if (esitleniyor) return esitleniyor;
  esitleniyor = (async () => {
    try {
      const yuklu = new Set((await DB.al('kv', 'sunucuDosyalari')) || []);
      const L = taslakDosyalari(D.islemler);
      for (const y of L) if (!yuklu.has(y)) { const b = await DB.al('dosya', y); if (b) { await sunucu('dosyaYaz', { yol: y, veri: await blobB64(b) }); yuklu.add(y); } }
      const r = await sunucu('yaz', { taban: D.surum || 0, islemler: D.islemler, dosyalar: L, cihaz: CIHAZ });
      D.surum = r.surum; D.esitlenmedi = false;
      await DB.toplu((S) => { S.kv.put(r.surum, 'surum'); S.kv.put(false, 'esitlenmedi'); S.kv.put(L, 'sunucuDosyalari'); });
    } catch (e) {
      D.esitlenmedi = true;
      if (e.cakisma) { D.cakisma = e.cakisma; taslakCakismasiSor(); }
    } finally { esitleniyor = null; if (D.ekran.ad === 'ana') ciz(); }
  })();
  return esitleniyor;
}
// Sunucudaki taslağı bu cihaza alır (fotoğraflarıyla); bu cihazdaki yayınlanmamış değişikliklerin yerine geçer.
async function sunucudanAl(t) {
  const dosyalar = [];
  for (const y of taslakDosyalari(t.islemler)) { const b = await DB.al('dosya', y).catch(() => null); if (b) dosyalar.push([y, b]); else { const j = await sunucu('dosyaOku', { yol: y }); dosyalar.push([y, b64Blob(j.veri, j.tur)]); } }
  await DB.toplu((S) => { S.dosya.clear(); for (const [k, b] of dosyalar) S.dosya.put(b, k); S.kv.put(t.islemler, 'islemler'); S.kv.put(t.surum, 'surum'); S.kv.put(false, 'esitlenmedi'); S.kv.put(dosyalar.map(([k]) => k), 'sunucuDosyalari'); });
  D.islemler = t.islemler; D.surum = t.surum; D.esitlenmedi = false; D.cakisma = null;
  for (const [k, b] of dosyalar) D.onizleme[k] = URL.createObjectURL(b);
  if (D.albumler && D.albumler.length) { taslakAlbumleri(D.albumler, 'yeniVaka'); taslakAlbumleri(D.albumler, 'yeniSayfa'); }
}
function taslakCakismasiSor() {
  const t = D.cakisma; if (!t || document.querySelector('#cakisma')) return;
  const ne = (n) => n + ' değişiklik';
  const p = perde(`<h2 id="cakisma">Taslak iki yerde farklı</h2>
    <div class="aciklama-not perde-not2">Yayınlanmamış değişiklikler başka bir cihazda (${kacir(t.cihaz || 'bilinmeyen cihaz')}, ${new Date(t.zaman || Date.now()).toLocaleString('tr-TR')}) değiştirilmiş. Hangisi kalsın? Diğeri silinir; sitede hiçbir şey değişmez.</div>
    <button class="dugme ana tam ara-bosluk" id="bunu">Bu cihazdakini tut (${ne(D.islemler.length)})</button>
    <button class="dugme tam ara-bosluk" id="onu">Diğer cihazdakini al (${ne((t.islemler || []).length)})</button>`, { kilitli: true });
  $('#bunu', p).onclick = async () => { D.surum = t.surum; D.cakisma = null; p.remove(); await sunucuyaYaz(); bildir(D.esitlenmedi ? 'Sunucuya gönderilemedi; bu cihazda kayıtlı.' : 'Bu cihazdaki taslak geçerli.'); ciz(); };
  $('#onu', p).onclick = async () => { try { await sunucudanAl(t); } catch (e) { return hataPenceresi('Alınamadı', e.message); } p.remove(); bildir('Diğer cihazdaki taslak alındı.'); ciz(); };
}
async function gh(yol, yontem = 'GET', govde) {
  let r;
  try {
    r = await fetch(ARACI, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Yonetim': '1' }, body: JSON.stringify({ yol, yontem, govde }) });
  } catch (_) { throw Object.assign(new Error('İnternet bağlantısı yok ya da zayıf.'), { ag: true }); }
  if (r.status === 401) { D.giris = false; throw Object.assign(new Error('Oturumun süresi doldu. Değişiklikleriniz telefonda duruyor; tekrar giriş yapın.'), { oturum: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message || ('Sunucu hatası ' + r.status)), { durum: r.status });
  return j;
}

// ---------- içerik okuma ----------
// Önce dalın son kaydı alınır; içerik o sabit kayıttan okunur (tutarlı anlık görüntü).
async function dalSha() { return (await gh(`/repos/${REPO}/git/ref/heads/${DAL}`)).object.sha; }
async function icerikOku(sha) {
  sha = sha || await dalSha();
  const j = await gh('/icerik', 'POST', { sha }); // sorguyu sunucu kurar
  if (j.errors) throw new Error(j.errors[0].message);
  const r = j.data.repository;
  const dosyalar = { 'content/projeler.json': { text: r.p.text, oid: r.p.oid } };
  if (r.a) dosyalar['content/anasayfa.json'] = { text: r.a.text, oid: r.a.oid };
  if (r.f) dosyalar['content/fiyatlar.json'] = { text: r.f.text, oid: r.f.oid };
  if (r.sf) dosyalar['siparis/src/fiyatlar.json'] = { text: r.sf.text, oid: r.sf.oid };
  if (r.i) dosyalar['content/iletisim.json'] = { text: r.i.text, oid: r.i.oid };
  if (r.y) dosyalar['content/yorumlar.json'] = { text: r.y.text, oid: r.y.oid };
  if (r.m) dosyalar['content/menu.json'] = { text: r.m.text, oid: r.m.oid };
  if (r.ce) dosyalar['content/ceviri_esleme.json'] = { text: r.ce.text, oid: r.ce.oid };
  if (r.cv) dosyalar['content/ceviriler.json'] = { text: r.cv.text, oid: r.cv.oid };
  if (r.mt) dosyalar['content/metinler.json'] = { text: r.mt.text, oid: r.mt.oid };
  if (r.gr) dosyalar['content/gorunum.json'] = { text: r.gr.text, oid: r.gr.oid };
  if (r.yb) dosyalar['content/yabanci.json'] = { text: r.yb.text, oid: r.yb.oid };
  if (r.yn) dosyalar['content/yonlendirmeler.json'] = { text: r.yn.text, oid: r.yn.oid };
  if (r.yz) dosyalar['content/yazilar.json'] = { text: r.yz.text, oid: r.yz.oid };
  if (r.dz) dosyalar['content/duzen.json'] = { text: r.dz.text, oid: r.dz.oid };
  dosyalar._htmlListe = { hi: r.hi && r.hi.entries, hr: r.hr && r.hr.entries };
  for (const e of (r.s?.entries || [])) if (e.name.endsWith('.json')) dosyalar['content/sayfalar/' + e.name] = e.object;
  for (const e of (r.hz?.entries || [])) if (e.name.endsWith('.json')) dosyalar['content/hizmetler/' + e.name] = e.object;
  for (const e of (r.rh?.entries || [])) if (e.name.endsWith('.json')) dosyalar['content/rehberler/' + e.name] = e.object;
  for (const e of (r.sm?.entries || [])) if (e.name.endsWith('.json')) dosyalar['content/semtler/' + e.name] = e.object;
  if (r.hd) dosyalar['content/hizmet_durumu.json'] = { text: r.hd.text, oid: r.hd.oid };
  for (const e of (r.v?.entries || [])) if (e.name.endsWith('.json')) dosyalar['content/vakalar/' + e.name] = e.object;
  for (const e of (r.g?.entries || [])) if (e.name.endsWith('.json')) dosyalar['content/galeri/' + e.name] = e.object;
  return { sha, dosyalar };
}

// Taslaktaki (henüz yayınlanmamış) yeni sayfalar albüm olarak eklenir. Taslak başka cihazdan sonradan gelirse de çağrılır.
function taslakAlbumleri(A, tur) {
  for (const i of D.islemler) {
    if (i.tur !== tur || A.some((a) => a.id === i.album)) continue;
    if (tur === 'yeniVaka') A.push({ id: i.album, tur: 'vaka', yeni: true, ad: i.veri.firma, aciklama: 'Yeni vaka çalışması — henüz sitede değil', yol: i.album, alan: 'kareler', klasor: 'vakalar', sayfa: '/projeler/' + i.veri.slug + '/', oid: null, veri: JSON.parse(JSON.stringify(i.veri)) });
    else if (/^content\/(rehberler|semtler)\//.test(i.album)) { const bt = i.album.includes('/rehberler/') ? 'rehber' : 'semt'; A.push({ id: i.album, tur: bt === 'rehber' ? 'rehberSayfa' : 'semtSayfa', bilgiTur: bt, yeni: true, ad: (bt === 'semt' && i.veri.ilce) || i.veri.baslik, aciklama: 'Yeni ' + (bt === 'rehber' ? 'rehber yazısı' : 'semt sayfası') + ' — henüz sitede değil', yol: i.album, alan: 'fotolar', klasor: 'sayfalar', sayfa: '/' + (bt === 'rehber' ? 'rehber' : 'istanbul') + '/' + i.veri.yol + '/', oid: null, veri: JSON.parse(JSON.stringify(i.veri)) }); }
    else A.push({ id: i.album, tur: 'sayfa', ...(/^content\/sayfalar\//.test(i.album) ? {} : { hizmet: true }), yeni: true, ad: i.veri.baslik, aciklama: /^content\/sayfalar\//.test(i.album) ? 'Yeni ürün sayfası — henüz sitede değil' : 'Yeni hizmet sayfası — henüz sitede değil', yol: i.album, alan: 'fotolar', klasor: 'urunler', sayfa: '/' + i.veri.yol + '/', oid: null, veri: JSON.parse(JSON.stringify(i.veri)) });
  }
}
function albumleriKur(dosyalar) {
  const A = [];
  const an = dosyalar['content/anasayfa.json'];
  if (an) A.push({ id: 'anasayfa', tur: 'anasayfa', ad: 'Ana sayfa', aciklama: 'Anasayfa metinleri, dönemsel kutular ve Google görünümü', yol: 'content/anasayfa.json', alan: null, sayfa: '/', oid: an.oid, veri: JSON.parse(an.text) });
  const fy = dosyalar['content/fiyatlar.json'];
  const sfy = dosyalar['siparis/src/fiyatlar.json'];
  if (sfy) A.push({ id: 'siparisFiyat', tur: 'fiyatlar', ad: 'Ürün fiyatları', aciklama: 'Hesaplayıcılardaki bütün fiyatlar · anasayfa düğmeleri ve sayfa metinleri birlikte değişir', yol: 'siparis/src/fiyatlar.json', alan: null, sayfa: '/', oid: sfy.oid, veri: JSON.parse(sfy.text) });
  if (fy) A.push({ id: 'fiyatlar', tur: 'fiyatlar', ad: 'Diğer fiyatlar', aciklama: 'Roll-up, takvim, cam filmi, dekupe · toplu zam / indirim', yol: 'content/fiyatlar.json', alan: null, sayfa: '/', oid: fy.oid, veri: JSON.parse(fy.text) });
  const il = dosyalar['content/iletisim.json'];
  if (il) A.push({ id: 'iletisim', tur: 'iletisim', ad: 'İletişim bilgileri', aciklama: 'Telefon, e-posta, adres — bütün sayfalarda', yol: 'content/iletisim.json', alan: null, sayfa: '/', oid: il.oid, veri: JSON.parse(il.text) });
  const yo = dosyalar['content/yorumlar.json'];
  if (yo) A.push({ id: 'yorumlar', tur: 'yorumlar', ad: 'Google yorumları', aciklama: 'Ana sayfadaki yorum kartları, puan ve yorum sayısı', yol: 'content/yorumlar.json', alan: null, sayfa: '/#google-yorumlar', oid: yo.oid, veri: JSON.parse(yo.text) });
  const mn = dosyalar['content/menu.json'];
  if (mn) A.push({ id: 'menu', tur: 'menu', ad: 'Menüler', aciklama: 'Üst menü, telefon menüsü ve alt kısımdaki bağlantılar', yol: 'content/menu.json', alan: null, sayfa: '/', oid: mn.oid, veri: JSON.parse(mn.text) });
  if (dosyalar._htmlListe) A.push(...htmlAlbumleri(dosyalar._htmlListe.hi, dosyalar._htmlListe.hr));
  const pj = dosyalar['content/projeler.json'];
  A.push({ id: 'projeler', tur: 'projeler', ad: 'Yaptığımız İşler', aciklama: 'Anasayfadaki proje kartları', yol: 'content/projeler.json', alan: 'projeler', klasor: 'projeler', sayfa: '/', oid: pj.oid, veri: JSON.parse(pj.text) });
  const gal = Object.entries(dosyalar).filter(([y]) => y.startsWith('content/galeri/')).map(([yol, d]) => [yol, d, JSON.parse(d.text)]).sort((a, b) => (a[2].sira || 999) - (b[2].sira || 999));
  for (const [yol, d, v] of gal) A.push({ id: yol, tur: 'galeri', ad: v.baslik || yol, aciklama: 'Projelerimiz kategorisi · anasayfa ve /galeri/', yol, alan: 'isler', klasor: 'galeri', sayfa: '/galeri/' + (v.slug || '') + '/', oid: d.oid, veri: v });
  for (const [yol, d] of Object.entries(dosyalar)) {
    if (yol.startsWith('_') || !yol.startsWith('content/vakalar/')) continue;
    const v = JSON.parse(d.text);
    A.push({ id: yol, tur: 'vaka', ad: v.firma || v.baslik || yol, aciklama: 'Vaka çalışması', yol, alan: 'kareler', klasor: 'vakalar', sayfa: '/projeler/' + (v.slug || '') + '/', oid: d.oid, veri: v });
  }
  // Henüz yayınlanmamış yeni vaka çalışmaları (taslakta) da sayfa olarak görünür.
  taslakAlbumleri(A, 'yeniVaka');
  const mt = dosyalar['content/metinler.json'];
  const yn = dosyalar['content/yonlendirmeler.json'];
  if (yn) A.push({ id: 'yonlendirmeler', tur: 'yonlendirmeler', ad: 'Adres yönlendirmeleri', aciklama: 'Eski ya da yanlış bir adrese gelen ziyaretçiyi doğru sayfaya gönderir', yol: 'content/yonlendirmeler.json', alan: null, sayfa: '/', oid: yn.oid, veri: JSON.parse(yn.text) });
  const yb = dosyalar['content/yabanci.json'];
  if (yb) A.push({ id: 'yabanci', tur: 'yabanci', ad: 'Yabancı dillere özel bölümler', aciklama: 'Yalnız yabancı dil ana sayfalarında: ülkelere kargo ve “İstanbul’a mı geliyorsunuz?”', yol: 'content/yabanci.json', alan: null, sayfa: '/en/#kargo-ulkeler', oid: yb.oid, veri: JSON.parse(yb.text) });
  const dz = dosyalar['content/duzen.json'];
  if (dz) A.push({ id: 'duzen', tur: 'duzen', ad: 'Sayfa düzeni', aciklama: 'Sayfadan kaldırılan, yeri değişen öğeler ve bağlantı adresleri (görsel düzenlemeden)', yol: 'content/duzen.json', alan: null, sayfa: '/', oid: dz.oid, veri: JSON.parse(dz.text) });
  const yz = dosyalar['content/yazilar.json'];
  if (yz) A.push({ id: 'yazilar', tur: 'yazilar', ad: 'Sabit yazılar', aciklama: 'Düğmeler, form etiketleri, alt kısım gibi kendi alanı olmayan yazılar (görsel düzenlemeden)', yol: 'content/yazilar.json', alan: null, sayfa: '/', oid: yz.oid, veri: JSON.parse(yz.text) });
  const gr = dosyalar['content/gorunum.json'];
  if (gr) A.push({ id: 'gorunum', tur: 'gorunum', ad: 'Görünüm', aciklama: 'Üst şerit yazısı, logo, ana sayfa bölüm sırası, Google görünümü', yol: 'content/gorunum.json', alan: null, sayfa: '/', oid: gr.oid, veri: JSON.parse(gr.text) });
  if (mt) A.push({ id: 'metinler', tur: 'metinler', ad: 'Sipariş, ödeme ve sistem yazıları', aciklama: 'Sipariş panelleri, ödeme ve 404 sayfalarındaki yazılar', yol: 'content/metinler.json', alan: null, sayfa: '/', oid: mt.oid, veri: JSON.parse(mt.text) });
  const cv = dosyalar['content/ceviriler.json'];
  if (cv) A.push({ id: 'ceviriler', tur: 'ceviriler', ad: 'Çeviriler', aciklama: 'Panelden yapılan çeviriler (otomatik ya da elle)', yol: 'content/ceviriler.json', alan: null, sayfa: '/en/', oid: cv.oid, veri: JSON.parse(cv.text || '{}') });
  const hd = dosyalar['content/hizmet_durumu.json'];
  if (hd) A.push({ id: 'durum', tur: 'durum', ad: 'Açık ve kapalı hizmetler', aciklama: 'Siteden kaldırılan hizmetler', yol: 'content/hizmet_durumu.json', alan: null, sayfa: '/', oid: hd.oid, veri: JSON.parse(hd.text) });
  // Panelden eklenen hizmet sayfaları (ürün sayfası düzeniyle aynı alanlar)
  for (const [yol, d] of Object.entries(dosyalar)) {
    if (yol.startsWith('_') || !yol.startsWith('content/hizmetler/')) continue;
    const v = JSON.parse(d.text);
    A.push({ id: yol, tur: 'sayfa', hizmet: true, ad: v.baslik || yol, aciklama: 'Panelden eklenen hizmet sayfası', yol, alan: 'fotolar', klasor: 'urunler', sayfa: '/' + (v.yol || '') + '/', oid: d.oid, veri: v });
  }
  taslakAlbumleri(A, 'yeniSayfa');
  // Panelden eklenen rehber yazıları ve semt sayfaları
  for (const [yol, d] of Object.entries(dosyalar)) {
    const m = yol.match(/^content\/(rehberler|semtler)\/([a-z0-9-]+)\.json$/); if (!m) continue;
    const v = JSON.parse(d.text); const bt = m[1] === 'rehberler' ? 'rehber' : 'semt';
    A.push({ id: yol, tur: bt === 'rehber' ? 'rehberSayfa' : 'semtSayfa', bilgiTur: bt, ad: (bt === 'semt' && v.ilce) || v.baslik || yol, aciklama: bt === 'rehber' ? 'Panelden eklenen rehber yazısı' : 'Panelden eklenen semt sayfası', yol, alan: 'fotolar', klasor: 'sayfalar', sayfa: '/' + (bt === 'rehber' ? 'rehber' : 'istanbul') + '/' + m[2] + '/', oid: d.oid, veri: v });
  }
  for (const [yol, d] of Object.entries(dosyalar)) {
    if (!yol.startsWith('content/sayfalar/')) continue;
    const v = JSON.parse(d.text);
    const en = /^en\//.test(v.yol || '');
    A.push({ id: yol, tur: 'sayfa', en, ad: v.baslik || yol, aciklama: en ? 'Ürün sayfası (İngilizce)' : 'Ürün sayfası', yol, alan: 'fotolar', klasor: 'urunler', sayfa: '/' + (v.yol || '') + '/', oid: d.oid, veri: v });
  }
  return A;
}

function liste(al) { if (!al.alan) return []; const v = al.veri[al.alan]; return Array.isArray(v) ? v : (al.veri[al.alan] = []); }

// ---------- bekleyen değişiklikleri uygulama ----------
// İşlemler fotoğraf yoluna (gorsel) göre tanımlanır. Yayında en güncel içeriğe yeniden uygulanır;
// "siki" modda uygulanamayan tek bir işlem bile tüm yayını durdurur.
function islemUygula(al, i, siki) {
  if (i.tur === 'html') return htmlUygula(al, i, siki);
  if (i.tur === 'alan' || i.tur === 'liste') {
    const mevcut = yolAl(al.veri, i.yol);
    if (siki) {
      if (!esit(mevcut, i.eski)) throw Object.assign(new Error('Bu bölüm siz düzenlerken başka yerden değiştirilmiş.'), { islem: i, cakisma: true, mevcut });
      // Yeni eklenen bir bütün (ör. kopyalanan ürün) korumaya takılmaz: içindeki otomatik fiyatlar kaynaktan gelir, derlemede denetlenir.
      const hata = i.eski == null ? '' : korumaHatasi(i.eski, i.yeni);
      if (hata) throw Object.assign(new Error(hata), { islem: i });
    }
    yolKoy(al.veri, i.yol, JSON.parse(JSON.stringify(i.yeni)));
    return;
  }
  if (i.tur === 'yeniSayfa') {
    if (al.oid) { if (siki) throw Object.assign(new Error('Bu adreste zaten bir hizmet sayfası var. Yeni sayfayı iptal edip başka adresle oluşturun.'), { islem: i }); return; }
    if (siki && (!i.veri.baslik || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(i.veri.yol) || (!(i.veri.fotolar || []).length && !/^content\/(rehberler|semtler)\//.test(i.album)))) throw Object.assign(new Error('Yeni hizmet sayfasının adı, adresi ve fotoğrafı zorunludur.'), { islem: i });
    al.veri = kopya(i.veri); return;
  }
  if (i.tur === 'yeniVaka') {
    if (al.oid) { if (siki) throw Object.assign(new Error('Bu sayfa adresinde zaten bir vaka çalışması var. Yeni vakayı iptal edip başka adresle oluşturun.'), { islem: i }); return; }
    if (siki && (!i.veri.firma || !i.veri.baslik || !i.veri.kapak || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(i.veri.slug))) throw Object.assign(new Error('Yeni vaka çalışmasının firma adı, başlığı, adresi ve kapak fotoğrafı zorunludur.'), { islem: i });
    al.veri = kopya(i.veri); return;
  }
  const L = liste(al);
  const bul = () => L.findIndex((x) => x.gorsel === i.gorsel);
  const olmadi = (neden) => { if (siki) throw Object.assign(new Error(neden), { islem: i }); };
  if (i.tur === 'ekle') {
    if (bul() >= 0) return olmadi('Aynı fotoğraf zaten sayfada.');
    const yeni = al.tur === 'projeler'
      ? { baslik: i.baslik || '', etiket: '', aciklama: i.kisa || '', gorsel: i.gorsel, alt: i.alt || '', baglanti: '' }
      : { gorsel: i.gorsel, aciklama: i.aciklama || '', ...(i.renk ? { renk: i.renk } : {}), ...(i.olcu ? { olcu: i.olcu } : {}) };
    if (al.tur === 'projeler') L.unshift(yeni); else L.push(yeni);
    return;
  }
  const n = bul();
  if (n < 0) return olmadi('Fotoğraf bu arada başka yerden kaldırılmış.');
  const x = L[n];
  if (i.tur === 'duzenle') {
    if (al.tur === 'projeler') {
      x.baslik = i.baslik; x.aciklama = i.kisa; x.alt = [i.baslik, i.kisa].filter(Boolean).join(' — ');
      if (i.etiket !== undefined) x.etiket = i.etiket;
      if (i.baglanti !== undefined) {
        // Yalnızca boş (teklif formu) ya da sitedeki bir vaka sayfası adresi kabul edilir.
        const gecerli = !i.baglanti || (/^\/projeler\/[a-z0-9-]+\/$/.test(i.baglanti) && (!siki || !GECERLI_VAKALAR || GECERLI_VAKALAR.has(i.baglanti)));
        if (!gecerli) { if (siki) throw Object.assign(new Error('Kartın bağlandığı vaka sayfası sitede bulunamadı.'), { islem: i }); }
        else x.baglanti = i.baglanti;
      }
    }
    else { x.aciklama = i.aciklama; for (const k of ['renk', 'olcu']) if (i[k] !== undefined) { if (i[k]) x[k] = i[k]; else delete x[k]; } }
  } else if (i.tur === 'basa') { L.splice(n, 1); L.unshift(x); }
  else if (i.tur === 'tasi') { const m = Math.max(0, Math.min(L.length - 1, n + i.yon)); L.splice(n, 1); L.splice(m, 0, x); }
  else if (i.tur === 'gizle' && al.tur === 'projeler') { if (i.deger) x.gizle = true; else delete x.gizle; }
  else if (i.tur === 'kaldir') { L.splice(n, 1); }
  else if (i.tur === 'kapak' && al.tur === 'vaka') { al.veri.kapak = x.gorsel; al.veri.kapak_aciklama = x.aciklama || al.veri.kapak_aciklama || ''; }
}

function gorunenAlbum(al) {
  if (!al.veri) return al; // henüz açılmamış HTML sayfası
  const kopya = { ...al, veri: JSON.parse(JSON.stringify(al.veri)) };
  for (const i of D.islemler) if (i.album === al.id) islemUygula(kopya, i, false);
  return kopya;
}
const bekleyenSayisi = (alId) => D.islemler.filter((i) => !alId || i.album === alId).length;

// Taslak + dosyalar tek seferde kaydedilir. Kaydedilemezse hata fırlatır; çağıran kullanıcıya açıkça söyler.
async function taslakYaz(yeniIslemler, { dosyaEkle = [], dosyaSil = [], dosyaTemizle = false } = {}) {
  try {
    await DB.toplu((S) => {
      if (dosyaTemizle) S.dosya.clear();
      for (const k of dosyaSil) S.dosya.delete(k);
      for (const [k, b] of dosyaEkle) S.dosya.put(b, k);
      S.kv.put(yeniIslemler, 'islemler');
      S.kv.put(D.sonKullanilan, 'sonKullanilan');
    });
    D.islemler = yeniIslemler; D.kayitHatasi = false;
    D.esitlenmedi = true; DB.toplu((S) => { S.kv.put(true, 'esitlenmedi'); }).catch(() => {});
    if (D.giris) sunucuyaYaz();
  } catch (e) {
    D.kayitHatasi = true;
    throw new Error('Değişiklik telefona kaydedilemedi (telefon hafızası dolu olabilir). Bu değişiklik alınmadı.');
  }
}

const resimAdresi = (g) => D.onizleme[g] || SITE + g;

// ---------- fotoğraf küçültme (telefonda, sırayla) ----------
async function kucult(dosya) {
  if (dosya.size > EN_BUYUK_DOSYA) throw new Error('Dosya çok büyük (40 MB üstü).');
  const url = URL.createObjectURL(dosya);
  const img = new Image(); img.decoding = 'async';
  try {
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Bu fotoğraf açılamadı (desteklenmeyen biçim).')); img.src = url; });
    if (!img.naturalWidth) throw new Error('Bu fotoğraf okunamadı.');
    const o = Math.min(1, UZUN_KENAR / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * o), h = Math.round(img.naturalHeight * o);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h); // tarayıcı fotoğrafın yön bilgisini uygular; konum vb. bilgiler yeni dosyaya yazılmaz
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.84));
    c.width = c.height = 0;
    if (!blob || blob.size < 1000) throw new Error('Fotoğraf hazırlanamadı.');
    return { blob, w, h };
  } finally { img.src = ''; URL.revokeObjectURL(url); }
}

// ---------- ekranlar ----------
function ciz() {
  if (D.giris === false) return girisEkrani();
  if (!D.albumler.length) return yukleniyorEkrani();
  if (D.ekran.ad === 'album' && D.ekran.id === 'fiyatlar') return fiyatlarEkrani();
  if (D.ekran.ad === 'album' && D.ekran.id === 'siparisFiyat') return siparisFiyatEkrani();
  if (D.ekran.ad === 'album' && String(D.ekran.id).startsWith('html:')) { const a = D.albumler.find((x) => x.id === D.ekran.id); if (a) return htmlEkrani(a); }
  if (D.ekran.ad === 'album') return albumEkrani(D.ekran.id);
  if (D.ekran.ad === 'bolum') return bolumEkrani(D.ekran.k);
  if (D.ekran.ad === 'kampanyalar') return kampanyalarEkrani();
  if (D.ekran.ad === 'urunler') return urunlerEkrani();
  if (D.ekran.ad === 'urun') return urunEkrani(D.ekran.kod);
  if (D.ekran.ad === 'hazirlar') return hazirlarEkrani();
  if (D.ekran.ad === 'hazir') return hazirUrunEkrani(D.ekran.kod);
  if (D.ekran.ad === 'kurallar') return kurallarEkrani();
  if (D.ekran.ad === 'diller') return dillerEkrani();
  if (D.ekran.ad === 'sistem') return sistemYazilariEkrani();
  if (D.ekran.ad === 'bolumSira') return bolumSirasiEkrani();
  if (D.ekran.ad === 'googleListe') return googleListeEkrani();
  if (D.ekran.ad === 'gorsel') return gorselEkran();
  return anaEkran();
}

function girisEkrani() {
  const n = bekleyenSayisi();
  kok.innerHTML = `<div class="giris">
    <h1>IstanbulPrintLab</h1><p>Site yönetimi</p>
    ${D.girisHatasi ? `<div class="hata-kutu">${kacir(D.girisHatasi)}</div>` : ''}
    ${n ? `<div class="uyari">${n} değişikliğiniz telefonda duruyor; giriş yapınca kaldığınız yerden devam edersiniz.</div>` : ''}
    <a class="buyuk-ekle" href="/.netlify/functions/giris">Giriş yap</a>
    <p class="kucuk-not">Bir kez giriş yapmanız yeterli; bu telefon sizi 30 gün hatırlar.</p>
  </div>`;
}
function yukleniyorEkrani(m) {
  kok.innerHTML = `<div class="ust"><h1>IstanbulPrintLab</h1></div><div class="aciklama-not">${kacir(m || 'Siteniz yükleniyor…')}</div>`;
}

function durumSatiri() {
  if (D.kayitHatasi) return `<div class="durum hata">Telefon hafızasına kayıt yapılamıyor. Yeni değişiklik eklemeden önce bekleyenleri yayınlayın.</div>`;
  const y = D.sonYayin;
  if (y && y.durum === 'belirsiz') return `<div class="durum bekle">Son yayının sonucu doğrulanamadı; internet gelince otomatik kontrol edilecek. Değişiklikleriniz telefonda güvende.</div>`;
  if (y && y.durum === 'hazirlaniyor') return `<div class="durum bekle">⏳ Değişiklikler kaydedildi, site hazırlanıyor (1–2 dakika)…</div>`;
  if (y && y.durum === 'yayinda') return `<div class="durum iyi">✓ Son değişiklikleriniz sitede yayında.${(y.sayfalar || []).length ? `<div class="guncellenen">Güncellenen sayfalar:<ul>${y.sayfalar.map((x) => `<li>${x.yol ? `<a href="${kacir(siteYolu(x.yol))}" target="_blank" rel="noopener">${kacir(x.ad)}</a>` : kacir(x.ad)}</li>`).join('')}</ul></div>` : ''}</div>`;
  if (y && y.durum === 'hata') return `<div class="durum hata">Site güncellenemedi; sitenin önceki hali yayında duruyor. Size e-posta da gitti.</div>`;
  if (y && y.durum === 'bilinmiyor') return `<div class="durum bekle">Değişiklikler kaydedildi ama sitede yayına girdiği henüz doğrulanamadı. “Siteyi aç” ile kontrol edebilirsiniz.</div>`;
  const n = bekleyenSayisi();
  const es = D.giris && D.esitlenmedi && !esitleniyor ? `<div class="durum bekle">Son değişiklikler yalnız bu cihazda; sunucuya gönderilemedi (diğer cihazlarda görünmez). <button class="bag-dugme" id="esitle">Tekrar gönder</button></div>` : '';
  if (es) return es;
  return n ? `<div class="durum bekle">${n} değişiklik henüz yayında değil · <button class="bag-dugme" id="durumGor">Gör / geri al</button></div>` : `<div class="durum iyi">✓ Siteniz güncel.</div>`;
}

function albumSatiri(al) {
  const g = gorunenAlbum(al); const L = liste(g).filter((x) => x.gorsel);
  const kapak = al.tur === 'vaka' ? (g.veri.kapak || L[0]?.gorsel) : al.tur === 'anasayfa' ? g.veri.yilbasi?.gorsel : L[0]?.gorsel;
  const n = bekleyenSayisi(al.id);
  return `<li><button class="satir" data-album="${kacir(al.id)}">
    ${al.tur === 'fiyatlar' ? '<span class="bos ikon">₺</span>' : al.tur === 'iletisim' ? '<span class="bos ikon">☎</span>' : al.tur === 'html' ? '<span class="bos ikon yazi">Aa</span>' : kapak ? `<img loading="lazy" src="${kacir(resimAdresi(kapak))}" alt="">` : '<span class="bos"></span>'}
    <span class="ad"><b>${kacir(al.ad)}</b><small>${kacir(al.aciklama)}${al.alan ? ' · ' + L.length + ' fotoğraf' : ''}</small></span>
    ${n ? `<span class="rozet">${n}</span>` : ''}</button></li>`;
}

// ---------- ana menü: sitenin yukarıdan aşağıya sırasıyla, açılır-kapanır başlıklar ----------
const alBul = (id) => D.albumler.find((a) => a.id === id);
const yolDef = (al, yol) => al && alanBul(al.tur, yol);
// Sitenin Hizmetler listesindeki sıra (menu.json); listede olmayan sayfalar sona eklenir.
function hizmetSirasi() {
  const m = alBul('menu'); const L = ((m && gorunenAlbum(m).veri.alt_menu) || [])[0];
  return ((L && L.baglantilar) || []).map((x) => x.adres);
}
// Bir "bölüm": aynı ekranda gösterilen alanlar (bir ya da birkaç dosyadan) + ana sayfa HTML yazıları + ek bağlantılar.
function BOLUM(k) {
  const an = 'anasayfa', H = 'html:site/index.html';
  const y = (...yollar) => yollar.map((x) => [an, x]);
  const B = {
    menu_ust: { ad: 'Üst menü', not: 'Bilgisayarda en üstte, telefonda ☰ düğmesinde görünen bağlantılar, açılır menüler ve menüdeki fotoğraflar. Yabancı dillerde aynı menü çevrilmiş olarak görünür.', alanlar: menuAlanlari().filter((d) => d.grup === 'ust').map((d) => ['menu', d.yol]), sayfa: '/' },
    menu_alt: { ad: 'Alt kısımdaki bağlantılar', not: 'Sayfaların en altındaki sütunlar. Yalnızca Türkçe sayfalarda değişir.', alanlar: menuAlanlari().filter((d) => d.grup === 'alt').map((d) => ['menu', d.yol]), sayfa: '/' },
    giris: { ad: 'Giriş', not: 'Ana sayfanın en üstündeki büyük başlık ve yazılar.', alanlar: y(['ust_baslik'], ['buyuk_baslik'], ['giris'], ['hiz_notu']), sayfa: '/' },
    one: { ad: 'Öne çıkan ürünlerimiz', alanlar: y(['one_cikanlar']), html: [H, ['y2']], sayfa: '/#urunler' },
    yilbasi: { ad: 'Yılbaşı fotoblok bandı', kampanya: true, not: 'Kampanya bitince aşağıdaki “Kampanyayı kapat” düğmesiyle bandı, kampanya sayfasını ve menüdeki bağlantısını birlikte kaldırabilirsiniz.', alanlar: y(['yilbasi', 'goster'], ['yilbasi', 'gorsel'], ['yilbasi', 'gorsel_aciklama'], ['yilbasi', 'ust_yazi'], ['yilbasi', 'baslik'], ['yilbasi', 'maddeler']), sayfa: '/#yilbasi-bant' },
    cam: { ad: 'Ofis cam filmi bandı', not: 'Bu bant şu an ana sayfada gizli. Yazılarını şimdiden hazırlayabilirsiniz.', alanlar: y(['cam_filmi', 'ust_yazi'], ['cam_filmi', 'baslik'], ['cam_filmi', 'giris']), sayfa: '/' },
    projeler: { ad: 'Projelerimiz ve referanslarımız', html: [H, ['y101', 'y102']], alanlar: y(['ne_yapiyoruz']), html2: [H, ['y103']], alanlar2: y(['referanslar']), sayfa: '/#projeler',
      ekler: [['album', 'projeler', 'Fotoğraf galerisi: proje fotoğrafları'], ...D.albumler.filter((a) => a.tur === 'galeri').map((a) => ['album', a.id, 'Galeri kategorisi: ' + a.ad])] },
    yorumlar: { ad: 'Google yorumları', not: 'Yalnızca Google Haritalar’daki gerçek yorumları, sahibinin izniyle ekleyin. “Toplam yorum sayısı” Google’daki sayıdır; sitede yalnızca eklediğiniz kartlar görünür.', alanlar: tumAlanlar('yorumlar').map((d) => ['yorumlar', d.yol]), sayfa: '/#google-yorumlar' },
    sss: { ad: 'Sık sorulanlar', html: [H, ['y104']], alanlar: y(['sss']), sayfa: '/#sss' },
    hakkimizda: { ad: 'Hakkımızda (kısa)', html: [H, ['y105']], alanlar: y(['hakkimizda_kisa']), sayfa: '/#hakkimizda-kisa', ekler: [['album', 'html:site/hakkimizda/index.html', 'Hakkımızda sayfasının tamamı']] },
    teklif: { ad: '“Projenizi birlikte üretelim” bölümü', not: 'Telefon ve e-posta “Alt kısım › İletişim bilgileri”nden değişir; form alanları sabittir.', html: [H, ['y106', 'y107']], sayfa: '/#teklif', ekler: [['album', 'iletisim', 'İletişim bilgileri (telefon, e-posta, adres)']] },
    google: { ad: 'Ana sayfanın Google görünümü', google: an, alanlar: SEO_ALANLARI.map((d) => [an, d.yol]), sayfa: '/' },
  };
  return B[k];
}

function anaSatir(etiket, alt, veri, n) {
  return `<li><button class="ak-alt" ${veri}><span><b>${kacir(etiket)}</b>${alt ? `<small>${kacir(alt)}</small>` : ''}</span>${n ? `<span class="rozet">${n} değişiklik</span>` : ''}<span class="ok2">›</span></button></li>`;
}
const bolumBekleyen = (k) => { const b = BOLUM(k); if (!b) return 0; const al = new Set([...(b.alanlar || []), ...(b.alanlar2 || [])].map((x) => x[0])); return D.islemler.filter((i) => (al.has(i.album) && [...(b.alanlar || []), ...(b.alanlar2 || [])].some(([a, yl]) => a === i.album && i.yol && esit(i.yol, yl))) || (i.album === 'html:site/index.html' && [...((b.html || [])[1] || []), ...((b.html2 || [])[1] || [])].includes(i.anahtar))).length; };
const albumSay = (...idler) => D.islemler.filter((i) => idler.includes(i.album)).length;

function anaEkran() {
  const q = D.ara.toLocaleLowerCase('tr');
  if (q) return aramaEkrani(q);
  D.acik = D.acik || new Set();
  const sayfalar = D.albumler.filter((a) => (a.tur === 'sayfa' && !a.en) || (a.tur === 'html' && a.grup === 'hizmet'));
  const sira = hizmetSirasi();
  sayfalar.sort((a, b) => { const x = sira.indexOf(a.sayfa), y2 = sira.indexOf(b.sayfa); return (x < 0 ? 999 : x) - (y2 < 0 ? 999 : y2); });
  const ud = (gorunenAlbum(alBul('anasayfa') || { veri: {} }).veri.urun_dugmeleri || []);
  const baslik = (no, ad, alt, ic, nBek) => `<details class="ak" data-ak="${no}" ${D.acik.has(String(no)) ? 'open' : ''}><summary><span class="no">${no}</span><span class="ak-ad"><b>${kacir(ad)}</b><small>${kacir(alt)}</small></span>${nBek ? `<span class="rozet">${nBek}</span>` : ''}<span class="ok">›</span></summary><ul class="liste ak-ic">${ic}</ul></details>`;
  const bS = (k, ad, alt) => anaSatir(ad, alt, `data-bolum="${k}"`, bolumBekleyen(k));
  const aS = (id, ad, alt) => alBul(id) ? anaSatir(ad || alBul(id).ad, alt, `data-album="${kacir(id)}"`, albumSay(id)) : '';
  const vakalar = D.albumler.filter((a) => a.tur === 'vaka');
  const html = (g) => D.albumler.filter((a) => a.tur === 'html' && a.grup === g);
  const anaIc = bS('giris', 'Giriş', 'Büyük başlık ve giriş yazısı')
    + (alBul('gorunum') ? anaSatir('En üstteki video / fotoğraf', 'Başlığın yanındaki video ya da fotoğraf', 'data-hero', gorunumSay('hero')) : '')
    + anaSatir('Ürün kartları', ud.length + ' kart · fotoğraf, yazı ve fiyatlar', 'data-git="urunler"', albumSay('siparisFiyat'))
    + (hazirlar().length ? anaSatir('Hazır ürünler', hazirlar().length + ' ürün · fiyat, renk, ölçü, fotoğraf, aç/kapat', 'data-git="hazirlar"', hazirlar().reduce((n, [k]) => n + hazirBekleyen(k), 0)) : '')
    + bS('one', 'Öne çıkan ürünlerimiz', '') + bS('yilbasi', 'Yılbaşı fotoblok bandı', '') + bS('cam', 'Ofis cam filmi bandı', 'Şu an gizli')
    + bS('projeler', 'Projelerimiz ve referanslarımız', 'Proje kartları, referans isimleri, galeri') + bS('yorumlar', 'Google yorumları', '')
    + bS('sss', 'Sık sorulanlar', '') + bS('hakkimizda', 'Hakkımızda (kısa)', '') + bS('teklif', '“Projenizi birlikte üretelim”', 'Ana sayfanın en altındaki teklif bölümü')
    + (alBul('gorunum') ? anaSatir('Bölümlerin sırası ve gizleme', 'Hangi bölüm önce gelsin, hangisi görünmesin', 'data-git="bolumSira"', gorunumSay('bolumler')) : '')
    + (alBul('yabanci') ? aS('yabanci', 'Yabancı dillere özel bölümler', 'Ülkelere kargo, “İstanbul’a mı geliyorsunuz?” · Türkçe yazın, çevrilir') : anaSatir('Yabancı dillere özel bölümler', 'Kargo, “İstanbul’a mı geliyorsunuz?”', 'data-git="diller"', 0))
    + bS('google', 'Google’da görünüm', 'Ana sayfanın Google başlığı ve açıklaması');
  kok.innerHTML = `<div class="ust"><h1>IstanbulPrintLab · Panel</h1><a class="dugme ust-baglanti" href="${SITE}/" target="_blank" rel="noopener">Siteyi aç</a></div>
    ${durumSatiri()}
    <button class="dugme ana ekle-dar" id="gorselGit">Siteyi görerek düzenle</button>
    <input class="ara" id="ara" type="search" placeholder="Ara (ör. sticker, fiyat, yorum)" value="${kacir(D.ara)}">
    <button class="dugme ekle-dar" id="ekle">+ Fotoğraf ekle</button>
    <div class="aciklama-not">Başlıklar sitedeki sırayla. Açmak için dokunun.</div>
    ${baslik(1, 'Üst kısım', 'Şerit yazısı, logo, menü', (alBul('gorunum') ? anaSatir('Üst siyah şerit yazısı', 'Bütün sayfaların en üstündeki yazı', 'data-serit', gorunumSay('ust_serit')) + anaSatir('Logo', 'Üstteki ve alttaki logo', 'data-logo', gorunumSay('logo')) : '') + bS('menu_ust', 'Üst menü ve telefon menüsü', 'Bağlantı yazıları, sıraları, adresleri'), bolumBekleyen('menu_ust') + gorunumSay('ust_serit', 'logo'))}
    ${baslik(2, 'Ana sayfa', 'Sitedeki sırayla 12 bölüm', anaIc, albumSay('anasayfa', 'yorumlar', 'html:site/index.html', 'siparisFiyat'))}
    ${baslik(3, 'Hizmet sayfaları', sayfalar.length + ' sayfa · yeni ekleyin, kaldırın', anaSatir('+ Yeni hizmet sayfası', 'Yeni bir hizmet için sayfa oluşturun', 'data-yenihizmet', 0) + sayfalar.map((a) => aS(a.id, a.ad, (hizmetKapali(a.sayfa) ? 'KAPALI · sitede görünmüyor · ' : a.yeni ? 'YENİ · henüz sitede değil · ' : '') + a.sayfa)).join(''), D.islemler.filter((i) => sayfalar.some((a) => a.id === i.album) || i.album === 'durum').length)}
    ${baslik(4, 'Bilgi sayfaları', 'Hakkımızda, projeler, rehberler, semtler', aS('html:site/hakkimizda/index.html') + aS('html:site/kurumsal/index.html') + aS('html:site/teslimat-ve-kargo/index.html')
      + vakalar.map((a) => aS(a.id, a.ad, 'Vaka çalışması · ' + a.sayfa)).join('') + anaSatir('+ Yeni vaka çalışması', '', 'data-yenivaka', 0)
      + aS('projeler', 'Fotoğraf galerisi', '/galeri/') + html('rehber').map((a) => aS(a.id, a.ad, (hizmetKapali(a.sayfa) ? 'KAPALI · ' : '') + 'Rehber')).join('') + D.albumler.filter((a) => a.tur === 'rehberSayfa').map((a) => aS(a.id, a.ad, (a.yeni ? 'YENİ · henüz sitede değil · ' : hizmetKapali(a.sayfa) ? 'KAPALI · ' : '') + 'Rehber')).join('') + anaSatir('+ Yeni rehber yazısı', '', 'data-yenibilgi="rehber"', 0)
      + html('semt').map((a) => aS(a.id, a.ad, (hizmetKapali(a.sayfa) ? 'KAPALI · ' : '') + 'Semt sayfası')).join('') + D.albumler.filter((a) => a.tur === 'semtSayfa').map((a) => aS(a.id, a.ad, (a.yeni ? 'YENİ · henüz sitede değil · ' : hizmetKapali(a.sayfa) ? 'KAPALI · ' : '') + 'Semt sayfası')).join('') + anaSatir('+ Yeni semt sayfası', '', 'data-yenibilgi="semt"', 0)
      + html('yasal').map((a) => aS(a.id, a.ad, 'Yasal metin')).join('') + aS('html:site/siparis-durumu/index.html', 'Sipariş durumu sorgulama') + anaSatir('Ödeme ve “bulunamadı” sayfaları', 'Yazıları', 'data-git="sistem"', 0), 0)}
    ${baslik(5, 'Alt kısım', 'İletişim bilgileri ve alt bağlantılar', aS('iletisim', 'İletişim bilgileri', 'Telefon, e-posta, adres · bütün sayfalarda') + bS('menu_alt', 'Alt kısımdaki bağlantılar', 'Hizmetler, Araçlar, Kurumsal sütunları'), albumSay('iletisim') + bolumBekleyen('menu_alt'))}
    ${baslik(6, 'Fiyat ve sipariş kuralları', 'Asgari sipariş, kargo, yurt dışı farkı, diğer fiyatlar', anaSatir('Genel kurallar', 'Asgari sipariş, ücretsiz kargo sınırı, kargo ücreti, yurt dışı çarpanı', 'data-git="kurallar"', 0)
      + anaSatir('Ürün fiyatları', 'Hesaplayıcılardaki bütün fiyatlar', 'data-album="siparisFiyat"', albumSay('siparisFiyat'))
      + (hazirlar().length ? anaSatir('Hazır ürünlerin fiyatları', 'Levha, tabela, pano ve standlar', 'data-git="hazirlar"', 0) : '')
      + anaSatir('Kampanyalar (indirim)', 'Üstü çizili fiyat, indirim oranı ve son gün', 'data-git="kampanyalar"', 0)
      + anaSatir('Sipariş, ödeme ve sistem yazıları', 'Düğmeler, adımlar, uyarılar, teslim süresi, ödeme ve 404 sayfaları', 'data-git="sistem"', albumSay('metinler')) + aS('fiyatlar', 'Diğer fiyatlar', 'Roll-up, takvim, cam filmi, dekupe'), albumSay('fiyatlar', 'siparisFiyat'))}
    ${baslik(7, 'Siparişler ve ödemeler', 'Anında çalışır, “Yayınla” beklemez', '<li><a class="ak-alt" href="/yonetim/talepler/"><span><b>Sipariş talepleri</b><small>Hesaplayıcıdan gelenler</small></span><span class="ok2">›</span></a></li><li><a class="ak-alt" href="/yonetim/odeme-linki/"><span><b>Ödeme linki oluştur</b><small>Kartla ödeme</small></span><span class="ok2">›</span></a></li><li><a class="ak-alt" href="/yonetim/odemeler/"><span><b>Ödemeler ve fatura bilgileri</b></span><span class="ok2">›</span></a></li>', 0)}
    ${baslik(8, 'Diller', '10 dil · çeviri durumu ve İngilizce sayfalar', anaSatir('Dillerin durumu', 'Hangi dilde kaç yazı çevrilmeyi bekliyor', 'data-git="diller"', 0), 0)}
    ${alBul('gorunum') ? baslik(9, 'Google ve adresler', 'Google başlıkları, adres yönlendirmeleri', anaSatir('Bütün sayfalar', 'Google’da çıkan başlık ve kısa açıklama', 'data-git="googleListe"', gorunumSay('google')) + aS('yonlendirmeler', 'Adres yönlendirmeleri', 'Eski ya da yanlış adrese gelen ziyaretçiyi doğru sayfaya gönderir'), gorunumSay('google') + albumSay('yonlendirmeler')) : ''}
    <button class="dugme ekle-dar ara-bosluk" id="baglantiKontrol">Satış bağlantılarını kontrol et (WhatsApp, telefon, e-posta, form)</button>
    <div class="alt-bilgi"><button id="cikis">Bu telefondan çıkış yap</button></div>`;
  anaOlaylar();
  if ($('#esitle')) $('#esitle').onclick = async () => { await sunucuyaYaz(); bildir(D.esitlenmedi ? 'Gönderilemedi; internet bağlantısını kontrol edin.' : 'Gönderildi; diğer cihazlarda da görünür.'); ciz(); };
  if ($('[data-serit]')) $('[data-serit]').onclick = seritDuzenle;
  if ($('[data-logo]')) $('[data-logo]').onclick = logoDuzenle;
  if ($('[data-hero]')) $('[data-hero]').onclick = heroDuzenle;
  kok.querySelectorAll('details.ak').forEach((d) => d.ontoggle = () => { d.open ? D.acik.add(d.dataset.ak) : D.acik.delete(d.dataset.ak); });
  yayinCubugu();
}
function aramaEkrani(q) {
  const A = D.albumler.filter((a) => (a.ad + ' ' + (a.aciklama || '') + ' ' + (a.sayfa || '')).toLocaleLowerCase('tr').includes(q));
  const ud = (gorunenAlbum(alBul('anasayfa') || { veri: {} }).veri.urun_dugmeleri || []).filter((d) => (d.ad + ' ' + d.kod).toLocaleLowerCase('tr').includes(q));
  kok.innerHTML = `<div class="ust"><h1>IstanbulPrintLab · Panel</h1><a class="dugme ust-baglanti" href="${SITE}/" target="_blank" rel="noopener">Siteyi aç</a></div>
    ${durumSatiri()}<input class="ara" id="ara" type="search" placeholder="Ara (ör. sticker, fiyat, yorum)" value="${kacir(D.ara)}">
    ${ud.length ? `<div class="bolum">Ürün kartları</div><ul class="liste">${ud.map((d) => anaSatir(d.ad, 'Kart, fiyat ve sipariş yazıları', `data-urun="${kacir(d.kod)}"`, 0)).join('')}</ul>` : ''}
    ${A.length ? `<div class="bolum">Sayfalar</div><ul class="liste">${A.map(albumSatiri).join('')}</ul>` : ''}
    ${!A.length && !ud.length ? '<div class="aciklama-not">Bulunamadı.</div>' : ''}`;
  anaOlaylar();
  yayinCubugu();
}
function anaOlaylar() {
  if ($('#ekle')) $('#ekle').onclick = () => fotoSec(null);
  if ($('#gorselGit')) $('#gorselGit').onclick = () => git({ ad: 'gorsel' });
  if ($('#durumGor')) $('#durumGor').onclick = () => yayinOnay();
  if ($('#baglantiKontrol')) $('#baglantiKontrol').onclick = baglantiKontrolu;
  const ara = $('#ara'); if (ara) ara.oninput = () => { D.ara = ara.value; const p = ara.selectionStart; anaEkran(); const a2 = $('#ara'); a2.focus(); a2.setSelectionRange(p, p); };
  kok.querySelectorAll('[data-album]').forEach((b) => b.onclick = () => git({ ad: 'album', id: b.dataset.album }));
  kok.querySelectorAll('[data-bolum]').forEach((b) => b.onclick = () => git({ ad: 'bolum', k: b.dataset.bolum }));
  kok.querySelectorAll('[data-git]').forEach((b) => b.onclick = () => git({ ad: b.dataset.git }));
  kok.querySelectorAll('[data-urun]').forEach((b) => b.onclick = () => git({ ad: 'urun', kod: b.dataset.urun }));
  kok.querySelectorAll('[data-yenivaka]').forEach((b) => b.onclick = yeniVakaEkrani);
  kok.querySelectorAll('[data-yenibilgi]').forEach((b) => b.onclick = () => yeniBilgiEkrani(b.dataset.yenibilgi));
  kok.querySelectorAll('[data-yenihizmet]').forEach((b) => b.onclick = yeniHizmetEkrani);
  if ($('#cikis')) $('#cikis').onclick = async () => {
    if (!confirm('Bu telefondan çıkış yapılsın mı? Yayınlanmamış değişiklikler telefonda kalır.')) return;
    await fetch(ARACI, { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    D.giris = false; ciz();
  };
}
const ustCubuk = (baslik, sayfa) => `<div class="ust"><button class="geri" id="geri" aria-label="Geri">‹</button><h1>${kacir(baslik)}</h1>${sayfa ? `<a class="dugme ust-baglanti" href="${kacir(siteYolu(sayfa.replace(/#.*$/, '')) + (sayfa.includes('#') ? '#' + sayfa.split('#')[1] : ''))}" target="_blank" rel="noopener">Sitede gör</a>` : ''}</div>`;

// Bölüm ekranı: farklı dosyalardaki alanlar tek listede, sitedeki sırayla.
function bolumEkrani(k) {
  const b = BOLUM(k); if (!b) return git({ ad: 'ana' }, true);
  const hal = (b.html || b.html2) ? alBul((b.html || b.html2)[0]) : null;
  if (hal && !hal.veri) { htmlYukle(hal).then((ok) => (ok ? ciz() : git({ ad: 'ana' }, true))); return; }
  const kartlar = (L) => (L || []).map(([id, yol]) => { const al = alBul(id); const def = yolDef(al, yol); return al && def ? alanKarti(al, gorunenAlbum(al), def) : ''; }).join('');
  const htmlKart = (H) => { if (!H || !hal) return ''; const src = gorunenAlbum(hal).veri.kaynak; const bek = new Set(D.islemler.filter((i) => i.album === hal.id).map((i) => i.anahtar));
    return H[1].map((an) => { const o = htmlOge(src, an); return o ? `<li><button class="metin-kart" data-hal="${kacir(hal.id)}" data-anahtar="${an}"><span class="mk-ad">${HTML_ETIKET_AD[o.etiket]}${bek.has(an) ? ' <span class="rozet">değişti</span>' : ''}</span><span class="mk-deger">${kacir(sade(htmlDenMetin(o.ic)))}</span></button></li>` : ''; }).join(''); };
  let gon = '';
  if (b.google) { const al = alBul(b.google); if (al) { const g = gorunenAlbum(al); gon = googleSekmesi(al, g).replace(/<ul class="liste kartlar">[\s\S]*$/, ''); } }
  kok.innerHTML = `${ustCubuk(b.ad, b.sayfa)}
    ${b.not ? `<div class="aciklama-not">${kacir(b.not)}</div>` : ''}${gon}
    <ul class="liste kartlar">${htmlKart(b.html)}${kartlar(b.alanlar)}${htmlKart(b.html2)}${kartlar(b.alanlar2)}</ul>
    ${b.kampanya ? (hizmetKapali('/yilbasi-ayakli-fotoblok/') ? '<div class="uyari kapali-kutu"><b>Kampanya sitede kapalı.</b> Bant, kampanya sayfası ve menü bağlantısı görünmüyor.<button class="dugme ana tam ara-bosluk" id="kampanyaAc">Kampanyayı yeniden aç</button></div>' : '<button class="dugme tehlike ekle-dar ara-bosluk" id="kampanyaKaldir">Kampanyayı kapat (bant + sayfa + menü; sonra yeniden açabilirsiniz)</button>') : ''}
    ${(b.ekler || []).length ? `<div class="bolum">İlgili</div><ul class="liste">${b.ekler.map(([t, id, ad]) => anaSatir(ad, '', `data-album="${kacir(id)}"`, albumSay(id))).join('')}</ul>` : ''}`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-yol]').forEach((x) => x.onclick = () => { const al = alBul(x.dataset.al); const def = yolDef(al, JSON.parse(x.dataset.yol)); if (def) alanDuzenle(al, def); });
  kok.querySelectorAll('[data-hal]').forEach((x) => x.onclick = () => htmlDuzenle(alBul(x.dataset.hal), x.dataset.anahtar));
  kok.querySelectorAll('[data-album]').forEach((x) => x.onclick = () => git({ ad: 'album', id: x.dataset.album }));
  if ($('#kampanyaKaldir')) $('#kampanyaKaldir').onclick = () => kampanyaDegistir(true);
  if ($('#kampanyaAc')) $('#kampanyaAc').onclick = () => kampanyaDegistir(false);
  yayinCubugu();
}

// ---------- sipariş, ödeme ve sistem sayfalarındaki yazılar ----------
let SISTEM_LISTE = null;
function sistemYazilariEkrani() {
  const al = alBul('metinler'); if (!al) return git({ ad: 'ana' }, true);
  if (!SISTEM_LISTE) { fetch('/yonetim/metinler.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { SISTEM_LISTE = j || { adlar: {}, sayfalar: {} }; if (D.ekran.ad === 'sistem') ciz(); }); }
  const L = SISTEM_LISTE || { adlar: {}, sayfalar: {} };
  const D2 = gorunenAlbum(al).veri.degisiklikler || [];
  const sf = sfAlbum(); const urunAd = (k) => { const m = k.match(/^siparis\/([^/]+)\//); return m && sf && sf.veri.urunler[m[1]] ? 'Sipariş paneli: ' + sf.veri.urunler[m[1]].ad : (L.adlar[k] || k); };
  const sayfalar = Object.keys(L.sayfalar || {});
  const sec = D.ekran.sayfa || '_ortak';
  // Ortak: birden çok sipariş panelinde geçen yazılar
  const sayac = {}; for (const k of sayfalar) if (k.startsWith('siparis/')) for (const t of new Set(L.sayfalar[k])) sayac[t] = (sayac[t] || 0) + 1;
  let yazilar = sec === '_ortak' ? Object.keys(sayac).filter((t) => sayac[t] > 1) : (L.sayfalar[sec] || []);
  const q = (D.ekran.q || '').toLocaleLowerCase('tr');
  if (q) yazilar = yazilar.filter((t) => t.toLocaleLowerCase('tr').includes(q));
  const bekleyen = new Map(D2.map((x) => [x.yeni, x]));
  kok.innerHTML = `${ustCubuk('Sipariş, ödeme ve sistem yazıları', '')}
    <div class="aciklama-not">Sipariş panellerindeki düğme, adım ve uyarı yazıları ile ödeme ve “bulunamadı” sayfalarının yazıları. Bir yazıyı değiştirince sitede geçtiği her yerde değişir ve 9 dile çevrilir. Fiyatlar ve ölçüler burada değil, “Fiyat ve sipariş kuralları”nda.</div>
    <select class="duz ekle-dar" id="ssec"><option value="_ortak" ${sec === '_ortak' ? 'selected' : ''}>Bütün sipariş panellerinde ortak yazılar</option>${sayfalar.map((k) => `<option value="${kacir(k)}" ${k === sec ? 'selected' : ''}>${kacir(urunAd(k))}</option>`).join('')}</select>
    <input class="ara" id="sara" type="search" placeholder="Yazı ara" value="${kacir(D.ekran.q || '')}">
    ${!SISTEM_LISTE ? '<div class="aciklama-not">Yazılar okunuyor…</div>' : ''}
    ${D2.length ? `<div class="aciklama-not">Şu ana kadar ${D2.length} yazı değiştirildi.</div>` : ''}
    <ul class="liste kartlar">${yazilar.slice(0, 300).map((t) => { const b = bekleyen.get(t); return `<li><button class="metin-kart" data-sy="${kacir(t)}"><span class="mk-ad">${b ? 'Değiştirildi · eskisi: ' + kacir(sade(b.eski).slice(0, 50)) : 'Yazı'}</span><span class="mk-deger">${kacir(sade(t))}</span></button></li>`; }).join('')}</ul>
    ${SISTEM_LISTE && !yazilar.length ? '<div class="aciklama-not">Bu seçimde yazı bulunamadı.</div>' : ''}`;
  $('#geri').onclick = () => history.back();
  $('#ssec').onchange = () => { D.ekran = { ...D.ekran, sayfa: $('#ssec').value }; history.replaceState(D.ekran, ''); ciz(); };
  $('#sara').oninput = () => { const p = $('#sara').selectionStart; D.ekran = { ...D.ekran, q: $('#sara').value }; history.replaceState(D.ekran, ''); ciz(); const a = $('#sara'); a.focus(); a.setSelectionRange(p, p); };
  kok.querySelectorAll('[data-sy]').forEach((x) => x.onclick = () => sistemYazisiDuzenle(x.dataset.sy));
  yayinCubugu();
}
function sistemYazisiDuzenle(gorunen) {
  const al = alBul('metinler'); const def = yolDef(al, ['degisiklikler']);
  const L = kopya(gorunenAlbum(al).veri.degisiklikler || []);
  const n = L.findIndex((x) => x.yeni === gorunen); const asil = n >= 0 ? L[n].eski : gorunen;
  const p = perde(`<h2>Yazıyı değiştir</h2>${n >= 0 ? `<div class="aciklama-not perde-not2"><b>Asıl yazı:</b> ${kacir(asil)}</div>` : ''}
    ${CEVIRI_UYARI(al, { tip: 'paragraf' })}
    <textarea class="duz" id="dg" rows="4">${kacir(gorunen)}</textarea><div id="uy"></div>
    <div class="aciklama-not perde-not2">Bu yazı sitede geçtiği her yerde değişir. Sayı ya da ölçü yazıyorsanız doğru olduğundan emin olun.</div>
    <button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button>
    ${n >= 0 ? '<button class="dugme tam ara-bosluk" id="asil">Asıl yazıya geri dön</button>' : ''}<button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  const kaydet = async (Y) => { try { await alanKaydet(al, def, Y); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz(); };
  if ($('#asil', p)) $('#asil', p).onclick = () => { L.splice(n, 1); kaydet(L); };
  $('#kaydet', p).onclick = () => {
    const v = $('#dg', p).value.replace(/\r/g, '').replace(/\s*\n\s*/g, ' ').trim();
    if (!v) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Yazı boş bırakılamaz.</div>'; return; }
    if (/[<>{}]/.test(v)) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Yazıda &lt; &gt; { } işaretleri kullanılamaz.</div>'; return; }
    if (v === asil) { if (n >= 0) { L.splice(n, 1); return kaydet(L); } p.remove(); return; }
    if (n >= 0) L[n] = { eski: asil, yeni: v }; else L.push({ eski: asil, yeni: v });
    kaydet(L);
  };
}

// ---------- ürün kartları ----------
const UD_YOL = ['urun_dugmeleri'];
const URUN_SAYFASI = { 'sticker-etiket-baski': 'sticker-baski', 'mesh-baski': 'mesh-branda', 'one-way-vision-baski': 'one-way-vision' };
function urunKartlari() { const an = alBul('anasayfa'); return { an, def: yolDef(an, UD_YOL), L: kopya(yolAl(gorunenAlbum(an).veri, UD_YOL) || []) }; }
const kartFoto = (d) => d.gorsel ? resimAdresi(d.gorsel) : `${SITE}/img/urun/${d.kod}-360.webp`;
const kartKey = (d) => d.kod || ('sayfa:' + d.yol);
// ---------- hizmet aç/kapat, yeni kart, yeni hizmet sayfası ----------
const durumAl = () => alBul('durum');
const kapaliListe = () => { const a = durumAl(); return a ? [...(gorunenAlbum(a).veri.kapali || [])] : []; };
const hizmetKapali = (yol) => !!yol && kapaliListe().includes(String(yol).split('#')[0]);
// Kapatılabilen sayfalar: Türkçe ürün/hizmet sayfaları (ana sayfa, yasal ve bilgi sayfaları hariç)
// Kaldırılabilen sayfalar: hizmet sayfaları + rehber yazıları ve semt sayfaları (liste sayfaları hariç)
const kaldirilabilirMi = (al) => hizmetSayfasiMi(al) || (!!al && !al.yeni && /^\/(rehber|istanbul)\/[a-z0-9-]+\/$/.test(al.sayfa || '') && (al.tur === 'rehberSayfa' || al.tur === 'semtSayfa' || al.tur === 'html'));
const hizmetSayfasiMi = (al) => !!al && al.sayfa && /^\/[a-z0-9-]+\/$/.test(al.sayfa) && ((al.tur === 'sayfa' && !al.en) || (al.tur === 'html' && al.grup === 'hizmet'));
function hizmetSecenekleri() {
  const L = D.albumler.filter((a) => hizmetSayfasiMi(a) && !hizmetKapali(a.sayfa)).map((a) => [a.sayfa, a.ad + ' · ' + a.sayfa]);
  return L.sort((a, b) => a[1].localeCompare(b[1], 'tr'));
}
const sayfaAdi = (yol) => { const a = D.albumler.find((x) => x.sayfa === yol && hizmetSayfasiMi(x)); return a ? a.ad + ' · ' + yol : yol; };
const hedefYazi = (yol, varsayilan) => { const a = durumAl(); const h = a && (gorunenAlbum(a).veri.hedef || {})[yol]; return h ? h + ' sayfasına' : varsayilan; };
// Adres bir hazır ürünün sayfası mı (fiyatlar.json'da tur: 'hazir')
const hazirAdres = (yol) => { const m = /^\/([a-z0-9-]+)\/$/.exec(yol || ''); const sf = sfAlbum(); const u = m && sf && (gorunenAlbum(sf).veri.urunler || {})[m[1]]; return !!(u && u.tur === 'hazir'); };
function hizmetDurumKutusu(yol) {
  if (!durumAl()) return '';
  const bilgi = /^\/(rehber|istanbul)\//.test(yol); const liste = yol.startsWith('/rehber/') ? 'Rehber listesine' : 'Hizmet bölgeleri listesine';
  if (bilgi) return hizmetKapali(yol)
    ? `<div class="uyari kapali-kutu"><b>Bu sayfa sitede kapalı.</b> Sayfa görünmüyor, adresi ${kacir(hedefYazi(yol, liste))} yönleniyor; listelerdeki bağlantısı kalktı.<button class="dugme ana tam ara-bosluk" data-hizmet-ac="${kacir(yol)}">Sayfayı yeniden aç</button></div>`
    : `<button class="dugme tehlike ekle-dar ara-bosluk" data-hizmet-kapat="${kacir(yol)}">Bu sayfayı siteden kaldır (silinmez; sonra yeniden açabilirsiniz)</button>`;
  const hz = hazirAdres(yol);
  return hizmetKapali(yol)
    ? `<div class="uyari kapali-kutu"><b>Bu ${hz ? 'ürün' : 'hizmet'} sitede kapalı.</b> Sayfa görünmüyor, adresi ${kacir(hedefYazi(yol, 'ana sayfaya'))} yönleniyor; menü ve kartlardaki bağlantıları kalktı.<button class="dugme ana tam ara-bosluk" data-hizmet-ac="${kacir(yol)}">${hz ? 'Ürünü' : 'Hizmeti'} yeniden aç</button></div>`
    : `<button class="dugme tehlike ekle-dar ara-bosluk" data-hizmet-kapat="${kacir(yol)}">Bu ${hz ? 'ürünü' : 'hizmeti'} kapat (siteden kalkar; sonra yeniden açabilirsiniz)</button>`;
}
function hizmetDurumOlaylari() {
  kok.querySelectorAll('[data-hizmet-kapat]').forEach((b) => b.onclick = () => hizmetDurumDegistir(b.dataset.hizmetKapat, true));
  kok.querySelectorAll('[data-hizmet-ac]').forEach((b) => b.onclick = () => hizmetDurumDegistir(b.dataset.hizmetAc, false));
}
async function hizmetDurumDegistir(yol, kapat, ekIslem) {
  const al = durumAl(); if (!al) return hataPenceresi('Yapılamadı', 'Hizmet durumu dosyası bulunamadı.');
  const varsayilan = yol.startsWith('/rehber/') ? '/rehber/' : yol.startsWith('/istanbul/') ? '/istanbul/' : '/';
  let hedef = null;
  if (kapat) { hedef = await yonlendirmeSec(yol, varsayilan); if (hedef == null) return; }
  const L = kapaliListe().filter((x) => x !== yol); if (kapat) L.push(yol);
  const H = { ...(gorunenAlbum(al).veri.hedef || {}) }; delete H[yol];
  if (kapat && hedef !== varsayilan) H[yol] = hedef;
  // Bu sayfaya yönlenen başka kapalı sayfa varsa (zincir olmasın) onları da yeni hedefe bağla
  if (kapat) for (const k of Object.keys(H)) if (H[k] === yol) H[k] = hedef;
  try {
    await alanKaydet(al, yolDef(al, ['kapali']), L);
    const eskiH = gorunenAlbum(al).veri.hedef || {};
    if (JSON.stringify(eskiH) !== JSON.stringify(H)) await alanKaydet(al, { yol: ['hedef'], ad: 'Yönlendirme hedefleri', tip: 'yapi' }, H);
    if (ekIslem) await ekIslem();
  } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
  bildir(kapat ? 'Kaldırma taslağa eklendi — yayınlayınca sitede kalkar' : 'Yeniden açma taslağa eklendi'); ciz();
}
// Kaldırılan sayfanın ziyaretçilerini hangi sayfaya göndereceğini kullanıcı seçer.
function yonlendirmeSec(yol, varsayilan) {
  return new Promise((coz) => {
    const S = gvSayfalar(); const kapali = new Set(kapaliListe());
    const L = S.tum.filter((y) => gvDil(y) === 'tr' && y !== yol && !kapali.has(y) && !/^\/(siparis|odeme|siparis-durumu|yonetim)(\/|$)/.test(y));
    if (!L.includes(varsayilan)) L.unshift(varsayilan);
    // Öneri: adresi en çok ortak kelime taşıyan açık sayfa (ör. foreks-baski → fotoblok-baski); yoksa varsayılan
    const kel = (y) => new Set(y.split(/[\/-]+/).filter((k) => k.length > 2 && !['baski', 'icin'].includes(k)));
    const K = kel(yol); let oneri = varsayilan, en = 0;
    for (const y of L) { if (y === '/' || y.split('/').length !== yol.split('/').length) continue; const n = [...kel(y)].filter((k) => K.has(k)).length; if (n > en) { en = n; oneri = y; } }
    if (hazirAdres(yol) && L.includes('/hazir-urunler/')) oneri = '/hazir-urunler/'; // hazır ürün kapanınca ziyaretçi öbür hazır ürünleri görsün
    varsayilan = oneri;
    const ad = (y) => y === '/' ? 'Ana sayfa' : (S.ad(y) || y);
    const p = perde(`<h2>Sayfayı siteden kaldır</h2>
      <div class="aciklama-not perde-not2"><b>${kacir(yol)}</b> sitede görünmez; menüdeki, listelerdeki ve kartlardaki bağlantıları kalkar. Bu adrese gelen ziyaretçiler aşağıda seçtiğiniz sayfaya gönderilir. Yabancı dil sürümleri de seçtiğiniz sayfanın aynı dildeki karşılığına gider (karşılığı yoksa o dilin ana sayfasına).</div>
      <label class="alan"><span>Ziyaretçiler hangi sayfaya gitsin?</span><select class="duz" id="yh">${L.map((y) => `<option value="${kacir(y)}" ${y === varsayilan ? 'selected' : ''}>${kacir(ad(y))}${y === varsayilan ? ' (önerilen)' : ''}</option>`).join('')}</select></label>
      <div class="aciklama-not">Hiçbir şey silinmez; aynı yerden yeniden açabilirsiniz. “Yayınla”ya basana kadar sitede değişmez.</div>
      <button class="dugme tehlike tam ara-bosluk" id="ykal">Kaldır</button><button class="dugme tam ara-bosluk" id="yvz">Vazgeç</button>`, { tam: true });
    $('#yvz', p).onclick = () => { p.remove(); coz(null); };
    $('#ykal', p).onclick = () => { const v = $('#yh', p).value; p.remove(); coz(v); };
  });
}
// Yılbaşı kampanyası: ana sayfa bandı + kampanya sayfası birlikte
async function kampanyaDegistir(kaldir) {
  const an = alBul('anasayfa'); const def = yolDef(an, ['yilbasi', 'goster']);
  await hizmetDurumDegistir('/yilbasi-ayakli-fotoblok/', kaldir, async () => { if (def) await alanKaydet(an, def, !kaldir); });
}
function fotoSecVe(cb) {
  const inp = $('#dosya'); inp.value = ''; inp.multiple = false;
  inp.onchange = async () => { inp.multiple = true; const F = inp.files[0]; if (!F) return; try { cb(await kucult(F)); } catch (e) { hataPenceresi('Fotoğraf eklenemedi', e.message); } };
  inp.click();
}
function yeniKartEkrani() {
  const S2 = hizmetSecenekleri(); let foto = null;
  const p = perde(`<h2>Yeni ana sayfa kartı</h2>
    <div class="aciklama-not perde-not2">Kart, ana sayfadaki ürün kartlarının sonuna eklenir; sırasını sonra oklarla değiştirebilirsiniz. Karta dokunan ziyaretçi seçtiğiniz hizmet sayfasına gider. Sayfa listede yoksa önce “Hizmet sayfaları”ndan yeni hizmet sayfası ekleyin.</div>
    <label class="alan"><span>Kart yazısı (ürün adı)</span><input class="duz" id="k1" maxlength="40"></label>
    <label class="alan"><span>Karta dokununca açılan sayfa</span><select class="duz" id="k2"><option value="">— Sayfa seçin —</option>${S2.map(([y, a]) => `<option value="${kacir(y)}">${kacir(a)}</option>`).join('')}</select></label>
    <label class="alan"><span>Kartın altındaki küçük yazı</span><input class="duz" id="k3" maxlength="40" value="Teklifle fiyatlandırılır"></label>
    <img class="onizleme yok" id="koz" alt=""><button class="dugme tam" id="kfoto">Kart fotoğrafı seç (dikey, 3:4)</button>
    <label class="alan"><span>Fotoğrafta ne var?</span><input class="duz" id="k4" maxlength="160"></label>
    <div id="kuy"></div><button class="dugme ana tam ara-bosluk" id="kekle">Taslağa ekle</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  $('#kfoto', p).onclick = () => fotoSecVe((h) => { foto = h; const im = $('#koz', p); im.src = URL.createObjectURL(h.blob); im.classList.remove('yok'); $('#kfoto', p).textContent = 'Fotoğrafı değiştir'; });
  $('#kekle', p).onclick = async () => {
    const ad = $('#k1', p).value.replace(/[<>]/g, '').trim(), yol = $('#k2', p).value, alt = $('#k3', p).value.replace(/[<>]/g, '').trim(), ac = $('#k4', p).value.replace(/[<>]/g, '').trim();
    const { an, def, L } = urunKartlari();
    const hata = !ad ? 'Kart yazısını yazın.' : !yol ? 'Gideceği sayfayı seçin.' : L.some((d) => d.tur === 'sayfa' && d.yol === yol) ? 'Bu sayfaya giden bir kart zaten var.' : !foto ? 'Kart fotoğrafı seçin.' : !ac ? 'Fotoğrafta ne olduğunu kısaca yazın.' : '';
    if (hata) { $('#kuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    const g = `/img/yuklenen/anasayfa/istanbulprintlab-kart-${slug(ad)}-${Date.now().toString(36)}.jpg`;
    D.onizleme[g] = URL.createObjectURL(foto.blob);
    const Y = [...L, { tur: 'sayfa', ad, yol, alt_yazi: alt, gorsel: g, gorsel_aciklama: ac, goster: true }];
    try { await alanKaydet(an, def, Y, null, [[g, foto.blob]]); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Kart taslağa eklendi — yayınlayınca sitede görünür', 3500); ciz();
  };
}
function yeniHizmetEkrani() {
  let foto = null;
  const p = perde(`<h2>Yeni hizmet sayfası</h2>
    <div class="aciklama-not perde-not2">Pirinç tabela sayfasıyla aynı düzende yeni bir sayfa oluşur: fotoğraf, başlık, tanıtım, maddeler, “Teklif al” ve WhatsApp düğmeleri. Şimdi temel bilgileri girin; maddeleri, özellikleri, sık sorulan soruları ve diğer fotoğrafları sonra ekleyin. Yayınlayana kadar sitede bir şey değişmez.</div>
    <label class="alan"><span>Hizmetin adı (sayfa başlığı)</span><input class="duz" id="h1" maxlength="80"></label>
    <label class="alan"><span>Sayfa adresi</span><input class="duz" id="h2" maxlength="60" inputmode="url" autocapitalize="off"></label><div class="aciklama-not" id="h2g"></div>
    <label class="alan"><span>Kısa tanıtım (1–2 cümle)</span><textarea class="duz" id="h3" rows="3"></textarea></label>
    <img class="onizleme yok" id="hoz" alt=""><button class="dugme tam" id="hfoto">Ana fotoğraf seç</button>
    <label class="alan"><span>Fotoğrafta ne var?</span><input class="duz" id="h4" maxlength="160"></label>
    <label class="anahtar"><input type="checkbox" id="h5" checked><span>Ana sayfaya kart olarak ekle</span></label>
    <label class="anahtar"><input type="checkbox" id="h6" checked><span>Alt kısımdaki “Hizmetler” listesine ekle</span></label>
    <div id="huy"></div><button class="dugme ana tam ara-bosluk" id="holustur">Oluştur</button><button class="dugme tam ara-bosluk" id="vvz">Vazgeç</button>`, { tam: true });
  let elle = false; const adres = () => { $('#h2g', p).textContent = 'istanbulprintlab.com/' + ($('#h2', p).value || '…') + '/'; };
  $('#h1', p).oninput = () => { if (!elle) { $('#h2', p).value = slug($('#h1', p).value).replace(/^foto$/, ''); adres(); } };
  $('#h2', p).oninput = () => { elle = true; $('#h2', p).value = $('#h2', p).value.toLocaleLowerCase('tr').replace(/[^a-z0-9-]/g, ''); adres(); };
  adres();
  $('#vvz', p).onclick = () => p.remove();
  $('#hfoto', p).onclick = () => fotoSecVe((h) => { foto = h; const im = $('#hoz', p); im.src = URL.createObjectURL(h.blob); im.classList.remove('yok'); $('#hfoto', p).textContent = 'Ana fotoğrafı değiştir'; });
  $('#holustur', p).onclick = async () => {
    const baslik = $('#h1', p).value.replace(/[<>]/g, '').trim(), sl = $('#h2', p).value.trim(), giris = $('#h3', p).value.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(), ac = $('#h4', p).value.replace(/[<>]/g, '').trim();
    const dolu = new Set(D.albumler.map((a) => a.sayfa));
    const AYRILMIS = ['en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa', 'img', 'yonetim', 'admin', 'siparis', 'odeme', 'api', 'galeri', 'projeler', 'rehber', 'istanbul', 'hizmet', 'urun', 'urun-kategori', 'kvkk', 'iletisim'];
    const hata = !baslik ? 'Hizmetin adını yazın.' : !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sl) ? 'Sayfa adresi yalnızca küçük harf, rakam ve tire içerebilir.'
      : AYRILMIS.includes(sl) || dolu.has('/' + sl + '/') || kapaliListe().includes('/' + sl + '/') ? 'Bu adres sitede kullanılıyor; başka bir adres yazın.'
      : !giris ? 'Kısa tanıtım yazın.' : !foto ? 'Ana fotoğrafı seçin.' : !ac ? 'Fotoğrafta ne olduğunu kısaca yazın.' : '';
    if (hata) { $('#huy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    // Adres sitede başka bir sayfaya ait olabilir (paneldeki listede olmayan sayfalar): canlı sitede kontrol edilir.
    try { const r = await fetch('/' + sl + '/', { method: 'HEAD', cache: 'no-store', redirect: 'manual' }); if (r.status === 200 || r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400)) { $('#huy', p).innerHTML = '<div class="hata-kutu bosluksuz">Bu adreste sitede zaten bir sayfa var; başka bir adres yazın.</div>'; return; } } catch (_) {}
    const g = `/img/yuklenen/urunler/istanbulprintlab-${sl}-${Date.now().toString(36)}.jpg`;
    const veri = { yol: sl, seo_baslik: '', seo_aciklama: '', etiket: '', baslik, giris, neden: [], fotolar: [{ gorsel: g, aciklama: ac }], ozellikler: [], sss: [] };
    const id = 'content/hizmetler/' + sl + '.json';
    try { await taslakYaz([...D.islemler, { tur: 'yeniSayfa', album: id, veri, dosya: g }], { dosyaEkle: [[g, foto.blob]] }); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    D.onizleme[g] = URL.createObjectURL(foto.blob);
    if (!D.albumler.some((a) => a.id === id)) D.albumler.push({ id, tur: 'sayfa', hizmet: true, yeni: true, ad: baslik, aciklama: 'Yeni hizmet sayfası — henüz sitede değil', yol: id, alan: 'fotolar', klasor: 'urunler', sayfa: '/' + sl + '/', oid: null, veri: kopya(veri) });
    try {
      if ($('#h5', p).checked) {
        const { an, def, L } = urunKartlari(); const kg = `/img/yuklenen/anasayfa/istanbulprintlab-kart-${sl}-${Date.now().toString(36)}.jpg`;
        D.onizleme[kg] = D.onizleme[g];
        await alanKaydet(an, def, [...L, { tur: 'sayfa', ad: baslik.slice(0, 40), yol: '/' + sl + '/', alt_yazi: 'Teklifle fiyatlandırılır', gorsel: kg, gorsel_aciklama: ac, goster: true }], null, [[kg, foto.blob]]);
      }
      const mn = alBul('menu');
      if ($('#h6', p).checked && mn) {
        const yl = ['alt_menu', 0, 'baglantilar']; const def = yolDef(mn, yl);
        if (def) await alanKaydet(mn, def, [...(yolAl(gorunenAlbum(mn).veri, yl) || []), { ad: baslik, adres: '/' + sl + '/' }]);
      }
    } catch (e) { hataPenceresi('Kart ya da menü eklenemedi', e.message + ' Sayfa oluşturuldu; kartı “Ürün kartları”ndan ekleyebilirsiniz.'); }
    p.remove(); bildir('Sayfa oluşturuldu — şimdi maddeleri ve fotoğrafları ekleyin.', 3500); git({ ad: 'album', id, sekme: 'metin' });
  };
}

// Sistem durumu: panelden değişmeyen ama sitenin çalışması için gereken hizmetler; yalnız okunur, hiçbir şeyi değiştirmez.
// Panelden düzenlenebilen yazıların ölçülen oranı (derlemede hesaplanır: /yonetim/kapsam.json ve kapsam-yabanci.json)
async function kapsamSatiri(satir) {
  const al = (u) => fetch(u + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [tr, yb] = await Promise.all([al('/yonetim/kapsam.json'), al('/yonetim/kapsam-yabanci.json')]);
  const topla = (K, f) => Object.entries(K || {}).filter(([y]) => f(y)).reduce((a, [, v]) => [a[0] + (v.bagli || 0), a[1] + (v.toplam || 0)], [0, 0]);
  const yuzde = ([b, t]) => (t ? (100 * b / t).toFixed(1).replace('.', ',') : '—');
  const t1 = topla(tr, () => true), t2 = topla(yb, () => true);
  const diller = Object.keys(GV_DILLER).map((d) => GV_DILLER[d] + ' %' + yuzde(topla(yb, (y) => y.startsWith('/' + d + '/')))).join(' · ');
  return satir(null, 'Panelden düzenlenebilen yazılar', `Türkçe %${yuzde(t1)} · yabancı diller %${yuzde(t2)} (${diller}). Otomatik fiyatlar fiyat ekranlarından yönetilir.`);
}
// Bir sayfadaki düzen işlemleri: her biri tek tek geri alınabilir (yayınlanınca sayfa eski hâline döner).
function duzenListesi(y) {
  const al = duzenAl(); if (!al) return;
  const L = gorunenAlbum(al).veri.islemler || []; const yayinda = new Set((al.veri.islemler || []).map((o) => o.id));
  const ad = (o) => (o.t === 'sil' ? 'Kaldırıldı' : o.t === 'tasi' ? (o.yon < 0 ? 'Yukarı taşındı' : 'Aşağı taşındı') : 'Bağlantı değişti') + (yayinda.has(o.id) ? ' · yayında' : ' · taslak');
  const p = perde(`<h2>Düzen değişiklikleri</h2><div class="aciklama-not perde-not2">${kacir(y)} sayfasında panelden yapılan yapı değişiklikleri. “Geri al” deyip yayınlarsanız o öğe eski hâline döner.</div>
    <ul class="liste">${L.map((o, n) => o.sayfa === y ? `<li class="durum-satir"><b>${kacir(o.o || '')}</b><br><small>${kacir(ad(o))}${o.diller && o.diller.length ? ' · ' + o.diller.length + ' dilde de' : ''}</small><button class="dugme ekle-dar" data-geri="${n}">Geri al</button></li>` : '').join('')}</ul>
    <button class="dugme tam ara-bosluk" id="vz">Kapat</button>`, { tam: true });
  $('#vz', p).onclick = () => p.remove();
  p.querySelectorAll('[data-geri]').forEach((b) => b.onclick = async () => {
    const Y = L.filter((_, n) => n !== +b.dataset.geri);
    try { await alanKaydet(al, { yol: ['islemler'], ad: 'Sayfa düzeni', tip: 'yapi' }, Y); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Geri alındı — yayınlayınca sitede eski hâline döner'); gvOnizleme(); yayinCubugu();
  });
}
// Derlemede uygulanamayan düzen işlemleri (öğe bulunamadı vb.): /yonetim/duzen-durum.json
async function duzenDurumSatiri(satir) {
  const j = await fetch('/yonetim/duzen-durum.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const U = (j && j.uygulanmayan) || [];
  const TH = (j && j.tema_hata) || [];
  const th = TH.length ? satir(false, 'Renk ve yazı tipi', 'Seçilen renkler sitede uygulanmadı, okunması zor: ' + TH.join('; ') + '. ⚙ → Renk ve yazı tipi ekranından düzeltin.') : '';
  return th + satir(U.length ? false : true, 'Sayfa düzeni değişiklikleri', U.length ? `${U.length} değişiklik sitede uygulanamadı (öğe bulunamadı ya da değişmiş): ` + U.slice(0, 5).map((u) => u.sayfa + ' — ' + u.neden).join('; ') + '. Sayfanın ⚙ menüsündeki “düzen değişiklikleri”nden kaldırıp yeniden yapın.' : 'Hepsi uygulandı');
}
async function sistemDurumu() {
  const p = perde(`<h2>Sistem durumu</h2><div id="sd" class="aciklama-not perde-not">Kontrol ediliyor…</div><button class="dugme tam ara-bosluk" id="vz">Kapat</button>`);
  $('#vz', p).onclick = () => p.remove();
  const site = await fetch('/', { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false);
  const sy = D.sonYayin;
  const satir = (ok, ad, not) => `<li class="durum-satir"><b>${ok === true ? '✓' : ok === false ? '✕' : '•'} ${kacir(ad)}</b><small>${kacir(not)}</small></li>`;
  const sd = $('#sd', p); if (!sd) return;
  sd.outerHTML = `<ul class="liste durum-liste">
    ${satir(site, 'Site', site ? 'Açılıyor' : 'Şu an açılmıyor ya da internet bağlantısı yok')}
    ${satir(sy ? (sy.durum === 'hata' ? false : sy.durum === 'yayinda' ? true : null) : true, 'Son yayın', sy ? (sy.durum === 'hazirlaniyor' ? 'Hazırlanıyor (1–2 dakika)' : sy.durum === 'hata' ? 'Derleme hatası — site eski haliyle çalışıyor' : 'Yayında') : (() => { const G = gecmisOku(); const g = G[G.length - 1]; return g ? 'Yayında · ' + tarihYaz(g.zaman) : 'Bekleyen yayın yok'; })())}
    ${satir(CEVIRI_HAZIR === null ? null : CEVIRI_HAZIR, 'Otomatik çeviri (Claude)', CEVIRI_HAZIR ? 'Bağlı — yayınlarken 9 dile çevrilir' : 'Bağlı değil')}
    ${await kapsamSatiri(satir)}
    ${await duzenDurumSatiri(satir)}
    ${satir(null, 'Kartla ödeme', 'PayTR · ayarlar PayTR mağaza panelinde, panelden değişmez')}
    ${satir(null, 'Alan adı', 'istanbulprintlab.com · GoDaddy hesabında')}
    ${satir(null, 'Barındırma ve yayın', 'Netlify · her yayın sitenin yeniden derlenmesiyle çıkar')}
    ${satir(null, 'E-posta', 'info@istanbulprintlab.com · Google Workspace')}
    ${satir(null, 'Google İşletme Profili', 'Google hesabından yönetilir')}
  </ul><div class="aciklama-not">Ödeme, alan adı, e-posta ve sunucu ayarları güvenlik için panelden değiştirilemez.</div>`;
}

// Yeni hesaplayıcılı ürün: var olan bir hesaplayıcı (ölçü, malzeme, fiyat yapısı) kopyalanır; yeni ürünün kendi sayfası ve ana sayfa kartı oluşur.
// Hesaplama yöntemi kopyalanan üründe nasılsa aynıdır; fiyatlar, malzemeler ve yazılar sonra ürünün ekranından değiştirilir.
const HESAP_TURU = { rulo: 'm² ile (ölçü girilir)', yazi: 'Yazı kesim (harf yüksekliği)', kartvizit: 'Paket / adet', dtf: 'Metre ya da tabaka', duvar: 'Duvar ölçüsü', davetiye: 'Paket / adet', sabit: 'Sabit fiyat × adet' };
function yeniHesapEkrani() {
  const sf = sfAlbum(); if (!sf) return hataPenceresi('Yapılamadı', 'Ürün fiyatları dosyası bulunamadı.');
  const U = gorunenAlbum(sf).veri.urunler || {};
  let foto = null;
  const p = perde(`<h2>Yeni hesaplayıcılı ürün</h2>
    <div class="aciklama-not perde-not2">Seçtiğiniz ürünün hesaplayıcısı kopyalanır: müşteri aynı şekilde ölçü/adet girer, fiyatı anında görür ve sipariş verir. Yeni ürünün kendi sayfası ve ana sayfa kartı oluşur. Sonra ürünün ekranından fiyatları, malzemeleri ve sipariş paneli yazılarını kendi ürününüze göre değiştirirsiniz. Ürün önce yalnız Türkçe görünür.</div>
    <label class="alan"><span>Hangi ürünün hesaplayıcısı kopyalansın?</span><select class="duz" id="k0">${Object.entries(U).map(([k, u]) => `<option value="${kacir(k)}">${kacir(u.ad || k)} · ${kacir(HESAP_TURU[u.tur] || u.tur)}</option>`).join('')}</select></label>
    <label class="alan"><span>Yeni ürünün adı</span><input class="duz" id="k1" maxlength="60" placeholder="Örn: Mıknatıslı araç sticker"></label>
    <label class="alan"><span>Sayfa adresi</span><input class="duz" id="k2" maxlength="60" inputmode="url" autocapitalize="off"></label><div class="aciklama-not" id="k2g"></div>
    <label class="alan"><span>Kısa tanıtım (1–2 cümle)</span><textarea class="duz" id="k3" rows="3"></textarea></label>
    <img class="onizleme yok" id="koz" alt=""><button class="dugme tam" id="kfoto">Ürün fotoğrafı seç</button>
    <label class="alan"><span>Fotoğrafta ne var?</span><input class="duz" id="k4" maxlength="160"></label>
    <div id="kuy"></div><button class="dugme ana tam ara-bosluk" id="kolustur">Oluştur</button><button class="dugme tam ara-bosluk" id="kvz">Vazgeç</button>`, { tam: true });
  let elle = false; const adres = () => { $('#k2g', p).textContent = 'istanbulprintlab.com/' + ($('#k2', p).value || '…') + '/'; };
  $('#k1', p).oninput = () => { if (!elle) { $('#k2', p).value = slug($('#k1', p).value).replace(/^foto$/, ''); adres(); } };
  $('#k2', p).oninput = () => { elle = true; $('#k2', p).value = $('#k2', p).value.toLocaleLowerCase('tr').replace(/[^a-z0-9-]/g, ''); adres(); };
  adres();
  $('#kvz', p).onclick = () => p.remove();
  $('#kfoto', p).onclick = () => fotoSecVe((h) => { foto = h; const im = $('#koz', p); im.src = URL.createObjectURL(h.blob); im.classList.remove('yok'); $('#kfoto', p).textContent = 'Fotoğrafı değiştir'; });
  $('#kolustur', p).onclick = async () => {
    const temiz = (x) => String(x || '').replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
    const kaynak = $('#k0', p).value, ad = temiz($('#k1', p).value), sl = $('#k2', p).value.trim(), giris = temiz($('#k3', p).value), ac = temiz($('#k4', p).value);
    const AYRILMIS = ['en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa', 'img', 'yonetim', 'admin', 'siparis', 'odeme', 'api', 'galeri', 'projeler', 'rehber', 'istanbul', 'hizmet', 'urun', 'urun-kategori', 'kvkk', 'iletisim', 'fontlar'];
    const dolu = new Set(D.albumler.map((a) => a.sayfa));
    const hata = !U[kaynak] ? 'Kopyalanacak ürünü seçin.' : !ad ? 'Ürünün adını yazın.' : !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sl) ? 'Sayfa adresi yalnızca küçük harf, rakam ve tire içerebilir.'
      : AYRILMIS.includes(sl) || U[sl] || dolu.has('/' + sl + '/') || kapaliListe().includes('/' + sl + '/') ? 'Bu adres sitede kullanılıyor; başka bir adres yazın.'
      : !giris ? 'Kısa tanıtım yazın.' : !foto ? 'Ürün fotoğrafını seçin.' : !ac ? 'Fotoğrafta ne olduğunu kısaca yazın.' : '';
    if (hata) { $('#kuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    try { const r = await fetch('/' + sl + '/', { method: 'HEAD', cache: 'no-store', redirect: 'manual' }); if (r.status === 200) { $('#kuy', p).innerHTML = '<div class="hata-kutu bosluksuz">Bu adreste sitede zaten bir sayfa var; başka bir adres yazın.</div>'; return; } } catch (_) {}
    const kod = sl;
    const g = `/img/yuklenen/urunler/istanbulprintlab-${sl}-${Date.now().toString(36)}.jpg`, kg = `/img/yuklenen/anasayfa/istanbulprintlab-kart-${sl}-${Date.now().toString(36)}.jpg`;
    try {
      // 1) hesaplayıcı: kaynak ürünün kopyası, yeni adla
      const yeniUrun = { ...kopya(U[kaynak]), ad };
      delete yeniUrun.fiyat_anahtar; // genel fiyat dosyasına bağlı sabit fiyat kopyalanmaz; kendi fiyatı olur
      await alanKaydet(sf, { yol: ['urunler', kod], ad: 'Yeni ürün: ' + ad, tip: 'yapi' }, yeniUrun);
      // 2) ürün sayfası (hesaplayıcı gömülü)
      const veri = { yol: sl, seo_baslik: '', seo_aciklama: '', etiket: '', baslik: ad, giris, hesap: kod, neden: [], fotolar: [{ gorsel: g, aciklama: ac }], ozellikler: [], sss: [] };
      const id = 'content/hizmetler/' + sl + '.json';
      await taslakYaz([...D.islemler, { tur: 'yeniSayfa', album: id, veri, dosya: g }], { dosyaEkle: [[g, foto.blob]] });
      D.onizleme[g] = URL.createObjectURL(foto.blob); D.onizleme[kg] = D.onizleme[g];
      taslakAlbumleri(D.albumler, 'yeniSayfa');
      // 3) ana sayfa kartı (fiyatlı)
      const { an, def, L } = urunKartlari();
      await alanKaydet(an, def, [...L, { ad: ad.slice(0, 40), kod, yol: '/' + sl + '/', gorsel: kg, gorsel_aciklama: ac, goster: true }], null, [[kg, foto.blob]]);
    } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Ürün oluşturuldu — şimdi fiyatlarını ve yazılarını düzenleyin.', 3500); git({ ad: 'urun', kod, sekme: 'fiyat' });
  };
}

// Yeni rehber yazısı ya da semt sayfası: temel bilgiler girilir, bölümler ve sorular sonra sayfanın kendi ekranından eklenir.
function yeniBilgiEkrani(bt) {
  let foto = null;
  const rehber = bt === 'rehber', kokYol = rehber ? 'rehber' : 'istanbul';
  const p = perde(`<h2>${rehber ? 'Yeni rehber yazısı' : 'Yeni semt sayfası'}</h2>
    <div class="aciklama-not perde-not2">Diğer ${rehber ? 'rehber yazılarıyla' : 'semt sayfalarıyla'} aynı düzende yeni bir sayfa oluşur ve ${rehber ? '“Rehber”' : '“Hizmet bölgeleri”'} listesine eklenir. Şimdi temel bilgileri girin; bölümleri ve soruları sonra yazarsınız. Sayfa yalnız Türkçe yayınlanır.</div>
    ${rehber ? '' : '<label class="alan"><span>İlçe ya da semt adı</span><input class="duz" id="b0" maxlength="40" placeholder="Örn: Üsküdar"></label><label class="alan"><span>Listede adın yanındaki kısa yazı</span><input class="duz" id="b5" maxlength="80" placeholder="Örn: Çarşı, kafe ve ofisler"></label>'}
    <label class="alan"><span>Sayfa başlığı</span><input class="duz" id="b1" maxlength="100" placeholder="${rehber ? 'Örn: Kartvizit için hangi kağıt seçilmeli?' : 'Örn: Üsküdar’da dijital baskı ve cam filmi'}"></label>
    <label class="alan"><span>Sayfa adresi</span><input class="duz" id="b2" maxlength="60" inputmode="url" autocapitalize="off"></label><div class="aciklama-not" id="b2g"></div>
    <label class="alan"><span>Giriş yazısı (1–3 cümle)</span><textarea class="duz" id="b3" rows="3"></textarea></label>
    <img class="onizleme yok" id="boz" alt=""><button class="dugme tam" id="bfoto">Fotoğraf seç (isteğe bağlı)</button>
    <label class="alan"><span>Fotoğrafta ne var?</span><input class="duz" id="b4" maxlength="160"></label>
    <div id="buy"></div><button class="dugme ana tam ara-bosluk" id="bolustur">Oluştur</button><button class="dugme tam ara-bosluk" id="bvz">Vazgeç</button>`, { tam: true });
  let elle = false; const adres = () => { $('#b2g', p).textContent = 'istanbulprintlab.com/' + kokYol + '/' + ($('#b2', p).value || '…') + '/'; };
  const oner = () => { if (!elle) { $('#b2', p).value = slug(rehber ? $('#b1', p).value : ($('#b0', p).value ? $('#b0', p).value + ' dijital baski' : '')).replace(/^foto$/, ''); adres(); } };
  $('#b1', p).oninput = oner; if ($('#b0', p)) $('#b0', p).oninput = oner;
  $('#b2', p).oninput = () => { elle = true; $('#b2', p).value = $('#b2', p).value.toLocaleLowerCase('tr').replace(/[^a-z0-9-]/g, ''); adres(); };
  adres();
  $('#bvz', p).onclick = () => p.remove();
  $('#bfoto', p).onclick = () => fotoSecVe((h) => { foto = h; const im = $('#boz', p); im.src = URL.createObjectURL(h.blob); im.classList.remove('yok'); $('#bfoto', p).textContent = 'Fotoğrafı değiştir'; });
  $('#bolustur', p).onclick = async () => {
    const temiz = (x) => String(x || '').replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
    const baslik = temiz($('#b1', p).value), sl = $('#b2', p).value.trim(), giris = temiz($('#b3', p).value), ac = temiz($('#b4', p).value);
    const ilce = $('#b0', p) ? temiz($('#b0', p).value) : '', kisa = $('#b5', p) ? temiz($('#b5', p).value) : '';
    const yolTam = '/' + kokYol + '/' + sl + '/';
    const dolu = new Set(D.albumler.map((a) => a.sayfa));
    const hata = !rehber && !ilce ? 'İlçe ya da semt adını yazın.' : !baslik ? 'Sayfa başlığını yazın.' : !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sl) ? 'Sayfa adresi yalnızca küçük harf, rakam ve tire içerebilir.'
      : dolu.has(yolTam) || kapaliListe().includes(yolTam) ? 'Bu adres sitede kullanılıyor; başka bir adres yazın.' : !giris ? 'Giriş yazısını yazın.' : foto && !ac ? 'Fotoğrafta ne olduğunu kısaca yazın.' : '';
    if (hata) { $('#buy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    try { const r = await fetch(yolTam, { method: 'HEAD', cache: 'no-store', redirect: 'manual' }); if (r.status === 200) { $('#buy', p).innerHTML = '<div class="hata-kutu bosluksuz">Bu adreste sitede zaten bir sayfa var; başka bir adres yazın.</div>'; return; } } catch (_) {}
    const g = foto ? `/img/yuklenen/sayfalar/istanbulprintlab-${sl}-${Date.now().toString(36)}.jpg` : null;
    const veri = { yol: sl, seo_baslik: '', seo_aciklama: '', ...(rehber ? {} : { ilce, kisa }), baslik, giris, bolumler: [], sss: [], fotolar: g ? [{ gorsel: g, aciklama: ac }] : [] };
    const id = 'content/' + (rehber ? 'rehberler' : 'semtler') + '/' + sl + '.json';
    try { await taslakYaz([...D.islemler, { tur: 'yeniSayfa', album: id, veri, dosya: g }], g ? { dosyaEkle: [[g, foto.blob]] } : {}); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    if (g) D.onizleme[g] = URL.createObjectURL(foto.blob);
    taslakAlbumleri(D.albumler, 'yeniSayfa');
    p.remove(); bildir('Sayfa oluşturuldu — şimdi bölümleri yazın.', 3500); git({ ad: 'album', id, sekme: 'metin' });
  };
}

function malzemeDuzenle(kod) {
  if (kampanyaFiyatEngeli(kod)) return;
  const sf = sfAlbum(); const def = { yol: ['urunler', kod, 'malzemeler'], ad: 'Malzemeler', tip: 'liste' };
  const u = (gorunenAlbum(sf).veri.urunler || {})[kod]; let L = kopya(u.malzemeler || []);
  const kor = KORUNAN_MALZEME[kod] || [];
  const p = perde('', { tam: true });
  const ciz2 = () => {
    p.querySelector('.sayfa').innerHTML = `<div class="tutamak"></div><h2>${kacir(u.ad)} — malzemeler</h2>
      <div class="aciklama-not perde-not">Sıra, müşterinin gördüğü sıradır. Fiyatlar KDV hariç, m² başına.</div>
      <ul class="liste kartlar">${L.map((m, n) => `<li class="oge-satir"><button class="metin-kart" data-m="${n}"><span class="mk-ad">${n + 1}. malzeme${kor.includes(m.kod) ? ' · silinemez (sitede yazılarda geçiyor)' : ''}</span><span class="mk-deger">${kacir(m.ad)} — ${tl(m.m2)} / m²</span></button>
        <span class="oge-ok"><button data-y="${n}" ${n ? '' : 'disabled'} aria-label="Yukarı">↑</button><button data-a="${n}" ${n < L.length - 1 ? '' : 'disabled'} aria-label="Aşağı">↓</button></span></li>`).join('')}</ul>
      <button class="dugme ekle-dar ara-bosluk" id="mekle">+ Malzeme ekle</button>
      <div id="muy"></div>
      <button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`;
    p.querySelectorAll('[data-y]').forEach((b) => b.onclick = () => { const n = +b.dataset.y; [L[n - 1], L[n]] = [L[n], L[n - 1]]; p.dataset.kirli = '1'; ciz2(); });
    p.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { const n = +b.dataset.a; [L[n + 1], L[n]] = [L[n], L[n + 1]]; p.dataset.kirli = '1'; ciz2(); });
    p.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => tek(+b.dataset.m));
    $('#mekle', p).onclick = () => tek(-1);
    $('#vazgec', p).onclick = () => p.remove();
    $('#kaydet', p).onclick = async () => {
      if (!L.length) { $('#muy', p).innerHTML = '<div class="hata-kutu bosluksuz">En az bir malzeme olmalı.</div>'; return; }
      const fiyatEski = new Map((sf.veri.urunler[kod]?.malzemeler || []).map((m) => [m.kod, m.m2]));
      const fark = L.filter((m) => fiyatEski.has(m.kod) && fiyatEski.get(m.kod) !== m.m2).map((m) => `${m.ad}: ${tl(fiyatEski.get(m.kod))} → ${tl(m.m2)}`);
      const yeniler = L.filter((m) => !fiyatEski.has(m.kod)).map((m) => `${m.ad}: ${tl(m.m2)} (yeni)`);
      if ((fark.length || yeniler.length) && !confirm('Fiyatlar:\n' + [...fark, ...yeniler].join('\n') + '\n\nDoğru mu?')) return;
      try {
        // Bu ürünün malzeme fiyatı için bekleyen tek tek değişiklikler bu listeye dahil; ayrıca tutulmaz.
        const at = D.islemler.filter((i) => i.album === 'siparisFiyat' && i.tur === 'alan' && i.yol.length === 5 && i.yol[1] === kod && i.yol[2] === 'malzemeler');
        if (at.length) await taslakYaz(D.islemler.filter((i) => !at.includes(i)));
        await alanKaydet(sf, def, L);
      } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
      p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz();
    };
  };
  const tek = (n) => {
    const m = n >= 0 ? L[n] : { kod: '', ad: '', m2: '' };
    const q = perde(`<h2>${n >= 0 ? 'Malzeme' : 'Yeni malzeme'}</h2>
      <label class="alan"><span>Malzemenin adı (müşterinin göreceği)</span><input class="duz" id="ma" maxlength="60" value="${kacir(m.ad)}"></label>
      <label class="alan"><span>m² fiyatı (KDV hariç, ₺)</span><input class="duz fiyat-girdi" id="mf" inputmode="numeric" value="${kacir(String(m.m2 ?? ''))}"></label>
      <label class="alan"><span>Kısa uyarı (isteğe bağlı, örn. “Yalnızca iç mekan içindir.”)</span><textarea class="duz" id="mu" rows="2">${kacir(m.uyari || '')}</textarea></label>
      <div id="tuy"></div><button class="dugme ana tam ara-bosluk" id="tamam">Tamam</button>
      ${n >= 0 && !kor.includes(m.kod) && L.length > 1 ? '<button class="dugme tehlike tam ara-bosluk" id="sil">Bu malzemeyi sil</button>' : ''}<button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
    $('#vz', q).onclick = () => q.remove();
    if ($('#sil', q)) $('#sil', q).onclick = () => { if (!confirm('“' + m.ad + '” malzemesi silinsin mi?')) return; L.splice(n, 1); p.dataset.kirli = '1'; q.remove(); ciz2(); };
    $('#tamam', q).onclick = () => {
      const ad = $('#ma', q).value.replace(/[<>{}]/g, '').trim(), f = Number($('#mf', q).value.replace(/\./g, '').replace(',', '.')), uy = $('#mu', q).value.replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
      const hata = !ad ? 'Malzemenin adını yazın.' : !(f >= 50 && f <= 60000 && Number.isInteger(f)) ? 'm² fiyatı 50 ile 60.000 ₺ arasında, kuruşsuz bir sayı olmalı.' : L.some((x, i) => i !== n && x.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr')) ? 'Bu adla bir malzeme zaten var.' : '';
      if (hata) { $('#tuy', q).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
      const yeni = { ...m, ad, m2: f }; if (uy) yeni.uyari = uy; else delete yeni.uyari;
      if (n < 0) { let k = slug(ad) || 'malzeme'; while (L.some((x) => x.kod === k)) k += '-2'; yeni.kod = k; L.push(yeni); } else L[n] = yeni;
      p.dataset.kirli = '1'; q.remove(); ciz2();
    };
  };
  ciz2();
}
function yeniHesapUrunuEkrani() {
  const sf = sfAlbum(); const V = gorunenAlbum(sf).veri.urunler || {};
  const sablonlar = Object.entries(V).filter(([, u]) => u.tur === 'rulo' && !u.kesim && !u.sekiller && !u.cerceve && !u.kusgozu);
  let foto = null;
  const p = perde(`<h2>Yeni hesaplayıcılı ürün</h2>
    <div class="aciklama-not perde-not2">m² ile fiyatlanan yeni bir ürün açar: müşteri malzemeyi seçer, ölçüsünü girer, dosyasını yükler, fiyatı anında görür. Seçtiğiniz örnek ürünün çalışma şekli kopyalanır; ad, malzeme ve fiyat sizden. Ana sayfaya kartı da eklenir.</div>
    <label class="alan"><span>Örnek alınacak ürün</span><select class="duz" id="y0">${sablonlar.map(([k, u]) => `<option value="${kacir(k)}">${kacir(u.ad)}</option>`).join('')}</select></label>
    <label class="alan"><span>Ürünün adı (örn. Magnet baskı)</span><input class="duz" id="y1" maxlength="50"></label>
    <label class="alan"><span>Kısa tanıtım</span><textarea class="duz" id="y2" rows="2"></textarea></label>
    <label class="alan"><span>İlk malzemenin adı</span><input class="duz" id="y3" maxlength="60"></label>
    <label class="alan"><span>İlk malzemenin m² fiyatı (KDV hariç, ₺)</span><input class="duz fiyat-girdi" id="y4" inputmode="numeric"></label>
    <label class="alan"><span>En fazla baskı eni (cm)</span><input class="duz" id="y5" inputmode="numeric" value="150"></label>
    <img class="onizleme yok" id="yoz" alt=""><button class="dugme tam" id="yfoto">Kart fotoğrafı seç (dikey, 3:4)</button>
    <label class="alan"><span>Fotoğrafta ne var?</span><input class="duz" id="y6" maxlength="160"></label>
    <div id="yuy"></div><button class="dugme ana tam ara-bosluk" id="yolustur">Oluştur</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  $('#yfoto', p).onclick = () => fotoSecVe((h) => { foto = h; const im = $('#yoz', p); im.src = URL.createObjectURL(h.blob); im.classList.remove('yok'); $('#yfoto', p).textContent = 'Fotoğrafı değiştir'; });
  $('#yolustur', p).onclick = async () => {
    const sk = $('#y0', p).value, ad = $('#y1', p).value.replace(/[<>{}]/g, '').trim(), ac = $('#y2', p).value.replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
    const ma = $('#y3', p).value.replace(/[<>{}]/g, '').trim(), mf = Number($('#y4', p).value.replace(/\./g, '')), en = Number($('#y5', p).value), fa = $('#y6', p).value.replace(/[<>]/g, '').trim();
    let kod = slug(ad) + '-baski'; kod = kod.replace(/-baski-baski$/, '-baski');
    const hata = !ad ? 'Ürünün adını yazın.' : !ac ? 'Kısa tanıtım yazın.' : !ma ? 'İlk malzemenin adını yazın.' : !(mf >= 50 && mf <= 60000 && Number.isInteger(mf)) ? 'm² fiyatı 50 ile 60.000 ₺ arasında, kuruşsuz bir sayı olmalı.'
      : !(en >= 10 && en <= 160) ? 'Baskı eni 10 ile 160 cm arasında olmalı (makine eni 160 cm).' : V[kod] ? 'Bu adla bir ürün zaten var.' : !foto ? 'Kart fotoğrafı seçin.' : !fa ? 'Fotoğrafta ne olduğunu kısaca yazın.' : '';
    if (hata) { $('#yuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    if (!confirm(`${ad}: ${ma} ${tl(mf)} / m² (KDV hariç). Doğru mu?`)) return;
    const u = { ...kopya(V[sk]), ad, aciklama: ac, net_en: en, malzemeler: [{ kod: slug(ma) || 'malzeme', ad: ma, m2: mf }], chips: [ma, 'Kendi ölçünüz'] };
    // Örnek ürüne özgü bilgi yazıları kopyalanmaz; yalnız genel olanlar (mürekkep, dosya hazırlama) kalır.
    u.bilgi = (u.bilgi || []).filter((x) => /mürekkep|Dosya nasıl/i.test(x.b || '')).map((x) => ({ ...x, m: String(x.m || '').replace(/\s*Malzeme olarak[^.]*\.[^]*$/, '') }));
    delete u.laminasyon; delete u.kargo_max_m2; delete u.ppi_kucuk; delete u.kargo_metni; delete u.malzeme_baslik; delete u.ozel_mesaj; delete u.teslimat; delete u.max_boy;
    const g = `/img/yuklenen/anasayfa/istanbulprintlab-kart-${kod}-${Date.now().toString(36)}.jpg`; D.onizleme[g] = URL.createObjectURL(foto.blob);
    try {
      await alanKaydet(sf, { yol: ['urunler', kod], ad: 'Hesaplayıcılı ürün: ' + ad, tip: 'yapi' }, u);
      const { an, def, L } = urunKartlari();
      await alanKaydet(an, def, [...L, { kod, yol: `/siparis/${kod}/`, ad, gorsel: g, gorsel_aciklama: fa, goster: true }], null, [[g, foto.blob]]);
    } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Ürün taslağa eklendi — malzeme ekleyip yazılarını tamamlayabilirsiniz.', 3500); git({ ad: 'urun', kod, sekme: 'fiyat' });
  };
}

// ---------- Görünüm: üst şerit, logo, ana sayfa bölümleri, Google listesi ----------
const ABOLUM_AD = { urunler: 'Öne çıkan ürünlerimiz', 'yilbasi-bant': 'Yılbaşı fotoblok bandı', 'cam-filmi-bant': 'Ofis cam filmi bandı', projeler: 'Projelerimiz ve referanslarımız', 'google-yorumlar': 'Google yorumları', sss: 'Sık sorulanlar', 'hakkimizda-kisa': 'Hakkımızda (kısa)' };
const ABOLUM_GIZLENIR = new Set(['urunler', 'projeler', 'google-yorumlar', 'sss', 'hakkimizda-kisa']);
const bolumSirasi = (b) => { const s = ((b || {}).sira || []).filter((k) => ABOLUM_AD[k]); return [...s, ...Object.keys(ABOLUM_AD).filter((k) => !s.includes(k))]; };
const bolumGizli = (b, k) => ((b || {}).gizli || []).includes(k);
const gorunumSay = (...k) => D.islemler.filter((i) => i.album === 'gorunum' && k.includes(i.yol[0])).length;
let SITE_SERIT = null;
function seritDuzenle() {
  const al = alBul('gorunum'); const g = gorunenAlbum(al);
  const p = perde(`<h2>Üst siyah şerit yazısı</h2>
    <div class="aciklama-not perde-not">Bütün sayfaların en üstündeki siyah şeritte, telefon numarasının yanında görünür. Telefonda dar ekranlarda gizlenir. Türkçe yazın; diğer dillere otomatik çevrilir.</div>
    <label class="alan"><span>Yazı</span><textarea class="duz" id="sy" rows="3" maxlength="120">${kacir(g.veri.ust_serit || SITE_SERIT || '')}</textarea></label>
    <div id="suy"></div><button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button>
    ${g.veri.ust_serit ? '<button class="dugme tam ara-bosluk" id="sifir">Sitedeki hazır yazıya dön</button>' : ''}<button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
  if (!SITE_SERIT && !g.veri.ust_serit) fetch('/?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.text()).then((h) => { const m = h.match(/<div class="topbar"><div class="wrap">\s*<span>([^<]*)<\/span>/); if (m) { SITE_SERIT = htmlDenMetin(m[1]); const t = $('#sy', p); if (t && !t.value) t.value = SITE_SERIT; } }).catch(() => {});
  $('#vz', p).onclick = () => p.remove();
  const kaydet = async (v) => { try { await alanKaydet(al, { yol: ['ust_serit'], ad: 'Üst siyah şerit yazısı', tip: 'satir' }, v); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz(); };
  if ($('#sifir', p)) $('#sifir', p).onclick = () => kaydet('');
  $('#kaydet', p).onclick = () => {
    const v = $('#sy', p).value.replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
    if (!v) { $('#suy', p).innerHTML = '<div class="hata-kutu bosluksuz">Yazı boş olamaz. Sitedeki hazır yazıya dönmek için alttaki düğmeyi kullanın.</div>'; return; }
    if (v === (g.veri.ust_serit || SITE_SERIT)) return p.remove();
    kaydet(v);
  };
}
function logoDuzenle() {
  const al = alBul('gorunum'); const g = gorunenAlbum(al); const simdi = g.veri.logo || '/img/logo-ipl-black.png';
  let dosya = null;
  const p = perde(`<h2>Logo</h2>
    <div class="aciklama-not perde-not">Sitenin üstündeki ve altındaki logo, bütün dillerde. Arka planı şeffaf, yatay bir <b>PNG</b> yükleyin (en az 600 piksel genişlik, en fazla 500 KB). Sipariş sayfalarında logo yazıyla gösterilir; orası değişmez.</div>
    <div class="logo-kutu"><img id="loz" src="${kacir(D.onizleme[simdi] || simdi)}" alt=""></div><div class="logo-kutu koyu"><img id="loz2" src="${kacir(D.onizleme[simdi] || simdi)}" alt=""></div><div class="aciklama-not">Üstte açık zeminde (sitenin üstü), altta koyu zeminde nasıl göründüğü.</div>
    <input type="file" id="ldosya" accept="image/png" hidden>
    <button class="dugme tam ara-bosluk" id="lsec">Yeni logo seç (PNG)</button>
    <div id="luy"></div><button class="dugme ana tam ara-bosluk" id="kaydet" disabled>Taslağa kaydet</button>
    ${g.veri.logo ? '<button class="dugme tam ara-bosluk" id="sifir">Sitedeki hazır logoya dön</button>' : ''}<button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
  $('#vz', p).onclick = () => p.remove();
  $('#lsec', p).onclick = () => $('#ldosya', p).click();
  $('#ldosya', p).onchange = () => {
    const F = $('#ldosya', p).files[0]; if (!F) return;
    const hata = (t) => { $('#luy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(t)}</div>`; $('#kaydet', p).disabled = true; };
    if (F.type !== 'image/png') return hata('Dosya PNG olmalı.');
    if (F.size > 500 * 1024) return hata('Dosya 500 KB’tan büyük; daha küçük bir PNG seçin.');
    const u = URL.createObjectURL(F); const im = new Image();
    im.onload = () => { if (im.naturalWidth < 600) return hata('Logo en az 600 piksel genişliğinde olmalı (bu ' + im.naturalWidth + ').'); if (im.naturalWidth < im.naturalHeight) return hata('Logo yatay olmalı.'); dosya = F; $('#loz', p).src = u; $('#loz2', p).src = u; $('#luy', p).innerHTML = ''; $('#kaydet', p).disabled = false; };
    im.onerror = () => hata('Dosya açılamadı.'); im.src = u;
  };
  const def = { yol: ['logo'], ad: 'Logo', tip: 'satir' };
  if ($('#sifir', p)) $('#sifir', p).onclick = async () => { try { await alanKaydet(al, def, ''); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz(); };
  $('#kaydet', p).onclick = async () => {
    if (!dosya) return;
    const y = '/img/yuklenen/logo/logo-' + Date.now().toString(36) + '.png'; D.onizleme[y] = URL.createObjectURL(dosya);
    try { await alanKaydet(al, def, y, null, [[y, dosya]]); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz();
  };
}
// ---------- ana sayfanın en üstündeki video / fotoğraf ----------
// content/gorunum.json → hero = {video, kapak, kapak_tel, alt}. Dosyalar /img/yuklenen/hero/ altına yazılır.
// Sunucu sınırı yüzünden video en fazla ~3,8 MB olabilir: büyük ya da uyumsuz (HEVC/MOV) videolar telefonda 1280 px MP4'e yeniden kaydedilir.
const HERO_SINIR = 3.8 * 1024 * 1024, HERO_SURE = 15;
async function videoKodegi(F) { // dosyanın ilk ve son 2 MB'ında codec işareti aranır
  const oku = async (b) => new TextDecoder('latin1').decode(new Uint8Array(await b.arrayBuffer()));
  const t = (await oku(F.slice(0, 2 * 1024 * 1024))) + (await oku(F.slice(Math.max(0, F.size - 2 * 1024 * 1024))));
  return /hvc1|hev1/.test(t) ? 'hevc' : /avc1/.test(t) ? 'avc' : 'bilinmiyor';
}
function videoAc(url) {
  return new Promise((res, rej) => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    v.onloadeddata = () => res(v); v.onerror = () => rej(new Error('Bu video bu telefonda açılamadı.')); setTimeout(() => rej(new Error('Video açılamadı (zaman aşımı).')), 20000); });
}
async function kare(v, t, gen) {
  await new Promise((res) => { const f = () => { v.removeEventListener('seeked', f); res(); }; v.addEventListener('seeked', f); v.currentTime = Math.max(0, Math.min(v.duration - 0.05, t)); setTimeout(res, 3000); });
  const o = Math.min(1, gen / v.videoWidth); const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * o); c.height = Math.round(v.videoHeight * o);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.84)); c.width = c.height = 0;
  if (!b) throw new Error('Videodan kapak resmi alınamadı.'); return b;
}
async function yenidenKaydet(v, bit, ilerle) {
  const tur = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4'].find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  if (!tur) throw new Error('Bu telefonun tarayıcısı videoyu küçültemiyor. 4 MB’tan küçük bir MP4 video seçin ya da videoyu bilgisayardan yükleyin.');
  const o = Math.min(1, 1280 / v.videoWidth); const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * o / 2) * 2; c.height = Math.round(v.videoHeight * o / 2) * 2;
  const x = c.getContext('2d'); const akis = c.captureStream(30); const kayit = new MediaRecorder(akis, { mimeType: tur, videoBitsPerSecond: bit });
  const parca = []; kayit.ondataavailable = (e) => e.data && e.data.size && parca.push(e.data);
  const bitti = new Promise((r) => { kayit.onstop = r; });
  v.currentTime = 0; await new Promise((r) => { v.onseeked = r; setTimeout(r, 1500); });
  kayit.start(500); let dur = false;
  const ciz2 = () => { if (dur) return; x.drawImage(v, 0, 0, c.width, c.height); ilerle(v.currentTime / v.duration); (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(ciz2) : requestAnimationFrame(ciz2)); };
  await v.play(); ciz2();
  await new Promise((r) => { v.onended = r; setTimeout(r, (v.duration + 3) * 1000); });
  dur = true; kayit.stop(); await bitti; akis.getTracks().forEach((t) => t.stop()); c.width = c.height = 0;
  return new Blob(parca, { type: 'video/mp4' });
}
function heroDuzenle() {
  const al = alBul('gorunum'); if (!al) return; const g = gorunenAlbum(al); const h = g.veri.hero || {};
  const simdiV = h.kapak ? (h.video || '') : '/img/hero/poster-acma.mp4', simdiK = h.kapak || '/img/hero/poster-acma-kapak.jpg';
  let yeni = null; // {video?: Blob, kapak: Blob, tel: Blob}
  const p = perde(`<h2>En üstteki video / fotoğraf</h2>
    <div class="aciklama-not perde-not">Ana sayfanın en üstünde, büyük başlığın yanında (telefonda altında) görünür; bütün dillerde aynıdır. Video sessiz oynar, bir kez oynayıp son karede durur. <b>En fazla ${HERO_SURE} saniye</b>, yatay çekim önerilir.</div>
    <div class="hero-onizleme" id="hon">${simdiV ? `<video src="${kacir(D.onizleme[simdiV] || SITE + simdiV)}" poster="${kacir(D.onizleme[simdiK] || SITE + simdiK)}" muted playsinline loop autoplay></video>` : `<img src="${kacir(D.onizleme[simdiK] || SITE + simdiK)}" alt="">`}</div>
    <input type="file" id="hvid" accept="video/mp4,video/quicktime,video/*" hidden><input type="file" id="hfoto" accept="image/*" hidden>
    <button class="dugme tam ara-bosluk" id="hvsec">Yeni video seç</button>
    <button class="dugme tam ara-bosluk" id="hfsec">Video yerine fotoğraf kullan</button>
    <label class="alan"><span>Videoda / fotoğrafta ne var? (Google ve görme engelliler için)</span><input class="duz" id="halt" maxlength="140" value="${kacir(h.alt || '')}" placeholder="örn. Atölyede masaya serilen poster baskı"></label>
    <div id="huy"></div><button class="dugme ana tam ara-bosluk" id="hkaydet" ${h.kapak ? '' : 'disabled'}>Taslağa kaydet</button>
    ${h.kapak ? '<button class="dugme tam ara-bosluk" id="hsifir">Sitedeki hazır videoya dön</button>' : ''}<button class="dugme tam ara-bosluk" id="hvz">Vazgeç</button>`, { tam: true });
  const uy = (t, iyi) => { $('#huy', p).innerHTML = `<div class="${iyi ? 'aciklama-not' : 'hata-kutu bosluksuz'}">${t}</div>`; };
  const hazir = (onz) => { $('#hon', p).innerHTML = onz; $('#hkaydet', p).disabled = false; };
  $('#hvz', p).onclick = () => p.remove();
  $('#hvsec', p).onclick = () => $('#hvid', p).click();
  $('#hfsec', p).onclick = () => $('#hfoto', p).click();
  $('#hfoto', p).onchange = async () => {
    const F = $('#hfoto', p).files[0]; if (!F) return;
    try { const { blob, w, h: y } = await kucult(F); if (w < y) uy('Dikey fotoğraf seçtiniz; bilgisayarda yanları kırpılarak gösterilir. Yatay fotoğraf daha iyi görünür.', true); else $('#huy', p).innerHTML = '';
      yeni = { kapak: blob, tel: blob }; hazir(`<img src="${URL.createObjectURL(blob)}" alt="">`);
    } catch (e) { uy(kacir(e.message)); }
  };
  $('#hvid', p).onchange = async () => {
    const F = $('#hvid', p).files[0]; if (!F) return;
    const b1 = $('#hvsec', p); b1.disabled = true; const yaz = (t) => { b1.textContent = t; };
    let url; try {
      yaz('Video açılıyor…'); url = URL.createObjectURL(F); const v = await videoAc(url);
      if (!(v.duration > 0)) throw new Error('Videonun süresi okunamadı.');
      if (v.duration > HERO_SURE + 0.5) throw new Error(`Video ${Math.round(v.duration)} saniye; en fazla ${HERO_SURE} saniye olmalı. Telefonunuzda videoyu kırpıp tekrar seçin.`);
      let vid = F;
      const kod = await videoKodegi(F);
      if (!(F.type === 'video/mp4' && F.size <= HERO_SINIR && kod === 'avc')) {
        yaz('Video hazırlanıyor… %0'); vid = await yenidenKaydet(v, 2000000, (o) => yaz('Video hazırlanıyor… %' + Math.min(99, Math.round(o * 100))));
        if (vid.size > HERO_SINIR) { yaz('Video biraz daha küçültülüyor…'); vid = await yenidenKaydet(v, 1100000, (o) => yaz('Video küçültülüyor… %' + Math.min(99, Math.round(o * 100)))); }
        if (vid.size > HERO_SINIR || vid.size < 20000) throw new Error('Video yeterince küçültülemedi. Daha kısa bir video seçin.');
      }
      yaz('Kapak resimleri alınıyor…');
      const kapak = await kare(v, 0.1, 1280), tel = await kare(v, v.duration, 768);
      yeni = { video: vid, kapak, tel };
      hazir(`<video src="${URL.createObjectURL(vid)}" poster="${URL.createObjectURL(kapak)}" muted playsinline loop autoplay></video>`);
      uy(`Video hazır (${(vid.size / 1048576).toFixed(1).replace('.', ',')} MB, ${Math.round(v.duration)} sn). Telefonda video bitince son kare kalır.`, true);
    } catch (e) { uy(kacir(e.message)); } finally { b1.disabled = false; yaz('Yeni video seç'); }
  };
  const def = { yol: ['hero'], ad: 'Ana sayfa video/fotoğrafı', tip: 'yapi' };
  if ($('#hsifir', p)) $('#hsifir', p).onclick = async () => { try { await alanKaydet(al, def, {}); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz(); };
  $('#hkaydet', p).onclick = async () => {
    const alt = $('#halt', p).value.replace(/[<>{}"]/g, '').replace(/\s+/g, ' ').trim();
    if (!alt) return uy('“Videoda / fotoğrafta ne var?” kısmını kısaca yazın.');
    const z = Date.now().toString(36); const coklu = []; const v = {};
    if (yeni) {
      v.kapak = '/img/yuklenen/hero/kapak-' + z + '.jpg'; coklu.push([v.kapak, yeni.kapak]);
      v.kapak_tel = '/img/yuklenen/hero/tel-' + z + '.jpg'; coklu.push([v.kapak_tel, yeni.tel]);
      v.video = ''; if (yeni.video) { v.video = '/img/yuklenen/hero/video-' + z + '.mp4'; coklu.push([v.video, yeni.video]); }
    } else Object.assign(v, { video: h.video || '', kapak: h.kapak, kapak_tel: h.kapak_tel });
    v.alt = alt;
    for (const [y, b] of coklu) D.onizleme[y] = URL.createObjectURL(b);
    try { await alanKaydet(al, def, v, null, coklu); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz();
  };
}

function bolumSirasiEkrani() {
  const al = alBul('gorunum'); if (!al) return git({ ad: 'ana' }, true);
  const b = gorunenAlbum(al).veri.bolumler || {}; const L = bolumSirasi(b); const G = new Set(b.gizli || []);
  kok.innerHTML = `${ustCubuk('Ana sayfa bölümleri')}
    <div class="aciklama-not">Ana sayfada en üstteki ürün kartlarından sonra gelen bölümler. Oklarla sıralayın, istemediğinizi gizleyin. Sıra bütün dillerde aynıdır. En alttaki “Projenizi birlikte üretelim” bölümü sabittir.</div>
    <ul class="liste kartlar">${L.map((k, n) => `<li class="oge-satir"><span class="metin-kart"><span class="mk-ad">${n + 1}. ${kacir(ABOLUM_AD[k])}</span><span class="mk-deger">${ABOLUM_GIZLENIR.has(k) ? `<label class="anahtar-satir"><input type="checkbox" data-g="${k}" ${G.has(k) ? '' : 'checked'}> ${G.has(k) ? 'Gizli' : 'Görünüyor'}</label>` : 'Gösterme ayarı kendi bölümünde'}</span></span>
      <span class="oge-ok"><button data-y="${n}" ${n ? '' : 'disabled'} aria-label="Yukarı">↑</button><button data-a="${n}" ${n < L.length - 1 ? '' : 'disabled'} aria-label="Aşağı">↓</button></span></li>`).join('')}</ul>`;
  const kaydet = async (sira, gizli) => { try { await alanKaydet(al, { yol: ['bolumler'], ad: 'Ana sayfa bölümleri', tip: 'yapi' }, { sira, gizli: [...gizli] }); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } bildir('Telefona kaydedildi — henüz sitede değil'); ciz(); };
  kok.querySelectorAll('[data-y]').forEach((x) => x.onclick = () => { const n = +x.dataset.y; const S = L.slice(); [S[n - 1], S[n]] = [S[n], S[n - 1]]; kaydet(S, G); });
  kok.querySelectorAll('[data-a]').forEach((x) => x.onclick = () => { const n = +x.dataset.a; const S = L.slice(); [S[n + 1], S[n]] = [S[n], S[n + 1]]; kaydet(S, G); });
  kok.querySelectorAll('[data-g]').forEach((x) => x.onchange = () => {
    const k = x.dataset.g; const G2 = new Set(G);
    if (x.checked) G2.delete(k); else { if (!confirm('“' + ABOLUM_AD[k] + '” ana sayfada gizlensin mi? Menüdeki bu bölüme giden bağlantı da kalkar.')) { x.checked = true; return; } G2.add(k); }
    kaydet(L, G2);
  });
  yayinCubugu();
}
let GOOGLE_LISTE = null;
function googleSahibi(yol) {
  if (yol === '/') return { git: { ad: 'bolum', k: 'google' } };
  const a = D.albumler.find((x) => x.sayfa === yol && ((SEMA[x.tur] && SEMA[x.tur].google) || (x.tur === 'html' && !x.googleYok)));
  return a ? { git: { ad: 'album', id: a.id, sekme: 'google' } } : null;
}
function googleListeEkrani() {
  const al = alBul('gorunum'); if (!al) return git({ ad: 'ana' }, true);
  if (!GOOGLE_LISTE) fetch('/yonetim/google.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []).then((j) => { GOOGLE_LISTE = j; if (D.ekran.ad === 'googleListe') ciz(); });
  const G = gorunenAlbum(al).veri.google || {};
  const L = (GOOGLE_LISTE || []).map((x) => ({ ...x, ...(G[x.yol] || {}), _bekliyor: D.islemler.some((i) => i.album === 'gorunum' && i.yol[0] === 'google' && i.yol[1] === x.yol) }));
  kok.innerHTML = `${ustCubuk('Google’da görünüm')}
    <div class="aciklama-not">Google aramasında sayfanızın altında çıkan mavi başlık ve kısa açıklama. Önerilen uzunluk: başlık en fazla 60, açıklama en fazla 155 harf. Sık değiştirmeyin: Google her değişikliği yeniden değerlendirir.</div>
    ${GOOGLE_LISTE ? '' : '<div class="aciklama-not">Yükleniyor…</div>'}
    <ul class="liste kartlar">${L.map((x, n) => `<li><button class="metin-kart" data-n="${n}"><span class="mk-ad">${kacir(x.yol)}${x._bekliyor ? ' <span class="rozet">değişti</span>' : ''}</span><span class="mk-deger"><b>${kacir(x.baslik)}</b><br>${kacir((x.aciklama || 'Açıklama yok').slice(0, 120))}</span></button></li>`).join('')}</ul>`;
  kok.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => { const x = L[+b.dataset.n]; const s = googleSahibi(x.yol); if (s) return git(s.git); googleSayfaDuzenle(x); });
  yayinCubugu();
}
function googleSayfaDuzenle(x) {
  const al = alBul('gorunum'); const G = gorunenAlbum(al).veri.google || {}; const ozel = G[x.yol];
  const p = perde(`<h2>Google görünümü</h2><div class="aciklama-not perde-not">${kacir(x.yol)}</div>
    <label class="alan"><span>Google başlığı (en fazla 60 harf önerilir)</span><input class="duz" id="gb" maxlength="90" value="${kacir(x.baslik)}"><small id="gbs"></small></label>
    <label class="alan"><span>Google açıklaması (en fazla 155 harf önerilir)</span><textarea class="duz" id="ga" rows="4" maxlength="220">${kacir(x.aciklama)}</textarea><small id="gas"></small></label>
    <div id="guy"></div><button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button>
    ${ozel ? '<button class="dugme tam ara-bosluk" id="sifir">Sitedeki hazır haline dön</button>' : ''}<button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
  const sayac = () => { $('#gbs', p).textContent = $('#gb', p).value.length + ' harf'; $('#gas', p).textContent = $('#ga', p).value.length + ' harf'; };
  $('#gb', p).oninput = sayac; $('#ga', p).oninput = sayac; sayac();
  $('#vz', p).onclick = () => p.remove();
  const def = { yol: ['google', x.yol], ad: 'Google görünümü ' + x.yol, tip: 'yapi' };
  const kaydet = async (v) => { try { await alanKaydet(al, def, v); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz(); };
  if ($('#sifir', p)) $('#sifir', p).onclick = () => kaydet(null);
  $('#kaydet', p).onclick = () => {
    const b = $('#gb', p).value.replace(/[<>{}"]/g, '').replace(/\s+/g, ' ').trim(), a = $('#ga', p).value.replace(/[<>{}"]/g, '').replace(/\s+/g, ' ').trim();
    if (b.length < 10) { $('#guy', p).innerHTML = '<div class="hata-kutu bosluksuz">Başlık en az 10 harf olmalı.</div>'; return; }
    if (b === x.baslik && a === x.aciklama) return p.remove();
    kaydet({ baslik: b, aciklama: a });
  };
}

// Yönlendirme: adresleri sadeleştirir ve denetler (hedef sitede var mı, eski adreste sayfa var mı).
async function yonlendirmeDogrula(o, L, n) {
  const sade = (a) => String(a || '').trim().replace(/^https?:\/\/(www\.)?istanbulprintlab\.com/i, '') || '/';
  o.eski = sade(o.eski); o.yeni = sade(o.yeni);
  if (!/^\/[A-Za-z0-9._~%\/-]*$/.test(o.eski) || o.eski === '/') return 'Eski adres / ile başlamalı, boşluk içermemeli (örn. /eski-sayfa/).';
  if (/^\/(yonetim|admin|\.netlify|api|img|css|js|siparis|odeme)(\/|$)/.test(o.eski)) return 'Bu adres yönlendirilemez (sitenin çalışması için gerekli).';
  if (!/^\/[^\s]*$|^https:\/\/[a-z0-9.-]+(\/[^\s]*)?$/.test(o.yeni)) return 'Gideceği adres / ile ya da https:// ile başlamalı.';
  if (o.eski.replace(/\/$/, '') === o.yeni.replace(/\/$/, '')) return 'Eski ve yeni adres aynı.';
  if (L.some((x, i) => i !== n && String(x.eski).replace(/\/$/, '') === o.eski.replace(/\/$/, ''))) return 'Bu eski adres için zaten bir yönlendirme var.';
  const kok = (a) => String(a || '').split('#')[0].replace(/\/$/, '');
  if (L.some((x, i) => i !== n && kok(x.eski) === kok(o.yeni))) return 'Gideceği adres de başka bir yönlendirmenin eski adresi; zincir ya da döngü olur. Doğrudan son adresi yazın.';
  if (L.some((x, i) => i !== n && kok(x.yeni) === kok(o.eski))) return 'Başka bir yönlendirme bu eski adrese gidiyor; önce onu doğrudan yeni adrese çevirin (zincir ya da döngü olur).';
  const var_ = async (y) => { try { const r = await fetch(y, { method: 'HEAD', cache: 'no-store', redirect: 'manual' }); return r.status === 200; } catch (_) { return null; } };
  if (o.yeni.startsWith('/')) { const v = await var_(o.yeni.split('#')[0]); if (v === false) return 'Gideceği adres sitede bulunamadı: ' + o.yeni; }
  if (await var_(o.eski) === true) return 'Eski adreste şu an bir sayfa var; yönlendirme çalışmaz. Bir hizmet sayfasını kaldırmak için o sayfanın “Kapat” düğmesini kullanın.';
  return '';
}

function urunlerEkrani() {
  const { an, def, L } = urunKartlari(); if (!an) return git({ ad: 'ana' }, true);
  const hal = alBul('html:site/index.html');
  if (hal && !hal.veri) { htmlYukle(hal).then((ok) => (ok ? ciz() : git({ ad: 'ana' }, true))); return; }
  const o = hal && htmlOge(gorunenAlbum(hal).veri.kaynak, 'y108');
  kok.innerHTML = `${ustCubuk('Ürün kartları', '/#hizli-siparis')}
    <div class="aciklama-not">Ana sayfadaki sırayla. Kartın fotoğrafını, yazısını, fiyatlarını ve sipariş sayfası yazılarını değiştirmek için dokunun. Okla sırasını değiştirin.</div>
    <ul class="liste">${L.map((d, n) => `<li class="kart-satir"><button class="satir" data-urun="${kacir(kartKey(d))}"><img loading="lazy" src="${kacir(kartFoto(d))}" alt=""><span class="ad"><b>${kacir(d.ad)}</b><small>${hizmetKapali(d.yol) ? 'Hizmet kapalı · sitede görünmüyor' : d.goster === false ? 'Gizli · ana sayfada görünmüyor' : d.tur === 'sayfa' ? 'Ana sayfada görünüyor · ' + kacir(d.yol) : 'Ana sayfada görünüyor'}</small></span>${D.islemler.some((i) => i.album === 'siparisFiyat' && i.yol[1] === d.kod) ? '<span class="rozet">değişti</span>' : ''}</button>
      <span class="oge-ok"><button data-yukari="${n}" ${n === 0 ? 'disabled' : ''} aria-label="Yukarı">↑</button><button data-asagi="${n}" ${n === L.length - 1 ? 'disabled' : ''} aria-label="Aşağı">↓</button></span></li>`).join('')}</ul>
    ${o ? `<div class="bolum">Kartların altındaki not</div><ul class="liste kartlar"><li><button class="metin-kart" data-hal="${kacir(hal.id)}" data-anahtar="y108"><span class="mk-ad">Paragraf</span><span class="mk-deger">${kacir(sade(htmlDenMetin(o.ic)))}</span></button></li></ul>` : ''}
    <button class="dugme ekle-dar ara-bosluk" id="yeniHesap">+ Yeni hesaplayıcılı ürün (m² ile fiyatlanan)</button>
    <button class="dugme ekle-dar ara-bosluk" id="yeniKart">+ Yeni kart (bir hizmet sayfasına gider, teklifle)</button>
    <div class="aciklama-not">Hesaplayıcılı ürün: müşteri ölçü girer, fiyatı anında görür. Hizmet kartı: teklifle fiyatlanan işler için.</div>`;
  $('#yeniKart').onclick = yeniKartEkrani;
  if ($('#yeniHesap')) $('#yeniHesap').onclick = yeniHesapEkrani;
  $('#yeniHesap').onclick = yeniHesapUrunuEkrani;
  $('#geri').onclick = () => history.back();
  const tasi = async (n, m) => { const Y = kopya(L); [Y[n], Y[m]] = [Y[m], Y[n]]; try { await alanKaydet(an, def, Y); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } ciz(); };
  kok.querySelectorAll('[data-yukari]').forEach((x) => x.onclick = () => tasi(+x.dataset.yukari, +x.dataset.yukari - 1));
  kok.querySelectorAll('[data-asagi]').forEach((x) => x.onclick = () => tasi(+x.dataset.asagi, +x.dataset.asagi + 1));
  kok.querySelectorAll('[data-urun]').forEach((x) => x.onclick = () => git({ ad: 'urun', kod: x.dataset.urun }));
  kok.querySelectorAll('[data-hal]').forEach((x) => x.onclick = () => htmlDuzenle(alBul(x.dataset.hal), x.dataset.anahtar));
  kok.querySelectorAll('.satir img').forEach((im) => im.onerror = () => { im.onerror = null; im.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; });
  yayinCubugu();
}
// ---------- hazır ürünler (yönlendirme levhası, bayrak tabela, pano, stand…) ----------
// Sıra: fiyatlar.json → hazir_sira (ürün adresleri). Listede olmayan ürünler dosyadaki sırayla sona gelir (build.py ile aynı kural).
const hazirlar = () => {
  const sf = sfAlbum(); if (!sf) return []; const V = gorunenAlbum(sf).veri; const S = Array.isArray(V.hazir_sira) ? V.hazir_sira : [];
  const no = (k) => { const n = S.indexOf(k); return n < 0 ? 1e6 : n; };
  return Object.entries(V.urunler || {}).filter(([, u]) => u.tur === 'hazir').map((x, n) => [x, n]).sort((a, b) => no(a[0][0]) - no(b[0][0]) || a[1] - b[1]).map(([x]) => x);
};
const HAZIR_SIRA = { yol: ['hazir_sira'], ad: 'Hazır ürünlerin sırası', tip: 'yapi' };
const HAZIR_GRUPLAR = { yonlendirme: ['Yönlendirme levhaları', 'Yönlendirme levhası'], bayrak: ['Bayrak tabelalar', 'Bayrak tabela'], isikli: ['Işıklı bayrak tabelalar', 'Işıklı bayrak tabela'], kaldirim: ['Kaldırım tabelaları', 'Kaldırım tabelası'], vitrin: ['Teşhir vitrinleri', 'Teşhir vitrini'], masa: ['Masaüstü ve kapı tabelaları', 'Masaüstü tabela'], pano: ['Harf ve afiş panoları', 'Duvar panosu'], mobilya: ['Kafe ve ev mobilyaları', 'Kafe ve ev mobilyası'], yedek: ['Yedek parça ve aksesuarlar', 'Yedek parça'] }; // build.py HAZIR_GRUP ile aynı
const grupAdi = (g) => (HAZIR_GRUPLAR[g] || [g === 'takvim' ? 'Takvim' : 'Grup yok'])[0];
// Müşteriye baskı için ne sorulsun? (siparis/src/icerik.py → TIP)
const HAZIR_BASKI = [['', 'Baskı yok (müşteri yalnız renk ve ölçü seçer)'], ['magaza', 'Logo ve işletme adı'], ['yon-kare', 'Yönlendirme yazısı ya da sembol (WC, çıkış, oda no…)'], ['magaza-dikey', 'Logo ya da dikey yazı'], ['kaldirim', 'İki yüzüne tasarım, logo ya da yazı']];
const HAZIR_SOZ = {
  atolye: "Kadıköy'deki atölyemizde hazırlanır.",
  kargo: 'Siparişiniz onaylandıktan sonra 3 iş günü içinde kargoya verilir. Türkiye içinde kargo ücretsizdir.',
  logo: 'Evet. Logonuzu PDF, AI, EPS, SVG veya PNG olarak yükleyin; baskıdan önce kontrol eder, gerekirse sizinle görüşürüz.',
  cok: "Farklı ölçüler ve 20 adetten fazla siparişler teklifle fiyatlandırılır. WhatsApp'tan (+90 532 523 73 64) yazın.",
};
const hazirAdi = (kod) => { const sf = sfAlbum(); const u = sf && (gorunenAlbum(sf).veri.urunler || {})[kod]; return (u && u.ad) || kod; };
const hazirYeniMi = (kod) => D.islemler.some((i) => i.album === 'siparisFiyat' && i.yol && i.yol.length === 2 && i.yol[0] === 'urunler' && i.yol[1] === kod && i.eski == null && i.yeni && i.yeni.tur === 'hazir');
const paraOku = (t) => { const x = String(t || '').replace(/[₺\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, ''); return /^\d+$/.test(x) ? parseInt(x, 10) : NaN; };
// Bir bütün (ör. ölçü listesi) kaydedilirken içindeki tek tek bekleyen değişiklikler listeden çıkar; yenisi hepsini zaten içerir.
async function altDegisiklikleriBirlestir(yol) {
  const alt = D.islemler.filter((i) => i.album === 'siparisFiyat' && i.yol && i.yol.length > yol.length && esit(i.yol.slice(0, yol.length), yol));
  if (alt.length) await taslakYaz(D.islemler.filter((i) => !alt.includes(i)), { dosyaSil: alt.flatMap(islemDosyalari) });
}
async function hazirSiraKaydet(L) { await alanKaydet(sfAlbum(), HAZIR_SIRA, L); }
function hazirSiraSor(kod) {
  const L = hazirlar().map(([k]) => k), n = L.indexOf(kod), ad = hazirlar()[n][1].ad;
  const p = perde(`<h2>${kacir(ad)}</h2><label class="alan"><span>Listede kaçıncı sırada olsun? (1–${L.length})</span><input class="duz" id="sn" inputmode="numeric" value="${n + 1}"></label>
    <div id="suy"></div><button class="dugme ana tam" id="kaydet">Sırayı kaydet</button><button class="dugme tam ara-bosluk" id="ilk">En başa al</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`);
  const git2 = async (m) => { const Y = L.filter((k) => k !== kod); Y.splice(m, 0, kod); try { await hazirSiraKaydet(Y); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir(`${ad}: ${m + 1}. sıraya alındı`); ciz(); };
  $('#sn', p).select(); $('#vazgec', p).onclick = () => { delete p.dataset.kirli; p.remove(); }; $('#ilk', p).onclick = () => git2(0);
  $('#kaydet', p).onclick = () => { const m = Number($('#sn', p).value); if (!(Number.isInteger(m) && m >= 1 && m <= L.length)) { $('#suy', p).innerHTML = `<div class="hata-kutu bosluksuz">1 ile ${L.length} arasında bir sayı yazın.</div>`; return; } git2(m - 1); };
}
function hazirGrupSec(kod) {
  const sf = sfAlbum(); const u = gorunenAlbum(sf).veri.urunler[kod];
  const p = perde(`<h2>Hangi grupta görünsün?</h2><div class="aciklama-not perde-not2">Müşteri Hazır ürünler sayfasında bu gruba göre süzebilir.</div><ul class="liste">${Object.entries(HAZIR_GRUPLAR).map(([k, [ad]]) => `<li><button class="satir" data-gr="${k}"><span class="ad"><b>${kacir(ad)}</b>${u.grup === k ? '<small>Şu an bu grupta</small>' : ''}</span></button></li>`).join('')}</ul><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`);
  $('#vazgec', p).onclick = () => p.remove();
  p.querySelectorAll('[data-gr]').forEach((b) => b.onclick = async () => {
    const eskiTekil = (HAZIR_GRUPLAR[u.grup] || [])[1], yeniTekil = HAZIR_GRUPLAR[b.dataset.gr][1];
    try {
      await alanKaydet(sf, { yol: ['urunler', kod, 'grup'], ad: 'Grup', tip: 'yapi' }, b.dataset.gr);
      if (eskiTekil && (u.chips || []).includes(eskiTekil)) await alanKaydet(sf, yolDef(sf, ['urunler', kod, 'chips']), u.chips.map((x) => (x === eskiTekil ? yeniTekil : x)));
      const s = hazirSayfa(kod); if (s && gorunenAlbum(s).veri.etiket === eskiTekil) await alanKaydet(s, yolDef(s, ['etiket']) || { yol: ['etiket'], ad: 'Küçük üst yazı', tip: 'satir' }, yeniTekil);
    } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Grup değişti: ' + grupAdi(b.dataset.gr)); ciz();
  });
}
// Ölçüler: ekle, çıkar, sırala, adını ve fiyatını değiştir. Tek ölçü kalırsa müşteriye ölçü sorulmaz, ürün tek fiyatlı olur.
function hazirOlcuDuzenle(kod) {
  if (kampanyaFiyatEngeli(kod)) return;
  const sf = sfAlbum(); const u = gorunenAlbum(sf).veri.urunler[kod];
  let L = (u.olculer || []).length ? kopya(u.olculer) : [{ kod: '', ad: (String(u.olcu || '').match(/^[^,;(]*\d[^,;(]*/) || [''])[0].trim().slice(0, 40), birim: u.birim }];
  let kirli = false;
  const p = perde(`<h2>Ölçüler ve fiyatları</h2><div class="aciklama-not perde-not2">Müşteri ölçüyü bu sırayla görür, ilk ölçü seçili gelir. Fiyatlar KDV hariç yazılır. Tek ölçü bırakırsanız müşteriye ölçü sorulmaz. Tanıtım yazısında ölçü geçiyorsa onu da ürün ekranından düzeltin.</div>
    <div id="ol"></div><button class="dugme tam" id="oekle">+ Ölçü ekle</button>
    <label class="alan"><span>Ürün kartında görünen ölçü yazısı</span><input class="duz" id="oyazi" maxlength="160" value="${kacir(u.olcu || '')}"></label>
    <div id="ouy"></div><button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  const kdv = (n) => { const v = paraOku($(`[data-b="${n}"]`, p).value); $(`[data-kdv="${n}"]`, p).textContent = isNaN(v) ? 'Yalnız rakam yazın' : 'Müşterinin gördüğü KDV dahil: ' + tl(v * (1 + KDV)); };
  const topla = () => { L = L.map((o, n) => { const y = { ...o, ad: $(`[data-a="${n}"]`, p).value.replace(/[<>{}]/g, '').trim(), birim: paraOku($(`[data-b="${n}"]`, p).value) }; const by = $(`[data-by="${n}"]`, p).value.replace(/[<>{}]/g, '').trim(); if (by) y.boy_ad = by; else delete y.boy_ad; return y; }); };
  const yaz = () => {
    $('#ol', p).innerHTML = L.map((o, n) => `<div class="ekle-kart"><div class="olcu-bas"><b>${n + 1}. ölçü</b><span class="oge-ok"><button type="button" data-yk="${n}" ${n === 0 ? 'disabled' : ''} aria-label="Yukarı">↑</button><button type="button" data-as="${n}" ${n === L.length - 1 ? 'disabled' : ''} aria-label="Aşağı">↓</button></span></div>
      <label class="alan"><span>Ölçü (örn. 45×60 cm)</span><input class="duz" data-a="${n}" maxlength="40" value="${kacir(o.ad || '')}"></label>
      <label class="alan"><span>Kısa adı (isteğe bağlı, örn. Büyük boy)</span><input class="duz" data-by="${n}" maxlength="40" value="${kacir(o.boy_ad || '')}"></label>
      <label class="alan"><span>Fiyat, KDV hariç (₺)</span><input class="duz fiyat-girdi" data-b="${n}" inputmode="numeric" value="${o.birim == null || isNaN(o.birim) ? '' : o.birim}"></label><div class="aciklama-not" data-kdv="${n}"></div>
      ${L.length > 1 ? `<button type="button" class="dugme tehlike tam" data-sil="${n}">Bu ölçüyü çıkar</button>` : ''}</div>`).join('');
    L.forEach((_, n) => { kdv(n); $(`[data-b="${n}"]`, p).oninput = () => kdv(n); });
    const degis = (f) => { topla(); f(); kirli = true; p.dataset.kirli = '1'; yaz(); };
    p.querySelectorAll('[data-sil]').forEach((b) => b.onclick = () => degis(() => L.splice(+b.dataset.sil, 1)));
    p.querySelectorAll('[data-yk]').forEach((b) => b.onclick = () => degis(() => { const n = +b.dataset.yk; [L[n - 1], L[n]] = [L[n], L[n - 1]]; }));
    p.querySelectorAll('[data-as]').forEach((b) => b.onclick = () => degis(() => { const n = +b.dataset.as; [L[n + 1], L[n]] = [L[n], L[n + 1]]; }));
  };
  yaz();
  $('#oekle', p).onclick = () => { topla(); L.push({ kod: '', ad: '', birim: null }); p.dataset.kirli = '1'; yaz(); $(`[data-a="${L.length - 1}"]`, p).focus(); };
  $('#vazgec', p).onclick = () => p.remove();
  $('#kaydet', p).onclick = async () => {
    topla(); const yazi = $('#oyazi', p).value.replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
    const adlar = L.map((o) => o.ad.toLocaleLowerCase('tr'));
    const hata = L.some((o) => !o.ad) && L.length > 1 ? 'Her ölçünün adını yazın (örn. 45×60 cm).' : L.some((o) => !(o.birim >= 500 && o.birim <= 200000)) ? 'Her fiyat 500 ile 200.000 ₺ arasında, kuruşsuz bir sayı olmalı.'
      : new Set(adlar).size !== adlar.length ? 'Aynı ölçü iki kez yazılmış.' : L.length > 12 ? 'En fazla 12 ölçü eklenebilir.' : !yazi ? 'Kartta görünen ölçü yazısını yazın.' : '';
    if (hata) { $('#ouy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    const eskiF = (u.olculer || []).length ? Object.fromEntries(u.olculer.map((o) => [o.kod, o.birim])) : { '': u.birim };
    const buyuk = L.filter((o) => eskiF[o.kod] != null && ikinciOnayGerekir(eskiF[o.kod], o.birim));
    if (buyuk.length && !confirm('Büyük fiyat değişikliği var:\n' + buyuk.map((o) => `${o.ad || u.ad}: ${tl(eskiF[o.kod])} → ${tl(o.birim)} (KDV hariç)`).join('\n') + '\nDoğru mu?')) return;
    const dolu = new Set(L.map((o) => o.kod).filter(Boolean));
    for (const o of L) if (!o.kod) { const t = 'o' + (slug(o.ad.replace(/[×x*]/g, 'x').replace(/,/g, '-')).replace(/-/g, '').replace(/cm$/, '') || 'lcu'); let k = t, n = 2; while (dolu.has(k)) k = t + 'n' + n++; o.kod = k; dolu.add(k); }
    try {
      await altDegisiklikleriBirlestir(['urunler', kod, 'olculer']);
      const cok = L.length > 1;
      if (cok || (u.olculer || []).length) await alanKaydet(sf, { yol: ['urunler', kod, 'olculer'], ad: 'Ölçüler', tip: 'yapi' }, cok ? L.map(({ kod: k, ad, boy_ad, birim, ...o }) => ({ kod: k, ad, ...(boy_ad ? { boy_ad } : {}), birim, ...o })) : []);
      await alanKaydet(sf, { yol: ['urunler', kod, 'birim'], ad: 'Fiyat', tip: 'yapi' }, Math.min(...L.map((o) => o.birim)));
      if (yazi !== u.olcu) await alanKaydet(sf, yolDef(sf, ['urunler', kod, 'olcu']) || { yol: ['urunler', kod, 'olcu'], ad: 'Ölçü satırı', tip: 'satir' }, yazi);
      const kisa = (t) => String(t || '').split(/[;(]|,(?!\d)/)[0].trim(), ch = u.chips || [], ci = ch.findIndex((x) => x === u.olcu || x === kisa(u.olcu)); // başlığın altındaki ölçü etiketi
      if (yazi !== u.olcu && ci >= 0 && kisa(yazi)) await alanKaydet(sf, yolDef(sf, ['urunler', kod, 'chips']), ch.map((x, n) => (n === ci ? kisa(yazi) : x)));
      const s = hazirSayfa(kod), sa = s && gorunenAlbum(s).veri.seo_aciklama; // Google açıklamasındaki ölçü de aynı kalsın
      if (sa && u.olcu && yazi !== u.olcu && sa.includes(u.olcu)) { const y = sa.replace(u.olcu, yazi); await alanKaydet(s, SEO_ALANLARI[1], y.length <= 160 ? y : sa.replace(': ' + u.olcu, '')); }
    } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Ölçüler taslağa kaydedildi — “Yayınla”ya basınca sitede görünür.', 3500); ciz();
  };
}
function yeniHazirUrunEkrani() {
  const sf = sfAlbum(); const V = gorunenAlbum(sf).veri.urunler || {}; let foto = null;
  const p = perde(`<h2>Yeni hazır ürün</h2><div class="aciklama-not perde-not2">Ürünün kendi sayfası, fiyatı ve Hazır ürünler listesindeki kartı oluşur; müşteri kartla satın alabilir. Diğer fotoğraf, renk ve ölçüleri sonra ürünün ekranından eklersiniz. Yayınlayana kadar sitede bir şey değişmez.</div>
    <label class="alan"><span>Ürünün adı</span><input class="duz" id="z1" maxlength="60" placeholder="Örn. Ahşap ayaklı menülük"></label>
    <label class="alan"><span>Sayfa adresi</span><input class="duz" id="z2" maxlength="60" inputmode="url" autocapitalize="off"></label><div class="aciklama-not" id="z2g"></div>
    <label class="alan"><span>Grubu</span><select class="duz" id="z3">${Object.entries(HAZIR_GRUPLAR).map(([k, [ad]]) => `<option value="${k}">${kacir(ad)}</option>`).join('')}</select></label>
    <label class="alan"><span>Kısa tanıtım (1–2 cümle)</span><textarea class="duz" id="z4" rows="3" maxlength="400"></textarea></label>
    <label class="alan"><span>Malzemesi (örn. Toz boyalı çelik, kayın ağacı ayak.)</span><textarea class="duz" id="z5" rows="2" maxlength="400"></textarea></label>
    <label class="alan"><span>Ölçüsü (örn. 23×32,5 cm)</span><input class="duz" id="z6" maxlength="120"></label>
    <label class="alan"><span>Renkleri, virgülle (örn. Siyah, Beyaz)</span><input class="duz" id="z7" maxlength="160"></label>
    <label class="alan"><span>Fiyatı, KDV hariç (₺)</span><input class="duz fiyat-girdi" id="z8" inputmode="numeric"></label><div class="aciklama-not" id="z8g"></div>
    <label class="alan"><span>Üzerine baskı yapılıyor mu?</span><select class="duz" id="z9">${HAZIR_BASKI.map(([k, ad]) => `<option value="${k}">${kacir(ad)}</option>`).join('')}</select></label>
    <img class="onizleme yok" id="zoz" alt=""><button class="dugme tam" id="zfoto">Ana fotoğraf seç (kare olursa en iyisi)</button>
    <label class="alan"><span>Bu fotoğraf hangi renk?</span><select class="duz" id="z10"><option value="">Belirtilmedi</option></select></label>
    <div id="zuy"></div><button class="dugme ana tam ara-bosluk" id="zolustur">Ürünü oluştur</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  const temiz = (x) => String(x || '').replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim(); let elle = false;
  const renkler = () => [...new Set(temiz($('#z7', p).value).split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.charAt(0).toLocaleUpperCase('tr') + x.slice(1)))];
  const adres = () => { $('#z2g', p).textContent = 'istanbulprintlab.com/' + ($('#z2', p).value || '…') + '/'; };
  $('#z1', p).oninput = () => { if (!elle) { $('#z2', p).value = slug($('#z1', p).value).replace(/^foto$/, ''); adres(); } };
  $('#z2', p).oninput = () => { elle = true; $('#z2', p).value = $('#z2', p).value.toLocaleLowerCase('tr').replace(/[^a-z0-9-]/g, ''); adres(); };
  $('#z7', p).oninput = () => { const v = $('#z10', p).value; $('#z10', p).innerHTML = '<option value="">Belirtilmedi</option>' + renkler().map((r) => `<option ${r === v ? 'selected' : ''}>${kacir(r)}</option>`).join(''); };
  $('#z8', p).oninput = () => { const v = paraOku($('#z8', p).value); $('#z8g', p).textContent = isNaN(v) ? '' : 'Müşterinin gördüğü KDV dahil: ' + tl(v * (1 + KDV)); };
  adres(); $('#vazgec', p).onclick = () => p.remove();
  $('#zfoto', p).onclick = () => fotoSecVe((h) => { foto = h; const im = $('#zoz', p); im.src = URL.createObjectURL(h.blob); im.classList.remove('yok'); $('#zfoto', p).textContent = 'Fotoğrafı değiştir'; });
  $('#zolustur', p).onclick = async () => {
    const ad = temiz($('#z1', p).value), kod = $('#z2', p).value.trim(), grup = $('#z3', p).value, ac = temiz($('#z4', p).value), mz = temiz($('#z5', p).value), olcu = temiz($('#z6', p).value), R = renkler(), f = paraOku($('#z8', p).value), tip = $('#z9', p).value, fr = $('#z10', p).value;
    const AYRILMIS = ['en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa', 'img', 'yonetim', 'admin', 'siparis', 'odeme', 'api', 'galeri', 'projeler', 'rehber', 'istanbul', 'hizmet', 'urun', 'urun-kategori', 'kvkk', 'iletisim', 'fontlar', 'sepet', 'arama', 'baski', 'hazir-urunler', 'tum-urunler', 'hesabim'];
    const dolu = AYRILMIS.includes(kod) || V[kod] || D.albumler.some((a) => a.sayfa === '/' + kod + '/') || kapaliListe().includes('/' + kod + '/');
    const hatayi = (h) => { $('#zuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(h)}</div>`; };
    const hata = !ad ? 'Ürünün adını yazın.' : !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(kod) ? 'Sayfa adresi yalnızca küçük harf, rakam ve tire içerebilir.' : dolu ? 'Bu adres sitede kullanılıyor; başka bir adres yazın.'
      : Object.values(V).some((u) => (u.ad || '').toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr')) ? 'Bu adla bir ürün zaten var.' : !ac ? 'Kısa tanıtım yazın.' : !mz ? 'Malzemesini yazın.' : !olcu ? 'Ölçüsünü yazın.' : !R.length ? 'En az bir renk yazın.'
      : !(f >= 500 && f <= 200000) ? 'Fiyat 500 ile 200.000 ₺ arasında, kuruşsuz bir sayı olmalı.' : !foto ? 'Ana fotoğrafı seçin.' : '';
    if (hata) return hatayi(hata);
    try { const r = await fetch('/' + kod + '/', { method: 'HEAD', cache: 'no-store', redirect: 'manual' }); if (r.status === 200) return hatayi('Bu adreste sitede zaten bir sayfa var; başka bir adres yazın.'); } catch (_) { /* internet yoksa yayında yeniden denetlenir */ }
    if (!confirm(`${ad}: ${tl(f)} + KDV (müşteri ${tl(f * (1 + KDV))} görür). Doğru mu?`)) return;
    const nokta = (t) => (/[.!?]$/.test(t) ? t : t + '.');
    const bilgi = [{ b: 'Malzeme ve üretim', m: nokta(mz) + ' ' + HAZIR_SOZ.atolye }, { b: 'Ne zaman kargoda?', m: HAZIR_SOZ.kargo }, ...(tip ? [{ b: 'Kendi logonuzu basabilir miyiz?', m: HAZIR_SOZ.logo }] : []), { b: 'Farklı ölçü ve çok adet', m: HAZIR_SOZ.cok }];
    const u = { ad, tur: 'hazir', grup, birim: f, olcu, renkler: R, ...(tip ? { icerik_tip: tip } : { icerik: false }), max_adet: 20, aciklama: ac, chips: [olcu.split(/[;(]|,(?!\d)/)[0].trim(), HAZIR_GRUPLAR[grup][1], '3 iş günü içinde kargoda'], bilgi };
    const g = `/img/yuklenen/urunler/istanbulprintlab-${kod}-${Date.now().toString(36)}.jpg`, id = 'content/sayfalar/' + kod + '.json';
    const veri = { yol: kod, seo_baslik: '', seo_aciklama: '', etiket: HAZIR_GRUPLAR[grup][1], baslik: ad, giris: ac, neden: [], fotolar: [{ gorsel: g, aciklama: ad, ...(fr ? { renk: fr } : {}) }], ozellikler: [], sss: bilgi.map((x) => ({ soru: x.b, cevap: x.m })) };
    try {
      await alanKaydet(sf, { yol: ['urunler', kod], ad: 'Yeni hazır ürün: ' + ad, tip: 'yapi' }, u);
      await taslakYaz([...D.islemler, { tur: 'yeniSayfa', album: id, veri, dosya: g }], { dosyaEkle: [[g, foto.blob]] });
    } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    D.onizleme[g] = URL.createObjectURL(foto.blob); taslakAlbumleri(D.albumler, 'yeniSayfa');
    p.remove(); bildir('Ürün taslağa eklendi — fotoğraf, renk ve ölçü ekleyebilirsiniz.', 3500); git({ ad: 'hazir', kod });
  };
}
const hazirSayfa = (kod) => alBul('content/sayfalar/' + kod + '.json');
const hazirKapak = (kod) => { const a = hazirSayfa(kod); const f = a && liste(gorunenAlbum(a))[0]; return f && f.gorsel ? resimAdresi(f.gorsel) : `${SITE}/img/urun/hazir/${kod}-360.webp`; };
const hazirBekleyen = (kod) => D.islemler.filter((i) => (i.album === 'siparisFiyat' && i.yol && i.yol[0] === 'urunler' && i.yol[1] === kod) || i.album === 'content/sayfalar/' + kod + '.json').length;
const hazirFiyatYazi = (u) => { const L = (u.olculer || []).map((o) => o.birim).filter((x) => typeof x === 'number'); const v = L.length ? Math.min(...L) : u.birim; return typeof v === 'number' ? 'KDV dahil ' + tl(v * (1 + KDV)) + (new Set(L).size > 1 ? '’den başlar' : '') : ''; };
function hazirlarEkrani() {
  const H = hazirlar(); if (!H.length) return git({ ad: 'ana' }, true);
  const ciz2 = (q) => {
    q = (q || '').toLocaleLowerCase('tr').trim(); const L = H.filter(([, u]) => !q || u.ad.toLocaleLowerCase('tr').includes(q));
    $('#hzl').innerHTML = L.map(([kod, u]) => { const b = hazirBekleyen(kod); const s = hazirSayfa(kod); const n = H.findIndex(([k]) => k === kod); return `<li class="kart-satir"><button class="satir" data-hazir="${kacir(kod)}"><img loading="lazy" src="${kacir(hazirKapak(kod))}" alt=""><span class="ad"><b>${kacir(u.ad)}</b><small>${hizmetKapali('/' + kod + '/') ? 'KAPALI · sitede görünmüyor' : (hazirYeniMi(kod) ? 'YENİ · henüz sitede değil · ' : '') + hazirFiyatYazi(u) + (s ? ' · ' + liste(gorunenAlbum(s)).length + ' fotoğraf' : '')}</small></span>${b ? `<span class="rozet">${b}</span>` : ''}</button><span class="oge-ok">${q ? '' : `<button data-hy="${n}" ${n === 0 ? 'disabled' : ''} aria-label="Yukarı">↑</button><button data-ha="${n}" ${n === H.length - 1 ? 'disabled' : ''} aria-label="Aşağı">↓</button>`}<button class="sira-no" data-hs="${kacir(kod)}" aria-label="Sırası ${n + 1}, değiştir">${n + 1}</button></span></li>`; }).join('') || '<li class="aciklama-not">Bulunamadı.</li>';
    const tasi = async (n, m) => { const Y = H.map(([k]) => k); [Y[n], Y[m]] = [Y[m], Y[n]]; const y0 = window.scrollY; try { await hazirSiraKaydet(Y); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } ciz(); window.scrollTo(0, y0); };
    kok.querySelectorAll('[data-hy]').forEach((x) => x.onclick = () => tasi(+x.dataset.hy, +x.dataset.hy - 1));
    kok.querySelectorAll('[data-ha]').forEach((x) => x.onclick = () => tasi(+x.dataset.ha, +x.dataset.ha + 1));
    kok.querySelectorAll('[data-hs]').forEach((x) => x.onclick = () => hazirSiraSor(x.dataset.hs));
    kok.querySelectorAll('[data-hazir]').forEach((x) => x.onclick = () => git({ ad: 'hazir', kod: x.dataset.hazir }));
    kok.querySelectorAll('#hzl img').forEach((im) => im.onerror = () => { im.onerror = null; im.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; });
  };
  kok.innerHTML = `${ustCubuk('Hazır ürünler', '/hazir-urunler/')}
    <div class="aciklama-not">${H.length} ürün. Fiyatını, rengini, ölçüsünü, fotoğraflarını ve yazılarını değiştirmek ya da ürünü kapatmak için dokunun. Oklarla ya da sıra numarasına dokunarak listedeki yerini değiştirin; kampanyalı ürün sitede her zaman en başta durur.</div>
    <button class="dugme ekle-dar" id="yeniHazir">+ Yeni hazır ürün</button>
    <input class="ara" id="hzara" type="search" placeholder="Hazır ürün ara"><ul class="liste" id="hzl"></ul>`;
  $('#geri').onclick = () => history.back(); $('#yeniHazir').onclick = yeniHazirUrunEkrani; $('#hzara').oninput = (e) => ciz2(e.target.value); ciz2(''); yayinCubugu();
}
function hazirUrunEkrani(kod) {
  const sf = sfAlbum(); const g = sf && gorunenAlbum(sf); const u = g && (g.veri.urunler || {})[kod]; if (!u || u.tur !== 'hazir') return git({ ad: 'hazirlar' }, true);
  const K = siparisKalemleri(g.veri).filter((x) => x.yol[1] === kod); const s = hazirSayfa(kod); const yeniUrun = hazirYeniMi(kod); const baska = hazirFiyatiBaskaYerde(u); const F = s ? liste(gorunenAlbum(s)) : [];
  const fotosuz = (u.renkler || []).length > 1 && F.some((f) => f.renk) ? u.renkler.filter((r) => !F.some((f) => f.renk === r)) : [];
  kok.innerHTML = `${ustCubuk(u.ad, yeniUrun ? '' : '/' + kod + '/')}
    <img class="onizleme kart-onizleme" src="${kacir(hazirKapak(kod))}" alt="">
    ${yeniUrun ? `<div class="degisiklik-kutu"><b>Bu ürün henüz sitede yok.</b> “Yayınla” ile birlikte açılır ve bütün dillere çevrilir.<button class="dugme tehlike tam ara-bosluk" id="hazirIptal">Bu yeni üründen vazgeç</button></div>` : hizmetDurumKutusu('/' + kod + '/')}
    <div class="bolum">${(u.olculer || []).length ? 'Ölçüler ve fiyatları' : 'Fiyat'}</div>
    ${K.length ? `<div class="aciklama-not">KDV hariç girilir; altında müşterinin gördüğü KDV dahil tutar yazar. Yurt dışı fiyatı otomatik hesaplanır.</div><ul class="liste">${K.map((k) => fiyatSatiri(sf, g, k)).join('')}</ul>` : `<ul class="liste">${anaSatir('Bu ürünün fiyatı “Diğer fiyatlar” ekranında', 'Açmak için dokunun', 'data-album="fiyatlar"', albumSay('fiyatlar'))}</ul>`}
    ${baska ? '' : `<button class="dugme ekle-dar" id="olcuAc">${(u.olculer || []).length ? 'Ölçü ekle, çıkar ya da sırala' : '+ Ölçü seçeneği ekle'}</button>`}
    ${(sf.veri.urunler || {})[kod] ? `<ul class="liste kartlar"><li><button class="metin-kart" id="kmpAc"><span class="mk-ad">Kampanya (indirim)</span><span class="mk-deger">${u.kampanya && kmpDurum(u.kampanya) !== 'bitti' ? `%${u.kampanya.oran} · ${gunYaz(u.kampanya.baslangic)} – ${gunYaz(u.kampanya.bitis)}` : 'Kampanya yok · eklemek için dokunun'}</span></button></li></ul>` : ''}
    <div class="bolum">Fotoğraflar</div>
    ${fotosuz.length ? `<div class="uyari kucuk-uyari">Fotoğrafı olmayan renk: <b>${kacir(fotosuz.join(', '))}</b>. Müşteri bu rengi seçince fotoğraf değişmez.</div>` : ''}
    ${s ? `<ul class="liste">${anaSatir('Fotoğraflar', F.length + ' fotoğraf · ekle, sırala, rengini seç, kaldır', `data-album="${kacir(s.id)}"`, D.islemler.filter((i) => i.album === s.id && i.gorsel).length)}</ul>` : ''}
    <div class="bolum">Seçenekler ve sipariş yazıları</div>
    <ul class="liste kartlar">${HAZIR_GRUPLAR[u.grup] ? `<li><button class="metin-kart" id="grupAc"><span class="mk-ad">Listedeki grubu</span><span class="mk-deger">${kacir(grupAdi(u.grup))}</span></button></li>` : ''}${urunMetinAlanlari(kod).filter((x) => yolAl(g.veri, x.yol) !== undefined).map((x) => alanKarti(sf, g, x)).join('')}</ul>
    ${s ? `<div class="bolum">Sayfa ve Google</div><ul class="liste">${anaSatir('Sayfa yazıları, sık sorulanlar, Google görünümü', kacir(s.sayfa), 'data-metin', albumSay(s.id))}</ul>` : ''}`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-sf]').forEach((x) => x.onclick = () => siparisFiyatDuzenle(JSON.parse(x.dataset.sf)));
  kok.querySelectorAll('[data-yol]').forEach((x) => x.onclick = () => { const df = yolDef(sf, JSON.parse(x.dataset.yol)); if (df) alanDuzenle(sf, df); });
  kok.querySelectorAll('[data-album]').forEach((x) => x.onclick = () => git({ ad: 'album', id: x.dataset.album }));
  kok.querySelectorAll('[data-metin]').forEach((x) => x.onclick = () => git({ ad: 'album', id: s.id, sekme: 'metin' }));
  if ($('#olcuAc')) $('#olcuAc').onclick = () => hazirOlcuDuzenle(kod);
  if ($('#grupAc')) $('#grupAc').onclick = () => hazirGrupSec(kod);
  if ($('#hazirIptal')) $('#hazirIptal').onclick = async () => { if (!confirm('Bu yeni ürün ve eklediğiniz fotoğraflar taslaktan silinsin mi?')) return; const i = D.islemler.find((x) => x.album === 'siparisFiyat' && x.yol && x.yol.length === 2 && x.yol[1] === kod); try { await islemGeriAl(i); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } git({ ad: 'hazirlar' }, true); };
  if ($('#kmpAc')) $('#kmpAc').onclick = () => kampanyaDuzenle(kod);
  const im = $('.kart-onizleme'); if (im) im.onerror = () => { im.onerror = null; im.classList.add('yok'); };
  hizmetDurumOlaylari(); yayinCubugu();
}
function urunEkrani(kod) {
  const { an, def, L } = urunKartlari(); const n = L.findIndex((d) => kartKey(d) === kod); const sf = sfAlbum();
  if (n < 0 && hazirlar().some(([k]) => k === kod)) return git({ ad: 'hazir', kod }, true);
  if (!an || n < 0 || !sf) return git({ ad: 'urunler' }, true);
  const d = L[n]; const sekme = d.tur === 'sayfa' ? 'kart' : (D.ekran.sekme || 'kart');
  const sayfaId = alBul('content/sayfalar/' + (URUN_SAYFASI[kod] || kod) + '.json') ? 'content/sayfalar/' + (URUN_SAYFASI[kod] || kod) + '.json' : 'content/hizmetler/' + kod + '.json';
  const sekmeler = d.tur === 'sayfa' ? [] : [['kart', 'Kart'], ['fiyat', 'Fiyatlar'], ['yazi', 'Sipariş paneli yazıları'], ...(alBul(sayfaId) ? [['sayfa', 'Tanıtım sayfası']] : [])];
  let govde = '';
  if (sekme === 'kart') {
    const bek = D.islemler.some((i) => i.album === 'anasayfa' && esit(i.yol, UD_YOL));
    govde = `<img class="onizleme kart-onizleme" src="${kacir(kartFoto(d))}" alt="">
      <ul class="liste kartlar">
        <li><button class="metin-kart" data-kart="gorsel"><span class="mk-ad">Kart fotoğrafı</span><span class="mk-deger">${d.gorsel ? 'Yüklediğiniz fotoğraf · değiştirmek için dokunun' : 'Sitedeki hazır fotoğraf · değiştirmek için dokunun'}</span></button></li>
        <li><button class="metin-kart" data-kart="gorsel_aciklama"><span class="mk-ad">Fotoğrafta ne var?</span><span class="mk-deger">${kacir(d.gorsel_aciklama || 'Boş (hazır açıklama kullanılır)')}</span></button></li>
        <li><button class="metin-kart" data-kart="ad"><span class="mk-ad">Kart yazısı (ürün adı)</span><span class="mk-deger">${kacir(d.ad)}</span></button></li>
        <li><button class="metin-kart" data-kart="goster"><span class="mk-ad">Ana sayfada göster</span><span class="mk-deger">${d.goster === false ? 'Kapalı — kart gizli' : 'Açık — kart görünüyor'}</span></button></li>
        ${d.tur === 'sayfa' ? `<li><button class="metin-kart" data-kart="alt_yazi"><span class="mk-ad">Kartın altındaki küçük yazı</span><span class="mk-deger">${kacir(d.alt_yazi || 'Teklifle fiyatlandırılır')}</span></button></li>
        <li><button class="metin-kart" data-kart="yol"><span class="mk-ad">Karta dokununca açılan sayfa</span><span class="mk-deger">${kacir(sayfaAdi(d.yol))}</span></button></li>` : ''}
      </ul>${d.tur === 'sayfa' ? '<button class="dugme tehlike ekle-dar ara-bosluk" id="kartSil">Bu kartı sil</button>' : !(sf.veri.urunler || {})[kod] ? '<button class="dugme tehlike ekle-dar ara-bosluk" id="urunIptal">Bu yeni ürünü iptal et</button>' : '<div class="aciklama-not">Bu kart bir fiyat hesaplayıcısına bağlı; silinmez, “Ana sayfada göster”i kapatarak siteden kaldırabilirsiniz.</div>'}${bek ? '<div class="aciklama-not">Ürün kartlarında yayın bekleyen değişiklik var.</div>' : ''}`;
  } else if (sekme === 'fiyat') {
    const g = gorunenAlbum(sf); const K = siparisKalemleri(sf.veri).filter((x) => x.yol[1] === kod);
    const u = (g.veri.urunler || {})[kod] || {};
    const yapiBekliyor = D.islemler.some((i) => i.album === 'siparisFiyat' && esit(i.yol, ['urunler', kod, 'malzemeler']));
    const malzemeli = Array.isArray(u.malzemeler) && (u.tur === 'rulo' || u.tur === 'duvar');
    govde = `<div class="aciklama-not">Fiyatlar KDV hariç girilir. Yurt dışı fiyatı otomatik hesaplanır (× ${String(g.veri.genel?.yurtdisi_carpan ?? 1.2).replace('.', ',')}, KDV yok).</div>
      ${yapiBekliyor ? '<div class="uyari kucuk-uyari">Malzemelerde yayın bekleyen değişiklik var; malzeme fiyatlarını “Malzemeleri düzenle” ekranından değiştirin.</div>' : ''}
      <ul class="liste">${K.filter((k) => !(yapiBekliyor && k.yol[2] === 'malzemeler')).map((k) => fiyatSatiri(sf, g, k)).join('')}</ul>
      ${(yapiBekliyor || !K.length) && malzemeli ? `<ul class="liste kartlar">${u.malzemeler.map((m) => `<li><button class="metin-kart" data-mz><span class="mk-ad">${kacir(m.ad)}</span><span class="mk-deger">${tl(m.m2)} / m² (KDV hariç)</span></button></li>`).join('')}</ul>` : ''}
      ${K.length || malzemeli ? '' : '<div class="aciklama-not">Bu ürünün fiyatları paket ya da özel kurallarla hesaplanıyor.</div>'}
      ${malzemeli ? `<button class="dugme ekle-dar ara-bosluk" id="malzemeler">Malzemeleri düzenle (ekle, sil, sırala, adlandır)</button>` : ''}
      ${(sf.veri.urunler || {})[kod] ? `<ul class="liste kartlar"><li><button class="metin-kart" id="kmpAc"><span class="mk-ad">Kampanya (indirim)</span><span class="mk-deger">${u.kampanya && kmpDurum(u.kampanya) !== 'bitti' ? `%${u.kampanya.oran} · ${gunYaz(u.kampanya.baslangic)} – ${gunYaz(u.kampanya.bitis)}` : 'Kampanya yok · eklemek için dokunun'}</span></button></li></ul>` : ''}
      ${u.tur === 'rulo' ? `<ul class="liste kartlar"><li><button class="metin-kart" id="lamAc"><span class="mk-ad">Laminasyon seçeneği</span><span class="mk-deger">${u.laminasyon ? 'Açık — müşteri mat ya da parlak laminasyon seçebilir' : 'Kapalı — laminasyon seçeneği yok'}</span></button></li></ul>` : ''}`;
  } else if (sekme === 'yazi') {
    const g = gorunenAlbum(sf);
    govde = `<div class="aciklama-not">Müşteri ana sayfada bu ürüne dokununca açılan, ölçü girip fiyat gördüğü paneldeki yazılar.</div><ul class="liste kartlar">${urunMetinAlanlari(kod).filter((x) => yolAl(sf.veri, x.yol) !== undefined).map((x) => alanKarti(sf, g, x)).join('')}</ul>`;
  } else {
    const al = alBul(sayfaId);
    govde = `<div class="aciklama-not">Bu ürünün Google’dan gelen ziyaretçiler için ayrıca uzun bir tanıtım sayfası var: ${kacir(al.sayfa)}</div><ul class="liste">${anaSatir(al.ad, 'Fotoğraflar, yazılar, sık sorulan sorular, Google görünümü', `data-album="${kacir(al.id)}"`, albumSay(al.id))}</ul>`;
  }
  kok.innerHTML = `${ustCubuk(d.ad, '/#hizli-siparis')}
    <div class="sekmeler izgara2" role="tablist">${sekmeler.map(([k2, ad]) => `<button role="tab" data-sekme="${k2}" class="${k2 === sekme ? 'secili' : ''}">${ad}</button>`).join('')}</div>${govde}`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-sekme]').forEach((x) => x.onclick = () => { D.ekran = { ...D.ekran, sekme: x.dataset.sekme }; history.replaceState(D.ekran, ''); ciz(); });
  kok.querySelectorAll('[data-sf]').forEach((x) => x.onclick = () => siparisFiyatDuzenle(JSON.parse(x.dataset.sf)));
  kok.querySelectorAll('[data-yol]').forEach((x) => x.onclick = () => { const al = alBul(x.dataset.al); const df = yolDef(al, JSON.parse(x.dataset.yol)); if (df) alanDuzenle(al, df); });
  kok.querySelectorAll('[data-album]').forEach((x) => x.onclick = () => git({ ad: 'album', id: x.dataset.album }));
  kok.querySelectorAll('[data-kart]').forEach((x) => x.onclick = () => kartAlaniDuzenle(kod, x.dataset.kart));
  if ($('#malzemeler')) $('#malzemeler').onclick = () => malzemeDuzenle(kod);
  kok.querySelectorAll('[data-mz]').forEach((b) => b.onclick = () => malzemeDuzenle(kod));
  if ($('#urunIptal')) $('#urunIptal').onclick = async () => {
    if (!confirm('“' + d.ad + '” yeni ürünü ve kartı taslaktan silinsin mi?')) return;
    const at = D.islemler.filter((i) => i.album === 'siparisFiyat' && i.yol[0] === 'urunler' && i.yol[1] === kod);
    try { await taslakYaz(D.islemler.filter((i) => !at.includes(i))); await alanKaydet(an, def, L.filter((x) => x.kod !== kod)); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    git({ ad: 'urunler' }, true);
  };
  if ($('#kmpAc')) $('#kmpAc').onclick = () => kampanyaDuzenle(kod);
  if ($('#lamAc')) $('#lamAc').onclick = async () => {
    const sf2 = sfAlbum(); const u = (gorunenAlbum(sf2).veri.urunler || {})[kod]; const def = { yol: ['urunler', kod, 'laminasyon'], ad: 'Laminasyon', tip: 'yapi' };
    const yeni = u.laminasyon ? null : (sf2.veri.urunler[kod]?.laminasyon || { secenekler: ['yok', 'mat', 'parlak'], carpan: 1.75 });
    if (!confirm(u.laminasyon ? 'Laminasyon seçeneği kapatılsın mı? Müşteri laminasyon seçemez.' : 'Laminasyon seçeneği açılsın mı? Ek ücret %75 olarak başlar; Fiyatlar listesinden değiştirebilirsiniz.')) return;
    try { await alanKaydet(sf2, def, yeni); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    bildir('Telefona kaydedildi — henüz sitede değil'); ciz();
  };
  if ($('#kartSil')) $('#kartSil').onclick = async () => {
    if (!confirm('“' + d.ad + '” kartı ana sayfadan silinsin mi? Gittiği sayfa silinmez.')) return;
    const Y = kopya(L); Y.splice(n, 1);
    try { await alanKaydet(an, def, Y); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    bildir('Kart silindi — yayınlayınca sitede kalkar'); git({ ad: 'urunler' }, true);
  };
  const im = $('.kart-onizleme'); if (im) im.onerror = () => { im.onerror = null; im.classList.add('yok'); };
  yayinCubugu();
}
// Tek ürün kartının bir alanı; kayıt bütün kart listesine yazılır (ana sayfadaki sıra korunur).
async function kartAlaniDuzenle(kod, k) {
  const { an, def, L } = urunKartlari(); const n = L.findIndex((d) => kartKey(d) === kod); if (n < 0) return;
  const kaydet = async (Y, coklu = []) => { try { await alanKaydet(an, def, Y, null, coklu); } catch (e) { hataPenceresi('Kaydedilemedi', e.message); return false; } bildir('Telefona kaydedildi — henüz sitede değil'); ciz(); return true; };
  if (k === 'goster') { const Y = kopya(L); Y[n].goster = Y[n].goster === false; return kaydet(Y); }
  if (k === 'gorsel') {
    const p = perde(`<h2>Kart fotoğrafı</h2><img class="onizleme" src="${kacir(kartFoto(L[n]))}" alt="">
      <div class="aciklama-not perde-not2">Dikey (3:4) fotoğraf en iyi sonucu verir. Fotoğraf telefonda küçültülür.</div>
      <button class="dugme ana tam" id="sec">Yeni fotoğraf seç</button>${L[n].gorsel && L[n].tur !== 'sayfa' ? '<button class="dugme tam ara-bosluk" id="hazir">Sitedeki hazır fotoğrafa dön</button>' : ''}<button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
    $('#vazgec', p).onclick = () => p.remove();
    if ($('#hazir', p)) $('#hazir', p).onclick = async () => { const Y = kopya(L); delete Y[n].gorsel; if (await kaydet(Y)) p.remove(); };
    $('#sec', p).onclick = () => {
      const inp = $('#dosya'); inp.value = ''; inp.multiple = false;
      inp.onchange = async () => {
        inp.multiple = true; const F = inp.files[0]; if (!F) return;
        const y = perde('<h2>Fotoğraf hazırlanıyor…</h2>', { kilitli: true });
        try {
          const h = await kucult(F);
          const yol = `/img/yuklenen/anasayfa/istanbulprintlab-kart-${slug(kod.replace(/^sayfa:/, ''))}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}.jpg`;
          D.onizleme[yol] = URL.createObjectURL(h.blob);
          const Y = kopya(L); Y[n].gorsel = yol; y.remove();
          if (await kaydet(Y, [[yol, h.blob]])) p.remove();
        } catch (e) { y.remove(); hataPenceresi('Fotoğraf eklenemedi', e.message); }
      };
      inp.click();
    };
    return;
  }
  if (k === 'yol') {
    const S2 = hizmetSecenekleri();
    const p = perde(`<h2>Karta dokununca açılan sayfa</h2><select class="duz" id="dg">${S2.map(([y, a]) => `<option value="${kacir(y)}" ${y === L[n].yol ? 'selected' : ''}>${kacir(a)}</option>`).join('')}</select>
      <button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
    $('#vazgec', p).onclick = () => p.remove();
    $('#kaydet', p).onclick = async () => { const Y = kopya(L); Y[n].yol = $('#dg', p).value; if (await kaydet(Y)) p.remove(); };
    return;
  }
  const ad = k === 'ad' ? 'Kart yazısı (ürün adı)' : k === 'alt_yazi' ? 'Kartın altındaki küçük yazı (örn. Teklifle fiyatlandırılır)' : 'Fotoğrafta ne var?';
  const p = perde(`<h2>${ad}</h2>${k === 'ad' ? CEVIRI_UYARI(an, { tip: 'satir' }) : ''}<input class="duz" id="dg" value="${kacir(L[n][k] || '')}"><div id="uy"></div>
    <button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  $('#kaydet', p).onclick = async () => {
    const v = $('#dg', p).value.replace(/[<>]/g, '').trim();
    if (k === 'ad' && !v) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Kart yazısı boş bırakılamaz.</div>'; return; }
    const Y = kopya(L); if (v) Y[n][k] = v; else delete Y[n][k];
    if (await kaydet(Y)) p.remove();
  };
}
function fiyatSatiri(al, g, k) {
  const v = yolAl(g.veri, k.yol); let e = yolAl(al.veri, k.yol);
  if (k.yol[2] === 'olculer') { const kd = (yolAl(g.veri, k.yol.slice(0, 4)) || {}).kod; const o = (yolAl(al.veri, k.yol.slice(0, 3)) || []).find((x) => x.kod === kd); e = o && o.birim; } // ölçü listesi değiştiyse sıraya değil ölçüye göre karşılaştır
  const degisti = v !== e;
  return `<li><button class="fiyat-satir" data-sf="${kacir(JSON.stringify(k.yol))}"><span class="fs-ad"><b>${kacir(k.ad)}</b><small>${kacir(k.birim)}</small></span>
    <span class="fs-tutar"><b>${sfYaz(k, v)}</b><small>${degisti && typeof e !== 'number' ? 'yayın bekliyor · KDV dahil ' + tl(v * (1 + KDV)) : degisti ? `yayın bekliyor · sitede ${sfYaz(k, e)}` : k.tip === 'tl' && (k.urun !== 'Genel' || k.yol[1] === 'asgari_baski') ? 'KDV dahil ' + tl(v * (1 + KDV)) : ''}</small></span></button></li>`;
}
function kurallarEkrani() {
  const al = sfAlbum(); if (!al) return git({ ad: 'ana' }, true);
  const g = gorunenAlbum(al); const K = siparisKalemleri(al.veri).filter((k) => k.urun === 'Genel');
  kok.innerHTML = `${ustCubuk('Fiyat ve sipariş kuralları', '')}
    <div class="aciklama-not">Bütün ürünler için geçerli kurallar. Değişiklik hesaplayıcılara, ödeme sayfasına ve sitedeki yazılara birlikte yansır. “Yayınla”ya basana kadar sitede görünmez.</div>
    <ul class="liste">${K.map((k) => fiyatSatiri(al, g, k)).join('')}</ul>
    <div class="aciklama-not">KDV oranı (%${Math.round((g.veri.genel?.kdv_orani ?? 0.2) * 100)}) yasal orandır, panelden değişmez. Sipariş panelindeki “Onaydan sonra 1–2 iş gününde kargoda” teslim süresi satırı şu an panelden değişmez.</div>`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-sf]').forEach((x) => x.onclick = () => siparisFiyatDuzenle(JSON.parse(x.dataset.sf)));
  yayinCubugu();
}
function sonCeviriler() {
  const al = alBul('ceviriler'); if (!al) return '';
  const V = gorunenAlbum(al).veri || {};
  const L = Object.keys(V).filter((k) => !k.startsWith('_')).reverse().slice(0, 40);
  if (!L.length) return '';
  return `<div class="bolum">Panelden yapılan çeviriler (son ${L.length})</div><div class="aciklama-not">Bir yazıya dokunun; 9 dildeki çevirisini görüp düzeltebilirsiniz. Elle düzelttiğiniz çevirinin üzerine bir daha yazılmaz.</div>
    <ul class="liste kartlar">${L.map((k) => `<li><button class="metin-kart" data-ceviri="${kacir(k)}"><span class="mk-ad">${(V[k]._elle || []).length ? 'Elle düzeltildi · ' : ''}İngilizcesi: ${kacir(sade(V[k].en || '—').slice(0, 60))}</span><span class="mk-deger">${kacir(sade(k).slice(0, 120))}</span></button></li>`).join('')}</ul>`;
}
function ceviriDuzenle(tr, odak) {
  const al = alBul('ceviriler'); const V = gorunenAlbum(al).veri || {}; const { _n: _sayi, ...sz } = GV_SOZLUK[tr] || {}; const e = { ...sz, ...(V[tr] || {}) };
  const enK = tr.startsWith('en:');
  const p = perde(`<h2>Çeviriler</h2><div class="aciklama-not perde-not2">${enK ? `<b>İngilizce kaynak:</b> ${kacir(tr.slice(3))}<br>Bu yazının Türkçe karşılığı yok; yabancı dil sayfaları İngilizcesinden çevrilmiştir. Değişiklik, bu yazının geçtiği bütün sayfalarda o dilde uygulanır.` : `<b>Türkçesi:</b> ${kacir(tr)}`}</div>
    ${DIL_ADLARI.filter(([k]) => k !== 'tr').map(([k, ad]) => `<label class="alan"><span>${ad}${(e._elle || []).includes(k) ? ' · elle düzeltildi' : ''}${((GV_SOZLUK[tr] || {})._n || {})[k] > 1 ? ' · ' + (GV_SOZLUK[tr]._n[k]) + ' sayfada değişir' : ''}</span><textarea class="duz" rows="2" data-dil="${k}" ${['ar', 'fa', 'ur'].includes(k) ? 'dir="rtl"' : ''}>${kacir(e[k] || '')}</textarea></label>`).join('')}
    <div class="aciklama-not perde-not2">Sayıları, ₺ işaretini, **kalın** işaretlerini ve [bağlantı](adres) biçimini ${enK ? 'İngilizcesindeki' : 'Türkçesindeki'} gibi bırakın.</div>
    <div id="cuy"></div><button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  if (odak) { const t = p.querySelector(`[data-dil="${odak}"]`); if (t) { t.closest('label').style.outline = '2px solid #B61D0F'; setTimeout(() => t.focus(), 50); } }
  $('#kaydet', p).onclick = async () => {
    const yeni = { ...e }; const elle = new Set(e._elle || []);
    for (const t of p.querySelectorAll('[data-dil]')) { const v = t.value.replace(/\r/g, '').trim(); if (v !== (e[t.dataset.dil] || '')) { if (!v) { $('#cuy', p).innerHTML = '<div class="hata-kutu bosluksuz">Çeviri boş bırakılamaz.</div>'; return; } yeni[t.dataset.dil] = v; elle.add(t.dataset.dil); } }
    const say = (x) => (String(x).match(/\d+/g) || []).join('|');
    const bozuk = [...elle].filter((d) => yeni[d] !== e[d] && say(yeni[d]).split('|').sort().join() !== say(tr).split('|').sort().join());
    if (bozuk.length) { $('#cuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${bozuk.map((d) => DIL_ADLARI.find((x) => x[0] === d)[1]).join(', ')}: sayılar ${enK ? 'İngilizcesindekiyle' : 'Türkçesindekiyle'} aynı olmalı.</div>`; return; }
    if (elle.size) yeni._elle = [...elle];
    try { await alanKaydet(al, { yol: [tr], ad: 'Çeviri', tip: 'satir' }, yeni); } catch (er) { return hataPenceresi('Kaydedilemedi', er.message); }
    p.remove(); bildir('Çeviri taslağa kaydedildi — yayınlayınca sitede değişir'); ciz();
  };
}
const DIL_ADLARI = [['tr', 'Türkçe'], ['en', 'İngilizce'], ['ru', 'Rusça'], ['ar', 'Arapça'], ['de', 'Almanca'], ['fr', 'Fransızca'], ['es', 'İspanyolca'], ['it', 'İtalyanca'], ['ur', 'Urduca'], ['fa', 'Farsça']];
let CEVIRI_DURUMU = null;
function dillerEkrani() {
  if (!CEVIRI_DURUMU) { fetch('/yonetim/ceviri-durumu.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((j) => { CEVIRI_DURUMU = j || {}; if (D.ekran.ad === 'diller') ciz(); }); }
  const C = CEVIRI_DURUMU || {};
  const say = (d) => (C.yeni && typeof C.yeni[d] === 'number' ? C.yeni[d] : null);
  const en = D.albumler.filter((a) => a.tur === 'sayfa' && a.en);
  kok.innerHTML = `${ustCubuk('Diller', '')}
    ${CEVIRI_HAZIR ? '<div class="durum iyi">✓ Otomatik çeviri açık. Türkçe değiştirdiğiniz ya da eklediğiniz her yazı, “Yayınla”da 9 dile çevrilip aynı yayında çıkar.</div>'
      : '<div class="aciklama-not">Siteniz 10 dilde yayında. Türkçe dışındaki diller Türkçe yazılardan çevrilir. Otomatik çeviri (Claude) henüz bağlı değil: bağlamak için Claude API anahtarının sitenin sunucu ayarlarına (Netlify) bir kez eklenmesi gerekir. Bağlanınca Türkçe değiştirdiğiniz her yazı yayında 9 dile çevrilir.</div>'}
    <ul class="liste">${DIL_ADLARI.map(([k, ad]) => `<li><a class="ak-alt" href="${SITE}/${k === 'tr' ? '' : k + '/'}" target="_blank" rel="noopener"><span><b>${ad}</b><small>${k === 'tr' ? 'Ana dil' : 'Yayında · ana sayfayı aç'}</small></span><span class="ok2">›</span></a></li>`).join('')}</ul>
    ${sonCeviriler()}
    <div class="bolum">Yabancı dillere özel bölümler</div>
    <div class="aciklama-not">Ülkelere göre kargo bölümü ve “İstanbul’a mı geliyorsunuz?” kartları yalnızca yabancı dil ana sayfalarında görünür. Bu yazılar 9 dilde hazırlandı; otomatik çeviri bağlanınca buradan Türkçe yazıp düzenleyebileceksiniz.</div>
    ${en.length ? `<div class="bolum">İngilizce ürün sayfaları</div><ul class="liste">${en.map(albumSatiri).join('')}</ul>` : ''}`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-ceviri]').forEach((x) => x.onclick = () => ceviriDuzenle(x.dataset.ceviri));
  kok.querySelectorAll('[data-album]').forEach((x) => x.onclick = () => git({ ad: 'album', id: x.dataset.album }));
  yayinCubugu();
}

function albumEkrani(id) {
  const al = D.albumler.find((a) => a.id === id); if (!al) return git({ ad: 'ana' }, true);
  const g = gorunenAlbum(al); const L = liste(g);
  const S = SEMA[al.tur];
  const sekmeler = [al.alan ? ['foto', 'Fotoğraflar'] : null, S ? ['metin', 'Metinler'] : null, S && S.google ? ['google', 'Google'] : null].filter(Boolean);
  const sekme = sekmeler.some(([k]) => k === D.ekran.sekme) ? D.ekran.sekme : sekmeler[0][0];
  let govde = '';
  if (sekme === 'foto') {
    const yeniler = new Set(D.islemler.filter((i) => i.album === id && i.tur === 'ekle').map((i) => i.gorsel));
    const ilkEtiket = al.tur === 'sayfa' ? 'Ana fotoğraf' : al.tur === 'projeler' ? 'İlk kart' : al.tur === 'galeri' ? 'Kapak' : '';
    const kapak = al.tur === 'vaka' ? g.veri.kapak : null;
    govde = `<div class="aciklama-not">${al.tur === 'sayfa' ? 'İlk fotoğraf sayfanın en üstünde büyük görünen ana fotoğraftır.' : al.tur === 'projeler' ? 'Her fotoğraf anasayfada bir proje kartıdır. Yeni eklenen en başa gelir.' : al.tur === 'galeri' ? 'Kategorinin fotoğrafları. İlk fotoğraf anasayfadaki kategori kartının kapağıdır.' : 'Vaka sayfasındaki “Uygulamadan kareler” bölümü.'} Düzenlemek için fotoğrafa dokunun.</div>
    <div class="izgara">${L.map((x, n) => !x.gorsel ? '' : `<button class="kare ${x.gizle ? 'soluk' : ''}" data-g="${kacir(x.gorsel)}">
        ${/\.mp4$/i.test(x.gorsel) ? `<video muted playsinline preload="metadata" src="${kacir(resimAdresi(x.gorsel))}"></video>` : `<img loading="lazy" src="${kacir(resimAdresi(x.gorsel))}" alt="">`}
        ${yeniler.has(x.gorsel) ? '<span class="etiket yeni">Yayında değil</span>' : x.gizle ? '<span class="etiket gizli">Gizli</span>' : (x.gorsel === kapak ? '<span class="etiket">Kapak</span>' : (n === 0 && ilkEtiket ? `<span class="etiket">${ilkEtiket}</span>` : ''))}
        ${x.renk ? `<span class="etiket renk-etiket">${kacir(x.renk)}</span>` : ''}
      </button>`).join('')}</div>
    ${L.length ? '' : '<div class="aciklama-not">Bu sayfada henüz fotoğraf yok. + düğmesiyle ekleyin.</div>'}
    <button class="fab" id="fab" aria-label="Bu sayfaya fotoğraf ekle">+ Fotoğraf ekle</button>`;
  } else if (sekme === 'metin') {
    const bu = D.islemler.filter((i) => i.album === id && (i.tur === 'alan' || i.tur === 'liste'));
    govde = (bu.length ? `<div class="degisiklik-kutu"><b>Bu sayfada ${bu.length} yazı değişikliği yayın bekliyor</b><ul class="metin-ozet">${bu.map((i) => `<li>${metinDegisikligiOzeti(i)}</li>`).join('')}</ul></div>` : '')
      + `<div class="aciklama-not">Sitede göründüğü sırayla. Değiştirmek için dokunun.</div>${metinSekmesi(al, g)}`;
  } else {
    govde = googleSekmesi(al, g);
  }
  kok.innerHTML = `<div class="ust"><button class="geri" id="geri" aria-label="Geri">‹</button><h1>${kacir(al.ad)}</h1>
      ${hizmetKapali(al.sayfa) || al.yeni ? '' : `<a class="dugme ust-baglanti" href="${kacir(siteYolu(al.sayfa))}" target="_blank" rel="noopener">Sayfayı aç</a>`}</div>
    ${al.yeni ? `<div class="degisiklik-kutu"><b>Bu sayfa henüz sitede yok.</b> “Yayınla” ile birlikte oluşturulur. ${al.tur === 'vaka' ? 'Metinler sekmesinden ihtiyaç, zorluk ve çözümü yazın; Fotoğraflar sekmesinden kareleri ekleyin.' : (al.tur === 'rehberSayfa' || al.tur === 'semtSayfa') ? 'Metinler sekmesinden bölümleri (ara başlık + yazı) ve sık sorulan soruları yazın; Fotoğraflar sekmesinden fotoğraf ekleyebilirsiniz.' : 'Metinler sekmesinden maddeleri, özellikleri ve sık sorulan soruları yazın; Fotoğraflar sekmesinden fotoğraf ekleyin.'}<button class="dugme tehlike tam ara-bosluk" id="vakaIptal">${al.tur === 'vaka' ? 'Bu yeni vakayı iptal et' : 'Bu yeni sayfayı iptal et'}</button></div>` : ''}
    ${hazirKod(al) ? `<button class="dugme ekle-dar ara-bosluk" id="hazirGit">Fiyat, renk ve ölçü ayarları ›</button>` : ''}
    ${kaldirilabilirMi(al) && !al.yeni ? hizmetDurumKutusu(al.sayfa) : ''}
    ${sekmeler.length > 1 ? `<div class="sekmeler" role="tablist">${sekmeler.map(([k, ad]) => `<button role="tab" data-sekme="${k}" aria-selected="${k === sekme}" class="${k === sekme ? 'secili' : ''}">${ad}</button>`).join('')}</div>` : ''}
    ${govde}`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-sekme]').forEach((b) => b.onclick = () => { D.ekran = { ...D.ekran, sekme: b.dataset.sekme }; history.replaceState(D.ekran, ''); ciz(); });
  if ($('#fab')) $('#fab').onclick = () => fotoSec(id);
  if ($('#hazirGit')) $('#hazirGit').onclick = () => git({ ad: 'hazir', kod: hazirKod(al) });
  if ($('#vakaIptal')) $('#vakaIptal').onclick = async () => {
    if (!confirm('Bu yeni sayfa ve içine eklediğiniz her şey taslaktan silinsin mi?')) return;
    const hi = D.islemler.find((i) => i.tur === 'yeniSayfa' && i.album === id && yeniHazirKodu(i));
    if (hi) { try { await islemGeriAl(hi); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } return git({ ad: 'hazirlar' }, true); }
    // Bu vakaya taşınmış fotoğraflar kaynak sayfalarında kalır.
    const at = D.islemler.filter((i) => i.album === id || i.tasiHedef === id);
    const dosyalar = at.flatMap((i) => [i.tur === 'ekle' && !i.tasindi ? i.gorsel : null, ...islemDosyalari(i)]).filter(Boolean);
    try { await taslakYaz(D.islemler.filter((i) => !at.includes(i)), { dosyaSil: dosyalar }); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    D.albumler = D.albumler.filter((a) => a.id !== id);
    if (al.tur === 'sayfa') { try { await yeniSayfaBaglantilariniSil(al.sayfa); } catch (_) {} }
    // Hesaplayıcılı yeni ürün: kopyalanan hesaplayıcı ve fiyatlı kartı da taslaktan çıkar
    const hk = al.veri && al.veri.hesap;
    if (hk) {
      try {
        const sf = sfAlbum(); const ui = D.islemler.filter((i) => sf && i.album === sf.id && i.yol && i.yol[0] === 'urunler' && i.yol[1] === hk);
        if (ui.length) await taslakYaz(D.islemler.filter((i) => !ui.includes(i)), {});
        const { an, def, L } = urunKartlari(); if (L.some((d) => d.kod === hk)) await alanKaydet(an, def, L.filter((d) => d.kod !== hk));
      } catch (_) {}
    }
    git({ ad: 'ana' }, true);
  };
  hizmetDurumOlaylari();
  kok.querySelectorAll('.kare').forEach((b) => b.onclick = () => fotoDetay(al, b.dataset.g));
  kok.querySelectorAll('.kare img').forEach((im) => im.onerror = () => { if (!im.dataset.yedek) { im.dataset.yedek = 1; im.src = `https://raw.githubusercontent.com/${REPO}/${DAL}/site${im.closest('.kare').dataset.g}`; } });
  kok.querySelectorAll('[data-yol]').forEach((b) => b.onclick = () => { const def = alanBul(al.tur, JSON.parse(b.dataset.yol)); if (def) alanDuzenle(al, def); });
  yayinCubugu();
}

function yayinCubugu() {
  const n = bekleyenSayisi();
  const eski = $('.yayin-cubugu'); if (eski) eski.remove();
  const gvk0 = $('#gv-kok'); if (gvk0) gvk0.style.bottom = '0px';
  document.documentElement.style.setProperty('--cubuk', '0px');
  if (!n) return;
  const c = document.createElement('div'); c.className = 'yayin-cubugu';
  c.innerHTML = (yayinKilitli() ? `<div class="bilgi"><b>${n} değişiklik bekliyor</b>Önceki yayın kontrol ediliyor</div>` : `<div class="bilgi"><b>${n} değişiklik hazır</b>Kaydedildi, henüz yayında değil</div>`) + `
    <button class="dugme yesil" id="yayinla">Gözden geçir ve yayınla</button>`;
  kok.appendChild(c);
  const gvk = $('#gv-kok'); if (gvk) gvk.style.bottom = c.offsetHeight + 'px';
  document.documentElement.style.setProperty('--cubuk', c.offsetHeight + 'px'); // “Fotoğraf ekle” düğmesi çubuğun altında kalmasın
  $('#yayinla').onclick = () => yayinKilitli() ? yayinla() : yayinOnay();
}

// Alttan açılan pencere. kilitli: işlem sürerken dışına dokunarak kapatılamaz.
const KAYITSIZ = 'Kaydedilmemiş değişiklik var. Kaydetmeden çıkılsın mı?';
function perde(icerik, { kapaninca, kilitli, tam } = {}) {
  const p = document.createElement('div'); p.className = 'perde' + (tam ? ' tam' : '');
  p.innerHTML = `<div class="sayfa" role="dialog" aria-modal="true"><div class="tutamak"></div>${icerik}</div>`;
  // Bir yazı alanına dokunulduysa, kaydetmeden kapatmadan önce sorulur.
  p.addEventListener('input', () => { p.dataset.kirli = '1'; });
  p.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#vazgec,#vz,#vvz'); if (b && p.dataset.kirli && !confirm(KAYITSIZ)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  p.onclick = (e) => { if (!kilitli && e.target === p) { if (p.dataset.kirli && !confirm(KAYITSIZ)) return; p.remove(); kapaninca && kapaninca(); } };
  document.body.appendChild(p);
  return p;
}
function hataPenceresi(baslik, mesaj, ek = '') {
  const p = perde(`<h2>${kacir(baslik)}</h2><div class="hata-kutu bosluksuz">${kacir(mesaj)}</div>${ek}<button class="dugme ana tam ara-bosluk" data-tamam>Tamam</button>`);
  $('[data-tamam]', p).onclick = () => p.remove();
  return p;
}

// ---------- fotoğraf ekleme akışı ----------
function fotoSec(albumId) {
  if (D.kayitHatasi) { hataPenceresi('Şu an fotoğraf eklenemiyor', 'Telefon hafızasına kayıt yapılamıyor. Önce bekleyen değişiklikleri yayınlayın ya da telefonda yer açın.'); return; }
  const inp = $('#dosya'); inp.value = '';
  inp.onchange = () => {
    const F = [...inp.files];
    if (!F.length) return;
    if (F.length > EN_FAZLA_SECIM) { hataPenceresi('Çok fazla fotoğraf', `Tek seferde en fazla ${EN_FAZLA_SECIM} fotoğraf seçebilirsiniz. Kalanları ikinci seferde ekleyin.`); return; }
    hedefSec(F, albumId);
  };
  inp.click();
}

function hedefSec(F, albumId) {
  if (albumId) return eklemeFormu(F, D.albumler.find((a) => a.id === albumId));
  const onceki = D.sonKullanilan.map((id) => D.albumler.find((a) => a.id === id)).filter((a) => a && a.alan);
  const satir = (a) => `<li><button class="satir" data-h="${kacir(a.id)}"><span class="ad"><b>${kacir(a.ad)}</b><small>${kacir(a.aciklama)}</small></span></button></li>`;
  const p = perde(`<h2>${F.length} fotoğraf · Nereye eklensin?</h2>
    <input class="ara perde-ara" id="hara" type="search" placeholder="Sayfa ara">
    <ul class="liste" id="hliste"></ul>`);
  const doldur = (q) => {
    q = (q || '').toLocaleLowerCase('tr');
    const tum = D.albumler.filter((a) => a.alan && (!q || a.ad.toLocaleLowerCase('tr').includes(q)));
    const ust = q ? [] : onceki;
    $('#hliste', p).innerHTML = (ust.length ? '<div class="bolum perde-bolum">Son kullanılanlar</div>' + ust.map(satir).join('') + '<div class="bolum perde-bolum">Tüm sayfalar</div>' : '') + tum.map(satir).join('');
    p.querySelectorAll('[data-h]').forEach((b) => b.onclick = () => { p.remove(); eklemeFormu(F, D.albumler.find((a) => a.id === b.dataset.h)); });
  };
  doldur(''); $('#hara', p).oninput = (e) => doldur(e.target.value);
}

// Hazır ürün sayfasının fotoğrafı: hangi renk/ölçü seçilince gösterilsin? (sayfada ilk eşleşen fotoğraf gelir)
function hazirKod(al) { const m = al && /^content\/sayfalar\/([a-z0-9-]+)\.json$/.exec(al.id || ''); const sf = sfAlbum(); const u = m && sf && (gorunenAlbum(sf).veri.urunler || {})[m[1]]; return u && u.tur === 'hazir' ? m[1] : null; }
function fotoSecenekHtml(al, x, ek) {
  const kod = hazirKod(al); if (!kod) return ''; const u = gorunenAlbum(sfAlbum()).veri.urunler[kod];
  const sec = (k, ad, L, v) => `<label class="alan"><span>${ad}</span><select class="duz" ${ek ? `data-n="${ek.n}" data-k="${k}"` : `id="f_${k}"`}><option value="">Belirtilmedi (hepsi)</option>${v && !L.some(([a]) => a === v) ? `<option value="${kacir(v)}" selected>${kacir(v)} (artık listede yok)</option>` : ''}${L.map(([a, b]) => `<option value="${kacir(a)}" ${a === v ? 'selected' : ''}>${kacir(b)}</option>`).join('')}</select></label>`;
  return ((u.renkler || []).length > 1 ? sec('renk', 'Hangi renk? (müşteri bu rengi seçince bu fotoğraf gelir)', u.renkler.map((r) => [r, r]), (x || {}).renk) : '')
    + ((u.olculer || []).length > 1 ? sec('olcu', 'Hangi ölçü? (isteğe bağlı)', u.olculer.map((o) => [o.kod, [o.boy_ad, o.ad].filter(Boolean).join(' · ')]), (x || {}).olcu) : '');
}
async function eklemeFormu(F, al) {
  const p = perde(`<h2>Fotoğraflar hazırlanıyor…</h2><div class="ilerleme"><i id="ilr"></i></div><div class="aciklama-not perde-not" id="ilm"></div>`, { kilitli: true });
  const hazir = []; const hatalar = [];
  for (let n = 0; n < F.length; n++) {
    $('#ilm', p).textContent = (n + 1) + ' / ' + F.length;
    try { hazir.push(await kucult(F[n])); }
    catch (e) { hatalar.push((F[n].name || 'Fotoğraf') + ': ' + e.message); }
    $('#ilr', p).style.width = Math.round(((n + 1) / F.length) * 100) + '%';
  }
  p.remove();
  if (hatalar.length) hataPenceresi(hatalar.length + ' fotoğraf hazırlanamadı', hatalar.join('\n'), '<div class="aciklama-not perde-not2">Bu fotoğrafları iPhone ayarlarında Kamera → Biçimler → “En Uyumlu” seçerek yeniden çekebilir ya da ekran görüntüsünü ekleyebilirsiniz.</div>');
  if (!hazir.length) return;
  for (const h of hazir) h.url = URL.createObjectURL(h.blob);
  const birak = () => hazir.forEach((h) => URL.revokeObjectURL(h.url));
  const proje = al.tur === 'projeler';
  const kart = (h, n) => `<div class="ekle-kart">
    <img class="onizleme" src="${h.url}" alt="">
    ${proje ? `<label class="alan"><span>Başlık (firma / proje) — zorunlu</span><input data-n="${n}" data-k="baslik" placeholder="Örn. Antre Gourmet"></label>
               <label class="alan"><span>Ne yapıldı? (isteğe bağlı)</span><input data-n="${n}" data-k="kisa" placeholder="Örn. Cam vitrine folyo kesim yazı"></label>`
            : `<label class="alan"><span>Fotoğrafta ne var? (isteğe bağlı)</span><input data-n="${n}" data-k="aciklama" placeholder="Örn. Mağaza camına uygulanmış logo sticker"></label>${fotoSecenekHtml(al, null, { n })}`}
  </div>`;
  const f = perde(`<h2>${kacir(al.ad)}</h2>
    <div class="aciklama-not perde-not">${proje ? 'Her fotoğraf anasayfada bir proje kartı olur.' : 'Kısa bir açıklama Google’da bulunmanıza yardım eder. Boş bırakırsanız sayfa adı kullanılır.'}</div>
    ${hazir.map(kart).join('')}
    <button class="dugme ana tam" id="hazir">${hazir.length > 1 ? hazir.length + ' fotoğrafı ekle' : 'Ekle'}</button>
    <button class="dugme tam ara-bosluk" id="iptal">Vazgeç</button>`, { kapaninca: birak });
  $('#iptal', f).onclick = () => { birak(); f.remove(); };
  $('#hazir', f).onclick = async () => {
    const deger = (n, k) => ($(`[data-n="${n}"][data-k="${k}"]`, f)?.value || '').trim();
    if (proje && hazir.some((_, n) => !deger(n, 'baslik'))) { bildir('Her proje kartı için bir başlık yazın.'); return; }
    const damga = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const yeni = []; const dosyalar = []; const onz = {};
    for (let n = 0; n < hazir.length; n++) {
      const h = hazir[n];
      const ad = `${slug(proje ? deger(n, 'baslik') : al.ad)}-${damga}-${Math.random().toString(36).slice(2, 6)}.jpg`;
      const gorsel = `/img/yuklenen/${al.klasor}/${ad}`;
      dosyalar.push([gorsel, h.blob]); onz[gorsel] = h.url;
      const i = { tur: 'ekle', album: al.id, gorsel, taban: al.oid };
      if (proje) { i.baslik = deger(n, 'baslik'); i.kisa = deger(n, 'kisa'); i.alt = [i.baslik, i.kisa].filter(Boolean).join(' — '); }
      else { i.aciklama = deger(n, 'aciklama') || al.ad; for (const k of ['renk', 'olcu']) if (deger(n, k)) i[k] = deger(n, k); }
      yeni.push(i);
    }
    const onceki = D.sonKullanilan;
    D.sonKullanilan = [al.id, ...onceki.filter((x) => x !== al.id)].slice(0, 5);
    try { await taslakYaz([...D.islemler, ...yeni], { dosyaEkle: dosyalar }); }
    catch (e) { D.sonKullanilan = onceki; birak(); f.remove(); hataPenceresi('Eklenemedi', e.message); ciz(); return; }
    Object.assign(D.onizleme, onz);
    f.remove();
    bildir(hazir.length + ' fotoğraf eklendi. Hazır olunca “Yayınla”ya basın.', 3500);
    git({ ad: 'album', id: al.id });
  };
}

// ---------- fotoğraf düzenleme ----------
function fotoDetay(al, gorsel) {
  const g = gorunenAlbum(al); const L = liste(g); const n = L.findIndex((x) => x.gorsel === gorsel); const x = L[n];
  if (!x) return;
  const proje = al.tur === 'projeler';
  const p = perde(`<img class="onizleme" src="${kacir(resimAdresi(gorsel))}" alt="">
    ${proje ? `<label class="alan"><span>Başlık</span><input id="d1" value="${kacir(x.baslik)}"></label>
               <label class="alan"><span>Ne yapıldı?</span><input id="d2" value="${kacir(x.aciklama)}"></label>
               <label class="alan"><span>Küçük etiket (başlığın üstünde) — hazır seçimlere dokunarak ekleyin, en fazla 3</span><input id="d3" value="${kacir(x.etiket || '')}" placeholder="Örn. Perakende · Cephe"></label>
               <div class="secenekler cipler">${['Cephe', 'Tabela', 'Mağaza', 'Ofis', 'AVM', 'Otel', 'Fuar', 'Cam filmi', 'Araç giydirme'].map((c) => `<button type="button" data-cip="${c}">${c}</button>`).join('')}</div>
               <label class="alan"><span>Karta tıklayınca</span><select class="duz" id="d4"><option value="">Teklif formu açılsın</option>${D.albumler.filter((a) => a.tur === 'vaka').map((a) => `<option value="${kacir(a.sayfa)}" ${a.sayfa === (x.baglanti || '') ? 'selected' : ''}>Vaka sayfası: ${kacir(a.ad)}</option>`).join('')}</select></label>`
            : `<label class="alan"><span>Fotoğrafta ne var?</span><input id="d1" value="${kacir(x.aciklama)}"></label>${fotoSecenekHtml(al, x)}`}
    <div class="dugmeler">
      <button class="dugme tam" id="kaydet">Yazıyı kaydet</button>
      <button class="dugme tam" id="basa" ${n === 0 ? 'disabled' : ''}>${al.tur === 'sayfa' ? 'Ana fotoğraf yap (en üste)' : 'En başa al'}</button>
      <button class="dugme" id="sol" ${n === 0 ? 'disabled' : ''}>◀ Bir öne</button>
      <button class="dugme" id="sag" ${n === L.length - 1 ? 'disabled' : ''}>Bir arkaya ▶</button>
      ${al.tur === 'vaka' ? `<button class="dugme tam" id="kapak" ${g.veri.kapak === gorsel ? 'disabled' : ''}>Sayfanın kapak fotoğrafı yap</button>` : ''}
      <button class="dugme tam" id="tasi">Başka sayfaya taşı</button>
      ${proje ? `<button class="dugme tam" id="gizle">${x.gizle ? 'Anasayfada tekrar göster' : 'Anasayfada geçici gizle'}</button>` : ''}
      <button class="dugme tehlike tam" id="kaldir">Sayfadan kaldır</button>
    </div>`);
  const ekle = async (i, mesaj) => {
    try { await taslakYaz([...D.islemler, { album: al.id, gorsel, taban: al.oid, ...i }]); }
    catch (e) { p.remove(); hataPenceresi('Kaydedilemedi', e.message); return ciz(); }
    p.remove(); if (mesaj) bildir(mesaj); ciz();
  };
  p.querySelectorAll('[data-cip]').forEach((b) => b.onclick = () => { const e = $('#d3', p); const L = e.value.split('·').map((t) => t.trim()).filter(Boolean); if (!L.includes(b.dataset.cip)) L.push(b.dataset.cip); e.value = L.slice(-3).join(' · '); });
  $('#kaydet', p).onclick = () => proje ? ekle({ tur: 'duzenle', baslik: $('#d1', p).value.trim(), kisa: $('#d2', p).value.trim(), etiket: $('#d3', p).value.trim().slice(0, 60), baglanti: $('#d4', p).value }, 'Kaydedildi') : ekle({ tur: 'duzenle', aciklama: $('#d1', p).value.trim(), ...($('#f_renk', p) ? { renk: $('#f_renk', p).value } : {}), ...($('#f_olcu', p) ? { olcu: $('#f_olcu', p).value } : {}) }, 'Kaydedildi');
  $('#basa', p).onclick = () => ekle({ tur: 'basa' });
  $('#sol', p).onclick = () => ekle({ tur: 'tasi', yon: -1 });
  $('#sag', p).onclick = () => ekle({ tur: 'tasi', yon: 1 });
  if ($('#kapak', p)) $('#kapak', p).onclick = () => ekle({ tur: 'kapak' }, 'Kapak olarak işaretlendi');
  if ($('#gizle', p)) $('#gizle', p).onclick = () => ekle({ tur: 'gizle', deger: !x.gizle });
  $('#tasi', p).onclick = () => {
    if (al.tur === 'vaka' && g.veri.kapak === gorsel) return hataPenceresi('Kapak fotoğrafı taşınamaz', 'Bu fotoğraf vaka sayfasının kapağı. Önce başka bir fotoğrafı kapak yapın, sonra taşıyın.');
    if (D.islemler.some((i) => i.album === al.id && i.tur === 'ekle' && i.gorsel === gorsel)) return hataPenceresi('Henüz taşınamaz', 'Bu fotoğraf henüz sitede değil. Taşımak yerine bu sayfadan kaldırıp istediğiniz sayfaya yeniden ekleyin.');
    const hedefler = D.albumler.filter((a) => a.alan && a.id !== al.id && !a.en);
    const p2 = perde(`<h2>Hangi sayfaya taşınsın?</h2><div class="aciklama-not perde-not2">Fotoğraf bu sayfadan kaldırılıp seçtiğiniz sayfanın sonuna eklenir. Yayınlayana kadar sitede bir şey değişmez.</div>
      <ul class="liste">${hedefler.map((a) => `<li><button class="satir" data-hedef="${kacir(a.id)}"><span class="ad"><b>${kacir(a.ad)}</b><small>${kacir(a.aciklama)}</small></span></button></li>`).join('')}</ul>
      <button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
    $('#vz', p2).onclick = () => p2.remove();
    p2.querySelectorAll('[data-hedef]').forEach((b) => b.onclick = async () => {
      const h = D.albumler.find((a) => a.id === b.dataset.hedef); if (!h) return;
      if (liste(gorunenAlbum(h)).some((y) => y.gorsel === gorsel)) return hataPenceresi('Taşınamadı', 'Bu fotoğraf o sayfada zaten var.');
      const yazi = proje ? [x.baslik, x.aciklama].filter(Boolean).join(' — ') : x.aciklama;
      const ek = { tur: 'ekle', album: h.id, gorsel, taban: h.oid, tasindi: true, kaynak: al.id };
      if (h.tur === 'projeler') { ek.baslik = proje ? x.baslik : (x.aciklama || al.ad).slice(0, 80); ek.kisa = proje ? x.aciklama : ''; ek.alt = [ek.baslik, ek.kisa].filter(Boolean).join(' — '); } else ek.aciklama = yazi || h.ad;
      try { await taslakYaz([...D.islemler, { album: al.id, gorsel, taban: al.oid, tur: 'kaldir', tasiHedef: h.id }, ek]); }
      catch (e) { p2.remove(); p.remove(); hataPenceresi('Kaydedilemedi', e.message); return ciz(); }
      p2.remove(); p.remove(); bildir(`Taşındı: ${h.ad} — henüz sitede değil.`, 3500); ciz();
    });
  };
  $('#kaldir', p).onclick = async () => {
    if (!confirm('Bu fotoğraf sayfadan kaldırılsın mı? (Dosya arşivde kalır, istenirse geri eklenebilir.)')) return;
    // Henüz yayınlanmamış yeni bir fotoğrafsa taslaktan tamamen çıkar. Taşınmış bir fotoğrafsa taşıma bütünüyle geri alınır.
    const yeni = D.islemler.find((i) => i.album === al.id && i.tur === 'ekle' && i.gorsel === gorsel);
    if (yeni) {
      const at = (i) => (i.album === al.id && i.gorsel === gorsel) || (yeni.tasindi && i.album === yeni.kaynak && i.tur === 'kaldir' && i.gorsel === gorsel && i.tasiHedef === al.id);
      try { await taslakYaz(D.islemler.filter((i) => !at(i)), { dosyaSil: yeni.tasindi ? [] : [gorsel] }); }
      catch (e) { p.remove(); hataPenceresi('Kaydedilemedi', e.message); return ciz(); }
      p.remove(); return ciz();
    }
    ekle({ tur: 'kaldir' }, 'Kaldırıldı');
  };
}

// ---------- metinler ve Google görünümü ----------
const esit = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function yolAl(o, yol) { return yol.reduce((x, k) => (x == null ? undefined : x[k]), o); }
function yolKoy(o, yol, v) {
  let x = o;
  for (let n = 0; n < yol.length - 1; n++) { if (x[yol[n]] == null || typeof x[yol[n]] !== 'object') x[yol[n]] = {}; x = x[yol[n]]; }
  x[yol[yol.length - 1]] = v;
}
const kopya = (v) => JSON.parse(JSON.stringify(v ?? null));

// Sayfa türlerine göre düzenlenebilir alanlar (sitede göründükleri sırayla).
const SEMA = {
  sayfa: {
    metin: [
      { yol: ['etiket'], ad: 'Küçük üst yazı', tip: 'satir', ipucu: 'Başlığın üstündeki küçük gri yazı. Örn: Küçük format · İç ve dış mekan' },
      { yol: ['baslik'], ad: 'Sayfa başlığı', tip: 'satir', zorunlu: true, ipucu: 'Sayfanın en büyük başlığı.' },
      { yol: ['giris'], ad: 'Giriş yazısı', tip: 'paragraf', ipucu: 'Başlığın altındaki tanıtım paragrafı.' },
      { yol: ['neden'], ad: 'Ürün avantajları', tip: 'liste', oge: 'metin', ogeAd: 'Madde' },
      { yol: ['ozellikler'], ad: 'Teknik özellikler', tip: 'liste', oge: 'cift', ogeAd: 'Özellik', alanlar: [['ad', 'Özellik adı (örn. Malzeme)'], ['deger', 'Değeri']] },
      { yol: ['sss'], ad: 'Sık sorulan sorular', tip: 'liste', oge: 'sss', ogeAd: 'Soru' },
    ],
    google: true,
  },
  rehberSayfa: {
    metin: [
      { yol: ['baslik'], ad: 'Sayfa başlığı', tip: 'satir', zorunlu: true, ipucu: 'Sayfanın en büyük başlığı.' },
      { yol: ['giris'], ad: 'Giriş yazısı', tip: 'paragraf', ipucu: 'Başlığın altındaki ilk paragraf.' },
      { yol: ['bolumler'], ad: 'Bölümler (ara başlık + yazı)', tip: 'liste', oge: 'cift', ogeAd: 'Bölüm', alanlar: [['baslik', 'Ara başlık'], ['yazi', 'Yazı (paragrafları boş satırla ayırın)']] },
      { yol: ['sss'], ad: 'Sık sorulan sorular', tip: 'liste', oge: 'sss', ogeAd: 'Soru' },
    ],
    google: true,
  },
  semtSayfa: {
    metin: [
      { yol: ['ilce'], ad: 'İlçe ya da semt adı', tip: 'satir', ipucu: 'Listede ve sayfa yolunda görünen kısa ad. Örn: Üsküdar' },
      { yol: ['kisa'], ad: 'Listede adın yanındaki kısa yazı', tip: 'satir', ipucu: 'Örn: Çarşı, kafe ve ofisler' },
      { yol: ['baslik'], ad: 'Sayfa başlığı', tip: 'satir', zorunlu: true, ipucu: 'Sayfanın en büyük başlığı.' },
      { yol: ['giris'], ad: 'Giriş yazısı', tip: 'paragraf', ipucu: 'Başlığın altındaki ilk paragraf.' },
      { yol: ['bolumler'], ad: 'Bölümler (ara başlık + yazı)', tip: 'liste', oge: 'cift', ogeAd: 'Bölüm', alanlar: [['baslik', 'Ara başlık'], ['yazi', 'Yazı (paragrafları boş satırla ayırın)']] },
      { yol: ['sss'], ad: 'Sık sorulan sorular', tip: 'liste', oge: 'sss', ogeAd: 'Soru' },
    ],
    google: true,
  },
  vaka: {
    metin: [
      { yol: ['firma'], ad: 'Firma adı', tip: 'satir', zorunlu: true },
      { yol: ['etiket'], ad: 'Küçük üst yazı', tip: 'satir' },
      { yol: ['baslik'], ad: 'Sayfa başlığı', tip: 'satir', zorunlu: true },
      { yol: ['ihtiyac'], ad: 'Müşterinin ihtiyacı', tip: 'paragraf' },
      { yol: ['zorluk'], ad: 'İşin zorluğu', tip: 'paragraf' },
      { yol: ['cozum'], ad: 'Çözümümüz (maddeler)', tip: 'liste', oge: 'metin', ogeAd: 'Madde' },
      { yol: ['bilgiler'], ad: 'Proje bilgileri', tip: 'liste', oge: 'cift', ogeAd: 'Bilgi', alanlar: [['ad', 'Bilgi adı (örn. Müşteri)'], ['deger', 'Değeri']] },
    ],
    google: true,
  },
  anasayfa: {
    metin: [
      // Yeni ana sayfa (yeni düzen, 17 Ara 2026): bütün bölümler content/anasayfa.json → yeni_ana
      { yol: ['yeni_ana', 'slaytlar'], ad: 'En üstteki kayan bölüm (slaytlar)', tip: 'liste', oge: 'kart', ogeAd: 'Slayt', baslikAlan: 'baslik',
        ipucu: 'Videolu slaytta sol fotoğraf videonun kapağıdır, sağ fotoğraf telefondaki kapağıdır; videonun kendisi “Sayfa ayarları › En üstteki video” bölümünden değişir. Diğer slaytlarda iki fotoğraf yan yana görünür (telefonda biri).',
        alanlar: [['gorsel', 'Sol fotoğraf', 'gorsel'], ['gorsel2', 'Sağ fotoğraf', 'gorsel'], ['baslik', 'Başlık', 'satir', true], ['metin', 'Kısa yazı', 'uzun'],
          ['dugme', 'Düğme yazısı', 'satir'], ['adres', 'Düğmeye basınca gidilecek adres (ör. /baski/)', 'adres'], ['goster', 'Sitede göster', 'anahtar']] },
      { yol: ['yeni_ana', 'one_cikan_baslik'], ad: 'Öne çıkan baskılar başlığı', tip: 'satir' },
      { yol: ['yeni_ana', 'hazir_baslik'], ad: 'Hazır tabelalar başlığı', tip: 'satir' },
      { yol: ['yeni_ana', 'tumunu_gor'], ad: '“Tümünü gör” bağlantı yazısı', tip: 'satir' },
      { yol: ['yeni_ana', 'kisa_baslik'], ad: 'Kısa tanıtım başlığı', tip: 'satir' },
      { yol: ['yeni_ana', 'kisa_metin'], ad: 'Kısa tanıtım yazısı', tip: 'paragraf' },
      { yol: ['yeni_ana', 'iki_kart'], ad: 'İki büyük fotoğraflı bağlantı', tip: 'liste', oge: 'kart', ogeAd: 'Kart', baslikAlan: 'yazi',
        alanlar: [['gorsel', 'Fotoğraf', 'gorsel'], ['yazi', 'Fotoğrafın üstündeki yazı', 'satir', true], ['adres', 'Basınca gidilecek adres', 'adres'], ['goster', 'Sitede göster', 'anahtar']] },
      { yol: ['yeni_ana', 'bolum1', 'gorsel'], ad: 'Mürekkep bölümü: fotoğraf', tip: 'gorsel', klasor: 'anasayfa' },
      { yol: ['yeni_ana', 'bolum1', 'gorsel_aciklama'], ad: 'Mürekkep bölümü: fotoğraf açıklaması', tip: 'satir' },
      { yol: ['yeni_ana', 'bolum1', 'baslik'], ad: 'Mürekkep bölümü: başlık', tip: 'satir' },
      { yol: ['yeni_ana', 'bolum1', 'metin'], ad: 'Mürekkep bölümü: yazı', tip: 'paragraf' },
      { yol: ['yeni_ana', 'bolum1', 'metin2'], ad: 'Mürekkep bölümü: ikinci satır (bağlantı)', tip: 'paragraf' },
      { yol: ['yeni_ana', 'atolye_video', 'kapak'], ad: 'Atölye videosu: kapak fotoğrafı', tip: 'gorsel', klasor: 'anasayfa' },
      { yol: ['yeni_ana', 'atolye_video', 'goster'], ad: 'Atölye videosunu göster', tip: 'anahtar' },
      { yol: ['yeni_ana', 'bolum2', 'gorsel'], ad: 'Atölyemizden bölümü: fotoğraf', tip: 'gorsel', klasor: 'anasayfa' },
      { yol: ['yeni_ana', 'bolum2', 'gorsel_aciklama'], ad: 'Atölyemizden bölümü: fotoğraf açıklaması', tip: 'satir' },
      { yol: ['yeni_ana', 'bolum2', 'baslik'], ad: 'Atölyemizden bölümü: başlık', tip: 'satir' },
      { yol: ['yeni_ana', 'bolum2', 'metin'], ad: 'Atölyemizden bölümü: yazı', tip: 'paragraf' },
      { yol: ['yeni_ana', 'bolum2', 'metin2'], ad: 'Atölyemizden bölümü: ikinci satır', tip: 'paragraf' },
      { yol: ['yeni_ana', 'seo_metin'], ad: 'Alttaki tanıtım yazısı', tip: 'paragraf' },
      { yol: ['yeni_ana', 'seo_devam'], ad: 'Alttaki tanıtım yazısı (Devamını göster)', tip: 'paragraf' },
      { yol: ['ust_baslik'], ad: 'Üst yazı', tip: 'satir' },
      { yol: ['buyuk_baslik'], ad: 'Büyük başlık (satır satır)', tip: 'liste', oge: 'metin', ogeAd: 'Satır', enAz: 1 },
      { yol: ['giris'], ad: 'Giriş yazısı', tip: 'paragraf' },
      { yol: ['hiz_notu'], ad: 'Giriş yazısının altındaki kısa not satırı', tip: 'paragraf' },
      { yol: ['urun_dugmeleri'], ad: 'Ürün kartları', tip: 'liste', oge: 'kart', ogeAd: 'Düğme', sabit: true, baslikAlan: 'ad',
        ipucu: 'Sıralayabilir, adını değiştirebilir, gizleyebilirsiniz. Yeni düğme fiyat hesaplayıcısı gerektirdiği için buradan eklenemez. Fiyatlar otomatik gelir.',
        alanlar: [['ad', 'Kart yazısı (ürün adı)', 'satir', true], ['goster', 'Ana sayfada göster', 'anahtar'], ['gorsel', 'Kart fotoğrafı (boşsa sitedeki hazır fotoğraf kullanılır)', 'gorsel', false, true], ['gorsel_aciklama', 'Fotoğrafta ne var? (Google ve görme engelli ziyaretçiler için)', 'satir']] },
      { yol: ['one_cikanlar'], ad: 'Öne çıkan ürünlerimiz', tip: 'liste', oge: 'kart', ogeAd: 'Ürün kartı', baslikAlan: 'baslik',
        alanlar: [['gorsel', 'Fotoğraf', 'gorsel'], ['gorsel_aciklama', 'Fotoğraf açıklaması', 'satir'], ['ust_yazi', 'Üst etiket (ör. Sezon ürünü)', 'satir'], ['baslik', 'Ürün adı', 'satir', true],
          ['aciklama', 'Kısa açıklama', 'uzun'], ['fiyat', 'Fiyat satırı', 'uzun'], ['dugme', 'Düğme yazısı', 'satir'], ['baglanti', 'Düğmeye basınca gidilecek adres (ör. /roll-up-baski/)', 'adres'], ['goster', 'Ana sayfada göster', 'anahtar']] },
      { yol: ['ne_yapiyoruz'], ad: 'Ne yapıyoruz (hizmet kartları)', tip: 'liste', oge: 'kart', ogeAd: 'Hizmet kartı', baslikAlan: 'baslik',
        alanlar: [['gorsel', 'Kapak fotoğrafı', 'gorsel'], ['gorsel_aciklama', 'Fotoğraf açıklaması', 'satir'], ['baslik', 'Hizmet adı', 'satir', true], ['aciklama', 'Kısa açıklama', 'uzun'],
          ['etiket', 'Etiket (ör. Teklif ile)', 'satir'], ['baglanti', 'Karta basınca gidilecek adres (ör. /folyo-kaplama/)', 'adres'], ['goster', 'Ana sayfada göster', 'anahtar']] },
      { yol: ['referanslar'], ad: 'Referanslarımız (isimler)', tip: 'liste', oge: 'metin', ogeAd: 'Referans' },
      { yol: ['hakkimizda_kisa'], ad: 'Kısa hakkımızda yazısı', tip: 'paragraf' },
      { yol: ['sss'], ad: 'Sık sorulan sorular', tip: 'liste', oge: 'sss', ogeAd: 'Soru' },
    ],
    donemsel: [
      { baslik: 'Yılbaşı kutusu', alanlar: [
        { yol: ['yilbasi', 'goster'], ad: 'Ana sayfada göster', tip: 'anahtar', ipucu: 'Kampanyanın tamamını kapatmak için aşağıdaki düğmeyi kullanın.' },
        { yol: ['yilbasi', 'gorsel'], ad: 'Fotoğraf', tip: 'gorsel', klasor: 'anasayfa' },
        { yol: ['yilbasi', 'gorsel_aciklama'], ad: 'Fotoğraf açıklaması', tip: 'satir', ipucu: 'Fotoğrafta ne görünüyor? Google ve görme engelli ziyaretçiler için.' },
        { yol: ['yilbasi', 'ust_yazi'], ad: 'Üst yazı', tip: 'satir' },
        { yol: ['yilbasi', 'baslik'], ad: 'Başlık', tip: 'satir' },
        { yol: ['yilbasi', 'maddeler'], ad: 'Maddeler', tip: 'liste', oge: 'metin', ogeAd: 'Madde' },
      ] },
      { baslik: 'Cam filmi kutusu (şu an anasayfada gizli)', alanlar: [
        { yol: ['cam_filmi', 'ust_yazi'], ad: 'Üst yazı', tip: 'satir' },
        { yol: ['cam_filmi', 'baslik'], ad: 'Başlık', tip: 'satir' },
        { yol: ['cam_filmi', 'giris'], ad: 'Yazı', tip: 'paragraf' },
      ] },
    ],
    google: true,
  },
  galeri: {
    metin: [
      { yol: ['baslik'], ad: 'Kategori adı', tip: 'satir', zorunlu: true },
      { yol: ['giris'], ad: 'Kısa açıklama', tip: 'paragraf' },
    ],
  },
  iletisim: { metin: [], google: false }, // alanlar ILETISIM_ALANLARI'nda (aşağıda)
  durum: { metin: [{ yol: ['kapali'], ad: 'Kapalı hizmetler', tip: 'liste', oge: 'metin', ogeAd: 'Sayfa' }] },
  duzen: { metin: [], google: false },
  yonlendirmeler: { metin: [
      { yol: ['kurallar'], ad: 'Yönlendirmeler', tip: 'liste', oge: 'kart', ogeAd: 'Yönlendirme', baslikAlan: 'eski', ozet: (o) => o.eski + ' → ' + o.yeni + (o.kalici === false ? ' · geçici' : ''),
        alanlar: [['eski', 'Eski adres (örn. /eski-sayfa/ ya da https://www.istanbulprintlab.com/eski-sayfa/)', 'adres'], ['yeni', 'Gideceği adres (örn. /sticker-baski/)', 'adres'], ['kalici', 'Kalıcı yönlendirme (eski adres bir daha kullanılmayacaksa açık bırakın; geçiciyse kapatın)', 'anahtar']],
        dogrula: yonlendirmeDogrula },
    ] },
  yabanci: { metin: [
      { yol: ['kargo', 'goster'], ad: 'Ülkelere kargo bölümünü göster', tip: 'anahtar' },
      { yol: ['kargo', 'baslik'], ad: 'Kargo bölümü başlığı', tip: 'satir', zorunlu: true },
      { yol: ['kargo', 'giris'], ad: 'Kargo bölümü giriş yazısı', tip: 'paragraf', zorunlu: true },
      { yol: ['kargo', 'ulkeler'], ad: 'Ülkeler', tip: 'liste', oge: 'cift', ogeAd: 'Ülke', alanlar: [['ad', 'Ülke ya da bölge (örn. Almanya ve AB)'], ['metin', 'Bu ülke için not']] },
      { yol: ['kargo', 'not'], ad: 'Alt not', tip: 'paragraf' },
      { yol: ['turist', 'goster'], ad: '“İstanbul’a mı geliyorsunuz?” bölümünü göster', tip: 'anahtar' },
      { yol: ['turist', 'diller'], ad: 'Bu bölüm hangi dillerde görünsün', tip: 'diller' },
      { yol: ['turist', 'baslik'], ad: 'Bölüm başlığı', tip: 'satir', zorunlu: true },
      { yol: ['turist', 'giris'], ad: 'Giriş yazısı', tip: 'paragraf' },
      { yol: ['turist', 'dugme'], ad: 'Kart düğmesinin yazısı', tip: 'satir', zorunlu: true },
      { yol: ['turist', 'kartlar'], ad: 'Ürün kartları', tip: 'liste', oge: 'kart', ogeAd: 'Kart', baslikAlan: 'ad', alanlar: [['ad', 'Kart başlığı', 'satir'], ['metin', 'Kısa yazı', 'uzun'], ['urun', 'Düğme hangi ürünün fiyat hesaplayıcısına gitsin', 'secim']], secenek: () => Object.entries((gorunenAlbum(sfAlbum() || { veri: {} }).veri.urunler) || {}).map(([k, u]) => [k, u.ad]) },
    ] },
  gorunum: { metin: [{ yol: ['ust_serit'], ad: 'Üst siyah şerit yazısı', tip: 'satir' }] },
  metinler: { metin: [{ yol: ['degisiklikler'], ad: 'Değiştirilen yazılar', tip: 'liste', oge: 'cift', ogeAd: 'Yazı', alanlar: [['eski', 'Eski yazı'], ['yeni', 'Yeni yazı']] }] },
  yorumlar: {
    metin: [
      { yol: ['goster'], ad: 'Yorum bölümünü göster', tip: 'anahtar' },
      { yol: ['puan'], ad: 'Google puanı', tip: 'sayi', aralik: [1, 5], ondalik: true, ipucu: 'Google Haritalar’daki ortalama puan (örn. 4,9).' },
      { yol: ['toplam'], ad: 'Google’daki toplam yorum sayısı', tip: 'sayi', aralik: [0, 100000], ipucu: 'Google Haritalar’da yazan toplam yorum sayısı. Sitede “(… yorum)” olarak görünür.' },
      { yol: ['yorumlar'], ad: 'Yorum kartları', tip: 'liste', oge: 'kart', ogeAd: 'Yorum', baslikAlan: 'isim', ceviriSil: 'metin',
        ipucu: 'Yalnızca Google’daki gerçek yorumları, izin alarak ekleyin. Yeni ya da değişen yorum, çevirisi yapılana kadar yalnızca Türkçe sayfada görünür.',
        alanlar: [['isim', 'Yorum sahibi (örn. Sıla Ç.)', 'satir', true], ['metin', 'Yorum (Google’daki gibi, aynen)', 'uzun', true]] },
      { yol: ['harita'], ad: 'Google Haritalar bağlantısı', tip: 'satir', zorunlu: true, dogrula: (v) => (/^https:\/\/(maps\.google\.com|www\.google\.com|g\.page|maps\.app\.goo\.gl)\//.test(v) ? '' : 'Google Haritalar bağlantısı https://maps.google.com/… ya da https://maps.app.goo.gl/… ile başlamalı.') },
    ],
  },
};
// Menüler: listeler dosyadaki gruplara göre kurulur (alt kısımdaki her başlık ayrı liste).
const MENU_ADRES = /^(\/[A-Za-z0-9._~\/-]*(\?[A-Za-z0-9=&_-]+)?(#[A-Za-z0-9_-]+)?|#[A-Za-z0-9_-]+|https:\/\/[^\s"<>]+|tel:\+?[0-9]+|mailto:[^\s"<>]+)$/; // src/menu.py ADRES ile aynı
const MENU_BAG = [['ad', 'Bağlantı yazısı', 'satir', true], ['adres', 'Gideceği adres (örn. /sticker-baski/ ya da /#projeler)', 'adres']];
function menuAlanlari() {
  const al = D.albumler.find((a) => a.tur === 'menu'); if (!al) return [];
  const v = gorunenAlbum(al).veri;
  const L = [
    { yol: ['ust_menu'], ad: 'Üst menü', grup: 'ust', tip: 'liste', oge: 'kart', ogeAd: 'Bağlantı', baslikAlan: 'ad', enAz: 1, alanlar: MENU_BAG, adresDesen: MENU_ADRES, ipucu: 'Bilgisayarda en üstte, telefonda menü düğmesine basınca görünen başlıklar. Yabancı dillerde de aynı menü, çevrilmiş olarak görünür.' },
    { yol: ['mobil_ek'], ad: 'Telefon menüsüne ek bağlantılar', grup: 'ust', tip: 'liste', oge: 'kart', ogeAd: 'Bağlantı', baslikAlan: 'ad', alanlar: MENU_BAG, adresDesen: MENU_ADRES, ipucu: 'Telefonda üst menünün altında küçük yazıyla görünür.' },
  ];
  Object.entries(v.paneller || {}).forEach(([k, P]) => { // başlığın üstüne gelince açılan menü: soldaki liste + sağdaki fotoğraflı kartlar
    if (!P || typeof P !== 'object') return;
    const bas = ((v.ust_menu || []).find((x) => x.adres === P.adres) || {}).ad || k;
    L.push({ yol: ['paneller', k, 'liste'], ad: '“' + bas + '” açılır menüsündeki bağlantılar', grup: 'ust', tip: 'liste', oge: 'kart', ogeAd: 'Bağlantı', baslikAlan: 'ad', enAz: 1, alanlar: MENU_BAG, adresDesen: MENU_ADRES, ipucu: 'Bilgisayarda başlığın üstüne gelince, telefonda başlığa dokununca açılan liste.' });
    if (Array.isArray(P.kartlar)) L.push({ yol: ['paneller', k, 'kartlar'], ad: '“' + bas + '” açılır menüsündeki fotoğraflar', grup: 'ust', tip: 'liste', oge: 'kart', ogeAd: 'Fotoğraflı kart', baslikAlan: 'ad', enAz: 1, alanlar: [...MENU_BAG, ['gorsel', 'Fotoğraf', 'gorsel', true]], adresDesen: MENU_ADRES, ipucu: 'Bilgisayarda açılır menünün sağında görünür; ilk 4 kart gösterilir.' });
  });
  (v.alt_menu || []).forEach((g, i) => {
    L.push({ yol: ['alt_menu', i, 'baslik'], ad: 'Alt kısım ' + (i + 1) + '. sütun başlığı', grup: 'alt', tip: 'satir', zorunlu: true });
    L.push({ yol: ['alt_menu', i, 'baglantilar'], ad: 'Alt kısım: ' + (g.baslik || '') + ' bağlantıları', grup: 'alt', tip: 'liste', oge: 'kart', ogeAd: 'Bağlantı', baslikAlan: 'ad', enAz: 1, alanlar: MENU_BAG, adresDesen: MENU_ADRES });
  });
  return L;
}
// Hesaplayıcının yapısı: malzeme listesi, laminasyon, ürünün tamamı (yeni ürün)
function urunYapiAlanlari(kod) {
  const sf = sfAlbum(); const u = sf && (gorunenAlbum(sf).veri.urunler || {})[kod]; const ad = (u && u.ad) || kod;
  return [
    { yol: ['urunler', kod, 'malzemeler'], ad: ad + ' — malzemeler', tip: 'liste', yapi: true },
    { yol: ['urunler', kod, 'laminasyon'], ad: ad + ' — laminasyon seçeneği', tip: 'yapi', yapi: true },
    { yol: ['urunler', kod], ad: 'Hesaplayıcılı ürün: ' + ad, tip: 'yapi', yapi: true },
  ];
}
// Bu malzemeler sitedeki yazılarda kullanılıyor; silinemez (adı ve fiyatı değişebilir).
const KORUNAN_MALZEME = { 'foreks-baski': ['3mm'], 'branda-baski': ['branda-arkasi-beyaz', 'branda-arkasi-siyah'] };
// Sipariş panelindeki ürün yazıları (fiyat dosyasında durur; fiyatlara dokunulmaz).
function urunMetinAlanlari(kod) {
  const y = (...p) => ['urunler', kod, ...p];
  return [
    { yol: y('ad'), ad: 'Sipariş panelinin başlığı', tip: 'satir', zorunlu: true },
    { yol: y('aciklama'), ad: 'Kısa tanıtım yazısı', tip: 'paragraf' },
    { yol: y('chips'), ad: 'Başlığın altındaki kısa etiketler', tip: 'liste', oge: 'metin', ogeAd: 'Etiket' },
    { yol: y('bilgi'), ad: 'Bilgi maddeleri (başlık + açıklama)', tip: 'liste', oge: 'cift', ogeAd: 'Madde', alanlar: [['b', 'Başlık'], ['m', 'Açıklama']] },
    ...hazirAlanlari(kod),
  ];
}
// Hazır ürünün seçenekleri: ölçü yazısı, renkler, ölçü adları, en fazla adet (fiyatlar siparisKalemleri'nde).
function hazirAlanlari(kod) {
  const sf = sfAlbum(); const u = sf && ((gorunenAlbum(sf).veri.urunler || {})[kod]); if (!u || u.tur !== 'hazir') return [];
  const y = (...p) => ['urunler', kod, ...p]; const L = [];
  if (u.olcu !== undefined) L.push({ yol: y('olcu'), ad: 'Ölçü satırı', tip: 'satir', zorunlu: true, ipucu: 'Ürün kartında ve özellikler tablosunda görünür. Örn. 60×80 cm, 5 kg' });
  if (Array.isArray(u.renkler)) L.push({ yol: y('renkler'), ad: 'Renk seçenekleri', tip: 'liste', oge: 'metin', ogeAd: 'Renk', enAz: 1, ipucu: 'Müşterinin seçtiği renkler, bu sırayla. Yeni renk ekleyince ya da adını değiştirince o rengin fotoğrafını açıp “Hangi renk?” seçimini yapın.' });
  if (Array.isArray(u.renk_filtre)) L.push({ yol: y('renk_filtre'), ad: 'Hazır ürünler sayfasındaki renk süzgeci', tip: 'liste', oge: 'metin', ogeAd: 'Renk', enAz: 1 });
  (u.olculer || []).forEach((o, i) => {
    L.push({ yol: y('olculer', i, 'ad'), ad: `${i + 1}. ölçü`, tip: 'satir', zorunlu: true });
    if (o.boy_ad !== undefined) L.push({ yol: y('olculer', i, 'boy_ad'), ad: `${i + 1}. ölçünün adı`, tip: 'satir', zorunlu: true });
    if (Array.isArray(o.renkler)) L.push({ yol: y('olculer', i, 'renkler'), ad: `${i + 1}. ölçüde olan renkler (${o.ad})`, tip: 'liste', oge: 'metin', ogeAd: 'Renk', enAz: 1, ipucu: 'Bu ölçüde yalnız burada yazan renkler seçilebilir. Adları “Renk seçenekleri” listesindekiyle aynı yazın.' });
  });
  if (typeof u.fiyat_notu === 'string') L.push({ yol: y('fiyat_notu'), ad: 'Fiyatın altındaki not', tip: 'paragraf', ipucu: 'Müşterinin satın almadan bilmesi gereken kısa bilgi. Boş bırakırsanız görünmez.' });
  if (typeof u.sure === 'number') L.push({ yol: y('sure'), ad: 'Hazırlanma süresi (iş günü)', tip: 'sayi', aralik: [5, 20], ipucu: '5–20 iş günü. Ürün sayfasındaki teslim yazıları ve Google açıklaması bu süreyi gösterir. Soru-cevaplarda geçen süreyi ayrıca “Metinler”den değiştirin.' });
  if (typeof u.max_adet === 'number') L.push({ yol: y('max_adet'), ad: 'Bir siparişte en fazla adet', tip: 'sayi', aralik: [1, 500], ipucu: 'Bundan fazlası teklifle fiyatlandırılır.' });
  return L;
}
const SEO_ALANLARI = [
  { yol: ['seo_baslik'], ad: 'Google başlığı', tip: 'satir', zorunlu: true, seo: 'baslik', ipucu: 'Google sonuçlarında mavi görünen başlık. Önerilen: 30–60 karakter.' },
  { yol: ['seo_aciklama'], ad: 'Google açıklaması', tip: 'paragraf', seo: 'aciklama', ipucu: 'Başlığın altındaki gri açıklama. Önerilen: 70–155 karakter.' },
];
function tumAlanlar(tur) {
  if (tur === 'iletisim') return ILETISIM_ALANLARI;
  if (tur === 'menu') return menuAlanlari();
  if (tur === 'duzen') return [...bolumAlanlari(), ...sayfaAlanlari()];
  if (tur === 'fiyatlar') { const a = sfAlbum(); if (!a) return []; const K = new Set([...Object.keys(a.veri.urunler || {}), ...Object.keys(gorunenAlbum(a).veri.urunler || {})]); return [...K].flatMap((k) => [...urunMetinAlanlari(k), ...urunYapiAlanlari(k)]); }
  const S = SEMA[tur]; if (!S) return [];
  return [...S.metin, ...(S.donemsel || []).flatMap((g) => g.alanlar), ...(S.google ? SEO_ALANLARI : [])];
}
const alanBul = (tur, yol) => tumAlanlar(tur).find((d) => esit(d.yol, yol));

// Korumalar: otomatik fiyatlar ({{...}}) ve bağlantı adresleri değiştirilemez; kalın işaretleri (**) eşli olmalı.
const metinleri = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(metinleri) : v && typeof v === 'object' ? Object.values(v).flatMap(metinleri) : []);
const say = (L) => L.slice().sort().join('\u0001');
const FIYAT_TOK = /\{\{[a-z0-9_]+(?:\*[\d.]+)?(?:\+kdv|:ham)?\}\}/g; // build.py'deki TOK ile aynı
function degiskenler(s) { return s.match(FIYAT_TOK) || []; }
function adresler(s) { return [...s.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)].map((m) => m[2]); }
function korumaHatasi(eski, yeni) {
  // Liste: öğe silme, kopyalama ve yer değiştirme serbesttir; her öğenin kendi fiyat işaretleri ve bağlantıları korunmalıdır.
  if (Array.isArray(eski) && Array.isArray(yeni)) {
    const imza = (x) => { const t = metinleri(x).join('\n'); return say(degiskenler(t)) + '\u0002' + say(adresler(t)); };
    const E = new Set(eski.map(imza));
    for (let n = 0; n < yeni.length; n++) {
      if (E.has(imza(yeni[n]))) { const t = metinleri(yeni[n]).join('\n'); if (/\{\{|\}\}/.test(t.replace(FIYAT_TOK, ''))) return 'Otomatik fiyat işareti ({{…}}) bozulmuş.'; continue; }
      const h = korumaHatasi(n < eski.length ? eski[n] : eski[eski.length - 1], yeni[n]); if (h) return h;
    }
    for (const t of metinleri(yeni)) if (((t.match(/\*\*/g) || []).length) % 2) return 'Kalın yazı işareti (**) eksik kalmış: her ** açılışın bir kapanışı olmalı.';
    return '';
  }
  const E = metinleri(eski).join('\n'), Y = metinleri(yeni).join('\n');
  const kalan = Y.replace(FIYAT_TOK, '');
  if (/\{\{|\}\}/.test(kalan)) return 'Otomatik fiyat işareti ({{…}}) bozulmuş.';
  if (say(degiskenler(E)) !== say(degiskenler(Y))) { const eksik = degiskenler(E).filter((v) => !degiskenler(Y).includes(v)); return `Kaydetmek için otomatik fiyat kısmını koruyun${eksik.length ? ': ' + [...new Set(eksik)].join(', ') + ' metinde kalmalı' : ''}. Fiyatlar buradan değiştirilemez.`; }
  if (say(adresler(E)) !== say(adresler(Y))) return 'Metindeki bir bağlantının adresi silinmiş ya da değiştirilmiş. Bağlantı yazısını değiştirebilirsiniz, adresini değil.';
  if (/\]\(/.test(Y.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, ''))) return 'Bir bağlantının yazımı bozulmuş ( [yazı](adres) biçiminde olmalı ).';
  for (const t of metinleri(yeni)) if (((t.match(/\*\*/g) || []).length) % 2) return 'Kalın yazı işareti (**) eksik kalmış: her ** açılışın bir kapanışı olmalı.';
  return '';
}
const ciftAnahtar = (def) => (def.alanlar ? [def.alanlar[0][0], def.alanlar[1][0]] : ['ad', 'deger']);
const ADRES_DESEN = /^(https:\/\/[^\s"<>]+|\/[^\s"<>.]*(\.html)?|#[\w-]+)$/;
function bosHatasi(def, v) {
  if (def.zorunlu && !String(v || '').trim()) return `"${def.ad}" boş bırakılamaz.`;
  if (def.tip === 'liste') {
    if (def.enAz && v.length < def.enAz) return `En az ${def.enAz} ${def.ogeAd.toLocaleLowerCase('tr')} olmalı.`;
    for (const o of v) {
      if (def.oge === 'metin' && !String(o).trim()) return 'Boş madde bırakılamaz.';
      if (def.oge === 'cift') { const [k1, k2] = ciftAnahtar(def); if (!String(o[k1] || '').trim() || !String(o[k2] || '').trim()) return 'Her satırın iki kısmı da dolu olmalı.'; }
      if (def.oge === 'kart') { for (const [k, ad, t, z, istege] of def.alanlar) { if (!istege && (z || t === 'gorsel' || t === 'adres') && !String(o[k] || '').trim()) return `"${ad}" boş bırakılamaz.`; if (t === 'adres' && !(def.adresDesen || ADRES_DESEN).test(String(o[k]).trim())) return 'Adres / ile başlamalı (ör. /folyo-kaplama/ ya da /#projeler), Türkçe harf ve boşluk içermemeli; dış site için https:// ile tam adres yazın.'; } }
      if (def.oge === 'sss' && (!String(o.soru || '').trim() || !String(o.cevap || '').trim())) return 'Her sorunun hem sorusu hem cevabı dolu olmalı.';
    }
  }
  return '';
}
function seoUyarilari(al, def, v) {
  const U = []; const n = String(v || '').trim().length;
  if (def.seo === 'baslik') {
    if (n && (n < 30 || n > 60)) U.push(`Başlık ${n} karakter; 30–60 arası genelde tam görünür.`);
    const ayni = D.albumler.filter((a) => a.id !== al.id && SEMA[a.tur]?.google && String(yolAl(gorunenAlbum(a).veri, ['seo_baslik']) || '').trim().toLocaleLowerCase('tr') === String(v).trim().toLocaleLowerCase('tr'));
    if (n && ayni.length) U.push('Aynı Google başlığı şu sayfada da var: ' + ayni.map((a) => a.ad).join(', ') + '. Her sayfanın başlığı farklı olmalı.');
  }
  if (def.seo === 'aciklama') {
    if (!n) U.push('Açıklama boş; Google sayfadan kendisi bir metin seçer.');
    else if (n < 70 || n > 155) U.push(`Açıklama ${n} karakter; 70–155 arası genelde tam görünür.`);
  }
  if (al.en && /[çğışöüÇĞİŞÖÜ]/.test(String(v))) U.push('İngilizce sayfada Türkçe harf kullanılmış: ' + [...new Set(String(v).match(/[çğışöüÇĞİŞÖÜ]/g))].join(', '));
  return U;
}

// Aynı bölümün değişiklikleri tek işlemde birleşir; başlangıç değeri (sitedeki hal) korunur.
async function alanKaydet(al, def, yeni, dosya, coklu = []) {
  // Tek fotoğraf da çoklu dosya gibi izlenir: değişiklik sonradan daha kapsayıcı bir kayda katılsa ya da üzerine
  // yazı değişikliği gelse bile fotoğraf, kayıtta kullanıldığı sürece taslakta kalır.
  if (dosya) { coklu = [...coklu, dosya]; dosya = null; }
  // Aynı yerde yayın bekleyen daha kapsayıcı bir değişiklik varsa (örn. yeni eklenen ürünün tamamı), bu değişiklik onun içine yazılır.
  const kapsayan = D.islemler.find((i) => i.album === al.id && i.tur === 'alan' && i.yol.length < def.yol.length && esit(i.yol, def.yol.slice(0, i.yol.length)) && i.yeni && typeof i.yeni === 'object');
  if (kapsayan) {
    const butun = kopya(kapsayan.yeni); yolKoy(butun, def.yol.slice(kapsayan.yol.length), kopya(yeni));
    return alanKaydet(al, { yol: kapsayan.yol, ad: def.ad, tip: 'yapi' }, butun, dosya, coklu);
  }
  const tur = def.tip === 'liste' ? 'liste' : 'alan';
  const onceki = D.islemler.find((i) => i.album === al.id && i.tur === tur && esit(i.yol, def.yol));
  const eski = onceki ? onceki.eski : kopya(yolAl(al.veri, def.yol));
  const kalan = D.islemler.filter((i) => i !== onceki);
  // Listedeki kart fotoğrafları: yalnızca hâlâ kullanılan yeni dosyalar tutulur.
  const metin = JSON.stringify(yeni);
  const tum = [...((onceki && onceki.dosyalar) || []), ...coklu.map((d) => d[0])];
  const tutulan = [...new Set(tum)].filter((y) => metin.includes(JSON.stringify(y)));
  const atilan = [...new Set(tum)].filter((y) => !tutulan.includes(y));
  const degisti = !esit(yeni, eski);
  const yeniler = degisti ? [...kalan, { tur, album: al.id, yol: def.yol, eski, yeni: kopya(yeni), ...(dosya ? { dosya: dosya[0] } : {}), ...(tutulan.length ? { dosyalar: tutulan } : {}) }] : kalan;
  await taslakYaz(yeniler, { dosyaEkle: [...(dosya ? [dosya] : []), ...coklu.filter((d) => degisti && tutulan.includes(d[0]))], dosyaSil: [...(onceki && onceki.dosya ? [onceki.dosya] : []), ...(degisti ? atilan : tum)] });
}
const islemDosyalari = (i) => [...(i.dosya ? [i.dosya] : []), ...(i.dosyalar || [])];
async function alanGeriAl(al, def) {
  const at = D.islemler.filter((i) => i.album === al.id && (i.tur === 'alan' || i.tur === 'liste') && esit(i.yol, def.yol));
  await taslakYaz(D.islemler.filter((i) => !at.includes(i)), { dosyaSil: at.flatMap(islemDosyalari) });
}
const bekleyenAlan = (al, def) => D.islemler.some((i) => i.album === al.id && (i.tur === 'alan' || i.tur === 'liste') && esit(i.yol, def.yol));

function onIzlemeMetni(def, v) {
  if (def.tip === 'sayi') return v == null ? 'Boş' : (def.ondalik ? Number(v).toFixed(1) : String(v)).replace('.', ',');
  if (def.tip === 'gorsel') return v ? 'Fotoğrafı görmek ve değiştirmek için dokunun' : 'Fotoğraf yok';
  if (def.tip === 'anahtar') return v ? 'Açık — sitede görünüyor' + (def.ipucu ? ' · ' + def.ipucu : '') : 'Kapalı — sitede görünmüyor';
  if (def.tip === 'diller') return (Array.isArray(v) && v.length) ? v.map((d) => DIL_ADI[d] || d).join(', ') : 'Hiçbir dilde';
  if (def.tip === 'liste') {
    const L = Array.isArray(v) ? v : [];
    if (!L.length) return 'Henüz yok';
    const ilk = def.oge === 'metin' ? L[0] : def.oge === 'cift' ? `${L[0][ciftAnahtar(def)[0]]}: ${L[0][ciftAnahtar(def)[1]]}` : def.oge === 'kart' ? L[0][def.baslikAlan] : L[0].soru;
    if (def.oge === 'kart') { const gizli = L.filter((o) => o.goster === false).length; return `${L.length} ${def.ogeAd.toLocaleLowerCase('tr')}${gizli ? ` (${gizli} gizli)` : ''} · ${ilk}`; }
    return `${L.length} ${def.ogeAd.toLocaleLowerCase('tr')} · ${ilk}`;
  }
  return String(v || '').trim() || 'Boş';
}
const sade = (s) => String(s || '').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1').replace(FIYAT_TOK, '[otomatik fiyat]');

// Otomatik çeviri henüz bağlı değil: yabancı dil sayfalarında da görünen Türkçe yazılar değişirse o dillerde Türkçe kalabilir.
const CEVRILEN_ALBUM = (id) => id === 'duzen' || id === 'anasayfa' || id === 'yazilar' || id === 'siparisFiyat' || id === 'html:site/index.html' || id === 'metinler' || id === 'gorunum' || id === 'yabanci' || id === 'menu';
let CEVIRI_HAZIR = null; // sunucuda Claude API anahtarı tanımlı mı
function ceviriDurumuOku() { fetch('/.netlify/functions/cevir', { credentials: 'same-origin', cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((j) => { CEVIRI_HAZIR = !!j.hazir; }).catch(() => { CEVIRI_HAZIR = false; }); }
// Menüde çevrilen yazılar (adresler ve fotoğraflar değil) · yalnız bir yabancı dilde değiştirilen yazı (çevrilmez)
const menuYazilari = (v) => (Array.isArray(v) ? v : [v]).map((x) => (typeof x === 'string' ? x : (x || {}).ad)).filter((x) => typeof x === 'string' && x.trim() && !/^(\/|#|https?:)/.test(x));
const yabanciYazi = (x) => /^\/(en|de|fr|es|it|ru|ar|fa|ur)\//.test(String((x && x.sayfa) || ''));
function CEVIRI_UYARI(al, def) {
  if (al && al.id === 'menu' && def && def.yol[0] === 'alt_menu') return '<div class="aciklama-not kucuk-uyari">Alt kısım yalnız Türkçe sayfalarda değişir; yabancı diller kendi alt listesini korur.</div>';
  if (!al || !CEVRILEN_ALBUM(al.id) || (def && (def.tip === 'anahtar' || def.tip === 'gorsel' || def.tip === 'sayi'))) return '';
  if (CEVIRI_HAZIR) return '<div class="aciklama-not kucuk-uyari">Bu yazı 9 yabancı dilde de görünür. Yayınlarken otomatik olarak 9 dile çevrilir; çevirileri “Diller” bölümünden görüp düzeltebilirsiniz.</div>';
  return '<div class="uyari kucuk-uyari">Bu yazı 9 yabancı dilde de görünür. Otomatik çeviri henüz bağlı değil: yazıyı değiştirirseniz yabancı dil sayfalarında çoğunlukla eski çevirisi görünmeye devam eder. Tamamen yeni eklenen yazılar çevrilene kadar Türkçe görünür.</div>';
}
function alanKarti(al, g, def) {
  const v = yolAl(g.veri, def.yol);
  return `<li><button class="metin-kart" data-al="${kacir(al.id)}" data-yol="${kacir(JSON.stringify(def.yol))}">
    <span class="mk-ad">${kacir(def.ad)}${bekleyenAlan(al, def) ? ' <span class="rozet">değişti</span>' : ''}</span>
    <span class="mk-deger">${kacir(sade(onIzlemeMetni(def, v)))}</span></button></li>`;
}
function metinSekmesi(al, g) {
  const S = SEMA[al.tur];
  if (al.tur === 'iletisim') return `<div class="uyari">Buradaki değişiklik sitedeki BÜTÜN sayfalarda (teklif bölümü, alt bilgi, iletişim düğmeleri, Google işletme bilgisi) birlikte değişir. Telefon ve e-postayı iki kez yazmanız istenir.</div><ul class="liste kartlar">${ILETISIM_ALANLARI.map((d) => alanKarti(al, g, d)).join('')}</ul>`;
  let h = `<ul class="liste kartlar">${S.metin.map((d) => alanKarti(al, g, d)).join('')}</ul>`;
  for (const grup of S.donemsel || []) h += `<div class="bolum">${kacir(grup.baslik)}</div><ul class="liste kartlar">${grup.alanlar.map((d) => alanKarti(al, g, d)).join('')}</ul>`;
  return h;
}
function googleSekmesi(al, g) {
  const t = String(yolAl(g.veri, ['seo_baslik']) || ''), a = String(yolAl(g.veri, ['seo_aciklama']) || '');
  const adres = 'istanbulprintlab.com' + (al.sayfa === '/' ? '' : ' › ' + al.sayfa.replace(/^\/|\/$/g, '').split('/').join(' › '));
  return `<div class="g-onizleme"><div class="g-site">IstanbulPrintLab</div><div class="g-adres">${kacir(adres)}</div>
      <div class="g-baslik">${kacir(t || '(başlık yok)')}</div><div class="g-aciklama">${kacir(a || '(açıklama yok)')}</div></div>
    <div class="aciklama-not">Yaklaşık görünüm. Google başlığı ve açıklamayı farklı gösterebilir.</div>
    <ul class="liste kartlar">${SEO_ALANLARI.map((d) => alanKarti(al, g, d)).join('')}</ul>`;
}

// Tek satır / paragraf / aç-kapa düzenleyici (tam ekran).
const DIL_ADI = { en: 'İngilizce', ru: 'Rusça', ar: 'Arapça', de: 'Almanca', fr: 'Fransızca', es: 'İspanyolca', it: 'İtalyanca', ur: 'Urduca', fa: 'Farsça' };
function dillerDuzenle(al, def) {
  const S = new Set(yolAl(gorunenAlbum(al).veri, def.yol) || []);
  const p = perde(`<h2>${kacir(def.ad)}</h2>
    <div class="aciklama-not perde-not">Seçtiğiniz dillerin ana sayfasında görünür. Yeni bir dil seçtiğinizde yazılar yayında o dile çevrilir.</div>
    ${Object.entries(DIL_ADI).map(([d, a]) => `<label class="anahtar"><input type="checkbox" data-d="${d}" ${S.has(d) ? 'checked' : ''}><span>${a}</span></label>`).join('')}
    <button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button><button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
  $('#vz', p).onclick = () => p.remove();
  $('#kaydet', p).onclick = async () => {
    const Y = Object.keys(DIL_ADI).filter((d) => $(`[data-d="${d}"]`, p).checked);
    try { await alanKaydet(al, def, Y); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz();
  };
}
function alanDuzenle(al, def, baslangic) {
  if (def.tip === 'diller') return dillerDuzenle(al, def);
  const g = gorunenAlbum(al);
  const ilk = baslangic !== undefined ? baslangic : yolAl(g.veri, def.yol);
  const orijinal = kopya(yolAl(al.veri, def.yol));
  if (def.tip === 'liste') return listeDuzenle(al, def, ilk);
  if (def.tip === 'gorsel') return gorselDuzenle(al, def, ilk);
  const p = perde(`<h2>${kacir(def.ad)}</h2>
    ${def.ipucu ? `<div class="aciklama-not perde-not">${kacir(def.ipucu)}</div>` : ''}
    ${def.tip === 'anahtar'
      ? `<label class="anahtar"><input type="checkbox" id="dg" ${ilk ? 'checked' : ''}><span>${kacir(def.ad)}</span></label>`
      : def.tip === 'sayi' ? `<input class="duz fiyat-girdi" id="dg" inputmode="${def.ondalik ? 'decimal' : 'numeric'}" value="${kacir(String(ilk ?? '').replace('.', ','))}">`
      : def.tip === 'satir' ? `<input class="duz" id="dg" value="${kacir(ilk)}">` : `<textarea class="duz" id="dg" rows="7">${kacir(ilk)}</textarea>`}
    ${def.tip !== 'anahtar' && def.tip !== 'sayi' ? '<div class="sayac" id="sy"></div>' : ''}
    ${CEVIRI_UYARI(al, def)}
    ${degiskenler(String(ilk || '')).length ? `<div class="kilit-not">🔒 ${kacir(degiskenler(String(ilk)).join(', '))} otomatik fiyattır; değiştirmeyin. Çevresindeki yazıyı düzenleyebilirsiniz.</div>` : ''}
    ${/\*\*/.test(String(ilk || '')) ? '<div class="aciklama-not perde-not">** işaretleri arasındaki yazı sitede kalın görünür.</div>' : ''}
    ${def.tekrar ? '<label class="alan"><span>Doğrulamak için aynısını tekrar yazın</span><input class="duz" id="dg2" autocomplete="off"></label>' : ''}
    <div id="uy"></div>
    <button class="dugme ana tam" id="kaydet">Taslağa kaydet</button>
    ${bekleyenAlan(al, def) ? '<button class="dugme tam ara-bosluk" id="geri">Bu değişikliği geri al (sitedeki hale dön)</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  const k = $('#dg', p);
  const oku = () => def.tip === 'anahtar' ? k.checked : k.value.replace(/\r/g, '').replace(def.tip === 'satir' ? /\n/g : /$^/, ' ');
  const guncelle = () => {
    if (def.tip === 'anahtar' || def.tip === 'sayi') return;
    const v = oku(); $('#sy', p).textContent = v.trim().length + ' karakter';
    const U = def.seo ? seoUyarilari(al, def, v) : [];
    $('#uy', p).innerHTML = U.map((u) => `<div class="uyari">${kacir(u)}</div>`).join('');
  };
  if (k.tagName !== 'INPUT' || k.type !== 'checkbox') k.oninput = guncelle;
  guncelle();
  $('#vazgec', p).onclick = () => p.remove();
  if ($('#geri', p)) $('#geri', p).onclick = async () => { try { await alanGeriAl(al, def); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir('Değişiklik geri alındı'); ciz(); };
  $('#kaydet', p).onclick = async () => {
    let v = def.tip === 'anahtar' ? oku() : oku().trim();
    if (def.tip === 'sayi') {
      const t = v.replace(',', '.'); const n = (def.ondalik ? /^\d+(\.\d)?$/ : /^\d+$/).test(t) ? Number(t) : NaN;
      if (isNaN(n) || n < def.aralik[0] || n > def.aralik[1]) { $('#uy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(String(def.aralik[0]).replace('.', ','))} ile ${kacir(String(def.aralik[1]).replace('.', ','))} arasında bir sayı yazın${def.ondalik ? ' (örn. 4,9)' : ''}.</div>`; return; }
      v = n;
    }
    const hata = bosHatasi(def, v) || (def.dogrula && def.tip !== 'anahtar' ? def.dogrula(v) : '') || (def.tekrar && !esit(v, orijinal) && $('#dg2', p).value.trim() !== v ? 'İki yazdığınız aynı değil. Lütfen dikkatle tekrar yazın.' : '') || korumaHatasi(orijinal, v);
    if (hata) {
      $('#uy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>` + (degiskenler(String(orijinal || '')).length || adresler(String(orijinal || '')).length ? '<button class="dugme tam ara-bosluk" id="ilkhal">Yazıyı sitedeki haline döndür</button>' : '');
      if ($('#ilkhal', p)) $('#ilkhal', p).onclick = () => { k.value = orijinal || ''; guncelle(); };
      return;
    }
    try { await alanKaydet(al, def, v); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil. Hazır olunca “Yayınla”ya basın.', 3500); ciz();
  };
}


// Tek fotoğraf alanı (ör. anasayfa yılbaşı kutusu): yeni fotoğraf telefonda küçültülür, aynı yayında yüklenir; eski dosya silinmez.
function gorselDuzenle(al, def, simdi) {
  const p = perde(`<h2>${kacir(def.ad)}</h2>
    ${simdi ? `<img class="onizleme" src="${kacir(resimAdresi(simdi))}" alt="">` : '<div class="aciklama-not">Fotoğraf yok.</div>'}
    <button class="dugme ana tam" id="degistir">Fotoğrafı değiştir</button>
    ${bekleyenAlan(al, def) ? '<button class="dugme tam ara-bosluk" id="geri">Eski fotoğrafa dön</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Kapat</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  if ($('#geri', p)) $('#geri', p).onclick = async () => { try { await alanGeriAl(al, def); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); ciz(); };
  $('#degistir', p).onclick = () => {
    const inp = $('#dosya'); inp.value = ''; inp.multiple = false;
    inp.onchange = async () => {
      inp.multiple = true; const F = inp.files[0]; if (!F) return;
      const y = perde('<h2>Fotoğraf hazırlanıyor…</h2>', { kilitli: true });
      try {
        const h = await kucult(F);
        const yol = `/img/yuklenen/${def.klasor}/istanbulprintlab-${slug(al.ad)}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}.jpg`;
        await alanKaydet(al, def, yol, [yol, h.blob]);
        D.onizleme[yol] = URL.createObjectURL(h.blob);
        y.remove(); p.remove(); bildir('Telefona kaydedildi — henüz sitede değil.', 3000); ciz();
      } catch (e) { y.remove(); hataPenceresi('Fotoğraf eklenemedi', e.message); }
    };
    inp.click();
  };
}

// Liste düzenleyici: maddeler, teknik özellikler, sık sorulan sorular. Her değişiklik anında taslağa kaydedilir.
function listeDuzenle(al, def, ilk) {
  let L = kopya(Array.isArray(ilk) ? ilk : []);
  const orijinal = kopya(yolAl(al.veri, def.yol)) || [];
  const p = perde('', { tam: true });
  const ozet = (o) => def.ozet ? def.ozet(o) : def.oge === 'metin' ? o : def.oge === 'cift' ? `${o[ciftAnahtar(def)[0]]}: ${o[ciftAnahtar(def)[1]]}` : def.oge === 'kart' ? (o[def.baslikAlan] || '') + (o.goster === false ? ' · gizli' : '') : o.soru;
  const kaydet = async (yeni, coklu = []) => {
    const hata = def.oge === 'kart' ? kartKorumaHatasi(orijinal, yeni) : korumaHatasi(orijinal, yeni);
    if (hata) { hataPenceresi('Kaydedilemedi', hata); return false; }
    try { await alanKaydet(al, def, yeni, null, coklu); } catch (e) { hataPenceresi('Kaydedilemedi', e.message); return false; }
    L = kopya(yeni); return true;
  };
  const ciz2 = () => {
    p.querySelector('.sayfa').innerHTML = `<div class="tutamak"></div><h2>${kacir(def.ad)}</h2>
      <div class="aciklama-not perde-not">Düzenlemek için dokunun. Sıra sitedeki sıradır.${def.ipucu ? ' ' + kacir(def.ipucu) : ''}</div>${CEVIRI_UYARI(al, def)}
      <ul class="liste oge-liste">${L.map((o, n) => `<li class="oge"><button class="oge-metin" data-n="${n}">${kacir(sade(ozet(o)) || '(boş)')}</button>
        <span class="oge-ok"><button data-yukari="${n}" ${n === 0 ? 'disabled' : ''} aria-label="Yukarı">↑</button><button data-asagi="${n}" ${n === L.length - 1 ? 'disabled' : ''} aria-label="Aşağı">↓</button></span></li>`).join('')}</ul>
      ${L.length ? '' : '<div class="aciklama-not">Henüz yok.</div>'}
      ${def.sabit ? '' : `<button class="dugme tam ara-bosluk" id="ekle">+ ${kacir(def.ogeAd)} ekle</button>`}
      ${bekleyenAlan(al, def) ? '<button class="dugme tam ara-bosluk" id="geri">Bu bölümdeki değişiklikleri geri al</button>' : ''}
      <button class="dugme ana tam ara-bosluk" id="bitti">Tamam</button>`;
    p.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => ogeDuzenle(+b.dataset.n));
    p.querySelectorAll('[data-yukari]').forEach((b) => b.onclick = async () => { const n = +b.dataset.yukari; const Y = kopya(L); [Y[n - 1], Y[n]] = [Y[n], Y[n - 1]]; if (await kaydet(Y)) ciz2(); });
    p.querySelectorAll('[data-asagi]').forEach((b) => b.onclick = async () => { const n = +b.dataset.asagi; const Y = kopya(L); [Y[n + 1], Y[n]] = [Y[n], Y[n + 1]]; if (await kaydet(Y)) ciz2(); });
    if ($('#ekle', p)) $('#ekle', p).onclick = () => ogeDuzenle(-1);
    if ($('#geri', p)) $('#geri', p).onclick = async () => { if (!confirm('Bu bölümdeki tüm değişiklikler geri alınsın mı?')) return; try { await alanGeriAl(al, def); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } L = kopya(orijinal); ciz2(); };
    $('#bitti', p).onclick = () => { p.remove(); ciz(); };
  };
  const ogeDuzenle = (n) => {
    if (def.oge === 'kart') return kartDuzenle(n);
    const [k1, k2] = ciftAnahtar(def);
    const o = n >= 0 ? L[n] : (def.oge === 'metin' ? '' : def.oge === 'cift' ? { [k1]: '', [k2]: '' } : { soru: '', cevap: '', acik: false });
    const alanlar = def.oge === 'metin' ? [['_', def.ogeAd]] : def.oge === 'cift' ? def.alanlar : [['soru', 'Soru'], ['cevap', 'Cevap']];
    const deg = (k) => (k === '_' ? o : o[k]) || '';
    const f = perde(`<h2>${n >= 0 ? kacir(def.ogeAd) + ' düzenle' : 'Yeni ' + kacir(def.ogeAd.toLocaleLowerCase('tr'))}</h2>
      ${alanlar.map(([k, ad]) => `<label class="alan"><span>${kacir(ad)}</span>${k === 'cevap' || k === 'm' || k === 'yazi' || (def.oge === 'metin' && String(deg(k)).length > 60) ? `<textarea class="duz" rows="5" data-k="${k}">${kacir(deg(k))}</textarea>` : `<input class="duz" data-k="${k}" value="${kacir(deg(k))}">`}</label>`).join('')}
      ${degiskenler(metinleri(o).join(' ')).length ? '<div class="kilit-not">🔒 {{…}} otomatik fiyattır; değiştirmeyin.</div>' : ''}
      <div id="uy2"></div>
      <button class="dugme ana tam" id="tm">Taslağa kaydet</button>
      ${n >= 0 ? '<button class="dugme tehlike tam ara-bosluk" id="sil">Bunu kaldır</button>' : ''}
      <button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
    $('#vz', f).onclick = () => f.remove();
    $('#tm', f).onclick = async () => {
      const al2 = (k) => ($(`[data-k="${k}"]`, f).value || '').replace(/\r/g, '').trim();
      const yeniO = def.oge === 'metin' ? al2('_') : def.oge === 'cift' ? { ...o, [k1]: al2(k1), [k2]: al2(k2) } : { ...o, soru: al2('soru'), cevap: al2('cevap') };
      const hata = bosHatasi(def, [yeniO]);
      if (hata) { $('#uy2', f).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
      const Y = kopya(L); if (n >= 0) Y[n] = yeniO; else Y.push(yeniO);
      if (await kaydet(Y)) { f.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz2(); }
    };
    if ($('#sil', f)) $('#sil', f).onclick = async () => {
      if (!confirm('Kaldırılsın mı? (Yayınlamadan önce geri alabilirsiniz.)')) return;
      const Y = kopya(L); Y.splice(n, 1);
      const hata = bosHatasi(def, Y); if (hata) { $('#uy2', f).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
      if (await kaydet(Y)) { f.remove(); ciz2(); }
    };
  };
  const kartDuzenle = (n) => {
    const o = n >= 0 ? kopya(L[n]) : Object.fromEntries(def.alanlar.map(([k, , t]) => [k, t === 'anahtar' ? true : '']));
    const yeniDosya = {}; // alan → [yol, blob]
    const f = perde('', { tam: true });
    const ciz3 = () => {
      f.querySelector('.sayfa').innerHTML = `<div class="tutamak"></div><h2>${n >= 0 ? kacir(def.ogeAd) + ' düzenle' : 'Yeni ' + kacir(def.ogeAd.toLocaleLowerCase('tr'))}</h2>
      ${def.alanlar.map(([k, ad, t]) => t === 'gorsel'
        ? `<div class="alan"><span>${kacir(ad)}</span>${o[k] ? `<img class="onizleme" src="${kacir(resimAdresi(o[k]))}" alt="">` : '<div class="aciklama-not">Fotoğraf yok.</div>'}<button class="dugme tam" data-foto="${k}">${o[k] ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'}</button></div>`
        : t === 'anahtar' ? `<label class="anahtar"><input type="checkbox" data-k="${k}" ${o[k] !== false ? 'checked' : ''}><span>${kacir(ad)}</span></label>`
        : t === 'uzun' ? `<label class="alan"><span>${kacir(ad)}</span><textarea class="duz" rows="3" data-k="${k}">${kacir(o[k] || '')}</textarea></label>`
        : t === 'secim' ? `<label class="alan"><span>${kacir(ad)}</span><select class="duz" data-k="${k}">${(def.secenek ? def.secenek() : []).map(([v, a]) => `<option value="${kacir(v)}" ${o[k] === v ? 'selected' : ''}>${kacir(a)}</option>`).join('')}</select></label>`
        : `<label class="alan"><span>${kacir(ad)}</span><input class="duz" data-k="${k}" value="${kacir(o[k] || '')}" ${t === 'adres' ? 'inputmode="url" autocapitalize="off"' : ''}></label>`).join('')}
      ${degiskenler(metinleri(o).join(' ')).length ? '<div class="kilit-not">🔒 {{…}} otomatik fiyattır; değiştirmeyin. Çevresindeki yazıyı düzenleyebilirsiniz.</div>' : ''}
      <div id="uy3"></div>
      <button class="dugme ana tam" id="tm">Taslağa kaydet</button>
      ${n >= 0 && !def.sabit ? '<button class="dugme tehlike tam ara-bosluk" id="sil">Bunu kaldır</button>' : ''}
      <button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`;
      const oku = () => { f.querySelectorAll('[data-k]').forEach((e) => { o[e.dataset.k] = e.type === 'checkbox' ? e.checked : e.value.replace(/\r/g, '').trim(); }); };
      f.querySelectorAll('[data-foto]').forEach((b) => b.onclick = () => {
        oku(); const k = b.dataset.foto;
        const inp = $('#dosya'); inp.value = ''; inp.multiple = false;
        inp.onchange = async () => {
          inp.multiple = true; const F = inp.files[0]; if (!F) return;
          const y = perde('<h2>Fotoğraf hazırlanıyor…</h2>', { kilitli: true });
          try {
            const h = await kucult(F);
            const yol = `/img/yuklenen/anasayfa/istanbulprintlab-${slug(o[def.baslikAlan] || def.ogeAd)}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}.jpg`;
            yeniDosya[k] = [yol, h.blob]; o[k] = yol; D.onizleme[yol] = URL.createObjectURL(h.blob);
          } catch (e) { hataPenceresi('Fotoğraf eklenemedi', e.message); }
          y.remove(); ciz3();
        };
        inp.click();
      });
      $('#vz', f).onclick = () => f.remove();
      $('#tm', f).onclick = async () => {
        oku();
        const hata = bosHatasi(def, [o]) || (def.dogrula ? await def.dogrula(o, L, n) : '');
        if (hata) { $('#uy3', f).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
        if (def.ceviriSil && n >= 0 && L[n][def.ceviriSil] !== o[def.ceviriSil]) delete o.ceviri; // eski çeviri artık bu yazıya ait değil
        const Y = kopya(L); if (n >= 0) Y[n] = kopya(o); else Y.push(kopya(o));
        if (await kaydet(Y, Object.values(yeniDosya))) { f.remove(); bildir('Telefona kaydedildi — henüz sitede değil'); ciz2(); }
      };
      if ($('#sil', f)) $('#sil', f).onclick = async () => {
        if (!confirm('Kaldırılsın mı? (Yayınlamadan önce geri alabilirsiniz.)')) return;
        const Y = kopya(L); Y.splice(n, 1);
        if (await kaydet(Y)) { f.remove(); ciz2(); }
      };
    };
    ciz3();
  };
  ciz2();
}

// Kart listelerinde (öne çıkanlar vb.) kart silinebilir; yalnızca yeni/uydurma fiyat işareti eklenemez ve işaretler bozulamaz.
function kartKorumaHatasi(eski, yeni) {
  const E = metinleri(eski).join('\n'), Y = metinleri(yeni).join('\n');
  if (/\{\{|\}\}/.test(Y.replace(FIYAT_TOK, ''))) return 'Otomatik fiyat işareti ({{…}}) bozulmuş.';
  const bilinen = new Set(degiskenler(E));
  const yabanci = degiskenler(Y).filter((v) => !bilinen.has(v));
  if (yabanci.length) return 'Otomatik fiyat işaretleri buradan eklenemez: ' + [...new Set(yabanci)].join(', ');
  for (const t of metinleri(yeni)) if (((t.match(/\*\*/g) || []).length) % 2) return 'Kalın yazı işareti (**) eksik kalmış.';
  return '';
}

function metinDegisikligiOzeti(i) {
  if (i.album === 'yazilar' && i.yol[0] === 'degisiklikler') { const E = new Set((i.eski || []).map((x) => JSON.stringify(x))), Y = new Set((i.yeni || []).map((x) => JSON.stringify(x))); const yer = (x) => (x.sayfa === '*' ? 'bütün sayfalar' : /^\/[a-z]{2}\/\*$/.test(x.sayfa) ? 'bütün ' + (GV_DILLER[x.sayfa.slice(1, 3)] || '') + ' sayfalar' : x.sayfa); const f = (A, B, geri) => [...A].filter((x) => !B.has(x)).map((x) => JSON.parse(x)).filter((x) => !geri || !(i.yeni || []).some((z) => z.eski === x.eski && z.sayfa === x.sayfa)).map((x) => (geri ? 'İlk hâline dönüyor: “' + kacir(x.eski) + '”' : '“' + kacir(x.eski) + '” → “<b>' + kacir(x.yeni) + '</b>”') + ' · ' + kacir(yer(x))); return [...f(Y, E, false), ...f(E, Y, true)].join('<br>') || 'Sabit yazı'; }
  if (i.album === 'yazilar' && i.yol[0] === 'gorseller') { const E = new Set((i.eski || []).map((x) => JSON.stringify(x))), Y = new Set((i.yeni || []).map((x) => JSON.stringify(x))); const f = (A, B, t) => [...A].filter((x) => !B.has(x)).map((x) => t + kacir(JSON.parse(x).sayfa)); return [...f(Y, E, 'Fotoğraf değişti: '), ...f(E, Y, 'Önceki fotoğraf değişikliği kalktı: ')].join('<br>') || 'Fotoğraf'; }
  const al = D.albumler.find((a) => a.id === i.album);
  const def = al && alanBul(al.tur, i.yol);
  const ad = def ? def.ad : i.yol.join(' › ');
  const fiyat = /\{\{/.test(metinleri([i.eski, i.yeni]).join(' ')) ? ' <span class="rozet">fiyat içeriyor</span>' : '';
  if (i.tur === 'liste') {
    const E = (i.eski || []).map((x) => JSON.stringify(x)), Y = (i.yeni || []).map((x) => JSON.stringify(x));
    const ad1 = (x) => { const o = JSON.parse(x); const t = typeof o === 'string' ? o : (o.ad || o.baslik || o.soru || o.eski || o.isim || Object.values(o).find((v) => typeof v === 'string') || ''); const z = sade(t); return z.length > 40 ? z.slice(0, 40) + '…' : z; };
    // Çoklu küme farkı: kopyalanan (aynısı eklenen) öğe de "eklenen" sayılır
    const fark = (A, B) => { const kalan = [...B]; return A.filter((x) => { const j = kalan.indexOf(x); if (j >= 0) { kalan.splice(j, 1); return false; } return true; }); };
    let ek = fark(Y, E), cik = fark(E, Y);
    // Aynı öğe (aynı kod/yol/ad) iki tarafta da varsa “değişen” sayılır; gizleme/gösterme ayrıca yazılır.
    const anahtar = (x) => { const o = JSON.parse(x); return o && typeof o === 'object' ? (o.kod || o.yol || o.ad || o.baslik || o.soru || '') : ''; };
    const degisen = [];
    for (const y of [...ek]) {
      const k = anahtar(y); const e = k && cik.find((c) => anahtar(c) === k);
      if (!e) continue;
      const oy = JSON.parse(y), oe = JSON.parse(e);
      const not = oy.goster === false && oe.goster !== false ? ' (ana sayfada gizlendi)' : oy.goster !== false && oe.goster === false ? ' (ana sayfada gösterildi)' : '';
      degisen.push(kacir(ad1(y)) + not); ek = ek.filter((z) => z !== y); cik = cik.filter((z) => z !== e);
    }
    const parca = [];
    if (degisen.length) parca.push('değişen: ' + degisen.join(', '));
    if (ek.length) parca.push('eklenen: ' + ek.map(ad1).map(kacir).join(', '));
    if (cik.length) parca.push('kaldırılan: ' + cik.map(ad1).map(kacir).join(', '));
    const ortakY = fark(Y, fark(Y, E)), ortakE = fark(E, fark(E, Y));
    if (!parca.length || ortakY.join('\u0001') !== ortakE.join('\u0001')) parca.push('sıra değişti');
    return `${kacir(ad)}: ${parca.join(' · ')}${fiyat}`;
  }
  if (i.album === 'gorunum' && i.yol[0] === 'hero') {
    const y = i.yeni || {}; if (!y.kapak) return 'Ana sayfa en üstteki video: sitedeki hazır videoya dönülüyor';
    return `Ana sayfa en üstteki ${y.video ? 'video' : 'fotoğraf'} değişiyor <img class="ozet-kucuk" src="${kacir(resimAdresi(y.kapak))}" alt=""> · ${kacir(y.alt || '')}`;
  }
  if (i.album === 'siparisFiyat' && i.yol[0] === 'urunler' && /^kampanya/.test(i.yol[2] || '')) {
    const u = ((sfAlbum() || {}).veri?.urunler || {})[i.yol[1]] || {}; const kt = (k) => (k ? `%${k.oran} indirim, ${gunYaz(k.baslangic)} – ${gunYaz(k.bitis)}` : 'yok');
    if (i.yol[2] === 'kampanya_gecmisi') return `${kacir(u.ad || i.yol[1])}: biten kampanya kayda geçer (10 gün kuralı için)`;
    return `${kacir(u.ad || i.yol[1])} kampanyası: <s>${kacir(kt(i.eski))}</s> → <b>${kacir(kt(i.yeni))}</b>`;
  }
  if (typeof i.yeni === 'boolean') return `${kacir(ad)}: ${i.yeni ? 'açıldı' : 'kapatıldı'}`;
  if (def && def.tip === 'gorsel') return `${kacir(ad)}: yeni fotoğraf <img class="ozet-kucuk" src="${kacir(resimAdresi(i.yeni))}" alt="">`;
  const k = (s) => { s = sade(s); return s.length > 50 ? s.slice(0, 50) + '…' : s; };
  return `${kacir(ad)}: <s>${kacir(k(i.eski) || 'boş')}</s> → ${kacir(k(i.yeni) || 'boş')}${fiyat}`;
}

// ---------- el yazımı HTML sayfalar (Hakkımızda, Kurumsal, semtler, rehberler) ----------
// Her düzenlenebilir öğe kaynakta kalıcı bir kimlik taşır: data-y="yN". Değişiklik yalnızca o öğenin iç kısmına,
// ham kaynak metinde uygulanır (DOM'a çevirip yeniden yazma yok); dosyanın geri kalanı bayt bayt korunur.
const SEMT_AD = { atasehir: 'Ataşehir', bebek: 'Bebek', besiktas: 'Beşiktaş', etiler: 'Etiler', kadikoy: 'Kadıköy', levent: 'Levent', nisantasi: 'Nişantaşı', sisli: 'Şişli' };
const REHBER_AD = { 'baski-dosyasi-hazirlama': 'Baskı dosyası hazırlama', 'branda-mi-mesh-mi': 'Branda mı, mesh mi?', 'cam-filmi-secimi': 'Cam filmi seçimi', 'fotoblok-foreks-baski': 'Fotoblok (foreks) baskı', 'fuar-ve-etkinlik-baski-listesi': 'Fuar ve etkinlik baskı listesi', 'ofis-cam-filmi-fiyati': 'Ofis cam filmi fiyatı', 'sticker-olcu-ve-kesim-payi': 'Sticker ölçüsü ve kesim payı' };
const guzelAd = (slug) => slug.split('-').map((w, n) => (n ? w : w.charAt(0).toLocaleUpperCase('tr') + w.slice(1))).join(' ');
// İçeriği doğrudan sayfa dosyasında duran hizmet sayfaları (başlık, yazı ve fotoğrafları panelden değişir)
const HTML_HIZMET = [['folyo-yazi-kesim', 'Folyo yazı kesim'], ['kartvizit-baski', 'Kartvizit baskı'], ['davetiye-baski', 'Davetiye baskı'], ['sicak-dtf-baski', 'Sıcak DTF baskı'], ['soguk-dtf-baski', 'Soğuk DTF baskı'],
  ['pirinc-tabela', 'Pirinç tabela'], ['yonlendirme-tabelalari', 'Yönlendirme tabelaları'], ['vitrin-giydirme', 'Vitrin giydirme'], ['cam-yazisi-uygulama', 'Cam yazısı uygulama'], ['folyo-kaplama', 'Folyo kaplama'],
  ['santiye-paravani-giydirme', 'Şantiye paravanı giydirme'], ['fuar-projeleri', 'Fuar projeleri'], ['ayakli-panolar', 'Ayaklı panolar']];
function htmlAlbumleri(hi, hr) {
  const A = [];
  A.push({ id: 'html:site/index.html', tur: 'html', grup: 'ana', ad: 'Ana sayfa yazıları', aciklama: 'Ürün ve hizmet kutuları, bölüm yazıları ve fotoğraflar', dosya: 'site/index.html', alan: null, sayfa: '/', veri: null, oid: null, googleYok: true });
  const ekle = (dosya, ad, grup, aciklama) => A.push({ id: 'html:' + dosya, tur: 'html', grup, ad, aciklama, dosya, alan: null, sayfa: '/' + dosya.replace(/^site\//, '').replace(/index\.html$/, ''), veri: null, oid: null });
  ekle('site/hakkimizda/index.html', 'Hakkımızda', 'bilgi', 'Bilgi sayfası');
  ekle('site/kurumsal/index.html', 'Kurumsal', 'bilgi', 'Bilgi sayfası');
  for (const [d, ad] of HTML_HIZMET) ekle(`site/${d}/index.html`, ad, 'hizmet', 'Hizmet sayfası');
  ekle('site/teslimat-ve-kargo/index.html', 'Teslimat ve kargo', 'bilgi', 'Bilgi sayfası');
  for (const [d, ad] of [['kvkk', 'KVKK aydınlatma metni'], ['mesafeli-satis-sozlesmesi', 'Mesafeli satış sözleşmesi'], ['on-bilgilendirme-formu', 'Ön bilgilendirme formu'], ['iade-ve-degisim', 'İade ve değişim'], ['cerez-politikasi', 'Çerez politikası']]) ekle(`site/${d}/index.html`, ad, 'yasal', 'Yasal metin');
  ekle('site/siparis-durumu/index.html', 'Sipariş durumu sorgulama', 'bilgi', 'Bilgi sayfası');
  ekle('site/istanbul/index.html', 'İstanbul (semtler ana sayfası)', 'semt', 'Semt sayfaları girişi');
  for (const e of (hi || [])) if (e.type === 'tree' && /^[a-z0-9-]+$/.test(e.name)) { const k = e.name.replace(/-dijital-baski$/, ''); ekle(`site/istanbul/${e.name}/index.html`, SEMT_AD[k] || guzelAd(k), 'semt', 'Semt sayfası'); }
  ekle('site/rehber/index.html', 'Rehber (ana sayfa)', 'rehber', 'Rehber yazıları girişi');
  for (const e of (hr || [])) if (e.type === 'tree' && /^[a-z0-9-]+$/.test(e.name)) ekle(`site/rehber/${e.name}/index.html`, REHBER_AD[e.name] || guzelAd(e.name), 'rehber', 'Rehber yazısı');
  return A;
}
async function sayfaOku(sha, dosya) {
  const j = await gh('/sayfa', 'POST', { sha, dosya });
  const d = j && j.data && j.data.repository && j.data.repository.d;
  if (!d || typeof d.text !== 'string') throw new Error('Sayfa okunamadı: ' + dosya);
  return d;
}
const HTML_IZINLI = /^(?:[^<]|<(?:strong|b)>|<\/(?:strong|b)>|<br\s*\/?>|<a\s+href="[^"<>]*"(?:\s+(?:target|rel)="[^"<>]*")*>|<\/a>)*$/;
const HTML_ETIKET_AD = { h1: 'Sayfa başlığı', h2: 'Ara başlık', h3: 'Küçük başlık', p: 'Paragraf', li: 'Madde', span: 'Madde', b: 'Adım adı' };
// Düzenlenebilir bölge: <main> başından alt kısma (<footer>) kadar; menü ve alt kısım buraya girmez.
function htmlBolge(src) {
  const m0 = src.indexOf('<main'), m1 = src.indexOf('</main>');
  if (m0 < 0 || m1 < m0 || src.indexOf('<main', m0 + 1) >= 0) return [-1, -1];
  const f = src.indexOf('<footer', m1);
  return [m0, f > m1 ? f : m1];
}
function htmlOgeleri(src) {
  // Tek <main> şartı; kimliği tekil olmayan öğeye dokunulmaz.
  const [m0, m1] = htmlBolge(src);
  if (m0 < 0) return [];
  const bolum = src.slice(m0, m1);
  const re = /<(h1|h2|h3|p|li|span|b)\b([^<>]*?)\sdata-y="(y\d+)"([^<>]*)>([\s\S]*?)<\/\1>/g; const L = []; let m;
  while ((m = re.exec(bolum))) {
    const bas = m0 + m.index + m[0].indexOf('>') + 1;
    L.push({ etiket: m[1], anahtar: m[3], bas, son: bas + m[5].length, ic: m[5], duzenlenir: HTML_IZINLI.test(m[5]) });
  }
  return L;
}
// <main> içindeki data-g kimlikli görseller
function htmlGorselleri(src) {
  const [m0, m1] = htmlBolge(src);
  if (m0 < 0) return [];
  const L = []; const re = /<img\s[^<>]*?\sdata-g="(g\d+)"[^<>]*>/g; let m; const bolum = src.slice(m0, m1);
  while ((m = re.exec(bolum))) {
    const t = m[0]; const a = (k) => { const x = t.match(new RegExp('\\s' + k + '="([^"]*)"')); return x ? entCoz(x[1]) : null; };
    L.push({ tur: 'gorsel', anahtar: m[1], bas: m0 + m.index, son: m0 + m.index + t.length, etiket: t, src: a('src'), alt: a('alt') || '' });
  }
  return L;
}
function htmlGorsel(src, anahtar) { const L = htmlGorselleri(src).filter((x) => x.anahtar === anahtar); return L.length === 1 ? L[0] : null; }
const BOLUM_AD = { urunler: 'Ürünler bölümü', hizmetler: 'Hizmetler bölümü', projeler: 'Projeler', sss: 'Sık sorulan sorular' };
function bolumAdi(src, konum) {
  let ad = 'Üst bölüm'; const re = /<section[^>]*\sid="([^"]+)"/g; let m;
  while ((m = re.exec(src)) && m.index < konum) ad = BOLUM_AD[m[1]] || m[1];
  return ad;
}
function htmlOge(src, anahtar) {
  const L = htmlOgeleri(src).filter((x) => x.anahtar === anahtar);
  return L.length === 1 ? L[0] : null; // kimlik tekil değilse dokunulmaz
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
const entCoz = (s) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+|#39);/gi, (t, k) => (k[0] === '#' ? String.fromCodePoint(k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)) : (ENT[k.toLowerCase()] ?? t)));
const entKac = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Ham iç HTML → düzenleyici metni (**kalın**, [yazı](adres), satır sonu)
function htmlDenMetin(ic) {
  return entCoz(ic.replace(/<br\s*\/?>/g, '\n').replace(/<\/?(?:strong|b)>/g, '**').replace(/<a\s+href="([^"<>]*)"[^<>]*>([\s\S]*?)<\/a>/g, (t, h, y) => `[${y}](${entCoz(h)})`)).trim();
}
// Düzenleyici metni → ham iç HTML. Bağlantıların açılış etiketi (target/rel dahil) eski içerikten aynen alınır.
function metindenHtml(metin, eskiIc) {
  const acilis = {}; for (const m of (eskiIc || '').matchAll(/(<a\s+href="([^"<>]*)"[^<>]*>)/g)) acilis[entCoz(m[2])] = m[1];
  const parcalar = []; let son = 0;
  for (const m of metin.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    parcalar.push(entKac(metin.slice(son, m.index)));
    parcalar.push((acilis[m[2]] || `<a href="${entKac(m[2]).replace(/"/g, '&quot;')}">`) + entKac(m[1]) + '</a>');
    son = m.index + m[0].length;
  }
  parcalar.push(entKac(metin.slice(son)));
  let h = parcalar.join('');
  let acik = false; h = h.replace(/\*\*/g, () => ((acik = !acik) ? '<strong>' : '</strong>'));
  return h.replace(/\n/g, '<br>');
}
// <title> ve meta açıklama; og: karşılıkları yalnızca önceden aynıysa birlikte güncellenir.
const META = { title: { ad: 'Google başlığı', seo: 'baslik', zorunlu: true }, description: { ad: 'Google açıklaması', seo: 'aciklama' } };
function metaAl(src, k) {
  if (k === 'title') { const m = src.match(/<title>([\s\S]*?)<\/title>/); return m ? entCoz(m[1]) : null; }
  const m = src.match(/<meta name="description" content="([^"]*)"/); return m ? entCoz(m[1]) : null;
}
function metaSayisi(src, k) { return (src.match(k === 'title' ? /<title>[\s\S]*?<\/title>/g : /<meta name="description" content="[^"]*"/g) || []).length; }
function metaKoy(src, k, eski, yeni) {
  if (metaSayisi(src, k) !== 1) throw new Error('Sayfanın Google ' + (k === 'title' ? 'başlığı' : 'açıklaması') + ' güvenle bulunamadı; değişiklik uygulanmadı.');
  const a = (v) => entKac(v).replace(/"/g, '&quot;');
  if (k === 'title') {
    src = src.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${entKac(yeni)}</title>`);
    for (const p of ['og:title', 'twitter:title']) src = src.replace(new RegExp(`(<meta (?:property|name)="${p}" content=")([^"]*)(")`), (t, b, v, s2) => (entCoz(v) === eski ? b + a(yeni) + s2 : t));
  } else {
    src = src.replace(/(<meta name="description" content=")([^"]*)(")/, (t, b, v, s2) => b + a(yeni) + s2);
    for (const p of ['og:description', 'twitter:description']) src = src.replace(new RegExp(`(<meta (?:property|name)="${p}" content=")([^"]*)(")`), (t, b, v, s2) => (entCoz(v) === eski ? b + a(yeni) + s2 : t));
  }
  return src;
}
// HTML işlemi: {tur:'html', album, anahtar ('yN' | 'title' | 'description'), eski (ham), yeni (ham)}
function htmlUygula(al, i, siki) {
  const src = al.veri.kaynak;
  if (i.anahtar === 'title' || i.anahtar === 'description') {
    const mevcut = metaAl(src, i.anahtar);
    if (siki && mevcut !== i.eski) throw Object.assign(new Error('Bu bölüm siz düzenlerken başka yerden değiştirilmiş.'), { islem: i, cakisma: true, mevcut });
    try { al.veri.kaynak = metaKoy(src, i.anahtar, mevcut, i.yeni); } catch (e) { if (siki) throw Object.assign(e, { islem: i }); }
    return;
  }
  if (/^g\d+$/.test(i.anahtar)) {
    const g = htmlGorsel(src, i.anahtar);
    if (!g) { if (siki) throw Object.assign(new Error('Bu fotoğraf sayfada artık bulunamıyor.'), { islem: i }); return; }
    if (g.src !== i.eski.src || g.alt !== i.eski.alt) { if (siki) throw Object.assign(new Error('Bu fotoğraf siz düzenlerken başka yerden değiştirilmiş.'), { islem: i, cakisma: true, mevcut: g.alt }); return; }
    if (siki && !/^\/img\/[A-Za-z0-9._\/-]+\.(?:webp|jpe?g|png)$/.test(i.yeni.src)) throw Object.assign(new Error('Fotoğraf adresi geçersiz.'), { islem: i });
    const ak = (v) => entKac(v).replace(/"/g, '&quot;');
    let t = g.etiket.replace(/(\ssrc=")[^"]*(")/, (x, a, b) => a + ak(i.yeni.src) + b);
    t = /\salt="/.test(t) ? t.replace(/(\salt=")[^"]*(")/, (x, a, b) => a + ak(i.yeni.alt) + b) : t.replace(/^<img/, '<img alt="' + ak(i.yeni.alt) + '"');
    if (siki && !t.includes('src="' + ak(i.yeni.src) + '"')) throw Object.assign(new Error('Fotoğraf sayfaya yazılamadı.'), { islem: i });
    if (i.yeni.w && i.yeni.h) t = t.replace(/(\swidth=")\d+(")/, (x, a, b) => a + i.yeni.w + b).replace(/(\sheight=")\d+(")/, (x, a, b) => a + i.yeni.h + b);
    al.veri.kaynak = src.slice(0, g.bas) + t + src.slice(g.son); return;
  }
  const o = htmlOge(src, i.anahtar);
  if (!o) { if (siki) throw Object.assign(new Error('Bu yazı sayfada artık bulunamıyor.'), { islem: i }); return; }
  if (o.ic !== i.eski) { if (siki) throw Object.assign(new Error('Bu bölüm siz düzenlerken başka yerden değiştirilmiş.'), { islem: i, cakisma: true, mevcut: htmlDenMetin(o.ic) }); return; }
  if (siki) { const h = korumaHatasi(htmlDenMetin(i.eski), htmlDenMetin(i.yeni)); if (h) throw Object.assign(new Error(h), { islem: i }); if (!HTML_IZINLI.test(i.yeni)) throw Object.assign(new Error('Yazıda izin verilmeyen biçim var.'), { islem: i }); }
  al.veri.kaynak = src.slice(0, o.bas) + i.yeni + src.slice(o.son);
}

async function htmlYukle(al) {
  if (al.veri) return true;
  yukleniyorEkrani('Sayfa açılıyor…');
  try { const d = await sayfaOku(D.sha, al.dosya); al.veri = { kaynak: d.text }; al.oid = d.oid; return true; }
  catch (e) { if (!e.oturum) hataPenceresi('Sayfa açılamadı', e.message); return false; }
}
function htmlEkrani(al) {
  if (!al.veri) { htmlYukle(al).then((ok) => (ok ? ciz() : git({ ad: 'ana' }, true))); return; }
  const g = gorunenAlbum(al); const src = g.veri.kaynak;
  const sekme = D.ekran.sekme === 'google' && !al.googleYok ? 'google' : 'metin';
  const bekleyen = new Set(D.islemler.filter((i) => i.album === al.id).map((i) => i.anahtar));
  let govde;
  if (sekme === 'metin') {
    const L = [...htmlOgeleri(src), ...htmlGorselleri(src)].sort((a, b) => a.bas - b.bas);
    let sonBolum = null; const parca = [];
    for (const o of L) {
      const bl = al.dosya === 'site/index.html' ? bolumAdi(src, o.bas) : null;
      if (bl && bl !== sonBolum) { parca.push(`</ul><div class="bolum">${kacir(bl)}</div><ul class="liste kartlar">`); sonBolum = bl; }
      if (o.tur === 'gorsel') parca.push(`<li><button class="metin-kart gorsel-kart" data-anahtar="${o.anahtar}"><img src="${kacir(resimAdresi(o.src))}" alt=""><span><span class="mk-ad">Fotoğraf${bekleyen.has(o.anahtar) ? ' <span class="rozet">değişti</span>' : ''}</span><span class="mk-deger">${kacir(o.alt || 'Açıklama yok')}</span></span></button></li>`);
      else parca.push(`<li><button class="metin-kart ${o.duzenlenir ? '' : 'soluk'}" data-anahtar="${o.anahtar}" ${o.duzenlenir ? '' : 'disabled'}>
        <span class="mk-ad">${HTML_ETIKET_AD[o.etiket]}${bekleyen.has(o.anahtar) ? ' <span class="rozet">değişti</span>' : ''}${o.duzenlenir ? '' : ' · sabit tasarım öğesi, buradan değişmez'}</span>
        <span class="mk-deger">${kacir(sade(htmlDenMetin(o.ic)))}</span></button></li>`);
    }
    govde = `<div class="aciklama-not">Sayfadaki yazı ve fotoğraflar sırayla. Değiştirmek için dokunun. Tasarım ve menü buradan değişmez.${al.dosya === 'site/index.html' ? ' Üst başlık, sipariş düğmeleri, öne çıkanlar, ne yapıyoruz kartları, referanslar, kısa hakkımızda ve SSS “Anasayfa yazıları”nda; proje kategorileri “Projelerimiz ve referanslarımız” bölümündedir.' : ''}</div>
      <ul class="liste kartlar">${parca.join('')}</ul>`;
  } else {
    const t = metaAl(src, 'title') || '', d = metaAl(src, 'description') || '';
    govde = `<div class="g-onizleme"><div class="g-site">IstanbulPrintLab</div><div class="g-adres">istanbulprintlab.com${kacir(al.sayfa === '/' ? '' : ' › ' + al.sayfa.replace(/^\/|\/$/g, '').split('/').join(' › '))}</div>
      <div class="g-baslik">${kacir(t)}</div><div class="g-aciklama">${kacir(d)}</div></div>
      <div class="aciklama-not">Yaklaşık görünüm. Google başlığı ve açıklamayı farklı gösterebilir.</div>
      <ul class="liste kartlar">${['title', 'description'].map((k) => `<li><button class="metin-kart" data-anahtar="${k}"><span class="mk-ad">${META[k].ad}${bekleyen.has(k) ? ' <span class="rozet">değişti</span>' : ''}</span><span class="mk-deger">${kacir(metaAl(src, k) || 'Boş')}</span></button></li>`).join('')}</ul>`;
  }
  kok.innerHTML = `<div class="ust"><button class="geri" id="geri" aria-label="Geri">‹</button><h1>${kacir(al.ad)}</h1>
      ${hizmetKapali(al.sayfa) || al.yeni ? '' : `<a class="dugme ust-baglanti" href="${kacir(siteYolu(al.sayfa))}" target="_blank" rel="noopener">Sayfayı aç</a>`}</div>
    ${kaldirilabilirMi(al) ? hizmetDurumKutusu(al.sayfa) : ''}
    <div class="sekmeler" role="tablist">${(al.googleYok ? [['metin', 'Yazılar ve fotoğraflar']] : [['metin', 'Metinler'], ['google', 'Google']]).map(([k, ad]) => `<button role="tab" data-sekme="${k}" class="${k === sekme ? 'secili' : ''}">${ad}</button>`).join('')}</div>${govde}`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-sekme]').forEach((b) => b.onclick = () => { D.ekran = { ...D.ekran, sekme: b.dataset.sekme }; history.replaceState(D.ekran, ''); ciz(); });
  kok.querySelectorAll('[data-anahtar]').forEach((b) => b.onclick = () => (/^g\d+$/.test(b.dataset.anahtar) ? htmlGorselDuzenle(al, b.dataset.anahtar) : htmlDuzenle(al, b.dataset.anahtar)));
  hizmetDurumOlaylari();
  yayinCubugu();
}
function htmlDuzenle(al, anahtar, baslangic) {
  const g = gorunenAlbum(al); const meta = META[anahtar];
  const oGor = meta ? null : htmlOge(g.veri.kaynak, anahtar);
  const oAsil = meta ? null : htmlOge(al.veri.kaynak, anahtar);
  if (!meta && (!oGor || !oAsil || !oAsil.duzenlenir)) return hataPenceresi('Düzenlenemiyor', 'Bu yazı bu sayfada güvenle bulunamadı.');
  if (meta && metaSayisi(al.veri.kaynak, anahtar) !== 1) return hataPenceresi('Düzenlenemiyor', 'Bu sayfanın Google alanı güvenle bulunamadı.');
  const eskiHam = meta ? metaAl(al.veri.kaynak, anahtar) : oAsil.ic; // sitedeki hal
  const eskiMetin = meta ? eskiHam : htmlDenMetin(eskiHam);
  const ilk = baslangic !== undefined ? baslangic : (meta ? metaAl(g.veri.kaynak, anahtar) : htmlDenMetin(oGor.ic));
  const def = meta ? { ad: meta.ad, tip: anahtar === 'title' ? 'satir' : 'paragraf', zorunlu: meta.zorunlu, seo: meta.seo } : { ad: HTML_ETIKET_AD[oAsil.etiket], tip: oAsil.etiket === 'p' || oAsil.etiket === 'li' ? 'paragraf' : 'satir', zorunlu: true };
  const bekliyor = D.islemler.some((i) => i.album === al.id && i.anahtar === anahtar);
  const p = perde(`<h2>${kacir(def.ad)}</h2>${meta ? '' : CEVIRI_UYARI(al, def)}
    ${def.tip === 'satir' ? `<input class="duz" id="dg" value="${kacir(ilk)}">` : `<textarea class="duz" id="dg" rows="7">${kacir(ilk)}</textarea>`}
    <div class="sayac" id="sy"></div>
    ${degiskenler(String(ilk || '')).length ? `<div class="kilit-not">🔒 ${kacir(degiskenler(String(ilk)).join(', '))} otomatik fiyattır; değiştirmeyin.</div>` : ''}
    ${/\*\*|\]\(/.test(String(ilk || '')) ? '<div class="aciklama-not perde-not">** arasındaki yazı kalın görünür. [yazı](adres) bir bağlantıdır: yazısını değiştirebilirsiniz, adresini değil.</div>' : ''}
    ${al.grup === 'yasal' && !meta ? '<div class="uyari kucuk-uyari"><b>Hukuki metin.</b> Bu yazı müşteriyle aranızdaki sözleşmenin ya da yasal bilgilendirmenin parçasıdır. Değişiklikten siz sorumlusunuz; önemli değişikliklerde avukatınıza ya da mali müşavirinize danışın.</div>' : ''}
    <div id="uy"></div>
    <button class="dugme ana tam" id="kaydet">Taslağa kaydet</button>
    ${bekliyor ? '<button class="dugme tam ara-bosluk" id="geri2">Bu değişikliği geri al (sitedeki hale dön)</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  const k = $('#dg', p);
  const oku = () => k.value.replace(/\r/g, '').replace(def.tip === 'satir' ? /\n/g : /$^/, ' ');
  const guncelle = () => { const v = oku(); $('#sy', p).textContent = v.trim().length + ' karakter'; const U = def.seo ? seoUyarilari(al, def, v) : []; $('#uy', p).innerHTML = U.map((u) => `<div class="uyari">${kacir(u)}</div>`).join(''); };
  k.oninput = guncelle; guncelle();
  $('#vazgec', p).onclick = () => p.remove();
  const yaz = async (L) => { try { await taslakYaz(L); return true; } catch (e) { hataPenceresi('Kaydedilemedi', e.message); return false; } };
  if ($('#geri2', p)) $('#geri2', p).onclick = async () => { if (await yaz(D.islemler.filter((i) => !(i.album === al.id && i.anahtar === anahtar)))) { p.remove(); bildir('Değişiklik geri alındı'); ciz(); } };
  $('#kaydet', p).onclick = async () => {
    const v = oku().trim();
    const hata = bosHatasi(def, v) || korumaHatasi(eskiMetin, v);
    if (hata) { $('#uy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    if (al.grup === 'yasal' && !meta && !confirm('Bu bir hukuki metin. Değişikliği kontrol ettiniz ve sorumluluğunu alıyor musunuz?')) return;
    const yeniHam = meta ? v : metindenHtml(v, eskiHam);
    if (!meta && !HTML_IZINLI.test(yeniHam)) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Yazıda izin verilmeyen biçim var.</div>'; return; }
    const kalan = D.islemler.filter((i) => !(i.album === al.id && i.anahtar === anahtar));
    const degismedi = meta ? v === eskiHam : (v === eskiMetin || yeniHam === eskiHam);
    if (!(await yaz(degismedi ? kalan : [...kalan, { tur: 'html', album: al.id, anahtar, eski: eskiHam, yeni: yeniHam }]))) return;
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil. Hazır olunca “Yayınla”ya basın.', 3500); ciz();
  };
}
function htmlGorselDuzenle(al, anahtar) {
  const g = gorunenAlbum(al); const gGor = htmlGorsel(g.veri.kaynak, anahtar); const gAsil = htmlGorsel(al.veri.kaynak, anahtar);
  if (!gGor || !gAsil) return hataPenceresi('Düzenlenemiyor', 'Bu fotoğraf sayfada güvenle bulunamadı.');
  const onceki = D.islemler.find((i) => i.album === al.id && i.anahtar === anahtar);
  let yeni = { src: gGor.src, alt: gGor.alt }; let dosya = null;
  const p = perde(`<h2>Fotoğraf</h2>
    <img class="onizleme" id="oz" src="${kacir(resimAdresi(gGor.src))}" alt="">
    <button class="dugme tam" id="degistir">Fotoğrafı değiştir</button>
    <label class="alan"><span>Fotoğrafta ne var? (Google ve görme engelli ziyaretçiler için)</span><input class="duz" id="alt" value="${kacir(gGor.alt)}"></label>
    <div id="uy"></div>
    <button class="dugme ana tam" id="kaydet">Taslağa kaydet</button>
    ${onceki ? '<button class="dugme tam ara-bosluk" id="geri2">Sitedeki hale dön</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  const yaz = async (L, ek) => { try { await taslakYaz(L, ek); return true; } catch (e) { hataPenceresi('Kaydedilemedi', e.message); return false; } };
  if ($('#geri2', p)) $('#geri2', p).onclick = async () => { if (await yaz(D.islemler.filter((i) => i !== onceki), { dosyaSil: onceki.dosya ? [onceki.dosya] : [] })) { p.remove(); ciz(); } };
  $('#degistir', p).onclick = () => {
    const inp = $('#dosya'); inp.value = ''; inp.multiple = false;
    inp.onchange = async () => {
      inp.multiple = true; const F = inp.files[0]; if (!F) return;
      try {
        const h = await kucult(F);
        const yol = `/img/yuklenen/sayfalar/istanbulprintlab-${slug(al.ad)}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}.jpg`;
        dosya = [yol, h.blob]; yeni = { ...yeni, src: yol, w: h.w, h: h.h };
        D.onizleme[yol] = URL.createObjectURL(h.blob); $('#oz', p).src = D.onizleme[yol];
      } catch (e) { hataPenceresi('Fotoğraf eklenemedi', e.message); }
    };
    inp.click();
  };
  $('#kaydet', p).onclick = async () => {
    yeni.alt = $('#alt', p).value.trim().replace(/[<>]/g, '');
    if (!yeni.alt) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Fotoğrafın kısa açıklamasını yazın.</div>'; return; }
    const eski = { src: gAsil.src, alt: gAsil.alt };
    const kalan = D.islemler.filter((i) => i !== onceki);
    const degismedi = yeni.src === eski.src && yeni.alt === eski.alt;
    const op = { tur: 'html', album: al.id, anahtar, eski, yeni, ...(dosya ? { dosya: dosya[0] } : onceki && onceki.dosya && onceki.yeni.src === yeni.src ? { dosya: onceki.dosya } : {}) };
    if (!(await yaz(degismedi ? kalan : [...kalan, op], { dosyaEkle: dosya ? [dosya] : [], dosyaSil: onceki && onceki.dosya && onceki.dosya !== op.dosya ? [onceki.dosya] : [] }))) return;
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil.', 3000); ciz();
  };
}
function htmlDegisikligiOzeti(i) {
  if (/^g\d+$/.test(i.anahtar)) return `Fotoğraf${i.yeni.src !== i.eski.src ? `: yeni fotoğraf <img class="ozet-kucuk" src="${kacir(resimAdresi(i.yeni.src))}" alt="">` : ': açıklama değişti'}`;
  const al = D.albumler.find((a) => a.id === i.album);
  let ad = META[i.anahtar] ? META[i.anahtar].ad : 'Yazı';
  if (!META[i.anahtar] && al && al.veri) { const o = htmlOge(al.veri.kaynak, i.anahtar); if (o) ad = HTML_ETIKET_AD[o.etiket]; }
  const k = (s) => { s = sade(META[i.anahtar] ? s : htmlDenMetin(s)); return s.length > 50 ? s.slice(0, 50) + '…' : s; };
  return `${kacir(ad)}: <s>${kacir(k(i.eski) || 'boş')}</s> → ${kacir(k(i.yeni) || 'boş')}`;
}

// ---------- iletişim bilgileri ----------
const ILETISIM_ALANLARI = [
  { yol: ['telefon'], ad: 'Telefon (WhatsApp da bu numara)', tip: 'satir', zorunlu: true, tekrar: true, ipucu: 'Örn. +90 532 523 73 64. Sitedeki bütün arama ve WhatsApp düğmeleri bu numaraya bağlanır.',
    dogrula: (v) => { const d = v.replace(/\D/g, '').replace(/^0090/, '90').replace(/^0/, '90'); const t = d.startsWith('90') ? d : '90' + d; return /^90[2-5]\d{9}$/.test(t) ? '' : 'Geçerli bir Türkiye telefon numarası yazın (ör. +90 532 523 73 64).'; } },
  { yol: ['eposta'], ad: 'E-posta', tip: 'satir', zorunlu: true, tekrar: true, ipucu: 'Teklif formları ve sitedeki e-posta bağlantıları.',
    dogrula: (v) => (/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(v) ? '' : 'Geçerli bir e-posta adresi yazın.') },
  { yol: ['adres'], ad: 'Açık adres', tip: 'satir', zorunlu: true, ipucu: 'Mahalle, sokak, numara. İlçe ayrı yazılır.', dogrula: (v) => (v.length > 120 ? 'Adres 120 karakteri geçmesin.' : /[<>"]/.test(v) ? 'Adreste < > " karakterleri kullanılamaz.' : '') },
  { yol: ['ilce'], ad: 'İlçe', tip: 'satir', zorunlu: true, dogrula: (v) => (/^[A-Za-zÇĞİÖŞÜçğıöşü .-]{2,30}$/.test(v) ? '' : 'Yalnızca ilçe adını yazın (ör. Kadıköy).') },
];

// ---------- fiyatlar ----------
// Her fiyatın birimi ve KDV türü sabittir; kullanıcı değiştiremez (build.py'deki KDV_DAHIL ve ARALIK ile aynı).
const FIYAT_GRUPLARI = [
  { ad: 'Metrekare fiyatları', not: 'KDV hariç girilir', kdv: 'haric', toplu: true, varsayilan: true, kalemler: [['cam_filmi', 'Ofis cam filmi', 'm²']] },
  { ad: 'Adet fiyatları', not: 'KDV hariç girilir', kdv: 'haric', toplu: true, kalemler: [['rollup', 'Roll-up 85×200', 'adet']] },
  { ad: 'Başlangıç fiyatları', not: 'KDV hariç girilir · sitede "…den başlayan" diye geçer', kdv: 'haric', toplu: true, kalemler: [['duvar_kagidi', 'Duvar kağıdı', 'başlangıç']] },
  { ad: 'Dekupe figür başlangıç fiyatı', not: 'KDV DAHİL girilir · sitede "…den başlayan" diye geçer', kdv: 'dahil', toplu: true, kalemler: [['dekupe', 'Dekupe figür', 'başlangıç']] },
  { ad: 'Cam filmi başlangıç fiyatı', not: 'KDV DAHİL girilir · sitede "…den başlar" diye geçer', kdv: 'dahil', toplu: true, kalemler: [['cam_filmi_baslangic', 'Ofis cam filmi', 'başlangıç']] },
  { ad: 'Pirinç tabela başlangıç fiyatı', not: 'KDV DAHİL girilir · sitede "…den başlar" diye geçer', kdv: 'dahil', toplu: true, kalemler: [['pirinc_baslangic', 'Pirinç tabela', 'başlangıç']] },
  { ad: '2027 takvim', not: 'Poster ve toplu KDV HARİÇ, çerçeveli KDV DAHİL girilir', kdv: 'dahil', toplu: true, kalemler: [['takvim', 'Takvim poster', 'adet'], ['takvim_cerceveli', 'Takvim, çerçeveli', 'adet'], ['takvim_50', 'Takvim toplu, 50+ adet', 'adet başı'], ['takvim_100', 'Takvim toplu, 100+ adet', 'adet başı']] },
];
const FIYAT_ARALIK = { asgari: [0, 20000], kargo_esik: [0, 200000], rollup: [500, 50000] };
const fiyatAralik = (k) => FIYAT_ARALIK[k] || [50, 30000];
const KDV = 0.20; // sitedeki hesaplayıcılar ve {{x+kdv}} ile aynı oran (build.py: ×1.2)
const tl = (n) => Math.round(n).toLocaleString('tr-TR') + ' ₺';
const yuzde = (e, y) => (e ? ((y - e) * 100 / e) : 0);
const yuzdeYaz = (p) => (p > 0 ? '+' : '') + p.toFixed(1).replace('.', ',') + '%';
function fiyatKalemi(k) { for (const g of FIYAT_GRUPLARI) for (const [a, ad, birim] of g.kalemler) if (a === k) return { k, ad, birim, grup: g }; return null; }
function fiyatKullanim(k) {
  const re = new RegExp('\\{\\{' + k + '(?:\\*[\\d.]+)?(?:\\+kdv|:ham)?\\}\\}', 'g'); let n = 0; const yerler = new Set();
  for (const a of D.albumler) { if (a.tur === 'fiyatlar') continue; const c = (JSON.stringify(a.veri).match(re) || []).length; if (c) { n += c; yerler.add(a.ad); } }
  return { n, yerler: [...yerler] };
}
const fiyatAlbum = () => D.albumler.find((a) => a.id === 'fiyatlar');
const karsilik = (g, v) => g.kdv === 'haric' ? `KDV (%20) dahil ${tl(v * (1 + KDV))}` : g.kdv === 'dahil' ? `KDV (%20) hariç ${tl(v / (1 + KDV))}` : '';

function fiyatlarEkrani() {
  const al = fiyatAlbum(); const g = gorunenAlbum(al);
  const satir = (grp, [k, ad, birim]) => {
    const v = g.veri[k], e = al.veri[k], degisti = v !== e;
    return `<li><button class="fiyat-satir" data-fiyat="${k}"><span class="fs-ad"><b>${kacir(ad)}</b><small>${kacir(birim)}${fiyatKullanim(k).n ? ' · sitede ' + fiyatKullanim(k).n + ' yerde' : ''}</small></span>
      <span class="fs-tutar"><b>${tl(v)}</b><small>${degisti ? `yayın bekliyor · sitede ${tl(e)} (${yuzdeYaz(yuzde(e, v))})` : kacir(karsilik(grp, v))}</small></span></button></li>`;
  };
  kok.innerHTML = `<div class="ust"><button class="geri" id="geri" aria-label="Geri">‹</button><h1>Diğer fiyatlar</h1></div>
    <div class="aciklama-not">Folyo, branda, sticker, foreks ve diğer 15 sipariş ürününün fiyatları ile asgari tutar ve ücretsiz kargo sınırı “Sipariş fiyatları” ekranındadır. Değişiklik "Yayınla"ya basana kadar sitede görünmez.</div>
    <button class="dugme tam" id="sfGit">Sipariş fiyatlarına git</button>
    <button class="buyuk-ekle ikincil" id="toplu">Toplu zam / indirim</button>
    ${FIYAT_GRUPLARI.map((grp) => `<div class="bolum">${kacir(grp.ad)} <span class="kdv-rozet ${grp.kdv}">${kacir(grp.not)}</span></div><ul class="liste">${grp.kalemler.map((x) => satir(grp, x)).join('')}</ul>`).join('')}
    <button class="dugme tam ara-bosluk" id="kmpGit">Kampanyalar (üstü çizili fiyat ve son gün)</button>`;
  $('#geri').onclick = () => history.back();
  $('#toplu').onclick = topluFiyat;
  $('#sfGit').onclick = () => git({ ad: 'album', id: 'siparisFiyat' });
  $('#kmpGit').onclick = () => git({ ad: 'kampanyalar' });
  kok.querySelectorAll('[data-fiyat]').forEach((b) => b.onclick = () => fiyatDuzenle(b.dataset.fiyat));
  yayinCubugu();
}

// Büyük değişiklikte (artış/azalış %50 üstü ya da %25 üstü indirim) ayrı onay. %50 üstü onay, değişikliğin kendisine bağlanır (eski → yeni).
const buyukMu = (e, y) => Math.abs(yuzde(e, y)) > 50;
const ikinciOnayGerekir = (e, y) => buyukMu(e, y) || yuzde(e, y) < -25;
function fiyatOnayEkrani(degisimler, baslik = 'Bu fiyat değişikliği büyük') {
  return new Promise((coz) => {
    const p = perde(`<h2>${kacir(baslik)}</h2>
      <div class="uyari">Lütfen tek tek kontrol edin. Uygulama kâr/maliyet kontrolü yapmaz.</div>
      <ul class="ozet">${degisimler.map(({ k, e, y }) => { const f = fiyatKalemi(k); return `<li><b>${kacir(f.ad)}</b> (${kacir(f.birim)}, ${f.grup.kdv === 'dahil' ? 'KDV dahil' : f.grup.kdv === 'haric' ? 'KDV hariç' : 'tutar'}): ${tl(e)} → <b>${tl(y)}</b> <span class="${y < e ? 'eksi' : 'arti'}">${yuzdeYaz(yuzde(e, y))}</span></li>`; }).join('')}</ul>
      <button class="dugme ana tam ara-bosluk" id="evet">Evet, bu fiyatlar doğru</button><button class="dugme tam ara-bosluk" id="hayir">Vazgeç</button>`, { kilitli: true });
    $('#evet', p).onclick = () => { p.remove(); coz(true); };
    $('#hayir', p).onclick = () => { p.remove(); coz(false); };
  });
}
async function fiyatlariKaydet(degisimler) {
  // degisimler: [{k, e (sitedeki), y (yeni)}]. Her fiyat ayrı "alan" işlemi; %50 üstü onaylılar için buyuk_onay kaydı eklenir.
  const al = fiyatAlbum();
  let L = D.islemler.slice();
  for (const { k, y } of degisimler) {
    const yol = [k]; const onceki = L.find((i) => i.album === al.id && i.tur === 'alan' && esit(i.yol, yol));
    const eski = onceki ? onceki.eski : al.veri[k];
    L = L.filter((i) => i !== onceki && !(i.album === al.id && esit(i.yol, ['buyuk_onay', k])));
    if (y !== eski) {
      L.push({ tur: 'alan', album: al.id, yol, eski, yeni: y });
      if (buyukMu(eski, y)) L.push({ tur: 'alan', album: al.id, yol: ['buyuk_onay', k], eski: kopya(yolAl(al.veri, ['buyuk_onay', k])), yeni: [eski, y] });
    }
  }
  await taslakYaz(L);
}

function fiyatDuzenle(k) {
  const al = fiyatAlbum(); const f = fiyatKalemi(k); const g = gorunenAlbum(al);
  const e = al.veri[k], simdi = g.veri[k]; const [lo, hi] = fiyatAralik(k); const kul = fiyatKullanim(k);
  const p = perde(`<h2>${kacir(f.ad)}</h2>
    <div class="kdv-rozet buyuk ${f.grup.kdv}">${kacir(f.birim)} · ${kacir(f.grup.not)}</div>
    <label class="alan"><span>Yeni fiyat (₺)</span><input class="duz fiyat-girdi" id="fg" inputmode="numeric" pattern="[0-9]*" value="${simdi}"></label>
    <div id="fo" class="fiyat-ozet"></div>
    <div class="aciklama-not perde-not">${kul.n ? `Sitede ${kul.n} yerde geçiyor: ${kacir(kul.yerler.slice(0, 6).join(', '))}${kul.yerler.length > 6 ? '…' : ''}.` : 'Fiyat hesaplayıcılarında kullanılıyor.'} Hepsi birlikte güncellenir.</div>
    <div id="uy"></div>
    <button class="dugme ana tam" id="kaydet">Taslağa kaydet</button>
    ${simdi !== e ? '<button class="dugme tam ara-bosluk" id="geri">Sitedeki fiyata dön</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  const k1 = $('#fg', p);
  const oku = () => (/^\d+$/.test(k1.value.trim()) ? parseInt(k1.value.trim(), 10) : NaN);
  const goster = () => {
    const y = oku();
    $('#fo', p).innerHTML = isNaN(y) ? '<div class="hata-kutu bosluksuz">Yalnızca rakam girin (kuruş ve nokta olmadan).</div>'
      : `<div class="fo-satir"><span>Sitedeki fiyat</span><b>${tl(e)}</b></div><div class="fo-satir"><span>Yeni fiyat</span><b>${tl(y)}</b></div>
         <div class="fo-satir"><span>Değişim</span><b class="${y < e ? 'eksi' : y > e ? 'arti' : ''}">${yuzdeYaz(yuzde(e, y))}</b></div>
         ${f.grup.kdv ? `<div class="fo-satir"><span>${f.grup.kdv === 'haric' ? 'Sitede KDV (%20) dahil görünen' : 'KDV (%20) hariç karşılığı'}</span><b>${tl(f.grup.kdv === 'haric' ? y * (1 + KDV) : y / (1 + KDV))}</b></div>` : ''}`;
  };
  k1.oninput = goster; goster();
  $('#vazgec', p).onclick = () => p.remove();
  if ($('#geri', p)) $('#geri', p).onclick = async () => { try { await fiyatlariKaydet([{ k, e, y: e }]); } catch (x) { return hataPenceresi('Kaydedilemedi', x.message); } p.remove(); ciz(); };
  $('#kaydet', p).onclick = async () => {
    const y = oku();
    if (isNaN(y)) return;
    if (y < lo || y > hi) { $('#uy', p).innerHTML = `<div class="hata-kutu bosluksuz">Bu fiyat ${tl(lo)} ile ${tl(hi)} arasında olmalı.</div>`; return; }
    if (ikinciOnayGerekir(e, y) && !(await fiyatOnayEkrani([{ k, e, y }]))) return;
    try { await fiyatlariKaydet([{ k, e, y }]); } catch (x) { return hataPenceresi('Kaydedilemedi', x.message); }
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil. Hazır olunca “Yayınla”ya basın.', 3500); ciz();
  };
}

// ---------- kampanyalar (indirim) ----------
// siparis/src/fiyatlar.json → urunler[kod].kampanya = {oran, baslangic, bitis}; biten kampanyalar kampanya_gecmisi'ne yazılır.
// Fiyat Etiketi Yönetmeliği (11.10.2025 değişikliği): indirimden önceki fiyat = indirimden önceki 10 gündeki en düşük fiyat.
// Bu yüzden kampanya ancak son 10 günde fiyat artışı ya da başka kampanya yoksa başlatılabilir; site eski ve indirimli fiyatı
// kampanyanın başlangıç ve bitiş günüyle birlikte gösterir.
const gunTR = (d) => new Date((d ? new Date(d + 'T12:00:00Z').getTime() : Date.now()) + 3 * 3600 * 1000).toISOString().slice(0, 10);
const gunEkle = (g, n) => new Date(new Date(g + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
const gunYaz = (g) => g ? g.split('-').reverse().join('.') : '';
function kmpDurum(k) {
  if (!k) return null; const b = gunTR();
  if (k.bitis < b) return 'bitti'; if (k.baslangic > b) return 'bekliyor'; return 'suruyor';
}
// ürünün kampanyaya giren birim fiyatları: {anahtar: fiyat}
function birimFiyatlar(u) {
  const F = {};
  (u.malzemeler || []).forEach((m) => { if (typeof m.m2 === 'number' && m.m2 > 0) F['m:' + m.kod] = m.m2; });
  (u.kademeler || []).forEach((m, i) => { if (typeof m.m2 === 'number') F['k:' + (m.ad || i)] = m.m2; });
  (u.paketler || []).forEach((m) => ['tek', 'cift'].forEach((t) => { if (typeof m[t] === 'number') F['p:' + m.adet + ':' + t] = m[t]; }));
  if (typeof u.metre_fiyat === 'number') F.metre = u.metre_fiyat;
  if (u.tabaka && typeof u.tabaka.fiyat === 'number') F.tabaka = u.tabaka.fiyat;
  if (u.tur === 'hazir') { if ((u.olculer || []).length) u.olculer.forEach((o) => { if (typeof o.birim === 'number' && !o.kampanya_disi) F['o:' + o.kod] = o.birim; }); else if (typeof u.birim === 'number') F.birim = u.birim; }
  return F;
}
function enDusukBirim(u) { const v = Object.values(birimFiyatlar(u)); return v.length ? Math.min(...v) : null; }
// Son 10 günde (başlangıçtan önce) bu ürünün fiyatı artırılmış mı? GitHub geçmişinden bakılır.
async function fiyatArtisiVarMi(kod, baslangic) {
  const simdi = birimFiyatlar((sfAlbum().veri.urunler || {})[kod] || {});
  const j = await gh('/fiyatGecmisi', 'POST', { since: gunEkle(baslangic, -11) });
  const S = [];
  for (const s of (j.surumler || [])) { try { const u = (JSON.parse(s.text).urunler || {})[kod]; if (u) S.push({ tarih: s.tarih, F: birimFiyatlar(u) }); } catch (_) {} }
  S.sort((a, b) => (a.tarih < b.tarih ? -1 : a.tarih > b.tarih ? 1 : 0));
  let sonuc = null;
  for (const [k, v0] of Object.entries(simdi)) {
    let son = -1; S.forEach((s, n) => { if (s.F[k] != null && s.F[k] < v0) son = n; });
    if (son < 0) continue;
    const artis = S[son + 1] ? S[son + 1].tarih : gunTR(); // fiyatın yükseldiği gün
    if (!sonuc || artis > sonuc.tarih) sonuc = { tarih: artis, eski: S[son].F[k], yeni: v0 };
  }
  return sonuc ? { ...sonuc, enErken: gunEkle(sonuc.tarih, 11) } : null;
}
function kampanyalarEkrani() {
  const sf = sfAlbum(); if (!sf) return git({ ad: 'ana' }, true);
  const g = gorunenAlbum(sf); const U = g.veri.urunler || {};
  const satir = (kod) => {
    const u = U[kod]; const k = u.kampanya; const d = kmpDurum(k); const bek = D.islemler.some((i) => i.album === 'siparisFiyat' && esit(i.yol, ['urunler', kod, 'kampanya']));
    const siteK = ((sf.veri.urunler || {})[kod] || {}).kampanya; const yayinda = bek ? esit(siteK, k) : true;
    const alt = !k || d === 'bitti' ? 'Kampanya yok' : `%${k.oran} · ${gunYaz(k.baslangic)} – ${gunYaz(k.bitis)} · ${!yayinda ? 'TASLAK' : d === 'suruyor' ? 'SÜRÜYOR' : 'başlamadı'}`;
    return `<li><button class="fiyat-satir" data-kmp="${kacir(kod)}"><span class="fs-ad"><b>${kacir(u.ad)}</b><small>${kacir(alt)}${bek ? ' · yayın bekliyor' : ''}</small></span><span class="fs-tutar"><b>${k && d !== 'bitti' ? '−%' + k.oran : '›'}</b></span></button></li>`;
  };
  kok.innerHTML = `${ustCubuk('Kampanyalar', '/')}
    <div class="aciklama-not">Bir ürüne indirim yapın: oranı, başlangıç ve son günü seçin. Sitede eski fiyat üstü çizili, yanında indirimli fiyat ve kampanyanın başlangıç–bitiş günleri görünür; hesaplayıcı ve kartla ödeme indirimli tutarı alır. Son gün bitince fiyat kendiliğinden eski haline döner.</div>
    <div class="uyari kucuk-uyari">Yasa gereği üstü çizili fiyat, indirimden önceki 10 gündeki en düşük fiyat olmalı. Bu yüzden son 10 günde fiyatı artırılan ya da kampanyası biten üründe yeni kampanya başlatılamaz; uygulama bunu sizin yerinize kontrol eder. Kampanya süren üründe fiyat değiştirilemez.</div>
    <ul class="liste">${Object.keys(U).map(satir).join('')}</ul>`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-kmp]').forEach((b) => b.onclick = () => kampanyaDuzenle(b.dataset.kmp));
  yayinCubugu();
}
function kampanyaDuzenle(kod) {
  const sf = sfAlbum(); const g = gorunenAlbum(sf); const u = (g.veri.urunler || {})[kod]; if (!u) return;
  const k = u.kampanya && kmpDurum(u.kampanya) !== 'bitti' ? u.kampanya : null; const bugun = gunTR();
  const ornek = enDusukBirim(u);
  const p = perde(`<h2>${kacir(u.ad)} · kampanya</h2>
    ${k ? `<div class="uyari kucuk-uyari">Şu an: %${k.oran} indirim, ${gunYaz(k.baslangic)} – ${gunYaz(k.bitis)} (${kmpDurum(k) === 'suruyor' ? 'sürüyor' : 'henüz başlamadı'}).</div>` : ''}
    <label class="alan"><span>İndirim oranı (%)</span><input class="duz fiyat-girdi" id="ko" inputmode="numeric" pattern="[0-9]*" value="${k ? k.oran : ''}" placeholder="örn. 15"></label>
    <label class="alan"><span>Başlangıç günü</span><input class="duz" id="kb" type="date" min="${bugun}" value="${k ? k.baslangic : bugun}"></label>
    <label class="alan"><span>Son gün (bu gün dahil)</span><input class="duz" id="ke" type="date" min="${bugun}" value="${k ? k.bitis : gunEkle(bugun, 14)}"></label>
    <div id="kozet" class="fiyat-ozet"></div><div id="kuy"></div>
    <button class="dugme ana tam" id="kkaydet">Taslağa kaydet</button>
    ${k ? '<button class="dugme tehlike tam ara-bosluk" id="kbitir">Kampanyayı bitir / iptal et</button>' : ''}
    <button class="dugme tam ara-bosluk" id="kvz">Vazgeç</button>`, { tam: true });
  const oku = () => ({ oran: /^\d+$/.test($('#ko', p).value.trim()) ? parseInt($('#ko', p).value.trim(), 10) : NaN, baslangic: $('#kb', p).value, bitis: $('#ke', p).value });
  const hata = (v) => {
    if (!(v.oran >= 1 && v.oran <= 90)) return 'İndirim oranı 1 ile 90 arasında bir tam sayı olmalı.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.baslangic) || !/^\d{4}-\d{2}-\d{2}$/.test(v.bitis)) return 'Başlangıç ve son günü seçin.';
    if (v.bitis < v.baslangic) return 'Son gün, başlangıçtan önce olamaz.';
    if (v.bitis < bugun) return 'Son gün geçmişte olamaz.';
    if (!(k && k.baslangic === v.baslangic) && v.baslangic < bugun) return 'Başlangıç bugünden önce olamaz.';
    if (gunEkle(v.baslangic, 90) < v.bitis) return 'Kampanya en fazla 90 gün sürebilir.';
    return '';
  };
  const goster = () => {
    const v = oku(); const h = hata(v);
    $('#kozet', p).innerHTML = h ? `<div class="hata-kutu bosluksuz">${kacir(h)}</div>` : (ornek ? `<div class="fo-satir"><span>Sitede görünecek</span><b><s>${tl(ornek)}</s> → ${tl(Math.round(ornek * (1 - v.oran / 100)))}</b></div>` : '')
      + (h ? '' : `<div class="fo-satir"><span>Süre</span><b>${gunYaz(v.baslangic)} – ${gunYaz(v.bitis)}</b></div><div class="aciklama-not">Bütün malzeme ve paket fiyatlarına %${v.oran} indirim uygulanır (KDV hariç fiyatlar). Asgari sipariş tutarı ve kargo kuralları değişmez.</div>`);
  };
  ['#ko', '#kb', '#ke'].forEach((s) => $(s, p).oninput = goster); goster();
  $('#kvz', p).onclick = () => p.remove();
  const def = { yol: ['urunler', kod, 'kampanya'], ad: 'Kampanya: ' + u.ad, tip: 'yapi' };
  const gdef = { yol: ['urunler', kod, 'kampanya_gecmisi'], ad: 'Kampanya geçmişi: ' + u.ad, tip: 'yapi' };
  const gecmiseYaz = async (eski, bitis) => { // başlamış bir kampanya geçmişe yazılır (10 gün kuralı için)
    if (!eski || eski.baslangic > gunTR()) return;
    const G = kopya(u.kampanya_gecmisi || []); G.push({ oran: eski.oran, baslangic: eski.baslangic, bitis: bitis < eski.bitis ? bitis : eski.bitis });
    await alanKaydet(sfAlbum(), gdef, G.slice(-20));
  };
  if ($('#kbitir', p)) $('#kbitir', p).onclick = async () => {
    if (!confirm('Kampanya bitirilsin mi? Yayınlayınca sitede eski fiyat geri gelir.')) return;
    try { await gecmiseYaz(k, gunTR()); await alanKaydet(sfAlbum(), def, null); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Telefona kaydedildi — yayınlayınca kampanya biter'); ciz();
  };
  $('#kkaydet', p).onclick = async () => {
    const v = oku(); const h = hata(v); if (h) return goster();
    const uy = (t) => { $('#kuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${t}</div>`; };
    // aynı ürünün yayın bekleyen fiyat değişikliği varsa önce o yayınlanmalı
    if (D.islemler.some((i) => i.album === 'siparisFiyat' && i.yol[0] === 'urunler' && i.yol[1] === kod && !/^kampanya/.test(i.yol[2] || ''))) return uy('Bu ürünün yayın bekleyen fiyat değişikliği var. Önce onu yayınlayın, sonra kampanya ekleyin.');
    const yeniBaslangic = !(k && k.baslangic === v.baslangic && kmpDurum(k) === 'suruyor');
    if (yeniBaslangic) {
      const sinir = gunEkle(v.baslangic, -10);
      const onceki = [...(u.kampanya_gecmisi || []), ...(u.kampanya && kmpDurum(u.kampanya) === 'bitti' ? [u.kampanya] : [])].filter((x) => x.bitis >= sinir && x.bitis < v.baslangic);
      if (onceki.length) { const son = onceki.map((x) => x.bitis).sort().pop(); return uy(`Bu üründe ${gunYaz(son)} tarihinde biten bir kampanya var. Yasa gereği yeni kampanya en erken <b>${gunYaz(gunEkle(son, 11))}</b> günü başlayabilir.`); }
      $('#kkaydet', p).disabled = true; $('#kkaydet', p).textContent = 'Son 10 günün fiyatları kontrol ediliyor…';
      try {
        const a = await fiyatArtisiVarMi(kod, v.baslangic);
        if (a) { $('#kkaydet', p).disabled = false; $('#kkaydet', p).textContent = 'Taslağa kaydet'; return uy(`Bu ürünün fiyatı ${gunYaz(a.tarih)} tarihinde ${tl(a.eski)} → ${tl(a.yeni)} artırılmış. Yasa gereği indirim son 10 günün en düşük fiyatından yapılmalı; kampanya en erken <b>${gunYaz(a.enErken)}</b> günü başlayabilir.`); }
      } catch (e) { $('#kkaydet', p).disabled = false; $('#kkaydet', p).textContent = 'Taslağa kaydet'; return uy(kacir(e.message) + ' İnternet bağlantınızı kontrol edip tekrar deneyin.'); }
    }
    if (v.oran >= 50 && !confirm(`%${v.oran} indirim çok yüksek. Doğru mu?`)) { $('#kkaydet', p).disabled = false; $('#kkaydet', p).textContent = 'Taslağa kaydet'; return; }
    try {
      if (k && kmpDurum(k) === 'suruyor' && k.baslangic !== v.baslangic) await gecmiseYaz(k, gunTR());
      await alanKaydet(sfAlbum(), def, { oran: v.oran, baslangic: v.baslangic, bitis: v.bitis });
    } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); bildir('Telefona kaydedildi — yayınlayınca kampanya sitede görünür', 3500); ciz();
  };
}

function topluFiyat() {
  const al = fiyatAlbum(); const g = gorunenAlbum(al);
  const gruplar = FIYAT_GRUPLARI.filter((x) => x.toplu);
  const secili = new Set(gruplar.filter((x) => x.varsayilan).flatMap((x) => x.kalemler.map((k) => k[0])));
  let oran = 10, yuvar = 0, gecersiz = false;
  const p = perde('', { tam: true });
  const hesap = () => gruplar.flatMap((grp) => grp.kalemler.map(([k, ad]) => {
    const once = g.veri[k]; const ham = once * (1 + oran / 100);
    const y = yuvar ? Math.round(ham / yuvar) * yuvar : Math.round(ham);
    return { k, ad, grp, once, ham, y, e: al.veri[k] };
  }));
  const ciz2 = () => {
    const H = hesap();
    p.querySelector('.sayfa').innerHTML = `<div class="tutamak"></div><h2>Toplu zam / indirim</h2>
      <label class="alan"><span>Yüzde (indirim için eksi yazın, örn. -10)</span><input class="duz fiyat-girdi" id="or" inputmode="text" value="${oran}"></label>
      <div class="secenekler" id="yv">${[[0, 'Yuvarlama yok'], [10, '10 ₺'], [50, '50 ₺']].map(([v, ad]) => `<button data-yv="${v}" class="${v === yuvar ? 'secili' : ''}">${ad}</button>`).join('')}</div>
      <div class="aciklama-not perde-not">Uygulama kâr/maliyet kontrolü yapmaz.</div>
      ${gruplar.map((grp) => `<div class="bolum perde-bolum">${kacir(grp.ad)} <span class="kdv-rozet ${grp.kdv}">${kacir(grp.not)}</span></div>
        <ul class="liste">${H.filter((x) => x.grp === grp).map((x) => `<li><label class="toplu-satir"><input type="checkbox" data-k="${x.k}" ${secili.has(x.k) ? 'checked' : ''}>
          <span class="fs-ad"><b>${kacir(x.ad)}</b></span><span class="fs-tutar">${secili.has(x.k) ? `${tl(x.once)} → <b>${tl(x.y)}</b>${yuvar && Math.round(x.ham) !== x.y ? `<small>hesaplanan ${tl(x.ham)}</small>` : ''}` : `<small>${tl(x.once)} · değişmez</small>`}</span></label></li>`).join('')}</ul>`).join('')}
      <div id="uy"></div>
      <button class="dugme ana tam ara-bosluk" id="uygula">${secili.size} fiyata uygula</button>
      <button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`;
    const or = $('#or', p);
    or.onchange = () => { const t = or.value.trim().replace(',', '.').replace('%', ''); const v = /^[+-]?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN; if (!isNaN(v) && v > -90 && v < 300 && v !== 0) { gecersiz = false; if (v !== oran) { oran = v; ciz2(); } } else { gecersiz = true; $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Geçerli bir yüzde girin (örn. 10 ya da -15). İşlem yapılmadı.</div>'; } };
    p.querySelectorAll('[data-yv]').forEach((b) => b.onclick = () => { yuvar = +b.dataset.yv; ciz2(); });
    p.querySelectorAll('[data-k]').forEach((c) => c.onchange = () => { c.checked ? secili.add(c.dataset.k) : secili.delete(c.dataset.k); ciz2(); });
    $('#vazgec', p).onclick = () => p.remove();
    $('#uygula', p).onclick = async () => {
      or.onchange();
      if (gecersiz) return;
      const S = hesap().filter((x) => secili.has(x.k) && x.y !== x.once);
      if (!S.length) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Değişecek fiyat yok.</div>'; return; }
      const disari = S.filter((x) => { const [lo, hi] = fiyatAralik(x.k); return x.y < lo || x.y > hi; });
      if (disari.length) { $('#uy', p).innerHTML = `<div class="hata-kutu bosluksuz">İzin verilen aralığın dışına çıkıyor: ${kacir(disari.map((x) => x.ad).join(', '))}.</div>`; return; }
      // Her zaman tam liste onayı (toplu işlem); büyük olanlar ayrıca işaretli.
      if (!(await fiyatOnayEkrani(S.map((x) => ({ k: x.k, e: x.e, y: x.y })), S.length + ' fiyat değişecek'))) return;
      try { await fiyatlariKaydet(S.map((x) => ({ k: x.k, e: x.e, y: x.y }))); } catch (x) { return hataPenceresi('Kaydedilemedi', x.message); }
      p.remove(); bildir(S.length + ' fiyat telefona kaydedildi — henüz sitede değil.', 3500); ciz();
    };
  };
  ciz2();
}

// ---------- sipariş fiyatları (siparis/src/fiyatlar.json) ----------
// Hesaplayıcıların kullandığı bütün fiyatlar. Yapı değiştirilemez; yalnızca fiyat sayıları değişir.
const URUN_ADI = { 'foreks-baski': 'Foreks Baskı', 'fotoblok-baski': 'Fotoblok Baskı' };
const hazirFiyatiBaskaYerde = (u) => (u.olculer || []).some((o) => o.fiyat_dahil);
function siparisKalemleri(V) {
  const K = [];
  const ekle = (yol, urun, ad, birim, tip = 'tl') => K.push({ yol, urun, ad, birim, tip });
  ekle(['genel', 'asgari_baski'], 'Genel', 'Asgari sipariş tutarı (KDV hariç girilir; sitede KDV dahil gösterilir)', 'sipariş başı');
  ekle(['genel', 'kargo_ucretsiz_esik'], 'Genel', 'Ücretsiz kargo sınırı (KDV dahil)', 'sipariş tutarı');
  ekle(['genel', 'kargo_ucreti'], 'Genel', 'Kargo ücreti, sınırın altında (KDV dahil)', 'sipariş başı');
  if (typeof V.genel?.kargo_max_m2 === 'number') ekle(['genel', 'kargo_max_m2'], 'Genel', 'Ücretsiz kargo m² sınırı', 'üstünde ürün bedeli hemen ödenir, kargo ayrıca bildirilir', 'm2');
  if (typeof V.genel?.yurtdisi_carpan === 'number') ekle(['genel', 'yurtdisi_carpan'], 'Genel', 'Yurt dışı fiyat çarpanı (KDV’siz fiyat ×, KDV alınmaz)', 'çarpan', 'carpan');
  for (const [kod, u] of Object.entries(V.urunler || {})) {
    const ad = u.ad || URUN_ADI[kod] || kod; const y = (...p) => ['urunler', kod, ...p];
    (u.malzemeler || []).forEach((m, i) => { if (typeof m.m2 === 'number' && m.m2 > 0) ekle(y('malzemeler', i, 'm2'), ad, (u.malzeme_baslik ? u.malzeme_baslik + ' ' : '') + m.ad, 'm²'); });
    (u.kademeler || []).forEach((m, i) => ekle(y('kademeler', i, 'm2'), ad, m.ad, 'm²'));
    (u.paketler || []).forEach((m, i) => { ekle(y('paketler', i, 'tek'), ad, m.adet + ' adet, tek yüz', 'paket'); if (typeof m.cift === 'number') ekle(y('paketler', i, 'cift'), ad, m.adet + ' adet, çift yüz', 'paket'); });
    if (typeof u.metre_fiyat === 'number') ekle(y('metre_fiyat'), ad, (u.rulo_en || 40) + ' cm rulo', 'metre');
    if (u.tabaka && typeof u.tabaka.fiyat === 'number') ekle(y('tabaka', 'fiyat'), ad, u.tabaka.en + ' × ' + u.tabaka.boy + ' cm tabaka', 'tabaka');
    if (u.kusgozu && typeof u.kusgozu.fiyat === 'number') ekle(y('kusgozu', 'fiyat'), ad, 'Kuşgözü', 'adet');
    if (u.cerceve) (u.cerceve.olculer || []).forEach((o, i) => Object.keys(o.fiyat || {}).forEach((r) => ekle(y('cerceve', 'olculer', i, 'fiyat', r), ad, 'Çerçeve ' + o.ad + ', ' + (r === 'mese' ? 'meşe' : r), 'adet')));
    // Hazır ürünler (levha, tabela, pano): ölçü başına ya da tek fiyat. Takvimin fiyatı “Diğer fiyatlar”dan gelir.
    if (u.tur === 'hazir' && !hazirFiyatiBaskaYerde(u)) {
      if ((u.olculer || []).length) u.olculer.forEach((o, i) => { if (typeof o.birim === 'number') ekle(y('olculer', i, 'birim'), ad, [o.boy_ad, o.ad].filter(Boolean).join(' · '), 'adet'); });
      else if (typeof u.birim === 'number') ekle(y('birim'), ad, 'Fiyat', /set/i.test(ad) ? 'set' : 'adet');
    }
    if (u.laminasyon && typeof u.laminasyon.carpan === 'number') ekle(y('laminasyon', 'carpan'), ad, 'Laminasyon ek ücreti', 'baskı fiyatına eklenir · çarpan olarak girilir (örn. 1,75 = %75)', 'carpan');
  }
  return K;
}
const sfAlbum = () => D.albumler.find((a) => a.id === 'siparisFiyat');
const sfYaz = (k, v) => k.tip === 'm2' ? String(v).replace('.', ',') + ' m²' : k.tip === 'carpan' ? (k.yol.includes('laminasyon') ? '+ %' + Math.round((v - 1) * 100) + ' (× ' + String(v).replace('.', ',') + ')' : '× ' + String(v).replace('.', ',')) : tl(v);
const sfAralik = (k) => k.yol[1] === 'kargo_max_m2' ? [1, 1000] : k.yol[1] === 'yurtdisi_carpan' ? [1, 3] : k.tip === 'carpan' ? [1, 4] : k.yol[1] === 'kargo_ucretsiz_esik' ? [0, 200000] : k.yol[1] === 'kargo_ucreti' ? [0, 5000] : k.yol[1] === 'asgari_baski' ? [0, 20000] : k.birim === 'adet' && k.ad === 'Kuşgözü' ? [1, 1000] : k.yol[k.yol.length - 1] === 'birim' ? [500, 200000] : [50, 60000];
function siparisFiyatEkrani() {
  const al = sfAlbum(); if (!al) return git({ ad: 'ana' }, true);
  const g = gorunenAlbum(al); const K = siparisKalemleri(al.veri);
  const gruplar = [...new Set(K.map((k) => k.urun))];
  kok.innerHTML = `<div class="ust"><button class="geri" id="geri" aria-label="Geri">‹</button><h1>Sipariş fiyatları</h1></div>
    <div class="aciklama-not">Bütün fiyatlar KDV hariç girilir. Bir fiyat değişince o ürünün fiyat hesaplayıcısı, anasayfadaki düğmede yazan başlangıç fiyatı ve sayfa metinlerindeki fiyat birlikte değişir. "Yayınla"ya basana kadar sitede görünmez.</div>
    ${gruplar.map((u) => `<div class="bolum">${kacir(u)}</div><ul class="liste">${K.filter((k) => k.urun === u).map((k) => {
      const v = yolAl(g.veri, k.yol), e = yolAl(al.veri, k.yol), degisti = v !== e;
      return `<li><button class="fiyat-satir" data-sf="${kacir(JSON.stringify(k.yol))}"><span class="fs-ad"><b>${kacir(k.ad)}</b><small>${kacir(k.birim)}</small></span>
        <span class="fs-tutar"><b>${sfYaz(k, v)}</b><small>${degisti ? `yayın bekliyor · sitede ${sfYaz(k, e)}` : k.tip === 'tl' && (k.urun !== 'Genel' || k.yol[1] === 'asgari_baski') ? 'KDV dahil ' + tl(v * (1 + KDV)) : ''}</small></span></button></li>`; }).join('')}</ul>`).join('')}`;
  $('#geri').onclick = () => history.back();
  kok.querySelectorAll('[data-sf]').forEach((b) => b.onclick = () => siparisFiyatDuzenle(JSON.parse(b.dataset.sf)));
  yayinCubugu();
}
async function siparisFiyatKaydet(yol, y) {
  const al = sfAlbum();
  if (D.islemler.some((i) => i.album === al.id && i.yol && i.yol.length < yol.length && esit(i.yol, yol.slice(0, i.yol.length)))) return alanKaydet(al, { yol, ad: 'Fiyat', tip: 'yapi' }, y);
  const onceki = D.islemler.find((i) => i.album === al.id && i.tur === 'alan' && esit(i.yol, yol));
  const eski = onceki ? onceki.eski : yolAl(al.veri, yol);
  const L = D.islemler.filter((i) => i !== onceki);
  await taslakYaz(y === eski ? L : [...L, { tur: 'alan', album: al.id, yol, eski, yeni: y }]);
}
function kampanyaSuruyor(kod) { const u = (gorunenAlbum(sfAlbum()).veri.urunler || {})[kod]; return u && u.kampanya && kmpDurum(u.kampanya) !== 'bitti' ? u : null; }
function kampanyaFiyatEngeli(kod) {
  const u = kampanyaSuruyor(kod); if (!u) return false;
  hataPenceresi('Bu üründe kampanya var', `“${u.ad}” ürününde %${u.kampanya.oran} kampanya (${gunYaz(u.kampanya.baslangic)} – ${gunYaz(u.kampanya.bitis)}) olduğu için fiyatı değiştirilemez; üstü çizili fiyat yanlış olur. Fiyatı değiştirmek için önce Kampanyalar ekranından kampanyayı bitirin.`);
  return true;
}
function siparisFiyatDuzenle(yol) {
  if (yol[0] === 'urunler' && kampanyaFiyatEngeli(yol[1])) return;
  const al = sfAlbum(); const gv = gorunenAlbum(al).veri; const k = siparisKalemleri(gv).find((x) => esit(x.yol, yol)); if (!k) return;
  const kapsar = D.islemler.some((i) => i.album === al.id && i.yol && i.yol.length < yol.length && esit(i.yol, yol.slice(0, i.yol.length))); // taslaktaki yeni ürün ya da yeni ölçü listesi
  const simdi = yolAl(gv, yol), e = kapsar ? simdi : yolAl(al.veri, yol); const [lo, hi] = sfAralik(k);
  const p = perde(`<h2>${kacir(k.urun)}</h2><div class="kdv-rozet buyuk haric">${kacir(k.ad)} · ${kacir(k.birim)}${k.tip === 'tl' && !/^kargo_/.test(k.yol[1]) ? ' · KDV hariç girilir' : k.tip === 'tl' ? ' · KDV dahil girilir' : ''}</div>
    <label class="alan"><span>${k.tip === 'carpan' ? 'Yeni çarpan (örn. 1,75)' : k.tip === 'm2' ? 'Yeni sınır (m²)' : 'Yeni fiyat (₺)'}</span><input class="duz fiyat-girdi" id="fg" inputmode="${k.tip === 'carpan' ? 'decimal' : 'numeric'}" value="${String(simdi).replace('.', ',')}"></label>
    <div id="fo" class="fiyat-ozet"></div><div id="uy"></div>
    <button class="dugme ana tam" id="kaydet">Taslağa kaydet</button>
    ${simdi !== e ? '<button class="dugme tam ara-bosluk" id="geri">Sitedeki fiyata dön</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  const g1 = $('#fg', p);
  const oku = () => { const t = g1.value.trim().replace(',', '.'); return k.tip === 'carpan' || k.yol[1] === 'asgari_baski' ? (/^\d+(\.\d{1,2})?$/.test(t) ? parseFloat(t) : NaN) : (/^\d+$/.test(t) ? parseInt(t, 10) : NaN); }; // asgari tutar kuruşlu olabilir (KDV dahil 999 ₺ = 832,50 ₺ + KDV)
  const goster = () => { const y = oku(); $('#fo', p).innerHTML = isNaN(y) ? `<div class="hata-kutu bosluksuz">${k.tip === 'carpan' ? 'Örn. 1,75 gibi bir sayı girin.' : 'Yalnızca rakam girin (kuruş ve nokta olmadan).'}</div>`
    : `<div class="fo-satir"><span>Sitedeki</span><b>${sfYaz(k, e)}</b></div><div class="fo-satir"><span>Yeni</span><b>${sfYaz(k, y)}</b></div><div class="fo-satir"><span>Değişim</span><b class="${y < e ? 'eksi' : y > e ? 'arti' : ''}">${yuzdeYaz(yuzde(e, y))}</b></div>${k.tip === 'tl' && k.urun !== 'Genel' ? `<div class="fo-satir"><span>Müşterinin gördüğü KDV dahil</span><b>${tl(y * (1 + KDV))}</b></div>` : ''}`; };
  g1.oninput = goster; goster();
  $('#vazgec', p).onclick = () => p.remove();
  if ($('#geri', p)) $('#geri', p).onclick = async () => { try { await siparisFiyatKaydet(yol, e); } catch (x) { return hataPenceresi('Kaydedilemedi', x.message); } p.remove(); ciz(); };
  $('#kaydet', p).onclick = async () => {
    const y = oku(); if (isNaN(y)) return;
    if (y < lo || y > hi) { $('#uy', p).innerHTML = `<div class="hata-kutu bosluksuz">Bu değer ${sfYaz(k, lo)} ile ${sfYaz(k, hi)} arasında olmalı.</div>`; return; }
    if (ikinciOnayGerekir(e, y) && !(await new Promise((coz) => { const q = perde(`<h2>Bu fiyat değişikliği büyük</h2><div class="uyari">Lütfen kontrol edin. Uygulama kâr/maliyet kontrolü yapmaz.</div><ul class="ozet"><li><b>${kacir(k.urun + ' — ' + k.ad)}</b>: ${sfYaz(k, e)} → <b>${sfYaz(k, y)}</b> <span class="${y < e ? 'eksi' : 'arti'}">${yuzdeYaz(yuzde(e, y))}</span></li></ul><button class="dugme ana tam ara-bosluk" id="evet">Evet, doğru</button><button class="dugme tam ara-bosluk" id="hayir">Vazgeç</button>`, { kilitli: true }); $('#evet', q).onclick = () => { q.remove(); coz(true); }; $('#hayir', q).onclick = () => { q.remove(); coz(false); }; }))) return;
    try { await siparisFiyatKaydet(yol, y); } catch (x) { return hataPenceresi('Kaydedilemedi', x.message); }
    p.remove(); bildir('Telefona kaydedildi — henüz sitede değil. Hazır olunca “Yayınla”ya basın.', 3500); ciz();
  };
}

// ---------- yeni vaka çalışması ----------
function yeniVakaEkrani() {
  let kapak = null;
  const p = perde(`<h2>Yeni vaka çalışması</h2>
    <div class="aciklama-not perde-not2">Mevcut vaka sayfasıyla aynı tasarımda yeni bir sayfa oluşur. Şimdi temel bilgileri girin; diğer yazıları ve kareleri sonra ekleyebilirsiniz. Yayınlayana kadar sitede bir şey değişmez.</div>
    <label class="alan"><span>Firma adı</span><input class="duz" id="v1" maxlength="80"></label>
    <label class="alan"><span>Sayfa başlığı (örn. “Firma: cephe tabela uygulaması”)</span><input class="duz" id="v2" maxlength="120"></label>
    <label class="alan"><span>Sayfa adresi</span><input class="duz" id="v3" maxlength="60" inputmode="url" autocapitalize="off"></label>
    <div class="aciklama-not" id="v3g"></div>
    <img class="onizleme yok" id="voz" alt="">
    <button class="dugme tam" id="vfoto">Kapak fotoğrafı seç</button>
    <label class="alan"><span>Kapak fotoğrafında ne var?</span><input class="duz" id="v4" maxlength="160"></label>
    <div id="vuy"></div>
    <button class="dugme ana tam" id="volustur">Oluştur</button><button class="dugme tam ara-bosluk" id="vvz">Vazgeç</button>`, { tam: true });
  const adres = () => { const v = $('#v3', p).value; $('#v3g', p).textContent = 'istanbulprintlab.com/projeler/' + (v || '…') + '/'; };
  let elle = false;
  $('#v1', p).oninput = () => { if (!elle) { $('#v3', p).value = slug($('#v1', p).value).replace(/^foto$/, ''); adres(); } };
  $('#v3', p).oninput = () => { elle = true; $('#v3', p).value = $('#v3', p).value.toLocaleLowerCase('tr').replace(/[^a-z0-9-]/g, ''); adres(); };
  adres();
  $('#vvz', p).onclick = () => p.remove();
  $('#vfoto', p).onclick = () => {
    const inp = $('#dosya'); inp.value = ''; inp.multiple = false;
    inp.onchange = async () => {
      inp.multiple = true; const F = inp.files[0]; if (!F) return;
      try { const h = await kucult(F); kapak = h; const im = $('#voz', p); im.src = URL.createObjectURL(h.blob); im.classList.remove('yok'); $('#vfoto', p).textContent = 'Kapak fotoğrafını değiştir'; }
      catch (e) { hataPenceresi('Fotoğraf eklenemedi', e.message); }
    };
    inp.click();
  };
  $('#volustur', p).onclick = async () => {
    const firma = $('#v1', p).value.trim().replace(/[<>]/g, ''), baslik = $('#v2', p).value.trim().replace(/[<>]/g, ''), sl = $('#v3', p).value.trim(), alt = $('#v4', p).value.trim().replace(/[<>]/g, '');
    const hata = !firma ? 'Firma adını yazın.' : !baslik ? 'Sayfa başlığını yazın.' : !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sl) ? 'Sayfa adresi yalnızca küçük harf, rakam ve tire içerebilir.'
      : D.albumler.some((a) => a.tur === 'vaka' && a.sayfa === '/projeler/' + sl + '/') ? 'Bu adreste zaten bir vaka çalışması var.' : !kapak ? 'Kapak fotoğrafı seçin.' : !alt ? 'Kapak fotoğrafında ne olduğunu kısaca yazın.' : '';
    if (hata) { $('#vuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(hata)}</div>`; return; }
    const yol = `/img/yuklenen/vakalar/${sl}-kapak-${Date.now().toString(36)}.jpg`;
    const veri = { slug: sl, seo_baslik: '', seo_aciklama: '', firma, etiket: '', baslik, kapak: yol, kapak_aciklama: alt, ihtiyac: '', zorluk: '', cozum: [], bilgiler: [{ ad: 'Müşteri', deger: firma }], kareler: [] };
    const id = 'content/vakalar/' + sl + '.json';
    try { await taslakYaz([...D.islemler, { tur: 'yeniVaka', album: id, veri, dosya: yol }], { dosyaEkle: [[yol, kapak.blob]] }); }
    catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    D.onizleme[yol] = URL.createObjectURL(kapak.blob);
    if (!D.albumler.some((a) => a.id === id)) D.albumler.push({ id, tur: 'vaka', yeni: true, ad: firma, aciklama: 'Yeni vaka çalışması — henüz sitede değil', yol: id, alan: 'kareler', klasor: 'vakalar', sayfa: '/projeler/' + sl + '/', oid: null, veri: kopya(veri) });
    p.remove(); bildir('Vaka oluşturuldu — şimdi yazılarını ve karelerini ekleyin.', 3500); git({ ad: 'album', id, sekme: 'metin' });
  };
}

// ---------- satış bağlantıları kontrolü (yalnızca okur, hiçbir şeyi değiştirmez) ----------
async function baglantiKontrolu() {
  const p = perde(`<h2>Satış bağlantıları</h2><div class="ilerleme"><i id="bi"></i></div><div class="aciklama-not perde-not" id="bm">Site haritası okunuyor…</div><div id="bs"></div>
    <button class="dugme tam ara-bosluk" id="bk">Kapat</button>`, { tam: true });
  let dur = false; $('#bk', p).onclick = () => { dur = true; p.remove(); };
  const il = D.albumler.find((a) => a.tur === 'iletisim')?.veri || {};
  const tel = String(il.telefon || '').replace(/\D/g, ''), ep = String(il.eposta || '').toLowerCase();
  try {
    const sm = await fetch('/sitemap.xml', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('Site haritası okunamadı.'); return r.text(); });
    const yollar = [...new Set([...sm.matchAll(/<loc>https:\/\/www\.istanbulprintlab\.com(\/[^<]*)<\/loc>/g)].map((m) => m[1]))];
    const S = []; let n = 0;
    const tek = async (y) => {
      let h = null; try { const r = await fetch(y, { cache: 'no-store' }); if (r.ok) h = await r.text(); else S.push({ y, s: `Sayfa açılmıyor (${r.status})` }); } catch (_) { S.push({ y, s: 'Sayfa açılamadı' }); }
      if (h) {
        const wa = [...h.matchAll(/href="https:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=)(\d+)/g)].map((m) => m[1]);
        const tl2 = [...h.matchAll(/href="tel:([^"]*)"/g)].map((m) => m[1].replace(/\D/g, ''));
        const ml = [...h.matchAll(/href="mailto:([^"?]*)/g)].map((m) => m[1].toLowerCase());
        const yanlis = [...wa.filter((x) => x !== tel).map((x) => 'WhatsApp numarası farklı: ' + x), ...tl2.filter((x) => x !== tel).map((x) => 'Telefon numarası farklı: ' + x), ...ml.filter((x) => x !== ep).map((x) => 'E-posta farklı: ' + x)];
        if (!wa.length && !tl2.length) yanlis.push('Sayfada WhatsApp ya da telefon bağlantısı yok');
        for (const m of h.matchAll(/<form\b[^>]*>/g)) if (/method="post"/i.test(m[0]) && !/data-netlify="true"/.test(m[0])) yanlis.push('Teklif formu gelen kutusuna bağlı görünmüyor');
        for (const x of [...new Set(yanlis)]) S.push({ y, s: x });
      }
      n++; if (!dur) { $('#bi', p).style.width = Math.round((n / yollar.length) * 100) + '%'; $('#bm', p).textContent = `${n} / ${yollar.length} sayfa kontrol edildi`; }
    };
    for (let k = 0; k < yollar.length && !dur; k += 4) await Promise.all(yollar.slice(k, k + 4).map(tek));
    if (dur) return;
    $('#bm', p).textContent = `${yollar.length} sayfa kontrol edildi. Doğru numara: ${il.telefon || '?'}, e-posta: ${il.eposta || '?'}.`;
    $('#bs', p).innerHTML = S.length ? `<div class="hata-kutu bosluksuz">${S.length} sorun bulundu</div><ul class="ozet">${S.map((x) => `<li><a href="${kacir(siteYolu(x.y))}" target="_blank" rel="noopener">${kacir(x.y)}</a>: ${kacir(x.s)}</li>`).join('')}</ul>`
      : '<div class="durum iyi">✓ Bütün sayfalarda WhatsApp, telefon ve e-posta bağlantıları doğru numara/adrese gidiyor; teklif formları gelen kutusuna bağlı. (Bağlantıların biçimi kontrol edildi; deneme mesajı gönderilmedi.)</div>';
  } catch (e) { if (!dur) $('#bs', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(e.message)}</div>`; }
}

// ---------- yayın öncesi bütünlük kontrolü (siteyi değiştirmez) ----------
async function butunlukKontrolu() {
  const U = []; const adres = new Set();
  { // Hazır bölümlerde doldurulmamış yazı ya da "Fotoğraf ekleyin" kutusu kalmışsa yayın yapılmaz (çeviriye de gönderilmez)
    const dz = alBul('duzen'); await gvBlokYukle();
    const yt = new Set((GV_BLOK && GV_BLOK.yer_tutucular) || []);
    if (dz && D.islemler.some((i) => i.album === 'duzen')) for (const b of gorunenAlbum(dz).veri.bolumler || []) {
      const T = (GV_BLOK && GV_BLOK.bloklar.find((x) => x.tur === b.tur)) || {};
      const kalan = metinleri(b.veri || {}).filter((t) => yt.has(t));
      const bos = (v, k) => (Array.isArray(v) ? v.some((x) => bos(x, k)) : v && typeof v === 'object' ? Object.entries(v).some(([kk, x]) => bos(x, kk)) : typeof v === 'string' && k !== 'ust' && !v.trim());
      if (bos(b.veri || {}, '')) U.push({ ad: (T.ad || 'Hazır bölüm') + ' · ' + b.sayfa, s: 'Boş yazı ya da fotoğraf açıklaması kalmış', agir: true });
      if (kalan.length) U.push({ ad: (T.ad || 'Hazır bölüm') + ' · ' + b.sayfa, s: kalan.includes('/yonetim/yer-tutucu.svg') ? 'Fotoğraf eklenmemiş ya da hazır yazı değiştirilmemiş (“' + (kalan.find((t) => !t.startsWith('/')) || 'Fotoğraf ekleyin') + '”)' : 'Hazır yazı değiştirilmemiş: “' + kalan[0] + '”', agir: true });
    }
  }
  const varMi = async (y) => { if (D.onizleme[y]) return true; try { const r = await fetch(y, { method: 'HEAD', cache: 'no-store' }); return r.ok; } catch (_) { return null; } };
  for (const id of new Set(D.islemler.map((i) => i.album))) {
    const al = D.albumler.find((a) => a.id === id); if (!al) { U.push({ ad: id, s: 'Sayfa bulunamadı', agir: true }); continue; }
    if (al.tur === 'html') {
      for (const i of D.islemler.filter((x) => x.album === id && x.tur === 'html')) {
        if (/^g\d+$/.test(i.anahtar)) { if (!i.yeni.alt) U.push({ id, ad: al.ad, s: 'Fotoğraf açıklaması boş', agir: true }); if (!i.dosya) adres.add(JSON.stringify([id, al.ad, i.yeni.src])); continue; }
        const v = META[i.anahtar] ? i.yeni : htmlDenMetin(i.yeni);
        if (!String(v || '').trim()) U.push({ id, ad: al.ad, s: 'Boş yazı kalıyor', agir: true });
        for (const m of String(i.yeni || '').matchAll(/href="(\/[^"#?]*)/g)) adres.add(JSON.stringify([id, al.ad, m[1]]));
      }
      continue;
    }
    if (al.tur === 'fiyatlar' || al.tur === 'iletisim') continue;
    const g = gorunenAlbum(al);
    const S = SEMA[al.tur];
    for (const d of (S ? S.metin : [])) if (d.zorunlu && !String(yolAl(g.veri, d.yol) ?? '').trim()) U.push({ id, ad: al.ad, s: d.ad + ' boş', agir: true });
    if (al.yeni && al.tur === 'vaka') { for (const [k, ad] of [['ihtiyac', 'Müşterinin ihtiyacı'], ['zorluk', 'İşin zorluğu']]) if (!String(g.veri[k] || '').trim()) U.push({ id, ad: al.ad, s: ad + ' yazılmamış (sayfada başlığı boş görünür)' }); if (!(g.veri.cozum || []).length) U.push({ id, ad: al.ad, s: 'Çözüm maddeleri yazılmamış (sayfada başlığı boş görünür)' }); if (!(g.veri.kareler || []).length) U.push({ id, ad: al.ad, s: 'Uygulamadan kare eklenmemiş' }); }
    if (al.alan) for (const x of liste(g)) if (x.gorsel) adres.add(JSON.stringify([id, al.ad, x.gorsel]));
    if (al.tur === 'vaka' && g.veri.kapak) adres.add(JSON.stringify([id, al.ad, g.veri.kapak]));
    for (const m of JSON.stringify(g.veri).matchAll(/\]\((\/[^)#?\s]*)/g)) adres.add(JSON.stringify([id, al.ad, m[1]]));
  }
  const yeniSayfalar = new Set(D.albumler.filter((a) => a.yeni).map((a) => a.sayfa));
  const L = [...adres].map((x) => JSON.parse(x)).filter(([, , y]) => !yeniSayfalar.has(y));
  for (let k = 0; k < L.length; k += 6) await Promise.all(L.slice(k, k + 6).map(async ([id, ad, y]) => {
    const v = await varMi(y); const foto = /\.(webp|jpe?g|png)$/i.test(y);
    if (v === false) U.push({ id, ad, s: (foto ? 'Fotoğraf sitede bulunamadı: ' : 'Bağlantı açılmıyor: ') + y, agir: foto });
    if (v === null) U.push({ id, ad, s: 'Kontrol edilemedi (internet): ' + y });
  }));
  return U;
}
function etkilenenSayfalar() {
  const S = new Map();
  for (const i of D.islemler) {
    if (i.album === 'iletisim') { S.set('*', 'Bütün sayfalar (iletişim bilgisi)'); continue; }
    if (i.album === 'fiyatlar' || i.album === 'siparisFiyat') { S.set('*f', 'Fiyat geçen bütün sayfalar'); continue; }
    const al = D.albumler.find((a) => a.id === i.album); if (!al) continue;
    if (al.tur === 'projeler' || al.tur === 'anasayfa') S.set('/', 'Anasayfa'); else S.set(al.sayfa, al.ad);
  }
  return [...S].map(([yol, ad]) => ({ yol: yol.startsWith('*') ? null : yol, ad }));
}

// ---------- yayınlama ----------
function ozet() {
  const say = {};
  for (const i of D.islemler) {
    if (i.album === 'fiyatlar' || i.album === 'siparisFiyat' || i.album === 'iletisim') continue; // ayrı kutuda gösterilir
    const al = D.albumler.find((a) => a.id === i.album); const k = al ? al.ad : i.album;
    say[k] = say[k] || { ekle: [], diger: 0, metin: [] };
    if (i.tur === 'yeniVaka') { say[k].metin.push('Yeni vaka çalışması sayfası oluşturulacak: ' + kacir(SITE.replace('https://', '') + '/projeler/' + i.veri.slug + '/')); continue; }
    if (i.tur === 'ekle' && i.tasindi) { say[k].metin.push('Başka sayfadan taşınan fotoğraf'); continue; }
    if (i.tur === 'kaldir' && i.tasiHedef) { const h = D.albumler.find((a) => a.id === i.tasiHedef); say[k].metin.push('Fotoğraf taşınıyor → ' + kacir(h ? h.ad : 'başka sayfa')); continue; }
    if (i.tur === 'ekle') say[k].ekle.push(i.gorsel); else if (i.tur === 'html') say[k].metin.push(htmlDegisikligiOzeti(i)); else if (i.tur === 'alan' || i.tur === 'liste') say[k].metin.push(metinDegisikligiOzeti(i)); else say[k].diger++;
  }
  return Object.entries(say).map(([k, v]) => `<li><b>${kacir(k)}</b>${v.ekle.length || v.diger ? ': ' + [v.ekle.length ? v.ekle.length + ' yeni fotoğraf' : '', v.diger ? v.diger + ' fotoğraf düzenlemesi' : ''].filter(Boolean).join(', ') : ''}
    ${v.ekle.length ? `<div class="secim-ust">${v.ekle.map((g) => `<img src="${kacir(resimAdresi(g))}" alt="">`).join('')}</div>` : ''}
    ${v.metin.length ? `<ul class="metin-ozet">${v.metin.map((m) => `<li>${m}</li>`).join('')}</ul>` : ''}</li>`).join('');
}

function fiyatOzeti() {
  const I = D.islemler.filter((i) => i.album === 'iletisim');
  const ik = I.length ? `<div class="fiyat-kutu kirmizi"><b>İletişim bilgisi değişiyor — bütün sayfalarda</b><ul>${I.map((i) => `<li>${metinDegisikligiOzeti(i)}</li>`).join('')}</ul></div>` : '';
  const F = D.islemler.filter((i) => (i.album === 'fiyatlar' && i.tur === 'alan' && i.yol.length === 1) || (i.album === 'siparisFiyat' && typeof i.yeni === 'number'));
  if (!F.length) return ik ? ik + '<label class="anahtar"><input type="checkbox" id="fkontrol"><span>Yukarıdaki değişiklikleri kontrol ettim</span></label>' : '';
  return ik + fiyatKutusu(F);
}
function fiyatKutusu(F) {
  return `<div class="fiyat-kutu"><b>Fiyat değişiklikleri (${F.length})</b><ul>${F.map((i) => { const sk = i.album === 'siparisFiyat' && sfAlbum() ? siparisKalemleri(sfAlbum().veri).find((x) => esit(x.yol, i.yol)) : null; const f = sk ? { ad: sk.urun + ' — ' + sk.ad } : fiyatKalemi(i.yol[0]); const yz = (v) => sk ? sfYaz(sk, v) : tl(v); return `<li>${kacir(f ? f.ad : i.yol.join(' › '))}: ${yz(i.eski)} → <b>${yz(i.yeni)}</b> <span class="${i.yeni < i.eski ? 'eksi' : 'arti'}">${yuzdeYaz(yuzde(i.eski, i.yeni))}</span></li>`; }).join('')}</ul>
    <label class="anahtar"><input type="checkbox" id="fkontrol"><span>Fiyat değişikliklerini kontrol ettim</span></label></div>`;
}
// Çevrilen yerlerdeki yazı değişiklikleri: eski metin -> yeni metin çiftleri (liste ise aynı uzunluktaysa sırayla).
function ceviriCiftleri() {
  const C = [];
  const ekle = (e, y) => { if (typeof e === 'string' && typeof y === 'string' && e.trim() && y.trim() && e !== y) C.push({ eski: e, yeni: y }); };
  for (const i of D.islemler) {
    if (!CEVRILEN_ALBUM(i.album)) continue;
    if (i.tur === 'html') { if (!/^g\d+$/.test(i.anahtar)) ekle(i.eski, i.yeni); else if (i.eski && i.yeni) ekle(i.eski.alt, i.yeni.alt); continue; }
    if (i.tur !== 'alan' && i.tur !== 'liste') continue;
    if (i.album === 'siparisFiyat' && (i.yol[0] === 'hazir_sira' || i.yol[2] === 'grup' || (i.yol[2] === 'olculer' && i.yol.length === 3))) continue;
    if (i.album === 'menu') { if (i.yol[0] === 'alt_menu') continue; const E = menuYazilari(i.eski), Y = menuYazilari(i.yeni); if (E.length === Y.length) E.forEach((e, n) => ekle(e, Y[n])); continue; }
    if (i.album === 'yazilar' && i.yol[0] === 'gorseller') continue;
    if (i.album === 'metinler' || i.album === 'yazilar') { const ek = new Set((i.eski || []).map((x) => x.eski + '\u0000' + x.yeni)); for (const x of i.yeni || []) if (!yabanciYazi(x) && !ek.has(x.eski + '\u0000' + x.yeni)) ekle(x.eski, x.yeni); continue; }
    const E = metinleri(i.eski), Y = metinleri(i.yeni);
    if (E.length === Y.length) E.forEach((e, n) => ekle(e, Y[n]));
  }
  return C;
}
// ---------- yayınlamadan önce: değişiklik listesi, tek tek geri alma, son yayını geri alma ----------
function islemOzeti(i) {
  const al = alBul(i.album);
  if (i.tur === 'yeniVaka') return 'Yeni vaka çalışması sayfası: ' + kacir('/projeler/' + i.veri.slug + '/');
  if (i.tur === 'yeniSayfa') return /^content\/rehberler\//.test(i.album) ? 'Yeni rehber yazısı: ' + kacir('/rehber/' + i.veri.yol + '/') : /^content\/semtler\//.test(i.album) ? 'Yeni semt sayfası: ' + kacir('/istanbul/' + i.veri.yol + '/') : /^content\/sayfalar\//.test(i.album) ? 'Yeni hazır ürün: <b>' + kacir(hazirAdi(i.veri.yol)) + '</b> · ' + kacir(hazirFiyatYazi((gorunenAlbum(sfAlbum()).veri.urunler || {})[i.veri.yol] || {})) + ' · ' + kacir('/' + i.veri.yol + '/') : 'Yeni hizmet sayfası: ' + kacir('/' + i.veri.yol + '/');
  if (i.album === 'ceviriler') { const t = sade(String(i.yol[0] || '').replace(/^en:/, '')); return 'Çeviri düzeltildi: “' + kacir(t.length > 50 ? t.slice(0, 50) + '…' : t) + '”'; }
  if (i.album === 'duzen' && i.yol[0] === 'tema') return temaOzet(i.eski, i.yeni);
  if (i.album === 'duzen' && i.yol[0] === 'sayfalar') { const E = new Set((i.eski || []).map((x) => x.yol)), Y = Array.isArray(i.yeni) ? i.yeni : [], Ys = new Set(Y.map((x) => x.yol)); return [...Y.filter((x) => !E.has(x.yol)).map((x) => 'Yeni sayfa: ' + kacir(x.baslik) + ' (' + kacir(x.yol) + (x.diller && x.diller.length ? ' + ' + x.diller.length + ' dil' : '') + ')'), ...Y.filter((x) => E.has(x.yol) && !esit(x, (i.eski || []).find((z) => z.yol === x.yol))).map((x) => 'Sayfa bilgisi değişti: ' + kacir(x.baslik)), ...(i.eski || []).filter((x) => !Ys.has(x.yol)).map((x) => 'Sayfa silindi: ' + kacir(x.yol))].join('<br>') || 'Yeni sayfalar'; }
  if (i.album === 'duzen' && i.yol[0] === 'bolumler') { const E = new Set((i.eski || []).map((b) => b.id)), Y = i.yeni || [], Ys = new Set(Y.map((b) => b.id)); const ad = (b) => ((GV_BLOK && GV_BLOK.bloklar.find((x) => x.tur === b.tur)) || {}).ad || b.tur; const yeni = Y.filter((b) => !E.has(b.id)).map((b) => 'Yeni bölüm: ' + kacir(ad(b)) + ' (' + kacir(b.sayfa) + ')'); const giden = (i.eski || []).filter((b) => !Ys.has(b.id)).map((b) => 'Bölüm kaldırılıyor: ' + kacir(ad(b)) + ' (' + kacir(b.sayfa) + ')'); const deg = Y.filter((b) => E.has(b.id) && !esit(b, (i.eski || []).find((x) => x.id === b.id))).map((b) => 'Bölüm değişti: ' + kacir(ad(b)) + ' (' + kacir(b.sayfa) + ')'); return [...yeni, ...deg, ...giden].join('<br>') || 'Hazır bölümler'; }
  if (i.album === 'duzen') { const E = new Set((i.eski || []).map((o) => o.id)); const Y = i.yeni || []; const Ys = new Set(Y.map((o) => o.id)); return [...Y.filter((o) => !E.has(o.id)).map((o) => kacir((o.t === 'sil' ? 'Kaldırılıyor · ' : o.t === 'tasi' ? (o.yon < 0 ? 'Yukarı taşınıyor · ' : 'Aşağı taşınıyor · ') : '') + (o.o || '') + ' (' + o.sayfa + (o.diller && o.diller.length ? ' + ' + o.diller.length + ' dil' : '') + ')')), ...(i.eski || []).filter((o) => !Ys.has(o.id)).map((o) => 'Geri alınıyor: ' + kacir(o.o || ''))].join('<br>') || 'Sayfa düzeni'; }
  if (i.album === 'durum' && i.yol && i.yol[0] === 'hedef') { const Y = i.yeni || {}, E = i.eski || {}; return Object.keys({ ...E, ...Y }).filter((k) => Y[k] !== E[k]).map((k) => Y[k] ? 'Yönlendirme: ' + kacir(k) + ' → ' + kacir(Y[k]) : 'Yönlendirme kaldırıldı: ' + kacir(k)).join('<br>') || 'Yönlendirme'; }
  if (i.album === 'durum') { const e = new Set(i.eski || []), y = new Set(i.yeni || []); return [...[...y].filter((x) => !e.has(x)).map((x) => 'Siteden kaldırılıyor: ' + kacir(x)), ...[...e].filter((x) => !y.has(x)).map((x) => 'Yeniden açılıyor: ' + kacir(x))].join('<br>') || 'Hizmet durumu'; }
  if (i.tur === 'html') return htmlDegisikligiOzeti(i);
  if ((i.tur === 'alan') && typeof i.yeni === 'number' && i.album === 'siparisFiyat') { const sk = siparisKalemleri(sfAlbum().veri).find((x) => esit(x.yol, i.yol)); return `${kacir(sk ? (sk.urun === 'Genel' ? sk.ad : sk.urun + ' — ' + sk.ad) : i.yol.join(' › '))}: ${sk ? sfYaz(sk, i.eski) : i.eski} → <b>${sk ? sfYaz(sk, i.yeni) : i.yeni}</b> <span class="${i.yeni < i.eski ? 'eksi' : 'arti'}">${yuzdeYaz(yuzde(i.eski, i.yeni))}</span>`; }
  if (i.tur === 'alan' && i.album === 'fiyatlar' && typeof i.yeni === 'number') { const f = fiyatKalemi(i.yol[0]); return `${kacir(f ? f.ad : i.yol.join(' › '))}: ${tl(i.eski)} → <b>${tl(i.yeni)}</b> <span class="${i.yeni < i.eski ? 'eksi' : 'arti'}">${yuzdeYaz(yuzde(i.eski, i.yeni))}</span>`; }
  if (i.album === 'gorunum' && i.yol[0] === 'bolumler') return 'Ana sayfa bölümleri: ' + bolumSirasi(i.yeni).map((k) => (bolumGizli(i.yeni, k) ? '<s>' + kacir(ABOLUM_AD[k]) + '</s> (gizli)' : kacir(ABOLUM_AD[k]))).join(' → ');
  if (i.album === 'yonlendirmeler') { const E = new Set((i.eski || []).map((x) => x.eski + '>' + x.yeni)); const Y = new Set((i.yeni || []).map((x) => x.eski + '>' + x.yeni)); const ek = [...Y].filter((x) => !E.has(x)), cik = [...E].filter((x) => !Y.has(x)); return 'Yönlendirmeler: ' + [...ek.map((x) => kacir(x.replace('>', ' → '))), ...cik.map((x) => '<s>' + kacir(x.replace('>', ' → ')) + '</s> (kaldırılıyor)')].join(', ') || 'sıra değişti'; }
  if (i.album === 'yabanci' && i.yol[1] === 'diller') return '“İstanbul’a mı geliyorsunuz?” bölümünün dilleri: ' + ((i.yeni || []).map((d) => DIL_ADI[d] || d).join(', ') || 'hiçbiri');
  if (i.album === 'gorunum' && i.yol[0] === 'ust_serit') return 'Üst siyah şerit yazısı: ' + (i.yeni ? kacir(i.yeni) : 'sitedeki hazır yazıya dönüyor');
  if (i.album === 'gorunum' && i.yol[0] === 'logo') return i.yeni ? 'Yeni logo yükleniyor' : 'Logo sitedeki hazır logoya dönüyor';
  if (i.album === 'gorunum' && i.yol[0] === 'google') return 'Google görünümü · ' + kacir(i.yol[1]) + ': ' + (i.yeni ? kacir(i.yeni.baslik || '') : 'sitedeki hazır haline dönüyor');
  if (i.album === 'siparisFiyat' && i.yol[0] === 'hazir_sira') return 'Hazır ürünlerin sırası değişti';
  if (i.album === 'siparisFiyat' && i.yol[2] === 'grup') return kacir(hazirAdi(i.yol[1])) + ' — grubu: ' + kacir(grupAdi(i.eski)) + ' → <b>' + kacir(grupAdi(i.yeni)) + '</b>';
  if (i.album === 'siparisFiyat' && i.yol[2] === 'olculer' && i.yol.length === 3) return kacir(hazirAdi(i.yol[1])) + ' — ölçüler: ' + ((i.yeni || []).map((o) => kacir(o.ad) + ' ' + tl(o.birim) + ' + KDV').join(', ') || 'tek ölçü') + ' <span class="soluk-yazi">(sitede: ' + ((i.eski || []).map((o) => kacir(o.ad) + ' ' + tl(o.birim)).join(', ') || 'tek ölçü') + ')</span>';
  if (i.album === 'siparisFiyat' && i.yol.length === 2 && i.yol[0] === 'urunler' && i.yeni && i.yeni.tur === 'hazir') return 'Yeni hazır ürün: <b>' + kacir(i.yeni.ad) + '</b> · ' + kacir(hazirFiyatYazi(i.yeni));
  if (i.album === 'siparisFiyat' && i.yol.length === 2 && i.yol[0] === 'urunler') return i.yeni ? 'Yeni hesaplayıcılı ürün: <b>' + kacir(i.yeni.ad) + '</b> · ' + (i.yeni.malzemeler || []).map((m) => kacir(m.ad) + ' ' + tl(m.m2) + '/m²').join(', ') : 'Ürün kaldırılıyor';
  if (i.album === 'siparisFiyat' && i.yol[2] === 'malzemeler' && i.yol.length === 3) return 'Malzemeler: ' + (i.yeni || []).map((m) => kacir(m.ad) + ' ' + tl(m.m2) + '/m²').join(', ');
  if (i.album === 'siparisFiyat' && i.yol[2] === 'laminasyon') return 'Laminasyon seçeneği: ' + (i.yeni ? 'açılıyor' : 'kapatılıyor');
  if (i.tur === 'alan' || i.tur === 'liste') return metinDegisikligiOzeti(i);
  if (i.tur === 'ekle') return (i.tasindi ? 'Başka sayfadan taşınan fotoğraf' : 'Yeni fotoğraf') + ` <img class="ozet-kucuk" src="${kacir(resimAdresi(i.gorsel))}" alt="">`;
  if (i.tur === 'kaldir') return i.tasiHedef ? 'Fotoğraf başka sayfaya taşınıyor' : 'Fotoğraf sayfadan kaldırılıyor';
  return { duzenle: i.renk || i.olcu ? 'Fotoğraf bilgisi değişti (' + [i.renk && 'renk: ' + kacir(i.renk), i.olcu && 'ölçü: ' + kacir(i.olcu)].filter(Boolean).join(', ') + ')' : 'Fotoğraf açıklaması değişti', basa: 'Fotoğraf başa alındı', tasi: 'Fotoğraf sırası değişti', gizle: i.deger ? 'Fotoğraf gizlendi' : 'Fotoğraf yeniden gösteriliyor', kapak: 'Kapak fotoğrafı değişti' }[i.tur] || 'Fotoğraf düzenlemesi';
}
function yeniHazirKodu(i) { const m = i.tur === 'yeniSayfa' ? /^content\/sayfalar\/([a-z0-9-]+)\.json$/.exec(i.album) : null; const kod = m ? m[1] : i.album === 'siparisFiyat' && i.yol && i.yol.length === 2 && i.yol[0] === 'urunler' ? i.yol[1] : null; return kod && hazirYeniMi(kod) ? kod : null; }
// Bir değişikliği ve ona bağlı olanları (aynı fotoğrafın sonraki düzenlemeleri, taşımanın öbür yarısı) birlikte çıkarır.
function bagliIslemler(i) {
  const hk = yeniHazirKodu(i); // yeni hazır ürün: fiyatı ve sayfası birlikte gelir, birlikte gider
  if (hk) return D.islemler.filter((x) => (x.album === 'siparisFiyat' && x.yol && x.yol[0] === 'urunler' && x.yol[1] === hk) || x.album === 'content/sayfalar/' + hk + '.json' || x.tasiHedef === 'content/sayfalar/' + hk + '.json');
  if (i.tur === 'yeniVaka' || i.tur === 'yeniSayfa') return D.islemler.filter((x) => x.album === i.album || x.tasiHedef === i.album);
  const S = new Set([i]);
  if (i.tur === 'ekle') D.islemler.forEach((x) => { if (x.album === i.album && x.gorsel === i.gorsel) S.add(x); });
  if (i.tasiHedef || i.tasindi) D.islemler.forEach((x) => { if (x.gorsel === i.gorsel && (x.tasiHedef || x.tasindi)) { S.add(x); D.islemler.forEach((y) => { if (y.album === x.album && y.gorsel === x.gorsel && x.tur === 'ekle') S.add(y); }); } });
  return [...S];
}
// Yeni hizmet sayfası iptal edilince ona giden kart ve menü bağlantıları da taslaktan çıkar (kırık bağlantı kalmasın).
async function yeniSayfaBaglantilariniSil(yol) {
  const { an, def, L } = urunKartlari();
  if (an && def && L.some((d) => d.tur === 'sayfa' && d.yol === yol)) await alanKaydet(an, def, L.filter((d) => !(d.tur === 'sayfa' && d.yol === yol)));
  const mn = alBul('menu'); if (!mn) return;
  for (const df of menuAlanlari().filter((x) => x.tip === 'liste')) {
    const M = yolAl(gorunenAlbum(mn).veri, df.yol) || [];
    if (M.some((x) => x.adres === yol)) await alanKaydet(mn, df, M.filter((x) => x.adres !== yol));
  }
}
async function islemGeriAl(i) {
  const at = bagliIslemler(i); const hk = yeniHazirKodu(i);
  const dosya = at.flatMap((x) => [x.tur === 'ekle' && !x.tasindi ? x.gorsel : null, ...islemDosyalari(x)]).filter(Boolean);
  await taslakYaz(D.islemler.filter((x) => !at.includes(x)), { dosyaSil: dosya });
  if (hk) { // sırası da yazıldıysa listeden çıkar
    D.albumler = D.albumler.filter((a) => a.id !== 'content/sayfalar/' + hk + '.json'); const sf = sfAlbum(); const S = gorunenAlbum(sf).veri.hazir_sira;
    if (Array.isArray(S) && S.includes(hk)) await hazirSiraKaydet(S.filter((k) => k !== hk));
    return;
  }
  if (i.tur === 'yeniVaka' || i.tur === 'yeniSayfa') D.albumler = D.albumler.filter((a) => a.id !== i.album);
  if (i.tur === 'yeniSayfa') await yeniSayfaBaglantilariniSil('/' + i.veri.yol + '/');
}
const GECMIS = 'ipl_yayin_gecmisi';
const gecmisOku = () => { try { return JSON.parse(localStorage.getItem(GECMIS) || '[]'); } catch (_) { return []; } };
// Yayın geçmişi sunucuda da tutulur (her cihaz son yayını görür ve geri alabilir); sha'ya göre birleştirilir.
function gecmisBirlestir(A, B) { const M = new Map(); for (const x of [...A, ...B]) M.set(x.sha, { ...(M.get(x.sha) || {}), ...x }); return [...M.values()].sort((a, b) => a.zaman - b.zaman).slice(-30); }
async function gecmisKaydet(G) {
  localStorage.setItem(GECMIS, JSON.stringify(G.slice(-30)));
  try { const t = await sunucu('oku'); const B = gecmisBirlestir(t.gecmis || [], G); localStorage.setItem(GECMIS, JSON.stringify(B)); await sunucu('gecmisYaz', { gecmis: B }); } catch (_) { /* telefonda kayıtlı */ }
}
const tarihYaz = (z) => new Date(z).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
function yayinOnay() {
  const p = perde('', { tam: true });
  let agir = false, uyari = false, kontrolBitti = false, U = [];
  const ciz4 = () => {
    const I = D.islemler;
    const gruplar = []; const goruldu = new Set();
    for (const i of I) { if (goruldu.has(i)) continue; const at = (i.tur === 'ekle' || i.tur === 'yeniVaka' || i.tur === 'yeniSayfa' || i.tasiHedef || i.tasindi || yeniHazirKodu(i)) ? bagliIslemler(i) : [i]; at.forEach((x) => goruldu.add(x)); gruplar.push(i); }
    const fiyatVar = I.some((i) => (i.album === 'siparisFiyat' && (typeof i.yeni === 'number' || (i.yol && (i.yol.length === 2 || i.yol[2] === 'malzemeler' || i.yol[2] === 'olculer' || i.yol[2] === 'laminasyon')))) || (i.album === 'fiyatlar' && typeof i.yeni === 'number'));
    const iletisimVar = I.some((i) => i.album === 'iletisim');
    const ceviri = I.filter((i) => CEVRILEN_ALBUM(i.album) && !(i.album === 'duzen' && !['bolumler', 'sayfalar'].includes((i.yol || [])[0])) && !/^(kampanya|grup)/.test(String((i.yol || [])[2] || '')) && (i.yol || [])[0] !== 'hazir_sira' && typeof i.yeni !== 'number' && typeof i.yeni !== 'boolean' && !(i.tur === 'html' && /^g\d+$/.test(i.anahtar)) && (() => { const e = new Set(metinleri(i.eski == null ? [] : [i.eski])); return metinleri([i.yeni]).some((t) => !e.has(t)); })()).length;
    const G = gecmisOku(); const son = G[G.length - 1];
    p.querySelector('.sayfa').innerHTML = `<div class="tutamak"></div><h2>Yayınlamadan önce</h2>
      ${I.length ? `<div class="aciklama-not perde-not">Bu ${I.length} değişiklik birlikte yayına çıkacak. İstemediğinizi geri alın; sitede hiçbir şey değişmez.</div>
      <div>${gruplar.map((i, n) => `<div class="degisiklik-satir"><div><b>${kacir(alBul(i.album)?.ad || i.album)}</b>${islemOzeti(i)}</div><button data-geri="${n}">Geri al</button></div>`).join('')}</div>
      ${iletisimVar ? '<div class="uyari">İletişim bilgisi değişiyor: bütün sayfalarda birlikte değişir.</div>' : ''}
      ${ceviri ? (CEVIRI_HAZIR ? `<div class="aciklama-not perde-not">${ceviri} yazı değişikliği yayınlanırken 9 dile otomatik çevrilecek (Claude). Çeviri yapılamazsa hiçbir şey yayınlanmaz, size sorulur.</div>` : `<div class="uyari">${ceviri} yazı değişikliği yabancı dil sayfalarında da görünen bir yerde. Otomatik çeviri henüz bağlı değil: değişen yazıların yabancı dillerde çoğunlukla eski çevirisi kalır; tamamen yeni eklenen yazılar çevrilene kadar Türkçe görünür.</div>`) : ''}
      ${fiyatVar || iletisimVar ? `<label class="anahtar"><input type="checkbox" id="fkontrol"><span>${fiyatVar ? 'Fiyat değişikliklerini' : 'Değişiklikleri'} kontrol ettim</span></label>` : ''}
      <div id="kontrol">${!kontrolBitti ? '<div class="aciklama-not perde-not2">Kontrol ediliyor: boş yazı, eksik fotoğraf, açılmayan bağlantı…</div>'
        : !U.length ? '<div class="durum iyi">✓ Temel kontrol tamam: boş zorunlu yazı yok; fotoğraflar ve bağlantılar yerinde.</div>'
        : `<div class="${agir ? 'hata-kutu' : 'uyari'} bosluksuz"><b>${agir ? 'Yayından önce düzeltilmesi gerekenler' : 'Kontrol uyarıları'}</b><ul>${U.map((x) => `<li>${x.id ? `<button class="bag-dugme" data-git="${kacir(x.id)}">${kacir(x.ad)} ›</button>` : kacir(x.ad)}: ${kacir(x.s)}</li>`).join('')}</ul></div>${agir ? '' : '<label class="anahtar"><input type="checkbox" id="ukontrol"><span>Uyarıları gördüm, yine de yayınla</span></label>'}`}</div>
      <div class="aciklama-not perde-not2">Hepsi tek seferde gönderilir; site yaklaşık 2 dakikada güncellenir. Yayın başarısız olursa değişiklikleriniz taslakta kalır, site eski haliyle çalışmaya devam eder.</div>
      <button class="dugme yesil tam" id="evet" ${!kontrolBitti || agir ? 'disabled' : ''}>Şimdi yayınla</button>
      <button class="dugme tam ara-bosluk" id="hayir">Henüz değil</button>
      <button class="dugme tehlike tam ara-bosluk" id="hepsi">Yayınlanmamış değişiklikleri sil</button>`
      : '<div class="durum iyi">✓ Yayın bekleyen değişiklik yok.</div><button class="dugme tam ara-bosluk" id="hayir">Kapat</button>'}
      <div class="bolum perde-bolum">Önceki yayınlar (bütün cihazlardan)</div>
      ${G.length ? G.slice(-5).reverse().map((g) => `<div class="gecmis-satir"><span>${kacir(tarihYaz(g.zaman))} · ${g.n} değişiklik${g.geriAlindi ? ' · geri alındı' : ''}${g.geriAlma ? ' · geri alma' : ''}</span>${!g.geriAlindi && !g.geriAlma ? `<button data-yayingeri="${G.indexOf(g)}">Bu yayını geri al</button>` : ''}</div>`).join('') : '<div class="aciklama-not perde-not">Henüz panelden yayın yapılmadı.</div>'}`;
    $('#hayir', p).onclick = () => p.remove();
    p.querySelectorAll('[data-geri]').forEach((b) => b.onclick = async () => { try { await islemGeriAl(gruplar[+b.dataset.geri]); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } bildir('Geri alındı'); ciz(); if (!D.islemler.length) kontrolBitti = true; ciz4(); });
    p.querySelectorAll('[data-git]').forEach((b) => b.onclick = () => { p.remove(); git({ ad: 'album', id: b.dataset.git }); });
    if ($('#hepsi', p)) $('#hepsi', p).onclick = async () => { if (!confirm('Henüz yayınlanmamış ' + D.islemler.length + ' değişikliğin HEPSİ silinsin mi? Sitedeki hiçbir şey değişmez.')) return; try { await taslakYaz([], { dosyaTemizle: true }); } catch (e) { return bildir(e.message, 5000); } p.remove(); ciz(); };
    p.querySelectorAll('[data-yayingeri]').forEach((b) => b.onclick = () => { p.remove(); sonYayiniGeriAl(+b.dataset.yayingeri); });
    const kilit = () => { const e = $('#evet', p); if (!e) return; e.disabled = !kontrolBitti || agir || ($('#fkontrol', p) && !$('#fkontrol', p).checked) || (uyari && $('#ukontrol', p) && !$('#ukontrol', p).checked); };
    p.querySelectorAll('#fkontrol,#ukontrol').forEach((x) => x.onchange = kilit); kilit();
    if ($('#evet', p)) $('#evet', p).onclick = () => {
      if (agir) return;
      if ($('#fkontrol', p) && !$('#fkontrol', p).checked) { bildir('Önce değişiklikleri kontrol edip kutuyu işaretleyin.'); return; }
      if (uyari && $('#ukontrol', p) && !$('#ukontrol', p).checked) { bildir('Önce uyarıları okuyup kutuyu işaretleyin.'); return; }
      p.remove(); yayinla();
    };
  };
  ciz4();
  if (!D.islemler.length) return;
  butunlukKontrolu().then((L) => { U = L; agir = U.some((x) => x.agir); uyari = U.length > 0 && !agir; kontrolBitti = true; if (p.isConnected) ciz4(); })
    .catch(() => { U = [{ ad: 'Kontrol', s: 'İnternet bağlantısı yüzünden tamamlanamadı; fotoğraf ve bağlantılar doğrulanmadı.' }]; uyari = true; kontrolBitti = true; if (p.isConnected) ciz4(); });
}

// Bu telefondan yapılan son yayını geri alır: o yayında değişen içerik dosyaları, yayından önceki hallerine döner.
// Güvenlik: yayından sonra aynı dosya başka yerden değiştiyse hiçbir şey yapılmaz; yeni sayfa oluşturan yayın geri alınmaz; fotoğraf dosyaları silinmez.
// Üç yönlü geri alma: once (yayından önce), sonra (yayından hemen sonra), simdi (bugün). Yayının değiştirdiği her alan,
// bugün hâlâ yayındaki gibiyse önceki haline döner; sonradan değiştiyse çakışma sayılır.
function geriBirlestir(once, sonra, simdi) {
  if (esit(once, sonra)) return { deger: simdi };
  if (esit(simdi, sonra)) return { deger: kopya(once) };
  const nesne = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (!nesne(once) || !nesne(sonra) || !nesne(simdi)) return { cakisma: true };
  const out = kopya(simdi);
  for (const k of new Set([...Object.keys(once), ...Object.keys(sonra)])) {
    const r = geriBirlestir(once[k], sonra[k], simdi[k]);
    if (r.cakisma) return r;
    if (r.deger === undefined || r.deger === null && once[k] === undefined) delete out[k]; else out[k] = r.deger;
  }
  return { deger: out };
}
async function sonYayiniGeriAl(sira) {
  const G = gecmisOku(); const g = G[sira == null ? G.length - 1 : sira]; if (!g || g.geriAlindi || g.geriAlma) return;
  const onay = await new Promise((coz) => { const q = perde(`<h2>Bu yayın geri alınsın mı?</h2><div class="aciklama-not perde-not2">${kacir(tarihYaz(g.zaman))} tarihli yayındaki ${g.n} değişiklik, yayından önceki haline döner. Bu da yeni bir yayındır; site yaklaşık 2 dakikada güncellenir. Yüklenen fotoğraf dosyaları silinmez.</div>${D.islemler.length ? '<div class="uyari">Telefonunuzda yayınlanmamış değişiklikler de var; onlara dokunulmaz, taslakta kalırlar.</div>' : ''}<button class="dugme ana tam ara-bosluk" id="evet">Evet, geri al</button><button class="dugme tam ara-bosluk" id="hayir">Vazgeç</button>`, { kilitli: true }); $('#evet', q).onclick = () => { q.remove(); coz(true); }; $('#hayir', q).onclick = () => { q.remove(); coz(false); }; });
  if (!onay || yayinSuruyor) return;
  yayinSuruyor = true;
  const p = perde(`<h2>Geri alınıyor…</h2><div class="aciklama-not perde-not" id="ym">Kontrol ediliyor</div>`, { kilitli: true });
  try {
    if (await dalSha() === g.parent) throw new Error('Bu yayın sitede bulunamadı (zaten geri alınmış olabilir).');
    const c = await gh(`/repos/${REPO}/compare/${g.parent}...${g.sha}`);
    // Çeviri depoları (ceviriler, ceviri_esleme) yalnız eklenerek büyür; geri almada olduğu gibi kalır (eski yazının çevirisi de içinde durur).
    const dosyalar = (c.files || []).map((f) => f.filename).filter((f) => !/\.(jpg|png|mp4)$/.test(f) && !/^content\/(ceviriler|ceviri_esleme)\.json$/.test(f));
    if (!dosyalar.length) throw new Error('Geri alınacak içerik bulunamadı.');
    if ((c.files || []).some((f) => f.status === 'added' && !/\.jpg$/.test(f.filename))) throw new Error('Bu yayın yeni bir sayfa oluşturduğu için panelden geri alınamaz. Sayfayı düzenleyerek değiştirebilirsiniz.');
    const ana = await dalSha();
    const oku = async (sha) => { const { dosyalar: D2 } = await icerikOku(sha); const M = {}; for (const f of dosyalar) M[f] = f.endsWith('.html') ? (await sayfaOku(sha, f)).text : (D2[f] && D2[f].text); return M; };
    $('#ym', p).textContent = 'Önceki hal okunuyor';
    const [once, sonra, simdi] = [await oku(g.parent), await oku(g.sha), await oku(ana)];
    if (dosyalar.some((f) => typeof once[f] !== 'string')) throw new Error('Bir dosyanın önceki hali okunamadı; geri alma yapılmadı.');
    // Yayından sonra aynı dosya başka bir yayında da değiştiyse: JSON dosyalarında yalnız bu yayının değiştirdiği alanlar geri alınır,
    // o alanlara sonradan dokunulduysa hiçbir şey yapılmaz. HTML sayfalarında dosya bütün olarak değerlendirilir.
    const yeniIcerik = {}; const cakisan = [];
    for (const f of dosyalar) {
      if (simdi[f] === sonra[f]) { yeniIcerik[f] = once[f]; continue; }
      if (!f.endsWith('.json')) { cakisan.push(f); continue; }
      let O, S2, N; try { O = JSON.parse(once[f]); S2 = JSON.parse(sonra[f]); N = JSON.parse(simdi[f]); } catch (_) { cakisan.push(f); continue; }
      const sonuc = geriBirlestir(O, S2, N);
      if (sonuc.cakisma) { cakisan.push(f); continue; }
      yeniIcerik[f] = JSON.stringify(sonuc.deger, null, f === 'content/ceviriler.json' ? 1 : 2) + '\n';
    }
    if (cakisan.length) throw new Error('Bu yayında değişen bazı yerler sonradan başka bir yayında da değiştirilmiş (' + cakisan.join(', ') + '). Sonraki değişiklikler silinmesin diye geri alma yapılmadı; o yerleri elle düzeltebilirsiniz.');
    $('#ym', p).textContent = 'Kaydediliyor';
    const temel = await gh(`/repos/${REPO}/git/commits/${ana}`);
    const tree = await gh(`/repos/${REPO}/git/trees`, 'POST', { base_tree: temel.tree.sha, tree: dosyalar.map((f) => ({ path: f, mode: '100644', type: 'blob', content: yeniIcerik[f] })) });
    const yc = await gh(`/repos/${REPO}/git/commits`, 'POST', { message: `Yönetim uygulaması: ${tarihYaz(g.zaman)} tarihli yayın geri alındı`, tree: tree.sha, parents: [ana] });
    await gh(`/repos/${REPO}/git/refs/heads/${DAL}`, 'PATCH', { sha: yc.sha, force: false });
    g.geriAlindi = true; G.push({ sha: yc.sha, parent: ana, zaman: Date.now(), n: g.n, geriAlma: true }); gecmisKaydet(G);
    D.sonYayin = { sha: yc.sha, zaman: Date.now(), durum: 'hazirlaniyor', sayfalar: [] }; localStorage.setItem('ipl_son_yayin', JSON.stringify(D.sonYayin));
    try { D.albumler = albumleriKur((await icerikOku(yc.sha)).dosyalar); D.sha = yc.sha; } catch (_) {}
    p.remove(); bildir('Geri alındı. Site 1–2 dakikada güncellenir.', 4000); ciz(); yayinIzle();
  } catch (e) {
    p.remove(); hataPenceresi('Geri alınamadı', e.message, '<div class="aciklama-not perde-not2">Sitede hiçbir şey değişmedi.</div>');
  } finally { yayinSuruyor = false; }
}

const BEKLEYEN = 'ipl_bekleyen_yayin';
// Bir commit'in dalda olup olmadığını sorar: true / false.
async function daldaMi(sha) {
  const c = await gh(`/repos/${REPO}/compare/${sha}...${DAL}`);
  return c.status === 'identical' || c.status === 'ahead';
}

// Commit dalda doğrulandıktan sonra çağrılır. "Bekleyen yayın" kaydı, telefondaki taslak gerçekten temizlenene kadar silinmez;
// temizlik olmazsa uygulama her açılışta yeniden dener ve bu sırada aynı değişiklikler ikinci kez gönderilemez.
async function yayinBasarili(sha, sayfalar) {
  if (!sayfalar) { try { sayfalar = JSON.parse(localStorage.getItem(BEKLEYEN) || 'null')?.sayfalar; } catch (_) {} }
  sayfalar = sayfalar || etkilenenSayfalar();
  localStorage.setItem(BEKLEYEN, JSON.stringify({ sha, zaman: Date.now(), kaydedildi: true, sayfalar }));
  D.sonYayin = { sha, zaman: Date.now(), durum: 'hazirlaniyor', sayfalar };
  localStorage.setItem('ipl_son_yayin', JSON.stringify(D.sonYayin));
  const yerel = { ...D.onizleme };
  try { await taslakYaz([], { dosyaTemizle: true }); localStorage.removeItem(BEKLEYEN); }
  catch (_) { hataPenceresi('Yayın kaydedildi', 'Değişiklikleriniz siteye gönderildi ama telefondaki taslak temizlenemedi. Uygulamayı kapatıp açın; temizlik otomatik tekrar denenecek. Bu sırada aynı değişiklikler tekrar gönderilmez.'); }
  try { D.albumler = albumleriKur((await icerikOku(sha)).dosyalar); D.sha = sha; } catch (_) { /* liste sonra yenilenir */ }
  D.onizleme = yerel; // site yayına girene kadar yeni fotoğraflar telefondan gösterilir
}

let yayinSuruyor = false;
let GECERLI_VAKALAR = null; // yayın sırasında güncel içerikteki vaka sayfaları
const yayinKilitli = () => !!localStorage.getItem(BEKLEYEN) || D.sonYayin?.durum === 'belirsiz';
async function yayinla(onaylananlar = [], secenek = {}) {
  if (yayinSuruyor || !D.islemler.length) return;
  if (yayinKilitli()) {
    // Önceki yayının sonucu netleşmeden yeni yayın yapılmaz.
    bildir('Önceki yayın kontrol ediliyor…', 3000);
    await bekleyenYayiniDogrula();
    ciz();
    if (yayinKilitli()) { hataPenceresi('Önceki yayın henüz doğrulanamadı', 'Bir önceki yayının sitede kayda geçip geçmediği anlaşılamadı (internet bağlantısı). Aynı değişiklikler iki kez gönderilmesin diye yeni yayın bekletiliyor. Biraz sonra tekrar deneyin.'); return; }
    if (!D.islemler.length) return;
  }
  yayinSuruyor = true;
  const p = perde(`<h2>Yayınlanıyor…</h2><div class="ilerleme"><i id="yi"></i></div><div class="aciklama-not perde-not" id="ym">Hazırlanıyor</div>`, { kilitli: true });
  const adim = (yuzde, m) => { $('#yi', p).style.width = yuzde + '%'; $('#ym', p).textContent = m; };
  let commitSha = null;
  try {
    for (let deneme = 1; deneme <= 3; deneme++) {
      adim(5, 'Sitenin güncel hali alınıyor');
      const { sha, dosyalar } = await icerikOku();
      const anlik = albumleriKur(dosyalar);
      GECERLI_VAKALAR = new Set(anlik.filter((a) => a.tur === 'vaka').map((a) => a.sayfa));
      const htmlIlk = {};
      for (const id of new Set(D.islemler.filter((i) => i.tur === 'html').map((i) => i.album))) {
        const a = anlik.find((x) => x.id === id); if (!a) continue;
        adim(6, 'Sayfa okunuyor: ' + a.ad);
        const d = await sayfaOku(sha, a.dosya); a.veri = { kaynak: d.text }; htmlIlk[id] = d.text;
      }

      // Siz düzenlerken aynı sayfa başka yerden değiştiyse önce sorulur.
      const degisen = [...new Set(D.islemler.filter((i) => { const al = anlik.find((a) => a.id === i.album); return al && i.taban && i.tur !== 'alan' && i.tur !== 'liste' && i.taban !== al.oid; }).map((i) => i.album))]
        .filter((id) => !onaylananlar.includes(id));
      if (degisen.length) { p.remove(); yayinSuruyor = false; return cakismaSor(degisen, anlik, onaylananlar); }

      // Tüm değişiklikler uygulanabilmeli; biri bile olmazsa hiçbir şey yayınlanmaz.
      const sorunlu = []; const etkilenen = new Set();
      for (const i of D.islemler) {
        const al = anlik.find((a) => a.id === i.album);
        if (!al) { sorunlu.push({ i, neden: 'Sayfa bulunamadı.' }); continue; }
        try { islemUygula(al, i, true); etkilenen.add(al); } catch (e) { sorunlu.push({ i, neden: e.message, cakisma: !!e.cakisma, mevcut: e.mevcut }); }
      }
      const bloblar = [];
      for (const y of D.islemler) for (const yol of [...(y.tur === 'ekle' && !y.tasindi ? [y.gorsel] : []), ...islemDosyalari(y)]) { const b = await DB.al('dosya', yol); if (!b) sorunlu.push({ i: y, neden: 'Fotoğraf dosyası telefonda bulunamadı.' }); else bloblar.push([yol, b]); }
      if (sorunlu.length) { p.remove(); yayinSuruyor = false; D.albumler = albumleriKur(dosyalar); D.sha = sha; return sorunluGoster(sorunlu); }

      const agac = [];
      for (let n = 0; n < bloblar.length; n++) {
        adim(10 + Math.round((n / Math.max(1, bloblar.length)) * 70), `Fotoğraf yükleniyor ${n + 1} / ${bloblar.length}`);
        const b = await gh(`/repos/${REPO}/git/blobs`, 'POST', { content: await blobB64(bloblar[n][1]), encoding: 'base64' });
        agac.push({ path: 'site' + bloblar[n][0], mode: '100644', type: 'blob', sha: b.sha });
      }
      adim(85, 'Sayfalar güncelleniyor');
      for (const al of etkilenen) {
        if (al.tur === 'html') { if (al.veri.kaynak !== htmlIlk[al.id]) agac.push({ path: al.dosya, mode: '100644', type: 'blob', content: al.veri.kaynak }); continue; }
        const yeni = JSON.stringify(al.veri, null, 2) + '\n';
        if (yeni.trim() !== (dosyalar[al.yol]?.text || '').trim()) agac.push({ path: al.yol, mode: '100644', type: 'blob', content: yeni });
      }
      if (!agac.length) { await taslakYaz([], { dosyaTemizle: true }).catch(() => {}); p.remove(); bildir('Yayınlanacak değişiklik kalmadı.'); return ciz(); }
      // Otomatik çeviri: değişen ve yeni Türkçe yazılar 9 dile çevrilir, aynı yayında çıkar (content/ceviriler.json).
      if (!secenek.cevirisiz) {
        let sonuc;
        try { sonuc = await otomatikCeviri(dosyalar, anlik, etkilenen, (yuzde, m) => adim(80 + Math.round(yuzde * 4), m)); }
        catch (e) { p.remove(); yayinSuruyor = false; return ceviriHatasi(e, onaylananlar); }
        if (sonuc.ceviriler) {
          const cv = anlik.find((a) => a.id === 'ceviriler');
          const yeni = JSON.stringify(sonuc.ceviriler, null, 1) + '\n';
          if (yeni.trim() !== (dosyalar['content/ceviriler.json']?.text || '').trim()) { agac.push({ path: 'content/ceviriler.json', mode: '100644', type: 'blob', content: yeni }); if (cv) cv.veri = sonuc.ceviriler; }
        }
        if (sonuc.yorumlar) { const i = agac.findIndex((x) => x.path === 'content/yorumlar.json'); const c2 = JSON.stringify(sonuc.yorumlar.veri, null, 2) + '\n'; if (i >= 0) agac[i].content = c2; else agac.push({ path: 'content/yorumlar.json', mode: '100644', type: 'blob', content: c2 }); }
        D.sonCeviri = sonuc.durum;
      }
      // Çevrilemeyen yazılar için: değişen yazıların eski çevirisi yabancı sayfalarda korunur (src/ceviri_esleme.py).
      const ciftler = ceviriCiftleri();
      if (ciftler.length) {
        let E = []; try { E = JSON.parse(dosyalar['content/ceviri_esleme.json']?.text || '[]'); } catch (_) { E = []; }
        if (!Array.isArray(E)) E = [];
        agac.push({ path: 'content/ceviri_esleme.json', mode: '100644', type: 'blob', content: JSON.stringify([...E, ...ciftler].slice(-3000), null, 1) + '\n' });
      }
      const temel = await gh(`/repos/${REPO}/git/commits/${sha}`);
      const tree = await gh(`/repos/${REPO}/git/trees`, 'POST', { base_tree: temel.tree.sha, tree: agac });
      const c = await gh(`/repos/${REPO}/git/commits`, 'POST', { message: `Yönetim uygulaması: ${D.islemler.length} değişiklik`, tree: tree.sha, parents: [sha] });
      commitSha = c.sha;
      localStorage.setItem(BEKLEYEN, JSON.stringify({ sha: c.sha, zaman: Date.now(), sayfalar: etkilenenSayfalar() }));
      adim(95, 'Kaydediliyor');
      try {
        await gh(`/repos/${REPO}/git/refs/heads/${DAL}`, 'PATCH', { sha: c.sha, force: false });
      } catch (e) {
        if (e.durum === 422) {
          // Yalnızca dal bu arada ilerlediyse yeniden denenir; başka bir 422 gerçek hatadır.
          const simdi = await dalSha();
          localStorage.removeItem(BEKLEYEN); commitSha = null;
          if (simdi !== sha && deneme < 3) { adim(5, 'Site bu arada güncellenmiş, yeniden deneniyor'); await bekle(1500); continue; }
          throw e;
        }
        // Yanıt kayboldu: kayıt gerçekleşmiş olabilir. Doğrulanmadan tekrar gönderilmez.
        let sonuc = null;
        try { sonuc = await daldaMi(c.sha); } catch (_) { /* belirsiz */ }
        if (sonuc === false) { localStorage.removeItem(BEKLEYEN); throw e; }
        if (sonuc === null) { D.sonYayin = { sha: c.sha, zaman: Date.now(), durum: 'belirsiz' }; p.remove(); hataPenceresi('Sonuç doğrulanamadı', 'Bağlantı koptuğu için yayının gerçekleşip gerçekleşmediği anlaşılamadı. Değişiklikleriniz telefonda duruyor; uygulama internet gelince kendisi kontrol edecek. Lütfen tekrar “Yayınla”ya basmayın.'); return ciz(); }
      }
      const nYayin = D.islemler.length;
      await yayinBasarili(c.sha, etkilenenSayfalar());
      try { const G = gecmisOku(); G.push({ sha: c.sha, parent: sha, zaman: Date.now(), n: nYayin }); gecmisKaydet(G); } catch (_) {}
      p.remove(); ciz(); yayinIzle();
      return;
    }
  } catch (e) {
    p.remove();
    if (e.oturum) { ciz(); bildir(e.message, 6000); }
    else hataPenceresi('Yayınlanamadı', e.message, '<div class="aciklama-not perde-not2">Sitede hiçbir şey değişmedi. Değişiklikleriniz telefonda duruyor; biraz sonra tekrar deneyin.</div>');
  } finally { yayinSuruyor = false; if (!commitSha) localStorage.removeItem(BEKLEYEN); }
}

// ---------- otomatik çeviri (Claude, sunucudaki /.netlify/functions/cevir üzerinden) ----------
const CEVIRI_DILLERI = ['en', 'ru', 'ar', 'de', 'fr', 'es', 'it', 'ur', 'fa'];
const CEVIRI_ONBELLEK = {}; // aynı yayın denemesinde tekrar çevrilmesin
const cevrilecekMi = (t) => typeof t === 'string' && /[A-Za-zÇĞİÖŞÜçğıöşü]{2}/.test(t) && !/^(https?:|\/|#|mailto:|tel:)/.test(t.trim());
function cevrilecekYazilar(dosyalar) {
  let V = {}; try { V = JSON.parse(dosyalar['content/ceviriler.json']?.text || '{}'); } catch (_) {}
  const S = new Set();
  for (const i of D.islemler) {
    if (!CEVRILEN_ALBUM(i.album)) continue;
    if (i.tur === 'html') { if (/^g\d+$/.test(i.anahtar)) { if (i.yeni && i.yeni.alt) S.add(i.yeni.alt); } else if (typeof i.yeni === 'string') S.add(i.yeni); continue; }
    if (i.tur !== 'alan' && i.tur !== 'liste') continue;
    if (i.album === 'duzen') { // yalnız hazır bölümlerin yazıları (fotoğraf ve bağlantı adresleri, düzen işlemleri çevrilmez)
      if (i.yol[0] === 'sayfalar') { const top2 = (v) => (Array.isArray(v) ? v.flatMap(top2) : v && typeof v === 'object' ? ['baslik', 'giris', 'aciklama'].map((k) => v[k]).filter((x) => typeof x === 'string' && x.trim()) : typeof v === 'string' && v.trim() ? [v] : []); const e2 = new Set(top2(i.eski)); for (const x of top2(i.yeni)) if (!e2.has(x)) S.add(x); continue; }
      if (i.yol[0] !== 'bolumler') continue;
      const yt = new Set((GV_BLOK && GV_BLOK.yer_tutucular) || []);
      const top = (v, k) => (Array.isArray(v) ? v.flatMap((x) => top(x, k)) : v && typeof v === 'object' ? Object.entries(v).flatMap(([kk, x]) => (['id', 'sayfa', 'tur', 'yer', 'diller', 'adres', 'foto'].includes(kk) || kk.endsWith('_foto') ? [] : top(x, kk))) : typeof v === 'string' && v.trim() && !yt.has(v) && !['adres', 'foto'].includes(k) ? [v] : []);
      const eski = new Set(top(i.eski, '')); for (const x of top(i.yeni, '')) if (!eski.has(x)) S.add(x);
      continue;
    }
    if (i.album === 'menu') { if (i.yol[0] === 'alt_menu') continue; const eski = new Set(menuYazilari(i.eski)); for (const t of menuYazilari(i.yeni)) if (!eski.has(t)) S.add(t); continue; } // alt kısım yabancı dillerde kendi listesini korur
    if (i.album === 'yazilar' && i.yol[0] === 'gorseller') continue;
    if (i.album === 'metinler' || i.album === 'yazilar') { const eski = new Set((i.eski || []).map((x) => x.yeni)); for (const x of i.yeni || []) if (!eski.has(x.yeni) && !yabanciYazi(x)) S.add(x.yeni); continue; }
    if (i.album === 'yabanci') { // ürün kodu ve dil kodları çevrilmez; yeni dil eklenince bütün yazılar yeniden gönderilir
      const al3 = (v, k) => (Array.isArray(v) ? v.flatMap((x) => al3(x, k)) : v && typeof v === 'object' ? Object.entries(v).flatMap(([kk, x]) => al3(x, kk)) : typeof v === 'string' && !['urun', 'diller'].includes(k) ? [v] : []);
      const son = i.yol[i.yol.length - 1];
      if (son === 'diller') { const t = gorunenAlbum(alBul('yabanci')).veri.turist || {}; for (const x of al3(t, 'turist')) S.add(x); continue; }
      const eski = new Set(al3(i.eski, son)); for (const x of al3(i.yeni, son)) if (!eski.has(x)) S.add(x);
      continue;
    }
    if (i.album === 'gorunum') { // yalnız şerit yazısı ve Google başlık/açıklamaları; bölüm adları, logo adresi çevrilmez
      if (i.yol[0] === 'ust_serit' && i.yeni && i.yeni !== i.eski) S.add(i.yeni);
      if (i.yol[0] === 'hero' && i.yeni && i.yeni.alt && i.yeni.alt !== (i.eski || {}).alt) S.add(i.yeni.alt);
      if (i.yol[0] === 'google' && i.yeni) for (const k of ['baslik', 'aciklama']) if (i.yeni[k] && i.yeni[k] !== (i.eski || {})[k]) S.add(i.yeni[k]);
      continue;
    }
    if (i.album === 'siparisFiyat') { // yalnız müşterinin gördüğü yazı alanları
      const al2 = (v, k) => (Array.isArray(v) ? v.flatMap((x) => al2(x, k)) : v && typeof v === 'object' ? Object.entries(v).flatMap(([kk, x]) => al2(x, kk)) : typeof v === 'string' && ['ad', 'aciklama', 'chips', 'b', 'm', 'not', 'uyari', 'malzeme_baslik', 'kargo_metni', 'ozel_mesaj', 'lamNot', 'mesaj', 'renkler', 'renk_filtre', 'olcu', 'boy_ad'].includes(k) ? [v] : []);
      const eski = new Set(al2(i.eski, i.yol[i.yol.length - 1])); for (const t of al2(i.yeni, i.yol[i.yol.length - 1])) if (!eski.has(t)) S.add(t);
      if (i.yol.length === 2 && i.yeni && i.yeni.ad && i.yeni.tur !== 'hazir') S.add(i.yeni.ad + ' — Sipariş | IstanbulPrintLab'); // hazır üründe başlıklar derlemede ürün adının çevirisinden kurulur
      continue;
    }
    if (i.album === 'anasayfa' && esit(i.yol, ['urun_dugmeleri'])) { // yalnız Türkçe kartlar (tur: sayfa) çevrilmez
      const eski = new Set(metinleri((i.eski || []).filter((d) => d.tur !== 'sayfa').map((d) => d.ad)));
      for (const d of i.yeni || []) if (d.tur !== 'sayfa' && !eski.has(d.ad)) S.add(d.ad);
      continue;
    }
    const eski = new Set(metinleri(i.eski));
    for (const t of metinleri(i.yeni)) if (!eski.has(t)) S.add(t);
  }
  return [...S].filter((t) => cevrilecekMi(t) && !(V[t] && CEVIRI_DILLERI.every((d) => typeof V[t][d] === 'string')));
}
async function ceviriIstegi(dil, metinler) {
  const r = await fetch('/.netlify/functions/cevir', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Yonetim': '1' }, body: JSON.stringify({ dil, metinler }) });
  let j = {}; try { j = await r.json(); } catch (_) {}
  if (r.ok && Array.isArray(j.ceviriler)) return j.ceviriler;
  throw Object.assign(new Error(j.message || ('Çeviri sunucusu yanıt vermedi (' + r.status + ')')), { kod: j.kod || (r.status === 504 ? 'zaman' : 'hata'), yazilar: j.yazilar });
}
async function otomatikCeviri(dosyalar, anlik, etkilenen, ilerle) {
  let V = {}; try { V = JSON.parse(dosyalar['content/ceviriler.json']?.text || '{}'); } catch (_) {}
  const yazilar = cevrilecekYazilar(dosyalar);
  // Google yorumları: çevirisi eksik olan yorumlar (yeni ya da değişen)
  const yo = anlik.find((a) => a.id === 'yorumlar' && etkilenen.has(a));
  const yorumlar = yo ? (yo.veri.yorumlar || []).filter((y) => y.metin && !CEVIRI_DILLERI.every((d) => (y.ceviri || {})[d])) : [];
  const tum = [...new Set([...yazilar, ...yorumlar.map((y) => y.metin)])];
  if (!tum.length) return { durum: 'gerek_yok' };
  // Parçalar: en fazla 8 yazı ya da 2500 karakter; 9 dil × parçalar, aynı anda en fazla 4 istek
  const parcalar = []; let cur = [];
  for (const t of tum) { if (cur.length && (cur.length >= 8 || cur.join('').length + t.length > 2500)) { parcalar.push(cur); cur = []; } cur.push(t); }
  if (cur.length) parcalar.push(cur);
  const isler = CEVIRI_DILLERI.flatMap((dil) => parcalar.map((L) => ({ dil, L })));
  let biten = 0; const sonuc = {};
  const calistir = async (is) => {
    const eksik = is.L.filter((t) => !CEVIRI_ONBELLEK[is.dil + '|' + t]);
    if (eksik.length) {
      let C;
      try { C = await ceviriIstegi(is.dil, eksik); }
      catch (e) { if (e.kod === 'zaman' && eksik.length > 1) { C = []; for (const t of eksik) C.push((await ceviriIstegi(is.dil, [t]))[0]); } else throw e; }
      eksik.forEach((t, n) => { CEVIRI_ONBELLEK[is.dil + '|' + t] = C[n]; });
    }
    for (const t of is.L) (sonuc[t] = sonuc[t] || {})[is.dil] = CEVIRI_ONBELLEK[is.dil + '|' + t];
    biten++; ilerle(biten / isler.length, `Çevriliyor: ${biten} / ${isler.length}`);
  };
  try {
    const kuyruk = [...isler];
    await Promise.all(Array.from({ length: Math.min(4, kuyruk.length) }, async () => { while (kuyruk.length) await calistir(kuyruk.shift()); }));
  } catch (e) {
    if (e.kod === 'anahtar_yok') return { durum: 'anahtar_yok' };
    throw e;
  }
  const yeniV = { ...V };
  for (const t of yazilar) yeniV[t] = { ...(V[t] || {}), ...sonuc[t] };
  let yr = null;
  if (yorumlar.length) { for (const y of yorumlar) y.ceviri = { ...(y.ceviri || {}), ...sonuc[y.metin] }; yr = yo; }
  return { durum: 'tamam', ceviriler: yazilar.length ? yeniV : null, yorumlar: yr };
}
function ceviriHatasi(e, onaylananlar) {
  const q = perde(`<h2>Çeviri yapılamadı</h2><div class="hata-kutu bosluksuz">${kacir(e.message)}${e.yazilar ? '<br>' + e.yazilar.map((t) => '“' + kacir(sade(t)) + '”').join('<br>') : ''}</div>
    <div class="aciklama-not perde-not2">Hiçbir şey yayınlanmadı; site eski haliyle çalışıyor. Tekrar deneyebilir ya da çevirisiz yayınlayabilirsiniz: çevirisiz yayında değişen yazıların yabancı dillerde eski çevirisi kalır, yeni yazılar Türkçe görünür.</div>
    <button class="dugme ana tam ara-bosluk" id="tekrar">Tekrar dene</button><button class="dugme tam ara-bosluk" id="cevirisiz">Çevirisiz yayınla</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`);
  $('#tekrar', q).onclick = () => { q.remove(); yayinla(onaylananlar); };
  $('#cevirisiz', q).onclick = () => { q.remove(); yayinla(onaylananlar, { cevirisiz: true }); };
  $('#vazgec', q).onclick = () => q.remove();
}

function cakismaSor(idler, anlik, onaylananlar) {
  const adlar = idler.map((id) => anlik.find((a) => a.id === id)?.ad || id);
  const p = perde(`<h2>Bu sayfa siz düzenlerken değişti</h2>
    <div class="uyari">${adlar.map(kacir).join(', ')}: başka bir yerden (ör. bilgisayardan) güncellendi.</div>
    <div class="aciklama-not perde-not2">Sizin değişiklikleriniz güncel halin üzerine eklenecek; diğer değişiklikler silinmez. Sıralama beklediğinizden farklı olabilir; yayından sonra kontrol edin.</div>
    <button class="dugme ana tam" id="devam">Yine de yayınla</button><button class="dugme tam ara-bosluk" id="dur">Vazgeç</button>`);
  $('#dur', p).onclick = () => p.remove();
  $('#devam', p).onclick = () => { p.remove(); yayinla([...onaylananlar, ...idler]); };
}

function sorunluGoster(sorunlu) {
  const al = (i) => D.albumler.find((a) => a.id === i.album);
  const ad = (i) => al(i)?.ad || i.album;
  const bolum = (i) => { if (i.tur === 'html') return ' › ' + (META[i.anahtar] ? META[i.anahtar].ad : 'Yazı'); if (al(i)?.tur === 'fiyatlar' && i.yol) { const f = fiyatKalemi(i.yol[0]); return f ? ' › ' + f.ad : ''; } const d = al(i) && i.yol ? alanBul(al(i).tur, i.yol) : null; return d ? ' › ' + d.ad : ''; };
  const goster = (v, i) => { if (i && i.tur === 'html' && /^g\d+$/.test(i.anahtar)) v = (v && v.alt) || v; else if (i && i.tur === 'html' && !META[i.anahtar]) v = htmlDenMetin(v); if (typeof v === 'number') return kacir(tl(v)); const t = sade(metinleri(v).join(' · ')); return kacir(t.length > 140 ? t.slice(0, 140) + '…' : (t || 'boş')); };
  const cakisan = sorunlu.filter((x) => x.cakisma), diger = sorunlu.filter((x) => !x.cakisma);
  const p = perde(`<h2>Yayın durduruldu</h2>
    <div class="aciklama-not perde-not2">Sitede hiçbir şey değiştirilmedi. Aşağıdakileri gözden geçirin.</div>
    ${cakisan.map((x, n) => `<div class="cakisma"><b>${kacir(ad(x.i))}${kacir(bolum(x.i))}</b>
      <div class="aciklama-not perde-not">Siz düzenlerken bu bölüm başka yerden (ör. bilgisayardan) değiştirilmiş.</div>
      <div class="ck-satir"><span>Sitedeki güncel hali</span>${goster(x.mevcut)}</div>
      <div class="ck-satir"><span>Sizin haliniz</span>${goster(x.i.yeni, x.i)}</div>
      <div class="dugmeler"><button class="dugme" data-guncel="${n}">Güncel hali kalsın</button><button class="dugme" data-yeniden="${n}">Benimkini yeniden düzenle</button></div></div>`).join('')}
    ${diger.length ? `<ul class="ozet">${diger.map((x) => `<li><b>${kacir(ad(x.i))}</b>: ${kacir(x.neden)}</li>`).join('')}</ul>
      <button class="dugme ana tam ara-bosluk" id="cikar">Uygulanamayanları çıkar</button>` : ''}
    <button class="dugme tam ara-bosluk" id="kapat">Kapat</button>`);
  $('#kapat', p).onclick = () => p.remove();
  const at = async (L, dosyaSil = []) => { try { await taslakYaz(D.islemler.filter((i) => !L.includes(i)), { dosyaSil }); return true; } catch (e) { hataPenceresi('Kaydedilemedi', e.message); return false; } };
  p.querySelectorAll('[data-guncel]').forEach((b) => b.onclick = async () => { const x = cakisan[+b.dataset.guncel]; if (await at([x.i])) { p.remove(); bildir('Sitedeki güncel hal korundu; sizin değişikliğiniz bırakıldı.', 4000); ciz(); } });
  p.querySelectorAll('[data-yeniden]').forEach((b) => b.onclick = async () => {
    const x = cakisan[+b.dataset.yeniden]; const a2 = al(x.i);
    if (a2 && a2.tur === 'html') { if (!(await at([x.i]))) return; p.remove(); git({ ad: 'album', id: a2.id }); if (await htmlYukle(a2)) { ciz(); htmlDuzenle(a2, x.i.anahtar, META[x.i.anahtar] ? x.i.yeni : htmlDenMetin(x.i.yeni)); } return; }
    if (a2 && a2.id === 'siparisFiyat' && typeof x.i.yeni === 'number') { if (!(await at(D.islemler.filter((i) => i.album === 'siparisFiyat' && esit(i.yol, x.i.yol))))) return; p.remove(); git({ ad: 'album', id: 'siparisFiyat' }); return siparisFiyatDuzenle(x.i.yol); }
    if (a2 && a2.tur === 'fiyatlar') { if (!(await at(D.islemler.filter((i) => i.album === 'fiyatlar' && (esit(i.yol, x.i.yol) || esit(i.yol, ['buyuk_onay', x.i.yol[0]])))))) return; p.remove(); git({ ad: 'album', id: 'fiyatlar' }); return fiyatDuzenle(x.i.yol[0]); }
    const def = a2 && alanBul(a2.tur, x.i.yol);
    if (!def || !(await at([x.i]))) return;
    p.remove(); ciz(); alanDuzenle(a2, def, x.i.yeni); // güncel halin üzerine, sizin metninizle açılır; kaydedince yeni değişiklik olur
  });
  if ($('#cikar', p)) $('#cikar', p).onclick = async () => {
    if (await at(diger.map((x) => x.i), diger.filter((x) => x.i.tur === 'ekle').map((x) => x.i.gorsel))) { p.remove(); ciz(); if (D.islemler.length && !cakisan.length) yayinOnay(); }
  };
}

// Sonucu belirsiz kalmış bir yayın varsa (bağlantı kopmuştu) önce onu netleştirir.
async function bekleyenYayiniDogrula() {
  let b = null; try { b = JSON.parse(localStorage.getItem(BEKLEYEN) || 'null'); } catch (_) {}
  if (!b) return;
  try {
    if (b.kaydedildi || await daldaMi(b.sha)) { await yayinBasarili(b.sha); bildir('Önceki yayınınız başarıyla kaydedilmiş ✓', 4000); yayinIzle(); }
    else { localStorage.removeItem(BEKLEYEN); D.sonYayin = null; bildir('Önceki yayın gerçekleşmemiş; değişiklikleriniz hâlâ hazır.', 5000); }
  } catch (_) { D.sonYayin = { sha: b.sha, zaman: b.zaman, durum: 'belirsiz' }; }
}

// Sitedeki sürüm dosyası ve GitHub'daki Netlify durumu izlenir: "kaydedildi" ile "sitede yayında" ayrı gösterilir.
let izleniyor = false;
async function yayinIzle() {
  const y = D.sonYayin; if (!y || y.durum !== 'hazirlaniyor' || izleniyor) return;
  izleniyor = true;
  try {
    for (let n = 0; n < 50 && D.sonYayin === y && y.durum === 'hazirlaniyor'; n++) {
      await bekle(n < 6 ? 10000 : 20000);
      try {
        const s = await fetch('/yonetim/surum.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.ok ? r.json() : {}).catch(() => ({}));
        if (s.commit === y.sha) { y.durum = 'yayinda'; break; }
        if (s.commit && /^[0-9a-f]{40}$/.test(s.commit)) {
          // Sitede daha yeni bir sürüm varsa ve bizim kaydımızı içeriyorsa değişiklikler de yayındadır.
          const c = await gh(`/repos/${REPO}/compare/${y.sha}...${s.commit}`).catch(() => null);
          if (c && c.status === 'ahead') { y.durum = 'yayinda'; break; }
        }
        const st = await gh(`/repos/${REPO}/commits/${y.sha}/status`).catch(() => null);
        const nl = st && st.statuses && st.statuses.find((x) => /netlify/i.test(x.context) && /deploy/i.test(x.context));
        if (nl && (nl.state === 'failure' || nl.state === 'error')) { y.durum = 'hata'; break; }
      } catch (_) { /* bağlantı yoksa sonra tekrar dene */ }
    }
    if (y.durum === 'hazirlaniyor') y.durum = 'bilinmiyor';
    if (y.durum === 'yayinda') D.onizleme = {};
    localStorage.setItem('ipl_son_yayin', JSON.stringify(y));
    if (y.durum === 'yayinda') bildir(`Siteniz güncellendi ✓ (${(y.sayfalar || []).length} sayfa)`, 4000);
    if (!document.querySelector('.perde')) ciz();
  } finally { izleniyor = false; }
}

// ---------- gezinme ----------
function git(e, degistir) {
  D.ekran = e;
  if (degistir) history.replaceState(e, ''); else history.pushState(e, '');
  ciz(); window.scrollTo(0, 0);
}
addEventListener('popstate', (ev) => {
  if (yayinSuruyor) { history.pushState(D.ekran, ''); return; } // yayın sürerken geri hareketi engellenir
  if ([...document.querySelectorAll('.perde')].some((x) => x.dataset.kirli) && !confirm(KAYITSIZ)) { history.pushState(D.ekran, ''); return; }
  D.ekran = ev.state || { ad: 'gorsel' }; document.querySelectorAll('.perde').forEach((p) => p.remove()); ciz();
});
addEventListener('beforeunload', (e) => { if (yayinSuruyor) { e.preventDefault(); e.returnValue = ''; } });

// Açılışta: sunucudaki taslak bu cihazdakinden yeniyse alınır; bu cihazda gönderilmemiş değişiklik varsa gönderilir; ikisi de değiştiyse sorulur.
async function taslakEsitle() {
  let t; try { t = await sunucu('oku'); } catch (_) { return; } // sunucuya ulaşılamazsa telefondaki taslakla devam
  if (Array.isArray(t.gecmis) && t.gecmis.length) { try { localStorage.setItem(GECMIS, JSON.stringify(gecmisBirlestir(gecmisOku(), t.gecmis))); } catch (_) {} }
  if (t.surum === (D.surum || 0)) { if (D.esitlenmedi) await sunucuyaYaz(); return; }
  if (!D.esitlenmedi || !D.islemler.length) { try { await sunucudanAl(t); } catch (_) {} return; }
  if (!(t.islemler || []).length && t.surum > (D.surum || 0)) { // diğer cihaz yayınladı ya da hepsini sildi; buradakiler yine de sorulur
    D.cakisma = t; return taslakCakismasiSor();
  }
  D.cakisma = t; taslakCakismasiSor();
}
addEventListener('online', () => { if (D.giris && D.esitlenmedi) sunucuyaYaz(); });

// ---------- görsel düzenleme: panel sitenin gerçek görünümüyle açılır ----------
// Sayfa aynı alan adından iframe içinde açılır. Derleme her yazıya/fotoğrafa görünmez kimlik ekler:
// data-ipl="albüm|yol" (içerik alanları ve sabit yazılar), data-y / data-g (el yazımı sayfalardaki yazı ve fotoğraflar).
// "Düzenle" kipinde bu öğelere dokununca mevcut korumalı düzenleyiciler açılır; kaydedilen değişiklik sayfada hemen
// (yalnızca panelde) görünür ve sarı işaretlenir. Canlı site "Yayınla"ya kadar değişmez.
const GV = { sayfa: '/', kip: 'duzenle', kapsam: null, liste: null, yuklendi: false };
try { const s = JSON.parse(sessionStorage.getItem('ipl_gorsel') || 'null'); if (s && typeof s.sayfa === 'string' && s.sayfa.startsWith('/')) { GV.sayfa = s.sayfa; GV.kip = s.kip === 'gez' ? 'gez' : 'duzenle'; } } catch (_) {}
const gvSakla = () => { try { sessionStorage.setItem('ipl_gorsel', JSON.stringify({ sayfa: GV.sayfa, kip: GV.kip })); } catch (_) {} };

function gvVeriYukle() {
  if (GV.kapsam) return;
  GV.kapsam = {};
  Promise.all([
    fetch('/yonetim/kapsam.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    fetch('/yonetim/google.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch('/yonetim/yazi-sayfa.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    fetch('/yonetim/kapsam-yabanci.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([k, g, ys, ky]) => { GV.kapsam = Object.assign({}, ky || {}, k || {}); GV.yabanci = ky || {}; GOOGLE_LISTE = GOOGLE_LISTE || g; GV.liste = g || []; GV.yaziSayfa = ys || {}; if (D.ekran.ad === 'gorsel') { gvCubuk(); } });
}
// Sayfa seçicideki sayfalar: menü sırasıyla hizmetler, sonra diğerleri.
function gvSayfalar() {
  const ad = {};
  const mn = alBul('menu'); if (mn) { const v = gorunenAlbum(mn).veri; for (const g of [...(v.ust_menu || []), ...(v.alt_menu || []).flatMap((x) => x.baglantilar || [])]) if (g && g.adres && g.ad && !ad[g.adres]) ad[g.adres] = g.ad; }
  for (const u of (gorunenAlbum(alBul('anasayfa') || { veri: {} }).veri.urun_dugmeleri || [])) if (u.yol && !ad[u.yol]) ad[u.yol] = u.ad;
  for (const a of D.albumler) if (a.sayfa && !a.en && a.sayfa !== '/' && /^(sayfa|html|vaka|galeri|rehberSayfa|semtSayfa)$/.test(a.tur) && !ad[a.sayfa.replace(/#.*$/, '')]) ad[a.sayfa.replace(/#.*$/, '')] = a.ad;
  for (const x of GV.liste || []) if (!ad[x.yol]) ad[x.yol] = x.ad;
  const T = Object.keys(GV.kapsam || {});
  for (const x of panelSayfalari()) if (!ad[x.yol]) ad[x.yol] = x.baslik;
  const tum = [...new Set(['/', ...T, ...panelSayfalari().map((x) => x.yol)])].filter((y) => !hizmetKapali(y) && gvDil(y) === 'tr');
  const sira = hizmetSirasi();
  const grup = (y) => (y === '/' ? 0 : sira.includes(y) ? 1 : /^\/rehber\//.test(y) ? 3 : /^\/istanbul\//.test(y) ? 4 : /^\/(kvkk|mesafeli|on-bilgilendirme|iade|cerez)/.test(y) ? 5 : 2);
  tum.sort((a, b) => grup(a) - grup(b) || (grup(a) === 1 ? sira.indexOf(a) - sira.indexOf(b) : String(ad[a] || a).localeCompare(String(ad[b] || b), 'tr')));
  const GA = ['Ana sayfa', 'Hizmetler', 'Bilgi sayfaları', 'Rehber', 'İstanbul semtleri', 'Yasal metinler'];
  return { tum, ad: (y) => (y === '/' ? 'Ana sayfa' : String(ad[y] || y).replace(/\s*\|\s*IstanbulPrintLab$/, '')), grup, GA };
}

let GV_SOZLUK = {}; let GV_SOZLUK_YUK = null;
const gvSozlukYukle = () => GV_SOZLUK_YUK || (GV_SOZLUK_YUK = fetch('/yonetim/sozluk.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((j) => { GV_SOZLUK = j || {}; }));
const GV_DILLER = { en: 'İngilizce', de: 'Almanca', fr: 'Fransızca', es: 'İspanyolca', it: 'İtalyanca', ru: 'Rusça', ar: 'Arapça', fa: 'Farsça', ur: 'Urduca' };
const gvDil = (y = GV.sayfa) => { const m = String(y).match(/^\/(en|de|fr|es|it|ru|ar|fa|ur)\//); return m ? m[1] : 'tr'; };
function gorselEkran() {
  gvVeriYukle();
  const var_ = $('#gv-kok');
  if (var_ && var_.dataset.sayfa === GV.sayfa) { gvCubuk(); gvOnizleme(); yayinCubugu(); return; }
  kok.innerHTML = `<div id="gv-kok" class="gv" data-sayfa="${kacir(GV.sayfa)}">
      <div class="gv-ust" id="gv-ust"></div>
      <div class="gv-serit" id="gv-serit"></div>
      <div class="gv-cerceve"><iframe id="gv-ifr" title="Site önizlemesi" src="${kacir((taslakSayfaMi(GV.sayfa) ? PS_KABUK : GV.sayfa) + (GV.sayfa.includes('?') ? '&' : '?') + 'gomulu=1&ipl_panel=1&t=' + Date.now())}"></iframe>
        <div class="gv-yukleniyor" id="gv-yuk">Sayfa açılıyor…</div></div>
    </div>`;
  const ifr = $('#gv-ifr');
  ifr.onload = () => gvYuklendi(ifr);
  gvCubuk();
  yayinCubugu();
}

function gvCubuk() {
  const u = $('#gv-ust'); if (!u) return;
  const S = gvSayfalar();
  const k = (GV.kapsam || {})[GV.sayfa];
  const secenek = S.GA.map((g, n) => { const L = S.tum.filter((y) => S.grup(y) === n); return L.length ? `<optgroup label="${g}">${L.map((y) => `<option value="${kacir(y)}" ${y === GV.sayfa ? 'selected' : ''}>${kacir(S.ad(y))}</option>`).join('')}</optgroup>` : ''; }).join('');
  const dl = gvDil();
  const yabSec = dl !== 'tr' ? `<optgroup label="${GV_DILLER[dl]}"><option value="${kacir(GV.sayfa)}" selected>${kacir(GV_DILLER[dl] + ' · ' + GV.sayfa)}</option></optgroup>` : '';
  u.innerHTML = `<button class="gv-dugme" id="gv-liste" aria-label="Liste görünümü">☰</button>
    <select id="gv-sayfa" aria-label="Sayfa seç">${yabSec}${secenek || `<option>${kacir(S.ad(GV.sayfa))}</option>`}</select>
    <div class="gv-kip" role="tablist"><button role="tab" data-kip="duzenle" class="${GV.kip === 'duzenle' ? 'secili' : ''}">Düzenle</button><button role="tab" data-kip="gez" class="${GV.kip === 'gez' ? 'secili' : ''}">Gez</button></div>
    <button class="gv-dugme" id="gv-ayar" aria-label="Sayfa ayarları">⚙︎</button>`;
  const n = bekleyenSayisi();
  $('#gv-serit').innerHTML = (n ? `<span class="gv-taslak">Taslak · ${n} değişiklik henüz yayında değil</span>` : '<span class="gv-yayinda">Siteniz güncel</span>')
    + (GV.kip === 'duzenle' ? ' <span class="gv-ipucu">Değiştirmek istediğiniz öğeye dokunun</span>' : ' <span class="gv-ipucu">Site normal çalışır; bağlantılar panelde açılır</span>');
  $('#gv-liste').onclick = () => git({ ad: 'ana' });
  $('#gv-ayar').onclick = gvAyarlar;
  $('#gv-sayfa').onchange = (e) => gvSayfaAc(e.target.value);
  u.querySelectorAll('[data-kip]').forEach((b) => b.onclick = () => { GV.kip = b.dataset.kip; gvSecimKaldir(); gvSakla(); gvCubuk(); gvKipUygula(); });
}

function gvSayfaAc(y) {
  gvSecimKaldir();
  y = String(y || '/').replace(/[?#].*$/, ''); if (!y.endsWith('/')) y += '/';
  GV.sayfa = y; gvSakla();
  const r = $('#gv-kok'); if (r) r.dataset.sayfa = '';
  gorselEkran();
}

const GV_STIL = `
html.ipl-duzenle [data-ipl],html.ipl-duzenle [data-y],html.ipl-duzenle img[data-g],html.ipl-duzenle .ipl-fiyat{outline:1px dashed rgba(182,29,15,.55)!important;outline-offset:2px;cursor:pointer}
html.ipl-duzenle a,html.ipl-duzenle button,html.ipl-duzenle summary{cursor:pointer}
html.ipl-duzenle [data-ipl]:has([data-ipl]){outline:none!important}
html.ipl-duzenle .ipl-secili{outline:2px solid #B61D0F!important;background:rgba(182,29,15,.08)!important}
.ipl-degisti{outline:2px solid #f59e0b!important;outline-offset:2px;background:rgba(245,158,11,.14)!important}
html.ipl-duzenle .ipl-bagsiz{outline:1px dotted rgba(220,38,38,.5)!important}
#cmpx,.cmpx,.wa-float,.whatsapp-float{display:none!important}`;

function gvYuklendi(ifr) {
  let d; try { d = ifr.contentDocument; } catch (_) { d = null; }
  const y = $('#gv-yuk'); if (y) y.remove();
  if (!d || !d.documentElement) return;
  // Panel dışına çıkan sayfa (ör. başka site) gösterilmez.
  let yol; try { yol = ifr.contentWindow.location.pathname; } catch (_) { return; }
  const taslakKabuk = taslakSayfaMi(GV.sayfa) && yol === PS_KABUK;
  if (yol !== GV.sayfa && !taslakKabuk) { GV.sayfa = yol; gvSakla(); const r = $('#gv-kok'); if (r) r.dataset.sayfa = yol; gvCubuk(); }
  if (taslakKabuk) gvTaslakSayfaKur(d);
  const st = d.createElement('style'); st.textContent = GV_STIL; d.head.appendChild(st);
  // Fiyat rakamları (ör. "920 ₺"): dokununca ürünün fiyat ekranı açılır.
  d.querySelectorAll('b,strong,span').forEach((e) => { if (!e.children.length && /^\s*[\d.]+\s*₺\s*$/.test(e.textContent) && !e.closest('[data-ipl],[data-y]')) e.classList.add('ipl-fiyat'); });
  // Formlar, sipariş, ödeme ve yapay zekâ istekleri panelde çalışmaz (sayfanın içindeki hesaplayıcı dahil).
  gvKoru(ifr.contentWindow);
  d.addEventListener('click', (e) => gvTik(e, d), true);
  gvKipUygula();
  gvOnizleme();
  if (!GV_BLOK) gvBlokYukle().then(() => gvOnizleme());
  gvKorumaYukle();
}

function gvKoru(w) {
  try {
    if (!w || w.__iplKoru) return; w.__iplKoru = 1;
    const d = w.document;
    d.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); bildir('Panelde form gönderilmez (önizleme).'); }, true);
    const yasak = (u, m) => /\/\.netlify\/functions\//.test(String(u)) && String(m || 'GET').toUpperCase() !== 'GET';
    const f0 = w.fetch && w.fetch.bind(w);
    if (f0) w.fetch = (u, o) => { if (yasak(u && u.url ? u.url : u, (o && o.method) || (u && u.method))) { bildir('Panelde sipariş, ödeme ve form gönderilmez (önizleme).'); return Promise.reject(new Error('panel önizlemesi')); } return f0(u, o); };
    const X = w.XMLHttpRequest && w.XMLHttpRequest.prototype;
    if (X) { const ac = X.open, gon = X.send; X.open = function (m, u) { this.__iplYasak = yasak(u, m); return ac.apply(this, arguments); }; X.send = function () { if (this.__iplYasak) { bildir('Panelde sipariş, ödeme ve form gönderilmez (önizleme).'); return; } return gon.apply(this, arguments); }; }
    if (w.navigator && w.navigator.sendBeacon) w.navigator.sendBeacon = () => true;
    // Sayfanın içindeki hesaplayıcı gibi alt pencereler
    const altlar = () => d.querySelectorAll('iframe').forEach((f) => { if (f.__iplDin) return; f.__iplDin = 1; const k = () => { try { gvKoru(f.contentWindow); } catch (_) {} }; k(); f.addEventListener('load', k); });
    altlar(); new w.MutationObserver(altlar).observe(d.documentElement, { childList: true, subtree: true });
  } catch (_) {}
}

function gvKipUygula() {
  const ifr = $('#gv-ifr'); let d; try { d = ifr && ifr.contentDocument; } catch (_) { d = null; }
  if (!d || !d.documentElement) return;
  d.documentElement.classList.toggle('ipl-duzenle', GV.kip === 'duzenle');
}

function gvTik(e, d) {
  const a = e.target.closest && e.target.closest('a[href]');
  if (GV.kip === 'gez') {
    if (!a) return;
    const h = a.getAttribute('href') || '';
    if (/^(tel:|mailto:|https?:\/\/(?!www\.istanbulprintlab\.com))/i.test(h) || a.target === '_blank') { e.preventDefault(); bildir('Panelde dış bağlantı açılmaz.'); return; }
    let u; try { u = new URL(h, d.location.href); } catch (_) { return; }
    if (u.origin !== location.origin) { e.preventDefault(); return; }
    if (u.pathname === d.location.pathname) return; // sayfa içi (#) bağlantı
    e.preventDefault();
    if (/^\/(yonetim|odeme|siparis)\//.test(u.pathname) || /^\/(en|de|fr|es|it|ru|ar|fa|ur)\/(siparis|odeme)\//.test(u.pathname)) { bildir('Bu sayfa panelde açılmaz.'); return; }
    gvSayfaAc(u.pathname);
    return;
  }
  // Düzenle kipi: hiçbir bağlantı/düğme çalışmaz; dokunulan öğe seçilir, altta araç çubuğu açılır.
  const ogeli = e.target.closest && e.target.closest('[data-ipl],[data-y],img[data-g],.ipl-fiyat');
  const sss = e.target.closest && e.target.closest('summary');
  if (!ogeli && sss) return; // SSS açılıp kapanabilsin
  e.preventDefault(); e.stopPropagation();
  const hedef = ogeli || (e.target.nodeType === 1 && !/^(HTML|BODY)$/.test(e.target.tagName) ? e.target : null);
  if (!hedef) return;
  gvSec(hedef, d);
}

// ---------- Dokunma araç çubuğu: seçilen öğeyi düzenle, kopyala, taşı, sil, bağlantısını değiştir ----------
// Listeye bağlı öğeler (kart, SSS, galeri, menü, madde) kendi listelerinde değişir; böylece çeviri ve veri yapısı bozulmaz.
// Listeye bağlı olmayan öğeler content/duzen.json'a "düzen işlemi" olarak yazılır ve derlemede src/panel_duzen.py ile
// aynı kuralla uygulanır. Korumalı alanlar (site/yonetim/koruma.json: hesaplayıcı, form, sipariş/ödeme) hiçbir işleme açılmaz.
let GV_KORUMA = null; let GV_KORUMA_YUK = null;
const gvKorumaYukle = () => GV_KORUMA_YUK || (GV_KORUMA_YUK = fetch('/yonetim/koruma.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { GV_KORUMA = j || { sayfalar: ['.'], secici: [] }; return GV_KORUMA; }));
const gvSayfaKorumali = (yol = GV.sayfa) => !GV_KORUMA || GV_KORUMA.sayfalar.some((d) => new RegExp(d).test(yol));
function gvKorumali(el) { // panel_koruma.oge_korumali ile aynı
  if (!el || !GV_KORUMA || /^(HTML|HEAD|BODY)$/.test(el.tagName)) return true;
  for (const s of GV_KORUMA.secici) { try { if (el.matches(s) || el.querySelector(s) || (el.parentElement && el.parentElement.closest(s))) return true; } catch (_) {} }
  return false;
}
const gvIpl = (e) => { const v = e && e.getAttribute && e.getAttribute('data-ipl'); if (!v) return null; const i = v.indexOf('|'); if (i < 0) return null; try { return { al: v.slice(0, i), yol: JSON.parse(v.slice(i + 1)), v }; } catch (_) { return null; } };
const LISTE_DISI = new Set(['fiyatlar', 'siparisFiyat', 'metinler', 'durum', 'ceviriler', 'yazilar', 'gorunum', 'iletisim', 'yonlendirmeler', 'duzen', 'yabanci', 'ceviri', 'yazi']);
const gvMetin = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();

// Dokunulan öğe bir listenin elemanının içindeyse: { al, lp (liste yolu), i (sıra), oge (elemanın tamamı) }
function gvListeBaglami(el) {
  const c = el.hasAttribute('data-ipl') ? el : el.querySelector('[data-ipl]'); const p = gvIpl(c);
  const bolumIci = p && p.al === 'duzen' && p.yol[0] === 'bolumler';
  if (!p || (LISTE_DISI.has(p.al) && !bolumIci)) return null;
  let k = -1; p.yol.forEach((x, n) => { if (typeof x === 'number') k = n; }); if (k < 0 || (bolumIci && k < 2)) return null;
  const al = alBul(p.al); if (!al) return null;
  const lp = p.yol.slice(0, k), i = p.yol[k], lpS = JSON.stringify(lp);
  const ayniListe = (e) => { const q = gvIpl(e); return q && q.al === p.al && q.yol.length > k && typeof q.yol[k] === 'number' && JSON.stringify(q.yol.slice(0, k)) === lpS; };
  let oge = c;
  while (oge.parentElement && oge.parentElement.tagName !== 'BODY') {
    const par = oge.parentElement;
    if ([...par.querySelectorAll('[data-ipl]')].some((e) => ayniListe(e) && gvIpl(e).yol[k] !== i)) break;
    oge = par;
  }
  if (oge !== el && !oge.contains(el)) return null; // seçilen öğe listenin tamamını kapsıyor
  const L = yolAl(gorunenAlbum(al).veri, lp);
  if (!Array.isArray(L) || i >= L.length) return null;
  return { al, lp, i, k, oge, L };
}

// Listeye bağlı olmayan öğe için düzen kaydı (panel_duzen.py ile aynı bulma kuralı)
function gvDuzenBaglami(el, d) {
  if (gvSayfaKorumali() || gvKorumali(el)) return null;
  const adaylar = [...(el.hasAttribute('data-ipl') ? [el] : []), ...el.querySelectorAll('[data-ipl]')].filter((e) => gvIpl(e));
  const sayisiz = (e) => !gvIpl(e).yol.some((x) => typeof x === 'number');
  const tr = gvDil() === 'tr';
  const capa = tr ? (adaylar.find((e) => sayisiz(e) && gvIpl(e).al !== 'yazi') || adaylar.find(sayisiz)) : adaylar.find((e) => gvIpl(e).al === 'ceviri');
  if (!capa) return null;
  const v = capa.getAttribute('data-ipl');
  const sira = [...d.querySelectorAll('[data-ipl]')].filter((x) => x.getAttribute('data-ipl') === v).indexOf(capa);
  let yukari = 0; for (let x = capa; x !== el; x = x.parentElement) yukari++;
  const op = { sayfa: GV.sayfa, capa: v, sira, yukari, e: el.tagName.toLowerCase() };
  if (tr) { // yabancı dil karşılıklarında bulmak için çapanın yayındaki Türkçe yazısı
    const p = gvIpl(capa); let yazi = '';
    if (p.al === 'yazi') yazi = String(p.yol[0] || '');
    else { const al = alBul(p.al); const x = al && yolAl(al.veri, p.yol); if (typeof x === 'string') yazi = sade(x).replace(/\s+/g, ' ').trim(); }
    if (yazi) { op.yazi = yazi; op.yazi_sira = [...d.querySelectorAll('[data-ipl]')].filter((x) => x.compareDocumentPosition(capa) & 4 && gvMetin(x) === gvMetin(capa)).length; }
  }
  return op;
}
// panel_duzen.bul ile aynı
function gvDuzenBul(doc, op, dil) {
  let aday, n;
  if (!dil) { aday = [...doc.querySelectorAll('[data-ipl]')].filter((x) => x.getAttribute('data-ipl') === op.capa); n = op.sira || 0; }
  else { if (!op.yazi) return null; const a = 'ceviri|' + JSON.stringify([op.yazi]); aday = [...doc.querySelectorAll('[data-ipl]')].filter((x) => x.getAttribute('data-ipl') === a); n = op.yazi_sira || 0; }
  let o = aday[n]; if (!o) return null;
  for (let j = 0; j < (op.yukari || 0); j++) { o = o.parentElement; if (!o) return null; }
  return o.tagName.toLowerCase() === op.e ? o : null;
}
function gvDuzenUygula(doc, op, dil, sakla) {
  const o = gvDuzenBul(doc, op, dil); if (!o || gvKorumali(o)) return false;
  if (op.t === 'sil') { if (sakla) sakla(o.parentElement); o.remove(); return true; }
  if (op.t === 'tasi') {
    const k = op.yon < 0 ? o.previousElementSibling : o.nextElementSibling; if (!k || gvKorumali(k)) return false;
    if (sakla) sakla(o.parentElement);
    if (op.yon < 0) k.before(o); else k.after(o); return true;
  }
  if (op.t === 'baglanti') { if (o.tagName !== 'A') return false; if (sakla) sakla(o.parentElement); o.setAttribute('href', op.href); return true; }
  return false;
}
const duzenAl = () => alBul('duzen');

// Seçim ve araç çubuğu
let GV_SECILI = null;
function gvSecimKaldir() {
  const ifr = $('#gv-ifr'); let d; try { d = ifr && ifr.contentDocument; } catch (_) { d = null; }
  if (d) d.querySelectorAll('.ipl-secili').forEach((x) => x.classList.remove('ipl-secili'));
  GV_SECILI = null; const a = $('#gv-arac'); if (a) a.remove();
}
const OGE_ADI = { H1: 'Ana başlık', H2: 'Başlık', H3: 'Alt başlık', H4: 'Alt başlık', P: 'Paragraf', A: 'Bağlantı / düğme', BUTTON: 'Düğme', IMG: 'Fotoğraf', LI: 'Madde', UL: 'Liste', OL: 'Liste', SECTION: 'Bölüm', HEADER: 'Üst kısım', FOOTER: 'Alt kısım', NAV: 'Menü', FIGURE: 'Fotoğraf kutusu', DETAILS: 'Soru', SUMMARY: 'Soru', BLOCKQUOTE: 'Alıntı', ARTICLE: 'Kart' };
const ogeAdi = (e) => OGE_ADI[e.tagName] || (e.children.length > 2 ? 'Bölüm' : 'Öğe');
async function gvSec(el, d) {
  await gvKorumaYukle();
  d.querySelectorAll('.ipl-secili').forEach((x) => x.classList.remove('ipl-secili'));
  el.classList.add('ipl-secili'); GV_SECILI = el;
  const duzenlenir = el.matches('[data-ipl],[data-y],img[data-g],.ipl-fiyat');
  const LB = gvListeBaglami(el);
  const DB = LB ? null : gvDuzenBaglami(el, d);
  const a = el.tagName === 'A' ? el : (el.closest('a') || (el.querySelectorAll('a').length === 1 && !el.querySelector('img,h1,h2,h3,p') ? el.querySelector('a') : null));
  const korumali = gvSayfaKorumali() || gvKorumali(el);
  const IB = el.hasAttribute('data-ib') ? el : null;
  const B = [];
  if (duzenlenir) B.push(['duzenle', 'Düzenle', 'ana']);
  { const q = gvIpl(el); if (el.tagName === 'IMG' && q && q.al === 'duzen' && q.yol[q.yol.length - 1] === 'foto') B.push(['aciklama', 'Fotoğraf açıklaması']); }
  if (a && !gvKorumali(a) && !gvSayfaKorumali()) B.push(['baglanti', 'Bağlantı adresi']);
  if (IB) B.push(['ib-kopya', 'Kopyasını ekle'], ['ib-yukari', '↑'], ['ib-asagi', '↓'], ['ib-sil', 'Sil', 'tehlike']);
  else if (LB) {
    const kart = LB.al.id === 'anasayfa' && esit(LB.lp, UD_YOL);
    if (!kart) B.push(['kopya', 'Kopyasını ekle']);
    B.push(['yukari', '↑'], ['asagi', '↓'], ['sil', 'Sil', 'tehlike']);
  } else if (DB) B.push(['yukari', '↑'], ['asagi', '↓'], ['sil', 'Sil', 'tehlike']);
  const ust = el.parentElement && !/^(BODY|HTML)$/.test(el.parentElement.tagName) ? el.parentElement : null;
  if (ust) B.push(['ust', 'Bir üst bölümü seç']);
  if (gvDil() !== 'tr' && !duzenlenir && el.tagName === 'IMG') B.unshift(['trfoto', 'Türkçe sayfada değiştir', 'ana']); // fotoğraflar bütün dillerde ortaktır
  if (gvDil() === 'tr' && !gvSayfaKorumali() && el.closest('main')) B.push(['bolum', 'Altına yeni bölüm']);
  B.push(['kapat', '×']);
  const not = IB ? 'Hazır bölüm' : LB ? `Liste öğesi (${LB.i + 1}/${LB.L.length})` : DB ? '' : korumali ? 'Korumalı alan: yalnız yazı ve fotoğraf değişir' : '';
  let ar = $('#gv-arac'); if (!ar) { ar = document.createElement('div'); ar.id = 'gv-arac'; ar.className = 'gv-arac'; document.body.appendChild(ar); }
  ar.innerHTML = `<div class="gv-arac-bas">${kacir(ogeAdi(LB ? LB.oge : el))}${gvMetin(el) ? ' · “' + kacir(gvMetin(el).slice(0, 40)) + (gvMetin(el).length > 40 ? '…' : '') + '”' : ''}${not ? ' · ' + kacir(not) : ''}</div>
    <div class="gv-arac-d">${B.map(([k, t, c]) => `<button data-a="${k}" class="${c || ''}">${kacir(t)}</button>`).join('')}</div>`;
  ar.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => gvAracIslem(b.dataset.a, el, d, LB, DB, a, ust));
}
async function gvAracIslem(k, el, d, LB, DB, a, ust) {
  if (k === 'kapat') return gvSecimKaldir();
  if (k === 'ust') return gvSec(ust, d);
  if (k === 'duzenle') { gvSecimKaldir(); el.classList.add('ipl-secili'); return gvAc(el, d); }
  if (k === 'trfoto') { const l = d.querySelector('link[rel=alternate][hreflang=tr]'); if (!l) return bildir('Bu sayfanın Türkçesi bulunamadı.'); gvSecimKaldir(); bildir('Fotoğraflar bütün dillerde ortaktır: Türkçe sayfada değiştirin.', 4000); return gvSayfaAc(new URL(l.href).pathname); }
  if (k === 'baglanti') return gvBaglanti(a, d);
  if (k === 'bolum') return bolumSec(el, d);
  if (k.startsWith('ib-')) return bolumIslem(k.slice(3), el, d);
  if (k === 'aciklama') { const q = gvIpl(el); const al = alBul('duzen'); const def = al && yolDef(al, [...q.yol.slice(0, -1), 'foto_aciklama']); return def ? alanDuzenle(al, def) : bildir('Açıklama alanı yok.'); }
  if (LB) return gvListeIslem(k, LB, d);
  if (DB) return gvDuzenIslem(k, DB, el, d);
}
async function gvListeIslem(k, LB, d) {
  const { al, lp, i } = LB; const L = kopya(yolAl(gorunenAlbum(al).veri, lp));
  if (k === 'sil') {
    if (al.id === 'anasayfa' && esit(lp, UD_YOL) && L[i] && L[i].tur !== 'sayfa') return hataPenceresi('Silinmez', 'Fiyat hesaplayıcılı ürün kartı silinmez; ana sayfada gizleyebilirsiniz (karta dokunun → Düzenle).');
    if (L.length <= 1) return hataPenceresi('Silinmez', 'Listenin son öğesi silinemez. Bölümü kaldırmak için bölümü seçin.');
    const fiyatli = degiskenler(metinleri(L[i]).join('\n')).length;
    if (!confirm((fiyatli ? 'DİKKAT: Bu öğede otomatik fiyat bilgisi var; silerseniz bu fiyat bu yerde artık görünmez (hesaplayıcı etkilenmez).\n\n' : '') + 'Bu öğe silinsin mi? (Yayınlamadan önce geri alabilirsiniz.)')) return;
    L.splice(i, 1);
  } else if (k === 'kopya') L.splice(i + 1, 0, kopya(L[i]));
  else if (k === 'yukari') { if (i === 0) return bildir('Zaten en üstte.'); [L[i - 1], L[i]] = [L[i], L[i - 1]]; }
  else if (k === 'asagi') { if (i >= L.length - 1) return bildir('Zaten en altta.'); [L[i + 1], L[i]] = [L[i], L[i + 1]]; }
  const def = yolDef(al, lp); const df = def && def.tip === 'liste' ? { ...def, yol: lp } : { yol: lp, ad: 'Liste', tip: 'liste' };
  try { await alanKaydet(al, df, L); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
  gvSecimKaldir(); gvOnizleme(); yayinCubugu();
  bildir(k === 'kopya' ? 'Kopya eklendi — yazısına dokunup değiştirin' : 'Kaydedildi — yayınlayınca sitede değişir');
}
async function gvDuzenIslem(k, DB, el, d) {
  const al = duzenAl(); if (!al) return hataPenceresi('Yapılamadı', 'Düzen dosyası bulunamadı.');
  const op = { ...DB, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: k === 'sil' ? 'sil' : 'tasi', o: ogeAdi(el) + (gvMetin(el) ? ': ' + gvMetin(el).slice(0, 50) : '') };
  if (op.t === 'tasi') { op.yon = k === 'yukari' ? -1 : 1; const kk = op.yon < 0 ? el.previousElementSibling : el.nextElementSibling; if (!kk) return bildir('Bu yönde taşınacak yer yok.'); if (gvKorumali(kk)) return bildir('Yanındaki öğe korumalı alan; yer değiştirilemez.'); }
  const fiyatli = op.t === 'sil' && (el.querySelector('.ipl-fiyat') || /\d\s*₺/.test(gvMetin(el)));
  if (op.t === 'sil' && !confirm((fiyatli ? 'DİKKAT: Bu öğede fiyat bilgisi var; silerseniz bu fiyat bu yerde artık görünmez (hesaplayıcı etkilenmez).\n\n' : '') + `Bu ${ogeAdi(el).toLowerCase()} sayfadan kaldırılsın mı? (Yayınlamadan önce geri alabilirsiniz.)`)) return;
  if (!(await gvDilKontrol(op, d))) return;
  const L = [...(gorunenAlbum(al).veri.islemler || []), op];
  try { await alanKaydet(al, { yol: ['islemler'], ad: 'Sayfa düzeni', tip: 'yapi' }, L); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
  gvSecimKaldir(); gvOnizleme(); yayinCubugu();
  bildir('Kaydedildi — yayınlayınca sitede değişir');
}
// Türkçe sayfadaki işlemin yabancı dil karşılıklarında bulunup bulunmadığı önceden denetlenir; sonuç kullanıcıya gösterilir.
async function gvDilKontrol(op, d) {
  if (gvDil() !== 'tr') { op.diller = []; return true; }
  const L = [...d.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => [l.hreflang, (() => { try { return new URL(l.href).pathname; } catch (_) { return ''; } })()]).filter(([h, y]) => GV_DILLER[h] && y.startsWith('/' + h + '/'));
  if (!L.length) { op.diller = []; return true; }
  bildir('Yabancı dil sayfaları kontrol ediliyor…', 2500);
  const bulunan = [], yok = [];
  await Promise.all(L.map(async ([dl, y]) => {
    try { const h = await fetch(y + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')); const doc = new DOMParser().parseFromString(h, 'text/html'); (gvDuzenBul(doc, op, dl) ? bulunan : yok).push(dl); } catch (_) { yok.push(dl); }
  }));
  op.diller = bulunan.sort();
  if (!yok.length) return true;
  return new Promise((coz) => {
    const p = perde(`<h2>Yabancı dil sayfaları</h2><div class="aciklama-not perde-not2">Bu değişiklik Türkçe sayfada yapılacak. ${bulunan.length ? `Aynı öğe şu dillerde de bulundu ve orada da uygulanacak: <b>${bulunan.map((x) => GV_DILLER[x]).join(', ')}</b>. ` : ''}Şu dillerin sayfası farklı hazırlanmış, aynı öğe bulunamadı: <b>${yok.map((x) => GV_DILLER[x]).join(', ')}</b>. Bu dillerde sayfa değişmez; isterseniz o dilin sayfasını açıp orada ayrıca yapabilirsiniz.</div>
      <button class="dugme ana tam ara-bosluk" id="dk-evet">Türkçede${bulunan.length ? ' ve bulunan dillerde' : ''} uygula</button><button class="dugme tam ara-bosluk" id="dk-hayir">Vazgeç</button>`, { tam: true });
    $('#dk-evet', p).onclick = () => { p.remove(); coz(true); };
    $('#dk-hayir', p).onclick = () => { p.remove(); coz(false); };
  });
}
async function gvBaglanti(a, d) {
  const p = gvIpl(a);
  if (p && p.al === 'menu') { const al = alBul('menu'); const def = al && yolDef(al, [...p.yol.slice(0, -1), 'adres']); if (def) return alanDuzenle(al, def); }
  if (p && p.al === 'duzen' && p.yol[0] === 'bolumler') { const al = alBul('duzen'); const def = al && yolDef(al, [...p.yol.slice(0, -1), 'adres']); if (def) return alanDuzenle(al, def); }
  const DB = gvDuzenBaglami(a, d); if (!DB) return hataPenceresi('Değiştirilemez', 'Bu bağlantı korumalı bir alanda ya da panelde bağlı değil.');
  const h = a.getAttribute('href') || '';
  const pp = perde(`<h2>Bağlantı adresi</h2><div class="aciklama-not perde-not2">Site içi sayfa için /sticker-baski/ gibi; dış site için https:// ile başlayan adres; telefon için tel:+90…; e-posta için mailto:… yazın.${gvDil() === 'tr' ? ' Yabancı dil sayfalarında aynı bağlantı, gideceği sayfanın o dildeki karşılığına bağlanır.' : ''}</div>
    <label class="alan"><span>Adres</span><input class="duz" id="bg1" value="${kacir(h)}" autocapitalize="off" inputmode="url"></label><div id="bguy"></div>
    <button class="dugme ana tam ara-bosluk" id="bgk">Taslağa kaydet</button><button class="dugme tam ara-bosluk" id="bgv">Vazgeç</button>`, { tam: true });
  $('#bgv', pp).onclick = () => pp.remove();
  $('#bgk', pp).onclick = async () => {
    const v = $('#bg1', pp).value.trim(); const hata = (t) => { $('#bguy', pp).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(t)}</div>`; };
    if (v === h) return pp.remove();
    if (!/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(v) || /^javascript/i.test(v) || /["<>\s]/.test(v)) return hata('Adres geçerli değil.');
    if (v.startsWith('/') && !v.startsWith('//')) { const ok = await fetch(v.split('#')[0] || '/', { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false); if (!ok) return hata('Sitede bu adreste bir sayfa yok. Adresi kontrol edin.'); }
    const al = duzenAl(); if (!al) return hata('Düzen dosyası bulunamadı.');
    const op = { ...DB, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: 'baglanti', href: v, o: 'Bağlantı: ' + gvMetin(a).slice(0, 40) + ' → ' + v };
    pp.remove();
    if (!(await gvDilKontrol(op, d))) return;
    try { await alanKaydet(al, { yol: ['islemler'], ad: 'Sayfa düzeni', tip: 'yapi' }, [...(gorunenAlbum(al).veri.islemler || []), op]); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    gvSecimKaldir(); gvOnizleme(); yayinCubugu(); bildir('Kaydedildi — yayınlayınca sitede değişir');
  };
}

// Önizleme: taslaktaki liste değişiklikleri (sıra, kopya, silme) ve düzen işlemleri sayfada gösterilir.
function gvYapiOnizle(d, sakla) {
  try { gvTemaOnizle(d); } catch (er) { console.warn('tema önizlemesi', er); }
  try { gvBolumOnizle(d, sakla); } catch (er) { console.warn('bölüm önizlemesi', er); }
  // 1) Listeler
  const albumler = new Set(D.islemler.map((x) => x.album));
  for (const id of albumler) {
    if (LISTE_DISI.has(id)) continue;
    const al = alBul(id); if (!al) continue;
    const els = [...d.querySelectorAll('[data-ipl]')].map((e) => [e, gvIpl(e)]).filter(([, p]) => p && p.al === id);
    const listeler = new Map();
    for (const [, p] of els) p.yol.forEach((x, k) => { if (typeof x === 'number') { const lp = p.yol.slice(0, k); listeler.set(JSON.stringify(lp), lp); } });
    for (const lp of listeler.values()) {
      const yeni = yolAl(gorunenAlbum(al).veri, lp), eski = yolAl(al.veri, lp);
      if (!Array.isArray(yeni) || !Array.isArray(eski) || esit(yeni, eski)) continue;
      const k = lp.length, lpS = JSON.stringify(lp);
      const uyan = (e, i) => { const q = gvIpl(e); return q && q.al === id && q.yol.length > k && q.yol[k] === i && JSON.stringify(q.yol.slice(0, k)) === lpS; };
      const ogeBul = (i) => { const c = [...d.querySelectorAll('[data-ipl]')].find((e) => uyan(e, i)); if (!c) return null; let o = c; while (o.parentElement && o.parentElement.tagName !== 'BODY' && ![...o.parentElement.querySelectorAll('[data-ipl]')].some((e) => { const q = gvIpl(e); return q && q.al === id && q.yol.length > k && typeof q.yol[k] === 'number' && q.yol[k] !== i && JSON.stringify(q.yol.slice(0, k)) === lpS; })) o = o.parentElement; return o; };
      const O = eski.map((_, i) => ogeBul(i));
      if (O.some((o) => !o) || O.some((o) => o.parentElement !== O[0].parentElement)) continue;
      // yeni sıradaki her öğenin eski karşılığı: önce birebir aynı içerik, sonra aynı sıra
      const es = eski.map((x) => JSON.stringify(x)), kullan = new Set(), M = [];
      yeni.forEach((x, n) => { const j = es.findIndex((s, i) => s === JSON.stringify(x) && !kullan.has(i)); if (j >= 0) { M[n] = j; kullan.add(j); } });
      yeni.forEach((x, n) => { if (M[n] != null) return; const j = es.findIndex((s) => s === JSON.stringify(x)); M[n] = j >= 0 ? j : (n < eski.length && !kullan.has(n) ? n : 0); kullan.add(M[n]); });
      const par = O[0].parentElement; sakla(par);
      const temiz = O.map((o) => o.cloneNode(true)); const isaret = d.createComment('ipl'); par.insertBefore(isaret, O[0]);
      O.forEach((o) => o.remove());
      const ilkKez = new Set();
      M.forEach((j, n) => {
        const node = ilkKez.has(j) ? temiz[j].cloneNode(true) : O[j]; ilkKez.add(j);
        [node, ...node.querySelectorAll('[data-ipl]')].forEach((e) => { const q = gvIpl(e); if (q && q.al === id && uyan(e, j)) { q.yol[k] = n; e.setAttribute('data-ipl', id + '|[' + q.yol.map((x) => JSON.stringify(x)).join(', ') + ']'); } });
        node.classList.add('ipl-degisti'); par.insertBefore(node, isaret);
      });
      isaret.remove();
    }
  }
  // 2) Düzen işlemleri (taslakta olanlar; yayındakiler sayfanın kendisinde zaten var)
  const dz = duzenAl(); if (!dz) return;
  const yayinda = new Set((dz.veri.islemler || []).map((o) => o.id));
  const dl = gvDil(); let trYol = GV.sayfa;
  if (dl !== 'tr') { const l = d.querySelector('link[rel=alternate][hreflang=tr]'); try { trYol = l ? new URL(l.href).pathname : null; } catch (_) { trYol = null; } }
  for (const op of gorunenAlbum(dz).veri.islemler || []) {
    if (yayinda.has(op.id)) continue;
    if (op.sayfa === GV.sayfa) gvDuzenUygula(d, op, null, sakla);
    else if (dl !== 'tr' && op.sayfa === trYol && (op.diller || []).includes(dl)) gvDuzenUygula(d, op, dl, sakla);
  }
}

// ---------- Hazır bölümler (content/duzen.json -> bolumler) ----------
// Şablonlar site/yonetim/bloklar.json'da; src/panel_bolum.py ile aynı kuralla işlenir.
let GV_BLOK = null; let GV_BLOK_YUK = null;
const gvBlokYukle = () => GV_BLOK_YUK || (GV_BLOK_YUK = fetch('/yonetim/bloklar.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { GV_BLOK = j; return j; }));
const ibMd = (t) => kacir(String(t || '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function tplIsle(t, v, yol, cevir) {
  t = t.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, L, ic) => (Array.isArray((v || {})[L]) ? v[L] : []).map((x, i) => tplIsle(ic, x || {}, [...yol, L, i], cevir)).join(''));
  return t.replace(/\{\{(ipl:|@)?(\w+)\}\}/g, (_, k, a) => {
    const d = String((v || {})[a] || '');
    if (k === '@') { if (a === 'foto' || a.endsWith('_foto')) return kacir(resimAdresi(d)); if (a === 'adres') return kacir(d); return kacir(cevir ? cevir(d) : d); }
    if (k === 'ipl:') { if (cevir) return (a === 'foto' || a.endsWith('_foto') || !d) ? '' : ` data-ipl="${kacir('ceviri|' + JSON.stringify([d]))}"`; return ` data-ipl="${kacir('duzen|[' + [...yol, a].map((x) => JSON.stringify(x)).join(', ') + ']')}"`; }
    return ibMd(cevir ? cevir(d) : d);
  });
}
function ibHtml(b, n, cevir) {
  const T = GV_BLOK && GV_BLOK.bloklar.find((x) => x.tur === b.tur); if (!T) return '';
  return `<section class="ib ib-${kacir(b.tur)}" data-ib="${kacir(b.id)}"><div class="wrap">${tplIsle(T.sablon, b.veri || {}, ['bolumler', n, 'veri'], cevir)}</div></section>`;
}
const IB_AD = { ust: 'Üst başlık', baslik: 'Başlık', yazi: 'Yazı', foto: 'Fotoğraf', foto_aciklama: 'Fotoğrafta ne var?', alt_yazi: 'Alt yazı', soru: 'Soru', cevap: 'Cevap', soz: 'Alıntı', kim: 'Kimin sözü', dugme: 'Düğme yazısı', adres: 'Düğmenin gideceği adres', sayi: 'Sayı', etiket: 'Açıklama' };
const IB_PARAGRAF = new Set(['yazi', 'cevap', 'soz']);
// Panel alan tanımları (tumAlanlar('duzen')): bölümlerdeki her yazı ve fotoğraf için
function bolumAlanlari() {
  const al = alBul('duzen'); if (!al) return [];
  const L = gorunenAlbum(al).veri.bolumler || []; const out = [];
  const tanim = (yol, k) => k === 'foto' ? { yol, ad: IB_AD[k], tip: 'gorsel', klasor: 'sayfalar' }
    : k === 'adres' ? { yol, ad: IB_AD[k], tip: 'satir', zorunlu: true, ipucu: 'Aynı sayfadaki teklif formu için #teklif; başka sayfa için /sticker-baski/ gibi; WhatsApp için https://wa.me/905325237364', dogrula: (v) => (/^(https:\/\/|mailto:|tel:|\/|#)[^\s"<>]*$/.test(v) ? '' : 'Adres geçerli değil.') }
    : { yol, ad: IB_AD[k] || k, tip: IB_PARAGRAF.has(k) ? 'paragraf' : 'satir', zorunlu: k !== 'ust' };
  L.forEach((b, n) => { const v = b.veri || {}; for (const [k, x] of Object.entries(v)) { if (typeof x === 'string') out.push(tanim(['bolumler', n, 'veri', k], k)); else if (Array.isArray(x)) x.forEach((o, i) => { for (const [k2, y] of Object.entries(o || {})) if (typeof y === 'string') out.push(tanim(['bolumler', n, 'veri', k, i, k2], k2)); }); } });
  return out;
}
// Sayfanın içerik düzeyindeki öğeleri (bölümler): ana içerik kabının çocukları + sona eklenmiş hazır bölümler
function gvIcerikListesi(d) {
  const m = d.querySelector('main'); if (!m) return [];
  const kap = d.querySelector('main .view') || m;
  const L = [...kap.children];
  if (kap !== m) L.push(...[...m.children].filter((c) => c !== kap && (kap.compareDocumentPosition(c) & 4))); // eski sürümde içerik kabının dışına eklenmiş bölümler
  return L.filter((e) => !/^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(e.tagName));
}
// İçerik düzeyindeki bir öğenin kalıcı yeri (panel_duzen.bul ile bulunur)
function gvIcerikYeri(s, d, konum) {
  if (s.hasAttribute('data-ib')) return { ib: s.getAttribute('data-ib'), konum };
  const adaylar = [...(s.hasAttribute('data-ipl') ? [s] : []), ...s.querySelectorAll('[data-ipl]')].filter((e) => gvIpl(e));
  const sayisiz = (e) => !gvIpl(e).yol.some((x) => typeof x === 'number');
  const tr = gvDil() === 'tr';
  const capa = tr ? (adaylar.find((e) => sayisiz(e) && gvIpl(e).al !== 'yazi') || adaylar.find(sayisiz)) : adaylar.find((e) => gvIpl(e).al === 'ceviri');
  if (!capa) return null;
  const v = capa.getAttribute('data-ipl');
  const yer = { capa: v, sira: [...d.querySelectorAll('[data-ipl]')].filter((x) => x.getAttribute('data-ipl') === v).indexOf(capa), yukari: 0, e: s.tagName.toLowerCase(), konum };
  for (let x = capa; x !== s; x = x.parentElement) yer.yukari++;
  if (tr) { const p = gvIpl(capa); let yazi = ''; if (p.al === 'yazi') yazi = String(p.yol[0] || ''); else { const a2 = alBul(p.al); const x = a2 && yolAl(a2.veri, p.yol); if (typeof x === 'string') yazi = sade(x).replace(/\s+/g, ' ').trim(); } if (yazi) { yer.yazi = yazi; yer.yazi_sira = [...d.querySelectorAll('[data-ipl]')].filter((x) => x.compareDocumentPosition(capa) & 4 && gvMetin(x) === gvMetin(capa)).length; } }
  return yer;
}
// Bölüm nereye eklenecek: seçilen öğenin bulunduğu içerik bölümünün altına (yoksa sayfanın sonuna)
function gvYerBaglami(el, d) {
  if (!el) return null;
  const ib = el.closest('[data-ib]'); if (ib) return { ib: ib.getAttribute('data-ib'), konum: 'sonra' };
  const L = gvIcerikListesi(d); const s = L.find((x) => x === el || x.contains(el));
  return s ? gvIcerikYeri(s, d, 'sonra') : null;
}
async function bolumSec(el, d) {
  await gvBlokYukle(); if (!GV_BLOK) return hataPenceresi('Açılamadı', 'Hazır bölümler yüklenemedi.');
  if (gvDil() !== 'tr') return hataPenceresi('Türkçe sayfadan ekleyin', 'Yeni bölümü Türkçe sayfada ekleyin; yazıları yayınlanırken 9 dile çevrilir ve yabancı dil sayfalarına da eklenir.');
  if (gvSayfaKorumali()) return hataPenceresi('Eklenemez', 'Bu sayfa korumalı (sipariş, ödeme ya da yönetim sayfası).');
  const yer = el ? gvYerBaglami(el, d) : null;
  const p = perde(`<h2>Yeni bölüm ekle</h2><div class="aciklama-not perde-not2">${yer ? 'Bölüm seçtiğiniz bölümün altına eklenir.' : 'Bölüm sayfanın sonuna eklenir.'} Ekledikten sonra yazılarına ve fotoğraflarına dokunup değiştirin; “Bir üst bölümü seç” ile bölümün tamamını seçip ↑/↓ ile yerini değiştirebilirsiniz. Hazır yazı ve “Fotoğraf ekleyin” kutuları doldurulmadan yayınlanamaz. Yazılar yayınlanırken 9 dile çevrilir; yabancı dil sayfasında aynı yer bulunamazsa bölüm o sayfanın içeriğinin sonuna (alt bilginin üstüne) eklenir.</div>
    <ul class="liste">${GV_BLOK.bloklar.map((b, n) => `<li><button class="ak-alt" data-b="${n}"><span><b>${kacir(b.ad)}</b><small>${kacir(b.aciklama)}</small></span><span class="ok2">+</span></button></li>`).join('')}</ul>
    <button class="dugme tam ara-bosluk" id="vz">Vazgeç</button>`, { tam: true });
  $('#vz', p).onclick = () => p.remove();
  p.querySelectorAll('[data-b]').forEach((bt) => bt.onclick = async () => {
    const T = GV_BLOK.bloklar[+bt.dataset.b]; p.remove();
    const al = alBul('duzen'); if (!al) return hataPenceresi('Yapılamadı', 'Düzen dosyası bulunamadı.');
    const ps = panelSayfasi(GV.sayfa);
    const diller = ps ? (ps.diller || []) : [...d.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => l.hreflang).filter((h) => GV_DILLER[h]);
    const b = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), sayfa: GV.sayfa, tur: T.tur, veri: kopya(T.varsayilan), yer, diller: [...new Set(diller)].sort() };
    try { await alanKaydet(al, { yol: ['bolumler'], ad: 'Hazır bölümler', tip: 'yapi' }, [...(gorunenAlbum(al).veri.bolumler || []), b]); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    gvSecimKaldir(); gvOnizleme(); yayinCubugu();
    const yeni = d.querySelector(`[data-ib="${b.id}"]`); if (yeni) { yeni.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    bildir('Bölüm eklendi — yazılarına ve fotoğraflarına dokunup doldurun', 4500);
  });
}
// Bölümün tamamı seçiliyken: sil, kopyala, yukarı/aşağı (yeri komşu öğeye göre yeniden belirlenir)
async function bolumIslem(k, sec, d) {
  const al = alBul('duzen'); const id = sec.getAttribute('data-ib');
  const L = kopya(gorunenAlbum(al).veri.bolumler || []); const n = L.findIndex((b) => b.id === id); if (n < 0) return;
  if (k === 'sil') { if (!confirm('Bu bölüm sayfadan kaldırılsın mı? (Yayınlamadan önce geri alabilirsiniz.)')) return; L.splice(n, 1); }
  else if (k === 'kopya') L.splice(n + 1, 0, { ...kopya(L[n]), id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), yer: { ib: id, konum: 'sonra' } });
  else {
    const E = gvIcerikListesi(d); const j = E.indexOf(sec);
    const kom = j < 0 ? null : E[k === 'yukari' ? j - 1 : j + 1];
    if (!kom) return bildir('Bu yönde taşınacak yer yok.');
    const konum = k === 'yukari' ? 'once' : 'sonra';
    const yer = gvIcerikYeri(kom, d, konum);
    if (!yer) return bildir('Bölümün yanındaki öğe panelde bağlı değil; bölümü silip istediğiniz yere yeniden ekleyin.', 4500);
    // Komşusu bu bölüme bağlıysa (önce/sonra zinciri) onun yerini bu bölümün eski yeriyle değiştir
    for (const x of L) if (x.yer && x.yer.ib === id) x.yer = L[n].yer;
    L[n].yer = yer;
  }
  try { await alanKaydet(al, { yol: ['bolumler'], ad: 'Hazır bölümler', tip: 'yapi' }, L); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
  gvSecimKaldir(); gvOnizleme(); yayinCubugu(); bildir('Kaydedildi — yayınlayınca sitede değişir');
}
// Önizleme: taslaktaki bölümler sayfaya eklenir; yayındaki bölümlerin kimlikleri taslaktaki sıraya göre güncellenir.
function gvBolumOnizle(d, sakla) {
  const al = alBul('duzen'); if (!al || !GV_BLOK) return;
  const L = gorunenAlbum(al).veri.bolumler || [];
  if (!d.getElementById('ib-stil') && L.length) { const st = d.createElement('style'); st.id = 'ib-stil'; st.textContent = GV_BLOK.css; d.head.appendChild(st); }
  const dl = gvDil(); let trYol = GV.sayfa;
  if (dl !== 'tr') { const l = d.querySelector('link[rel=alternate][hreflang=tr]'); try { trYol = l ? new URL(l.href).pathname : null; } catch (_) { trYol = null; } }
  const cv = alBul('ceviriler'); const V = cv ? gorunenAlbum(cv).veri || {} : {};
  const cevir = dl === 'tr' ? null : (t) => ((V[t] || {})[dl]) || t;
  const yayinda = new Map((al.veri.bolumler || []).map((b) => [b.id, b]));
  // yayındaki bölümler: silinenler kalkar, yeri/içeriği değişenler yeniden çizilir
  for (const s of [...d.querySelectorAll('[data-ib]')]) {
    const id = s.getAttribute('data-ib'); const n = L.findIndex((b) => b.id === id);
    sakla(s.parentElement);
    if (n < 0) { s.remove(); continue; }
    if (!esit(L[n].yer, yayinda.get(id)?.yer)) { s.remove(); continue; } // yeri değişti: aşağıda yeniden eklenir
    const t = d.createElement('template'); t.innerHTML = ibHtml(L[n], n, cevir); s.replaceWith(t.content.firstElementChild);
  }
  const eklendi = new Set([...d.querySelectorAll('[data-ib]')].map((s) => s.getAttribute('data-ib')));
  let kalan = L.map((b, n) => [b, n]).filter(([b]) => !eklendi.has(b.id) && (b.sayfa === GV.sayfa || (dl !== 'tr' && b.sayfa === trYol && (b.diller || []).includes(dl))));
  for (let tur = 0; tur < 3 && kalan.length; tur++) {
    kalan = kalan.filter(([b, n]) => {
      const t = d.createElement('template'); t.innerHTML = ibHtml(b, n, cevir); const yeni = t.content.firstElementChild; if (!yeni) return false;
      yeni.classList.add('ipl-degisti');
      let hedef = null; const y = b.yer;
      if (y && y.ib) { hedef = d.querySelector(`[data-ib="${CSS.escape(y.ib)}"]`); if (!hedef && tur < 2) return true; }
      else if (y) hedef = gvDuzenBul(d, y, dl === 'tr' ? null : dl);
      if (hedef) { sakla(hedef.parentElement); if (y.konum === 'once') hedef.before(yeni); else hedef.after(yeni); return false; }
      const m = d.querySelector('main'); const kap = m && ([...m.children].find((c) => c.classList.contains('view')) || m); if (kap) { sakla(kap); kap.appendChild(yeni); } return false;
    });
  }
}

// ---------- Renk ve yazı tipi (content/duzen.json -> tema; tanım: /yonetim/tema.json, derleme: src/panel_tema.py) ----------
let TEMA_T = null;
async function temaTanim() { if (!TEMA_T) TEMA_T = await fetch('/yonetim/tema.json', { cache: 'no-store' }).then((r) => r.json()); return TEMA_T; }
const RENK_RE = /^#[0-9A-Fa-f]{6}$/;
function temaRenkler(tema, T) { const S = (tema && tema.renkler) || {}; return Object.fromEntries(T.renkler.map((r) => [r.k, (RENK_RE.test(S[r.k] || '') ? S[r.k] : r.varsayilan).toUpperCase()])); }
function temaParlak(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((t, x, i) => t + x * [0.2126, 0.7152, 0.0722][i], 0); }
function temaOran(a, b) { const [x, y] = [temaParlak(a), temaParlak(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
function temaKontrast(R, T) { return T.kontrast.map(([on, arka, enaz, ad]) => { const o = temaOran(on.startsWith('#') ? on : R[on], arka.startsWith('#') ? arka : R[arka]); return { ad, o: Math.round(o * 100) / 100, enaz, ok: o >= enaz }; }); }
// src/panel_tema.py stil() ile aynı kurallar
function temaStil(tema, T) {
  tema = tema || {}; const V = Object.fromEntries(T.renkler.map((r) => [r.k, r.varsayilan.toUpperCase()])); const R = temaRenkler(tema, T);
  const P = [], L = [];
  if (!esit(R, V) && temaKontrast(R, T).every((x) => x.ok)) {
    P.push('body.uf{' + Object.entries(R).map(([k, v]) => '--' + k + ':' + v).join(';') + '}');
    P.push('body.uf ' + T.kilit_secici + '{' + Object.entries(V).map(([k, v]) => '--' + k + ':' + v).join(';') + '}');
  }
  const bf = T.baslik_fontlari.find((f) => f.aile === (tema.baslik_font || '')); const gf = T.govde_fontlari.find((f) => f.aile === (tema.govde_font || ''));
  const kok = (f) => 'html:not([dir=rtl])' + (f.kiril === false ? ':not([lang=ru])' : '');
  if (bf && bf.aile !== T.baslik_fontlari[0].aile) { P.push(`${kok(bf)} body.uf ${T.baslik_secici}{font-family:"${bf.aile}",'Helvetica Neue',Arial,sans-serif}`); if (bf.yuk) L.push(bf.yuk); }
  if (gf && gf.aile) { P.push(`${kok(gf)} body.uf{font-family:"${gf.aile}",${T.govde_varsayilan}}`); P.push(`${kok(gf)} body.uf ${T.kilit_secici}{font-family:${T.govde_varsayilan}}`); if (gf.yuk) L.push(gf.yuk); }
  return { css: P.join(''), linkler: L };
}
let TEMA_DENEME = null; // ekranda denenen (henüz kaydedilmemiş) seçim
function temaTaslak() { const al = duzenAl(); return al ? (gorunenAlbum(al).veri.tema || {}) : {}; }
function gvTemaOnizle(d, tema) {
  if (!TEMA_T || !d || !d.head) return;
  const t = tema || TEMA_DENEME || temaTaslak(); const { css, linkler } = temaStil(t, TEMA_T);
  let st = d.getElementById('ipl-tema');
  if (!st) { st = d.createElement('style'); st.id = 'ipl-tema'; d.head.appendChild(st); }
  st.textContent = css;
  for (const l of linkler) { const h = 'https://fonts.googleapis.com/css2?family=' + l + '&display=swap'; if (!d.querySelector(`link[href="${CSS.escape(h)}"]`)) { const k = d.createElement('link'); k.rel = 'stylesheet'; k.href = h; d.head.appendChild(k); } }
}
function temaOzet(eski, yeni) {
  const T = TEMA_T; if (!T) return 'Renk ve yazı tipi';
  const A = temaRenkler(eski, T), B = temaRenkler(yeni, T); const out = [];
  for (const r of T.renkler) if (A[r.k] !== B[r.k]) out.push('Renk · ' + kacir(r.ad) + ': ' + A[r.k] + ' → ' + B[r.k]);
  const fa = (L, a) => (L.find((f) => f.aile === (a || '')) || L[0]).ad;
  if ((eski || {}).baslik_font !== (yeni || {}).baslik_font) out.push('Başlık yazı tipi: ' + kacir(fa(T.baslik_fontlari, (eski || {}).baslik_font)) + ' → ' + kacir(fa(T.baslik_fontlari, (yeni || {}).baslik_font)));
  if ((eski || {}).govde_font !== (yeni || {}).govde_font) out.push('Metin yazı tipi: ' + kacir(fa(T.govde_fontlari, (eski || {}).govde_font)) + ' → ' + kacir(fa(T.govde_fontlari, (yeni || {}).govde_font)));
  return out.join('<br>') || 'Renk ve yazı tipi (ilk hâline döndü)';
}
function gvIfrBelge() { try { return $('#gv-ifr').contentDocument; } catch (_) { return null; } }
async function temaEkrani() {
  const al = duzenAl(); if (!al) return hataPenceresi('Yapılamadı', 'Düzen dosyası bulunamadı.');
  let T; try { T = await temaTanim(); } catch (e) { return hataPenceresi('Yapılamadı', 'Renk tanımları okunamadı.'); }
  const t = kopya(temaTaslak()); t.renkler = temaRenkler(t, T);
  const p = perde(`<h2>Renk ve yazı tipi</h2>
    <div class="aciklama-not perde-not">Seçimler bütün sayfalarda geçerli olur. Düğme, form, hesaplayıcı ve sipariş ekranlarının renkleri değişmez. Arapça, Farsça ve Urduca sayfalar kendi yazı tiplerini korur. Okunması zor bir renk seçilirse kaydedilmez.</div>
    <div class="bolum">Renkler</div>
    ${T.renkler.map((r) => `<label class="alan tema-renk"><span>${kacir(r.ad)}</span><span class="tema-satir"><input type="color" data-r="${r.k}" value="${t.renkler[r.k].toLowerCase()}"><input class="duz" data-h="${r.k}" value="${t.renkler[r.k]}" maxlength="7" inputmode="text" autocomplete="off"><button class="ak-alt kucuk" data-sifir="${r.k}" title="İlk rengi">↺</button></span></label>`).join('')}
    <div class="bolum">Yazı tipleri</div>
    <label class="alan"><span>Başlıklar</span><select class="duz" id="tb">${T.baslik_fontlari.map((f) => `<option value="${kacir(f.aile)}"${(t.baslik_font || T.baslik_fontlari[0].aile) === f.aile ? ' selected' : ''}>${kacir(f.ad)}</option>`).join('')}</select></label>
    <label class="alan"><span>Metinler</span><select class="duz" id="tg">${T.govde_fontlari.map((f) => `<option value="${kacir(f.aile)}"${(t.govde_font || '') === f.aile ? ' selected' : ''}>${kacir(f.ad)}</option>`).join('')}</select></label>
    <div id="tk"></div>
    <div class="dugmeler-yan"><button class="dugme" id="tgor">Sayfada gör</button><button class="dugme" id="tilk">İlk hâline dön</button></div>
    <button class="dugme ana tam" id="tkay">Kaydet</button><button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { kapaninca: () => temaBitir() });
  const oku = () => { const o = { renkler: {} }; for (const r of T.renkler) { const v = $(`[data-h="${r.k}"]`, p).value.trim().toUpperCase(); o.renkler[r.k] = RENK_RE.test(v) ? v : t.renkler[r.k]; } const b = $('#tb', p).value, g = $('#tg', p).value; if (b && b !== T.baslik_fontlari[0].aile) o.baslik_font = b; if (g) o.govde_font = g; return o; };
  const sade2 = (o) => { const V = Object.fromEntries(T.renkler.map((r) => [r.k, r.varsayilan.toUpperCase()])); const r = {}; const R = Object.fromEntries(Object.entries(o.renkler).filter(([k, v]) => v !== V[k])); if (Object.keys(R).length) r.renkler = R; if (o.baslik_font) r.baslik_font = o.baslik_font; if (o.govde_font) r.govde_font = o.govde_font; return r; };
  const yenile = () => {
    const o = oku(); const K = temaKontrast(o.renkler, T); const kotu = K.filter((x) => !x.ok);
    $('#tk', p).innerHTML = kotu.length ? `<div class="hata-kutu bosluksuz"><b>Okunması zor renkler — bu hâliyle kaydedilemez:</b><br>${kotu.map((x) => '• ' + kacir(x.ad) + ' (okunurluk ' + x.o + ', en az ' + x.enaz + ')').join('<br>')}</div>` : '<div class="aciklama-not">✓ Bütün yazılar zeminleri üzerinde okunabilir.</div>';
    $('#tkay', p).disabled = !!kotu.length;
    TEMA_DENEME = sade2(o); gvTemaOnizle(gvIfrBelge(), TEMA_DENEME);
    return kotu;
  };
  T.renkler.forEach((r) => {
    const c = $(`[data-r="${r.k}"]`, p), h = $(`[data-h="${r.k}"]`, p);
    c.oninput = () => { h.value = c.value.toUpperCase(); yenile(); };
    h.oninput = () => { const v = h.value.trim(); if (RENK_RE.test(v)) { c.value = v.toLowerCase(); yenile(); } };
    $(`[data-sifir="${r.k}"]`, p).onclick = (e) => { e.preventDefault(); h.value = r.varsayilan; c.value = r.varsayilan.toLowerCase(); yenile(); };
  });
  $('#tb', p).onchange = yenile; $('#tg', p).onchange = yenile;
  $('#tilk', p).onclick = () => { for (const r of T.renkler) { $(`[data-h="${r.k}"]`, p).value = r.varsayilan; $(`[data-r="${r.k}"]`, p).value = r.varsayilan.toLowerCase(); } $('#tb', p).value = T.baslik_fontlari[0].aile; $('#tg', p).value = ''; yenile(); };
  $('#tgor', p).onclick = () => {
    if (yenile().length) return bildir('Önce okunması zor renkleri düzeltin.', 3500);
    p.style.display = 'none';
    const c = document.createElement('div'); c.className = 'tema-cubuk'; c.innerHTML = '<span>Renk denemesi · kaydedilmedi</span><button class="dugme" id="tgeri">Ayarlara dön</button>';
    document.body.appendChild(c); $('#tgeri', c).onclick = () => { c.remove(); p.style.display = ''; };
  };
  $('#vazgec', p).onclick = () => { p.remove(); temaBitir(); };
  $('#tkay', p).onclick = async () => {
    if (yenile().length) return;
    const yeni = sade2(oku());
    if (esit(yeni, temaTaslak())) { p.remove(); temaBitir(); return bildir('Değişiklik yok.'); }
    try { await alanKaydet(al, { yol: ['tema'], ad: 'Renk ve yazı tipi', tip: 'yapi' }, yeni); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); }
    p.remove(); temaBitir(); yayinCubugu(); bildir('Kaydedildi — yayınlayınca bütün sayfalarda değişir');
  };
  yenile();
}
function temaBitir() { TEMA_DENEME = null; document.querySelectorAll('.tema-cubuk').forEach((x) => x.remove()); gvTemaOnizle(gvIfrBelge()); }

// ---------- Yeni sayfa (content/duzen.json -> sayfalar) ----------
// Türkçe sayfa /hakkimizda/ kabuğuyla, yabancı dil sürümleri o dilin /privacy/ kabuğuyla üretilir (src/panel_sayfa.py).
const PS_KABUK = '/hakkimizda/';
const panelSayfalari = () => { const al = alBul('duzen'); return al ? (gorunenAlbum(al).veri.sayfalar || []) : []; };
const panelSayfasi = (y) => panelSayfalari().find((x) => x.yol === y);
const taslakSayfaMi = (y) => { const al = alBul('duzen'); return !!panelSayfasi(y) && !((al && al.veri.sayfalar) || []).some((x) => x.yol === y); };
const PS_AYRILMIS = /^\/(en|de|fr|es|it|ru|ar|fa|ur|tr|yonetim|admin|odeme|siparis|siparis-durumu|api|img|fonts|css|js|indexnow|yayin-durumu|rehber|istanbul|projeler|galeri)\/$/;
function sayfaAlanlari() {
  return panelSayfalari().flatMap((x, n) => [
    { yol: ['sayfalar', n, 'baslik'], ad: 'Sayfa başlığı', tip: 'satir', zorunlu: true },
    { yol: ['sayfalar', n, 'giris'], ad: 'Giriş yazısı', tip: 'paragraf' },
    { yol: ['sayfalar', n, 'aciklama'], ad: 'Google’da görünen açıklama', tip: 'paragraf', ipucu: '120–160 karakter önerilir.' },
  ]);
}
// Taslaktaki (henüz yayınlanmamış) sayfanın önizlemesi: kabuk sayfanın içeriği yeni sayfanın gövdesiyle değiştirilir
function gvTaslakSayfaKur(d) {
  const L = panelSayfalari(); const n = L.findIndex((x) => x.yol === GV.sayfa); if (n < 0) return;
  const sy = L[n]; const m = d.querySelector('main'); if (!m) return;
  m.innerHTML = `<div class="view" data-view="panel-${kacir(sy.id)}"><section class="wrap" style="padding-top:56px;padding-bottom:24px"><h1 class="h2" data-ipl="${kacir('duzen|["sayfalar", ' + n + ', "baslik"]')}">${kacir(sy.baslik || '')}</h1>${sy.giris ? `<p class="lead" style="max-width:760px;margin-top:16px" data-ipl="${kacir('duzen|["sayfalar", ' + n + ', "giris"]')}">${kacir(sy.giris)}</p>` : ''}</section></div>`;
  d.title = (sy.baslik || '') + ' | IstanbulPrintLab';
}
function yeniSayfaEkrani() {
  const p = perde(`<h2>Yeni sayfa</h2>
    <div class="aciklama-not perde-not2">Boş bir sayfa oluşur: sitenin üst menüsü ve alt kısmı hazır, gövdede başlık ve giriş yazısı. Sonra “Altına yeni bölüm” ile istediğiniz bölümleri (kartlar, fotoğraf, SSS…) eklersiniz. Sayfa 9 dilde de oluşur; yazılar yayınlanırken çevrilir. Hesaplayıcılı ürün için ana sayfanın ⚙ menüsündeki “Yeni hesaplayıcılı ürün”ü, teklifle çalışan hizmet için “Yeni hizmet sayfası”nı kullanın.</div>
    <label class="alan"><span>Sayfanın adı (başlık)</span><input class="duz" id="ys1" maxlength="80" placeholder="ör. Otel Yönlendirme Tabelaları"></label>
    <label class="alan"><span>Sayfa adresi</span><input class="duz" id="ys2" maxlength="60" inputmode="url" autocapitalize="off"></label><div class="aciklama-not" id="ys2g"></div>
    <label class="alan"><span>Giriş yazısı (1–2 cümle)</span><textarea class="duz" id="ys3" rows="3"></textarea></label>
    <label class="alan"><span>Google’da görünen açıklama (boş bırakılırsa giriş yazısı kullanılır)</span><textarea class="duz" id="ys6" rows="2" maxlength="200"></textarea></label>
    <label class="anahtar"><input type="checkbox" id="ys4"><span>Üst menüye ekle</span></label>
    <label class="anahtar"><input type="checkbox" id="ys5" checked><span>9 dilde de oluştur (yazılar otomatik çevrilir)</span></label>
    <div id="ysuy"></div><button class="dugme ana tam ara-bosluk" id="ysk">Sayfayı oluştur</button><button class="dugme tam ara-bosluk" id="ysv">Vazgeç</button>`, { tam: true });
  let elle = false; const adres = () => { $('#ys2g', p).textContent = 'istanbulprintlab.com/' + ($('#ys2', p).value || '…') + '/'; };
  $('#ys1', p).oninput = () => { if (!elle) { $('#ys2', p).value = slug($('#ys1', p).value).replace(/^foto$/, ''); adres(); } };
  $('#ys2', p).oninput = () => { elle = true; $('#ys2', p).value = $('#ys2', p).value.toLocaleLowerCase('tr').replace(/[^a-z0-9-]/g, ''); adres(); };
  adres();
  $('#ysv', p).onclick = () => p.remove();
  $('#ysk', p).onclick = async () => {
    const hata = (t) => { $('#ysuy', p).innerHTML = `<div class="hata-kutu bosluksuz">${kacir(t)}</div>`; };
    const baslik = $('#ys1', p).value.replace(/[<>]/g, '').trim(), sl = $('#ys2', p).value.replace(/^-+|-+$/g, ''), giris = $('#ys3', p).value.replace(/[<>]/g, '').trim();
    const yol = '/' + sl + '/';
    if (!baslik) return hata('Sayfanın adını yazın.');
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sl)) return hata('Adreste yalnızca küçük harf (Türkçe karakter olmadan), rakam ve tire kullanın.');
    if (PS_AYRILMIS.test(yol)) return hata('Bu adres sistem tarafından kullanılıyor; başka bir adres yazın.');
    if (panelSayfasi(yol) || (GV.kapsam || {})[yol] || D.albumler.some((a) => a.sayfa === yol)) return hata('Bu adreste zaten bir sayfa var.');
    const varMi2 = (u) => fetch(u, { method: 'HEAD', cache: 'no-store', redirect: 'manual' }).then((r) => r.ok || r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400)).catch(() => false);
    if (await varMi2(yol)) return hata('Bu adreste zaten bir sayfa ya da yönlendirme var.');
    if (await varMi2('/en' + yol)) return hata('Bu adres yabancı dil sayfalarından birinde kullanılıyor; başka bir adres yazın.');
    const yn = alBul('yonlendirmeler'); if (yn && JSON.stringify(gorunenAlbum(yn).veri).includes('"' + yol.slice(0, -1))) return hata('Bu adres bir yönlendirmede kullanılıyor; başka bir adres yazın.');
    if (kapaliListe().includes(yol)) return hata('Bu adreste kapatılmış bir sayfa var; onu yeniden açın ya da başka bir adres yazın.');
    const al = alBul('duzen'); if (!al) return hata('Düzen dosyası bulunamadı.');
    const ga = $('#ys6', p).value.replace(/[<>]/g, '').trim();
    const sy = { id: 's' + Date.now().toString(36), yol, baslik, giris, aciklama: ga || giris, diller: $('#ys5', p).checked ? Object.keys(GV_DILLER).sort() : [] };
    try {
      await alanKaydet(al, { yol: ['sayfalar'], ad: 'Yeni sayfalar', tip: 'yapi' }, [...panelSayfalari(), sy]);
      if ($('#ys4', p).checked) { const mn = alBul('menu'); const def = mn && yolDef(mn, ['ust_menu']); if (def) await alanKaydet(mn, def, [...(gorunenAlbum(mn).veri.ust_menu || []), { ad: baslik, adres: yol }]); }
    } catch (e) { return hata(e.message); }
    p.remove(); bildir('Sayfa oluşturuldu — “Altına yeni bölüm” ile içerik ekleyin', 4500);
    gvSayfaAc(yol);
  };
}
async function panelSayfasiKaldir(y) {
  const al = alBul('duzen'); const sy = panelSayfasi(y); if (!al || !sy) return;
  if (taslakSayfaMi(y)) {
    if (!confirm('Bu yeni sayfa ve içine eklediğiniz bölümler taslaktan silinsin mi?')) return;
    await alanKaydet(al, { yol: ['sayfalar'], ad: 'Yeni sayfalar', tip: 'yapi' }, panelSayfalari().filter((x) => x.yol !== y));
    const B = gorunenAlbum(al).veri.bolumler || []; if (B.some((b) => b.sayfa === y)) await alanKaydet(al, { yol: ['bolumler'], ad: 'Hazır bölümler', tip: 'yapi' }, B.filter((b) => b.sayfa !== y));
    const mn = alBul('menu'); const def = mn && yolDef(mn, ['ust_menu']); const M = mn ? gorunenAlbum(mn).veri.ust_menu || [] : [];
    if (def && M.some((x) => x.adres === y)) await alanKaydet(mn, def, M.filter((x) => x.adres !== y));
    bildir('Taslaktan silindi'); return gvSayfaAc('/');
  }
  return hizmetDurumDegistir(y, !hizmetKapali(y));
}

// Dokunulan öğenin düzenleyicisi
async function gvAc(o, d) {
  if (o.classList.contains('ipl-fiyat')) return gvFiyat(o);
  if (o.hasAttribute('data-ipl')) {
    const v = o.getAttribute('data-ipl'); const i = v.indexOf('|');
    const alId = v.slice(0, i); let yol; try { yol = JSON.parse(v.slice(i + 1)); } catch (_) { yol = []; }
    if (alId === 'yazi') return yaziDuzenle(yol.map(String), o);
    if (alId === 'foto') return sayfaFotoDuzenle(String(yol[0] || ''), o);
    if (alId === 'ceviri') { if (!alBul('ceviriler')) return bildir('Çeviriler dosyası bulunamadı.'); await gvSozlukYukle(); return ceviriDuzenle(String(yol[0] || ''), gvDil()); }
    const al = alBul(alId);
    if (!al) return bildir('Bu alan panelde bulunamadı.');
    if (alId === 'iletisim') return git({ ad: 'album', id: 'iletisim' });
    if (alId === 'gorunum' && yol[0] === 'ust_serit') return seritDuzenle();
    if (alId === 'gorunum' && yol[0] === 'hero') return heroDuzenle();
    if (alId === 'gorunum' && yol[0] === 'logo') return logoDuzenle();
    // En uzun eşleşen alan tanımı
    for (let n = yol.length; n >= 1; n--) {
      const def = yolDef(al, yol.slice(0, n));
      if (def) return alanDuzenle(al, def);
    }
    // Fotoğraf listesindeki bir fotoğraf
    const g = typeof yolAl(gorunenAlbum(al).veri, yol) === 'string' ? yolAl(gorunenAlbum(al).veri, yol) : null;
    if (g && /^\/img\//.test(g) && al.alan) return fotoDetay(al, g);
    if (al.alan) for (let n = yol.length - 1; n >= 1; n--) { const x = yolAl(gorunenAlbum(al).veri, yol.slice(0, n)); if (x && typeof x === 'object' && !Array.isArray(x) && typeof x.gorsel === 'string') return fotoDetay(al, x.gorsel); } // fotoğrafın açıklaması
    if (alId === 'siparisFiyat' && yol[0] === 'urunler') return git({ ad: hazirlar().some(([k]) => k === yol[1]) ? 'hazir' : 'urun', kod: yol[1] });
    return git({ ad: 'album', id: al.id });
  }
  const al = gvHtmlAlbum();
  if (!al) return bildir('Bu sayfanın yazıları panelde bulunamadı.');
  if (!al.veri) { const ok = await htmlYukle(al); if (!ok) return; }
  if (o.hasAttribute('data-g')) return htmlGorselDuzenle(al, o.getAttribute('data-g'));
  return htmlDuzenle(al, o.getAttribute('data-y'));
}
const gvHtmlAlbum = () => alBul('html:site/' + (GV.sayfa === '/' ? '' : GV.sayfa.replace(/^\//, '')) + 'index.html');

function gvFiyat(o, metin) {
  if (/asgari|en az sipariş|kargo/i.test(metin || '')) return git({ ad: 'kurallar' });
  const ud = (gorunenAlbum(alBul('anasayfa') || { veri: {} }).veri.urun_dugmeleri || []);
  const a = o.closest('a[href]'); let yol = GV.sayfa;
  if (a) { try { yol = new URL(a.getAttribute('href'), location.origin).pathname; } catch (_) {} }
  const hz = (y) => (hazirlar().find(([k]) => y === '/' + k + '/') || [])[0];
  const h = hz(yol) || (yol === GV.sayfa ? hz(GV.sayfa) : null); if (h) return git({ ad: 'hazir', kod: h }); // hazır ürünün fiyatı kendi ekranında
  const u = ud.find((x) => x.yol === yol) || ud.find((x) => x.yol === GV.sayfa);
  if (u) return git({ ad: 'urun', kod: u.kod, sekme: 'fiyat' });
  return git({ ad: 'album', id: 'fiyatlar' });
}

// Kendi alanı olmayan tek fotoğraf (rehber yazısı, galeri kapağı gibi): content/yazilar.json > gorseller. Aynı sayfanın yabancı dillerinde de değişir.
function sayfaFotoDuzenle(eski, o) {
  const al = alBul('yazilar'); if (!al) return hataPenceresi('Düzenlenemiyor', 'Sabit yazılar dosyası henüz sitede yok.');
  const L = kopya(gorunenAlbum(al).veri.gorseller || []); const uyar = (x) => x.eski === eski && x.sayfa === GV.sayfa;
  const var1 = L.find(uyar); const def = { yol: ['gorseller'], ad: 'Sayfadaki fotoğraflar', tip: 'liste' };
  const p = perde(`<h2>Fotoğraf</h2><img class="onizleme" src="${kacir(resimAdresi(var1 ? var1.yeni : eski))}" alt="">
    <div class="aciklama-not">Bu sayfada ve sayfanın yabancı dillerinde değişir.</div>
    <button class="dugme ana tam" id="degistir">Fotoğrafı değiştir</button>
    ${var1 ? '<button class="dugme tam ara-bosluk" id="ilk">İlk fotoğrafa dön</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Kapat</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  const kaydet = async (L2, dosya) => { try { await alanKaydet(al, def, L2, dosya); } catch (e) { hataPenceresi('Kaydedilemedi', e.message); return false; } return true; };
  if ($('#ilk', p)) $('#ilk', p).onclick = async () => { if (await kaydet(L.filter((x) => !uyar(x)))) { p.remove(); bildir('İlk fotoğrafa dönülüyor — yayınlayınca sitede değişir'); ciz(); } };
  $('#degistir', p).onclick = () => {
    const inp = $('#dosya'); inp.value = ''; inp.multiple = false;
    inp.onchange = async () => {
      inp.multiple = true; const F = inp.files[0]; if (!F) return;
      const y = perde('<h2>Fotoğraf hazırlanıyor…</h2>', { kilitli: true });
      try {
        const h = await kucult(F);
        const yol = `/img/yuklenen/sayfalar/istanbulprintlab-${slug(GV.sayfa.split('/').filter(Boolean).pop() || 'ana-sayfa')}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}.jpg`;
        D.onizleme[yol] = URL.createObjectURL(h.blob);
        const ok = await kaydet([...L.filter((x) => !uyar(x)), { eski, yeni: yol, sayfa: GV.sayfa }], [yol, h.blob]);
        y.remove(); if (ok) { p.remove(); bildir('Kaydedildi — henüz sitede değil. Hazır olunca “Yayınla”ya basın.', 3200); ciz(); }
      } catch (e) { y.remove(); hataPenceresi('Fotoğraf eklenemedi', e.message); }
    };
    inp.click();
  };
}

// Sabit yazılar (kendi alanı olmayan düğme, etiket, alt kısım yazıları). Bir öğede birden fazla yazı parçası olabilir.
// Yabancı dil sayfasında: çeviri kaydı olmayan yazı yalnız o dilde değişir (sayfa: "/de/…" ya da "/de/*").
const gvHepsi = () => (gvDil() === 'tr' ? '*' : '/' + gvDil() + '/*');
function yaziDuzenle(parcalar, o) {
  const al = alBul('yazilar');
  if (!al) return hataPenceresi('Düzenlenemiyor', 'Sabit yazılar dosyası henüz sitede yok.');
  const L = kopya(gorunenAlbum(al).veri.degisiklikler || []);
  const bul = (e) => L.find((x) => x.eski === e && (x.sayfa === GV.sayfa || x.sayfa === gvHepsi()));
  const yabanci = gvDil() !== 'tr';
  const P = parcalar.filter(Boolean);
  const varlar = P.map(bul);
  const ilkKapsam = varlar.find(Boolean);
  const adet = Math.max(1, ...P.map((e) => (GV.yaziSayfa || {})[(yabanci ? gvDil() + '|' : '') + e] || 1));
  if (!yabanci && P.some((e) => /₺/.test(e))) return gvFiyat(o, P.join(' '));
  const p = perde(`<h2>Yazı</h2>
    ${P.map((e, n) => `<label class="alan"><span>${P.length > 1 ? (n + 1) + '. parça · ' : ''}sitedeki ilk hali: “${kacir(e)}”</span><textarea class="duz" data-n="${n}" rows="${e.length > 60 ? 4 : 2}">${kacir(varlar[n] ? varlar[n].yeni : e)}</textarea></label>`).join('')}
    <label class="anahtar"><input type="radio" name="kapsam" value="${kacir(GV.sayfa)}" ${!ilkKapsam || ilkKapsam.sayfa !== gvHepsi() ? 'checked' : ''}><span>Yalnız bu sayfada değişsin</span></label>
    ${adet > 1 ? `<label class="anahtar"><input type="radio" name="kapsam" value="${gvHepsi()}" ${ilkKapsam && ilkKapsam.sayfa === gvHepsi() ? 'checked' : ''}><span>Bu yazının geçtiği ${adet} sayfanın hepsinde değişsin</span></label>` : ''}
    <div class="aciklama-not">${yabanci ? 'Yalnız bu dilde değişir; diğer dillere dokunulmaz.' + (P.some((e) => /₺/.test(e)) ? ' Fiyat rakamını değiştirmeyin; fiyat, fiyat ekranlarından değişir.' : '') : 'Yayınlarken yabancı dillere de otomatik çevrilir.'}</div>
    <div id="uy"></div>
    <button class="dugme ana tam ara-bosluk" id="kaydet">Taslağa kaydet</button>
    ${ilkKapsam ? '<button class="dugme tam ara-bosluk" id="ilk">İlk haline döndür</button>' : ''}
    <button class="dugme tam ara-bosluk" id="vazgec">Vazgeç</button>`, { tam: true });
  $('#vazgec', p).onclick = () => p.remove();
  const def = { yol: ['degisiklikler'], ad: 'Sabit yazılar', tip: 'liste' };
  const kaydet = async (L2) => { try { await alanKaydet(al, def, L2); } catch (e) { return hataPenceresi('Kaydedilemedi', e.message); } p.remove(); bildir('Kaydedildi — henüz sitede değil. Hazır olunca “Yayınla”ya basın.', 3200); ciz(); };
  const kalan = L.filter((x) => !varlar.includes(x));
  if ($('#ilk', p)) $('#ilk', p).onclick = () => kaydet(kalan);
  $('#kaydet', p).onclick = () => {
    const sf = (p.querySelector('[name=kapsam]:checked') || {}).value || GV.sayfa;
    const Y = [];
    for (let n = 0; n < P.length; n++) {
      const y = $(`[data-n="${n}"]`, p).value.replace(/\s+/g, ' ').trim();
      if (!y) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Yazı boş olamaz.</div>'; return; }
      if (/[<>{}]/.test(y)) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Yazıda < > { } işaretleri kullanılamaz.</div>'; return; }
      { const fy = (t) => (t.match(/[\d.,]*\d\s*₺|₺\s*\d[\d.,]*/g) || []).map((x) => x.replace(/\s/g, '')).join('|'); if (fy(y) !== fy(P[n])) { $('#uy', p).innerHTML = '<div class="hata-kutu bosluksuz">Fiyat rakamı buradan değişmez; fiyat ekranlarından değiştirin.</div>'; return; } }
      if (y !== P[n]) Y.push({ eski: P[n], yeni: y, sayfa: sf });
    }
    kaydet([...kalan, ...Y]);
  };
}

// Taslaktaki değişiklikler iframe içindeki sayfada gösterilir (yalnız panelde).
function gvMdHtml(s) {
  const k = String(s ?? '');
  return kacir(k).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>').replace(FIYAT_TOK, (t) => gvFiyatYaz(t));
}
function gvFiyatYaz(t) {
  // {{kod}} → sitedeki gibi fiyat; bulunamazsa işaret olarak kalır
  const m = t.match(/^\{\{([a-z0-9_]+)/); const k = m && m[1];
  const sf = alBul('siparisFiyat'), fy = alBul('fiyatlar');
  const v = (fy && (gorunenAlbum(fy).veri[k] ?? (gorunenAlbum(fy).veri.fiyatlar || {})[k]));
  return typeof v === 'number' ? v.toLocaleString('tr-TR') : '…';
}
function gvOnizleme() {
  const ifr = $('#gv-ifr'); let d; try { d = ifr && ifr.contentDocument; } catch (_) { d = null; }
  if (!d || !d.body) return;
  d.querySelectorAll('.ipl-degisti').forEach((x) => x.classList.remove('ipl-degisti'));
  d.querySelectorAll('.ipl-secili').forEach((x) => x.classList.remove('ipl-secili'));
  if (!d.__iplIlk) d.__iplIlk = new Map();
  const ilk = d.__iplIlk;
  const sakla = (e) => { if (!ilk.has(e)) ilk.set(e, { h: e.innerHTML, s: e.getAttribute('src'), ss: e.getAttribute('srcset'), ds: e.getAttribute('data-src') }); };
  const yaz = (e, html) => { sakla(e); e.innerHTML = html; e.classList.add('ipl-degisti'); };
  const resim = (e, src) => { sakla(e); e.setAttribute('src', resimAdresi(src)); e.removeAttribute('data-src'); e.removeAttribute('srcset'); const pic = e.closest('picture'); if (pic) pic.querySelectorAll('source').forEach((x) => { sakla(x); x.removeAttribute('srcset'); }); e.classList.add('ipl-degisti'); };
  // Önce önceki önizlemeleri geri al (değişiklik geri alınmış olabilir)
  for (const [e, o] of ilk) { if (e.tagName === 'IMG' || e.tagName === 'SOURCE') { if (o.s != null) e.setAttribute('src', o.s); if (o.ss != null) e.setAttribute('srcset', o.ss); if (o.ds != null) e.setAttribute('data-src', o.ds); } else e.innerHTML = o.h; }
  ilk.clear();
  try { gvYapiOnizle(d, sakla); } catch (er) { console.warn('yapı önizlemesi', er); }
  for (const e of d.querySelectorAll('[data-ipl]')) {
    const v = e.getAttribute('data-ipl'); const i = v.indexOf('|'); const alId = v.slice(0, i); let yol; try { yol = JSON.parse(v.slice(i + 1)); } catch (_) { continue; }
    if (alId === 'yazi') {
      const al = alBul('yazilar'); if (!al) continue;
      const L = gorunenAlbum(al).veri.degisiklikler || [], A = al.veri.degisiklikler || [];
      const uy = (Z, e) => Z.find((z) => z.eski === e && (z.sayfa === GV.sayfa || z.sayfa === gvHepsi()));
      const tn = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
      yol.forEach((parca, n) => {
        const x = uy(L, parca), asil = uy(A, parca);
        const hedef = x ? x.yeni : parca, once = asil ? asil.yeni : parca;
        if (hedef === once) return;
        sakla(e);
        const t = tn[n] || (yol.length === 1 ? null : undefined);
        if (t) t.textContent = t.textContent.replace(t.textContent.trim(), hedef); else if (t === null) e.textContent = hedef;
        e.classList.add('ipl-degisti');
      });
      continue;
    }
    if (alId === 'foto') {
      const al = alBul('yazilar'); if (!al || e.tagName !== 'IMG') continue;
      const uy = (Z) => ((Z || []).find((z) => z.eski === yol[0] && z.sayfa === GV.sayfa) || {}).yeni || yol[0];
      const x = uy(gorunenAlbum(al).veri.gorseller); if (x !== uy(al.veri.gorseller)) resim(e, x);
      continue;
    }
    if (alId === 'ceviri') {
      const cv = alBul('ceviriler'); const dl = gvDil(); if (!cv || dl === 'tr' || !D.islemler.some((x) => x.album === 'ceviriler')) continue;
      const yeniT = ((gorunenAlbum(cv).veri || {})[yol[0]] || {})[dl], eskiT = ((cv.veri || {})[yol[0]] || {})[dl];
      if (typeof yeniT === 'string' && yeniT !== eskiT) yaz(e, gvMdHtml(yeniT));
      continue;
    }
    const al = alBul(alId); if (!al || !D.islemler.some((x) => x.album === alId)) continue;
    const yeni = yolAl(gorunenAlbum(al).veri, yol), eski = yolAl(al.veri, yol);
    if (esit(yeni, eski)) continue;
    if (e.tagName === 'IMG') { if (typeof yeni === 'string') resim(e, yeni); else if (alId === 'gorunum' && yol[0] === 'logo') resim(e, '/img/logo-ipl-black.png'); continue; }
    if (e.tagName === 'SOURCE') continue;
    if (typeof yeni === 'string') yaz(e, gvMdHtml(yeni));
    else if (Array.isArray(yeni) && yeni.every((x) => typeof x === 'string')) yaz(e, yeni.map(gvMdHtml).join('<br>'));
    else e.classList.add('ipl-degisti');
  }
  // El yazımı sayfa (data-y / data-g)
  const hal = gvHtmlAlbum();
  if (hal && hal.veri && D.islemler.some((x) => x.album === hal.id)) {
    const src = gorunenAlbum(hal).veri.kaynak;
    for (const x of D.islemler.filter((z) => z.album === hal.id)) {
      if (/^y\d+$/.test(x.anahtar)) { const e = d.querySelector(`[data-y="${x.anahtar}"]`); const o = htmlOge(src, x.anahtar); if (e && o) yaz(e, o.ic); }
      else if (/^g\d+$/.test(x.anahtar)) { const e = d.querySelector(`img[data-g="${x.anahtar}"]`); const o = htmlGorsel(src, x.anahtar); if (e && o) resim(e, o.src); }
    }
  } else if (hal && !hal.veri && D.islemler.some((x) => x.album === hal.id)) {
    htmlYukle(hal).then((ok) => ok && gvOnizleme());
  }
  gvCubuk();
}

// Sitede görünmeyen ayarlar: Google görünümü, bölüm sırası, kampanya, hizmeti kapatma, liste görünümü
function gvAyarlar() {
  const y = GV.sayfa;
  const hal = gvHtmlAlbum();
  const jsonAl = D.albumler.find((a) => a.sayfa === y && (a.tur === 'sayfa' || a.tur === 'vaka' || a.tur === 'galeri' || a.tur === 'rehberSayfa' || a.tur === 'semtSayfa'));
  const kaldirAl = [jsonAl, hal].find((a) => a && kaldirilabilirMi(a));
  const hizmet = jsonAl && jsonAl.tur === 'sayfa' ? jsonAl : (hal && hal.grup === 'hizmet' ? hal : null);
  const k = (GV.kapsam || {})[y];
  const S = [];
  S.push(['google', 'Google’da görünüm', 'Arama sonuçlarındaki başlık ve açıklama']);
  if (y === '/') { S.push(['sira', 'Bölümlerin sırası ve gizleme', 'Hangi bölüm önce gelsin, hangisi görünmesin']); S.push(['kampanya', 'Yılbaşı kampanyası', hizmetKapali('/yilbasi-ayakli-fotoblok/') ? 'Şu an KAPALI · açmak için dokunun' : 'Şu an AÇIK · bandı ve kampanya sayfasını kapatabilirsiniz']); S.push(['hero', 'En üstteki video / fotoğraf', 'Başlığın yanındaki video ya da fotoğraf']); }
  const ud = (gorunenAlbum(alBul('anasayfa') || { veri: {} }).veri.urun_dugmeleri || []).find((x) => x.yol === y);
  if (ud) S.push(['urun', 'Fiyatlar ve fiyat hesaplayıcı', 'Birim fiyatlar, malzemeler, hesaplayıcıdaki yazılar']);
  const hzKod = (hazirlar().find(([k2]) => y === '/' + k2 + '/') || [])[0];
  if (hzKod) S.unshift(['hazir', 'Bu ürünün ayarları', 'Fiyat, kampanya, renk, ölçü, fotoğraflar, aç/kapat']);
  if (hazirlar().length) S.push(['hazirlar', 'Hazır ürünler', hazirlar().length + ' ürün · hepsinin fiyatı, rengi, fotoğrafı']);
  S.push(['menu', 'Üst menü', 'Bağlantılar, sırası ve adresleri']);
  S.push(['alt', 'Alt kısım', 'İletişim bilgileri ve alt bağlantılar']);
  if (hizmet) S.push(['liste', 'Bu sayfadaki tüm alanlar (liste halinde)', 'Fotoğraflar, maddeler, sık sorulanlar, sayfayı kapatma']);
  else if (hal) S.push(['liste', 'Bu sayfadaki tüm yazılar (liste halinde)', 'Sayfayı görmeden, sırayla']);
  if (jsonAl && jsonAl.tur !== 'sayfa') S.push(['liste', 'Bu sayfanın bütün alanları', '']);
  if (y === '/') { S.push(['yeniHizmet', '+ Yeni hizmet sayfası', 'Teklifle çalışan, hazır düzende sayfa']); S.push(['yeniHesap', '+ Yeni hesaplayıcılı ürün', 'Var olan bir hesaplayıcıyı kopyalayarak']); }
  if (y === '/rehber/') S.push(['yeniRehber', '+ Yeni rehber yazısı', 'Rehber listesine eklenir']);
  if (y === '/istanbul/') S.push(['yeniSemt', '+ Yeni semt sayfası', 'Hizmet bölgeleri listesine eklenir']);
  if (kaldirAl) S.push(['kaldir', hizmetKapali(y) ? 'Bu sayfayı yeniden aç' : 'Bu sayfayı siteden kaldır', hizmetKapali(y) ? 'Şu an kapalı' : 'Silinmez; istediğiniz zaman geri açılır']);
  if (gvDil(y) !== 'tr') S.length = 0; // yabancı dil sayfasında yalnız dil geçişleri (yazılara dokunarak çeviri düzeltilir)
  try { const dd = $('#gv-ifr').contentDocument; const L2 = [...dd.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => [l.hreflang, new URL(l.href).pathname]).filter(([h, y2]) => h !== 'x-default' && y2 !== y); const gor = new Set(); for (const [h, y2] of L2) { const k = h.slice(0, 2); if (gor.has(k)) continue; gor.add(k); S.push(['dil:' + y2, k === 'tr' ? 'Türkçe sayfaya dön' : 'Bu sayfanın ' + (GV_DILLER[k] || k) + ' hali', k === 'tr' ? '' : 'Görün, yazılarına dokunup çevirisini düzeltin']); } } catch (_) {}
  if (panelSayfasi(y)) { const gi = S.findIndex((x) => x[0] === 'google'); if (gi >= 0) S.splice(gi, 1); S.unshift(['psAyar', 'Sayfa başlığı, giriş ve Google açıklaması', 'Bu sayfanın kendi bilgileri']); S.push(['psKaldir', taslakSayfaMi(y) ? 'Bu yeni sayfayı taslaktan sil' : hizmetKapali(y) ? 'Bu sayfayı yeniden aç' : 'Bu sayfayı siteden kaldır', taslakSayfaMi(y) ? 'Henüz yayınlanmadı' : 'Silinmez; istediğiniz zaman geri açılır']); }
  if (gvDil(y) === 'tr') S.push(['yeniSayfa', '+ Yeni sayfa', 'Boş sayfa: sonra hazır bölümlerle doldurulur']);
  if (gvDil(y) === 'tr' && !gvSayfaKorumali(y)) S.push(['yeniBolum', '+ Yeni bölüm ekle (sayfanın sonuna)', 'Başlık ve yazı, kartlar, galeri, SSS… 12 hazır bölüm']);
  { const dz = duzenAl(); const n = dz ? (gorunenAlbum(dz).veri.islemler || []).filter((o) => o.sayfa === y).length : 0; if (n) S.push(['duzenListe', 'Bu sayfada yapılan düzen değişiklikleri (' + n + ')', 'Kaldırılan, yeri değişen öğeler ve bağlantılar · tek tek geri alınır']); }
  if (duzenAl()) S.push(['tema', 'Renk ve yazı tipi', 'Bütün sayfalarda geçerli · düğme, form ve sipariş renkleri kilitli']);
  S.push(['diller', 'Diller', 'Çeviri durumu']);
  S.push(['durum', 'Sistem durumu', 'Site, yayın, çeviri ve panel dışındaki hizmetler']);
  const p = perde(`<h2>Sayfa ayarları</h2><div class="aciklama-not perde-not">${kacir(gvSayfalar().ad(y))} · ${kacir(y)}${k ? `<br>${k.bagli === k.toplam ? 'Bu sayfadaki bütün yazılar panelden değiştirilebilir.' : `Bu sayfadaki ${k.toplam - k.bagli} yazı henüz panelden değişmiyor (aşağıda).`}` : ''}</div>
    <ul class="liste">${S.map(([a, b, c]) => `<li><button class="ak-alt" data-a="${a}"><span><b>${kacir(b)}</b>${c ? `<small>${kacir(c)}</small>` : ''}</span><span class="ok2">›</span></button></li>`).join('')}</ul>
    ${k && k.eksik && k.eksik.length ? `<div class="bolum">Henüz panele bağlı olmayan yazılar (${k.eksik.length})</div><div class="aciklama-not">${k.eksik.map((x) => '• ' + kacir(x)).join('<br>')}</div>` : ''}
    <button class="dugme tam ara-bosluk" id="vz">Kapat</button>`);
  $('#vz', p).onclick = () => p.remove();
  p.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => {
    const a = b.dataset.a; p.remove();
    if (a === 'google') { const s = googleSahibi(y); if (s) return git(s.git); const x = (GOOGLE_LISTE || []).find((z) => z.yol === y); return x ? googleSayfaDuzenle({ ...x, ...((gorunenAlbum(alBul('gorunum')).veri.google || {})[y] || {}) }) : git({ ad: 'googleListe' }); }
    if (a === 'sira') return git({ ad: 'bolumSira' });
    if (a === 'kampanya') return git({ ad: 'bolum', k: 'yilbasi' });
    if (a === 'hero') return heroDuzenle();
    if (a === 'menu') return git({ ad: 'bolum', k: 'menu_ust' });
    if (a === 'alt') return git({ ad: 'bolum', k: 'menu_alt' });
    if (a === 'diller') return git({ ad: 'diller' });
    if (a.startsWith('dil:')) return gvSayfaAc(a.slice(4));
    if (a === 'durum') return sistemDurumu();
    if (a === 'duzenListe') return duzenListesi(y);
    if (a === 'tema') return temaEkrani();
    if (a === 'yeniSayfa') return yeniSayfaEkrani();
    if (a === 'psKaldir') return panelSayfasiKaldir(y);
    if (a === 'psAyar' || (a === 'google' && panelSayfasi(y))) { const n = panelSayfalari().findIndex((x) => x.yol === y); const al = alBul('duzen'); const D2 = sayfaAlanlari().filter((d) => d.yol[1] === n);
      const q = perde(`<h2>Sayfa bilgileri</h2><ul class="liste">${D2.map((d, k) => `<li><button class="ak-alt" data-k="${k}"><span><b>${kacir(d.ad)}</b><small>${kacir(String(yolAl(gorunenAlbum(al).veri, d.yol) || '—').slice(0, 80))}</small></span><span class="ok2">›</span></button></li>`).join('')}</ul><button class="dugme tam ara-bosluk" id="vz2">Kapat</button>`);
      $('#vz2', q).onclick = () => q.remove(); q.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => { q.remove(); alanDuzenle(al, D2[+b.dataset.k]); }); return; }
    if (a === 'yeniBolum') { let dd = null; try { dd = $('#gv-ifr').contentDocument; } catch (_) {} return dd ? bolumSec(null, dd) : null; }
    if (a === 'yeniHizmet') return yeniHizmetEkrani();
    if (a === 'yeniHesap') return yeniHesapEkrani();
    if (a === 'yeniRehber') return yeniBilgiEkrani('rehber');
    if (a === 'yeniSemt') return yeniBilgiEkrani('semt');
    if (a === 'kaldir') return hizmetDurumDegistir(y, !hizmetKapali(y));
    if (a === 'urun') return git({ ad: 'urun', kod: ud.kod, sekme: 'fiyat' });
    if (a === 'hazir') return git({ ad: 'hazir', kod: hzKod });
    if (a === 'hazirlar') return git({ ad: 'hazirlar' });
    if (a === 'liste') return git({ ad: 'album', id: (hizmet || jsonAl || hal).id });
  });
}

// ---------- başlangıç ----------
async function basla() {
  temaTanim().catch(() => {});
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('hata')) D.girisHatasi = h.get('hata');
  if (location.hash) history.replaceState(null, '', '/yonetim/');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/yonetim/sw.js', { scope: '/yonetim/' }).catch(() => {});
  try {
    D.islemler = (await DB.al('kv', 'islemler')) || [];
    D.sonKullanilan = (await DB.al('kv', 'sonKullanilan')) || [];
    D.surum = (await DB.al('kv', 'surum')) || 0;
    D.esitlenmedi = !!(await DB.al('kv', 'esitlenmedi'));
    for (const i of D.islemler) for (const k of [...(i.tur === 'ekle' && !i.tasindi ? [i.gorsel] : []), ...islemDosyalari(i)]) { const b = await DB.al('dosya', k); if (b) D.onizleme[k] = URL.createObjectURL(b); }
  } catch (_) { D.kayitHatasi = true; }
  try { D.sonYayin = JSON.parse(localStorage.getItem('ipl_son_yayin') || 'null'); } catch (_) {}
  if (D.sonYayin && D.sonYayin.durum !== 'hazirlaniyor') D.sonYayin = null;
  D.ekran = { ad: 'gorsel' };
  history.replaceState(D.ekran, '');
  yukleniyorEkrani();
  try {
    await gh('/user'); D.giris = true; ceviriDurumuOku();
    await bekleyenYayiniDogrula();
    const { sha: ilkSha, dosyalar } = await icerikOku();
    D.sha = ilkSha;
    D.albumler = albumleriKur(dosyalar);
    await taslakEsitle();
    ciz();
    if (D.sonYayin && D.sonYayin.durum === 'hazirlaniyor') yayinIzle();
  } catch (e) {
    if (e.oturum) return ciz();
    kok.innerHTML = `<div class="ust"><h1>IstanbulPrintLab</h1></div><div class="hata-kutu">Site içeriği okunamadı: ${kacir(e.message)}</div>
      <button class="buyuk-ekle" id="tekrar">Tekrar dene</button>`;
    $('#tekrar').onclick = () => location.reload();
  }
}
basla();
})();
