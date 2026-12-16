/* IPL sipariş sayfası: "Tasarımınız nasıl olsun?" — 3 seçenek
   A) Dosyam hazır  B) Hazır şablon seç  C) Yapay zekâ ile tasarla
   Müşteri yalnızca filigranlı önizleme görür. Onaylanan tasarım, sipariş gönderilirken filigransız ve
   yazıları eğriye çevrilmiş baskı PDF'i olarak bize ulaşır (müşteriye indirme verilmez). */
(function () {
  'use strict';
  var KOD = window.IPL_URUN_KODU || '';
  var T = window.IPLTasarim; if (!T) return;
  var D = document, $ = function (id) { return D.getElementById(id); };
  var API = '/.netlify/functions/tasarim-ai';
  var DEGISIKLIK_HAKKI = 30, TASLAK_TUR_HAKKI = 6;
  // 15 Ara 2026 (Karan Bey): "Hazır şablon seç" ve "Yapay zekâ ile tasarla" kaldırıldı; müşteri dosyasını yükler ya da WhatsApp'tan tasarım desteği ister.
  // Logo okuyucu (IPLGorselOku) kartvizit ve davetiye sayfalarında kullanılmaya devam eder. Araçları geri açmak için false yapın.
  var KAPALI = true;

  // Ürüne göre örnek istekler (tıklanınca kutuya yazılır)
  var ORNEK = {
    'roll-up-baski': ['Firmamın fuar standı için roll-up. Firma adı: Yıldız Mimarlık. Hizmetler: iç mimari, proje, uygulama. Telefon 0532 000 00 00', 'Düğün karşılama roll-up\'ı: "Hoş geldiniz — Elif & Mert — 12 Haziran 2027", zarif ve sade', 'Konferans için roll-up: "Dijital Dönüşüm Zirvesi 2027", lacivert ve turuncu, kurumsal'],
    'afis-baski': ['Kahve dükkânımın açılış afişi: "Moda Kahve açıldı — ilk kahve bizden", sıcak tonlar', 'Kiralık daire afişi, telefon 0532 000 00 00, büyük ve uzaktan okunur olsun', 'Okul kermesi afişi: 15 Mayıs Cumartesi, 10:00–16:00, okul bahçesi'],
    'branda-baski': ['İnşaat alanı brandası: "Çok yakında — Yıldız Konutları", firma telefonu 0212 000 00 00', 'Dükkân önüne "Büyük İndirim %50" brandası, kırmızı-beyaz', 'Spor salonu açılış brandası, enerjik renkler'],
    'kartvizit-baski': ['Mimarlık ofisim için sade kartvizit: Ayşe Yılmaz, İç Mimar, 0532 000 00 00, ayse@ornek.com', 'Kuaför salonu kartviziti, şık ve kadınsı, salon adı: Lavin Kuaför', 'Oto servis kartviziti, güçlü ve okunaklı'],
    'davetiye-baski': ['Düğün davetiyesi: Elif & Mert, 12 Haziran 2027 Cumartesi 19:00, Moda Sahnesi, zarif', 'Sünnet davetiyesi, mavi tonlar, Ali\'nin sünnet düğünü', 'Doğum günü davetiyesi, 5 yaş, renkli ve eğlenceli'],
    'sticker-etiket-baski': ['Ev yapımı reçel kavanozu etiketi: "Ayşe\'nin Mutfağı — Vişne Reçeli"', 'Kafe için logo sticker\'ı, yuvarlak, adı: Moda Kahve', 'Instagram hesabım için sticker: @ornekhesap, sade'],
    'folyo-baski': ['Kafe vitrini için "Taze kahve · Ev yapımı tatlılar" yazısı ve kahve fincanı süsü', 'Kuaför camı için çalışma saatleri ve telefon', 'Ofis camı için firma adı ve logo alanı'],
    'folyo-yazi-kesim': ['Vitrin camına tek renk "MODA KAHVE" yazısı, şık serif font', 'Kapıya "Açık / Kapalı" yerine çalışma saatleri yazısı', 'Araç arka camına telefon ve firma adı'],
    'one-way-vision-baski': ['Ofis camı için firma adı ve hizmetler, dışarıdan okunur', 'Mağaza vitrini için kampanya yazısı', 'Araç arka camı için reklam'],
    'foreks-baski': ['Kapı yanına "Dr. Ayşe Yılmaz — Diş Hekimi" levhası', 'Otopark uyarı levhası: "Park yapmayınız"', 'Mağaza içi kampanya panosu'],
    'fotoblok-baski': ['Mağaza içi kampanya panosu, yılbaşı temalı', 'Fuar için firma tanıtım panosu', 'Doğum günü için karşılama panosu'],
    'mesh-baski': ['Bina cephesi için "Satılık daireler" mesh, telefon büyük', 'İnşaat iskelesi için firma reklamı', 'Konser alanı için sponsor mesh'],
    'poster-baski': ['Salonum için minimal tipografik poster: "Her gün yeni bir başlangıç"', 'Kafe duvarı için kahve temalı poster', 'Çocuk odası için alfabe posteri'],
    'soguk-dtf-baski': ['Ürün kutularım için logo etiketi, adı: Lavin', 'Termos ve kupalar için "Moda Kahve" yazılı etiket', 'Telefon kılıfı için isim etiketi'],
    'sicak-dtf-baski': ['Ekip tişörtü: "Yıldız Mimarlık — Ekip 2027"', 'Bekarlığa veda tişörtü, eğlenceli', 'Koşu kulübü tişörtü logosu'],
    'duvar-kagidi-baski': ['Çocuk odası için yıldız ve bulutlu sakin desen, pastel', 'Kafe duvarı için kahve çekirdeği deseni', 'Ofis için geometrik, kurumsal desen']
  };
  var FOTO_UYGUN = KOD !== 'folyo-yazi-kesim';
  // Serbest ölçülü ürünlerde tek dokunuşla seçilen standart ölçüler (cm; en × boy)
  var STD = {
    'afis-baski': [['A3', 29.7, 42], ['A2', 42, 59.4], ['A1', 59.4, 84.1], ['50 × 70', 50, 70], ['70 × 100', 70, 100]],
    'poster-baski': [['30 × 40', 30, 40], ['50 × 70', 50, 70], ['70 × 100', 70, 100]],
    'foreks-baski': [['30 × 20', 30, 20], ['50 × 70', 50, 70], ['70 × 100', 70, 100]],
    'fotoblok-baski': [['50 × 70', 50, 70], ['70 × 100', 70, 100], ['100 × 150', 100, 150]],
    'branda-baski': [['200 × 100', 200, 100], ['300 × 100', 300, 100], ['400 × 150', 400, 150]],
    'mesh-baski': [['300 × 200', 300, 200], ['500 × 300', 500, 300]],
    'sticker-etiket-baski': [['5 × 5', 5, 5], ['10 × 10', 10, 10], ['10 × 15', 10, 15]]
  };
  function olcuSecici(m) {
    var L = STD[KOD];
    return '<div class="msg warn" style="display:grid;gap:10px">' + m + (L ? '<div class="tsatir">' + L.map(function (x, i) { return '<button type="button" class="tsekme" data-std="' + i + '">' + x[0] + (/^A\d/.test(x[0]) ? '' : ' cm') + '</button>'; }).join('') + '</div>' : '') + '</div>';
  }
  function olcuBagla(kok, sonra) {
    kok.querySelectorAll('[data-std]').forEach(function (b) { b.onclick = function () {
      var x = STD[KOD][+b.getAttribute('data-std')];
      ['en', 'boy'].forEach(function (id, i) { var el = $(id); if (!el) return; el.value = String(x[i + 1]).replace('.', ','); el.dispatchEvent(new Event('input', {bubbles: true})); });
      $('boy').dispatchEvent(new Event('change', {bubbles: true})); sonra();
    }; });
  }

  // ---- ölçü: sayfa sağlar ya da #en/#boy (cm)
  function olcu() {
    if (KOD === 'kartvizit-baski') return {G: 85, Y: 55};
    if (KOD === 'davetiye-baski') return {G: 130, Y: 180};
    if (typeof window.IPLTasarimOlcu === 'function') return window.IPLTasarimOlcu();
    var en = parseFloat(String(($('en') || {}).value || '').replace(',', '.')), boy = parseFloat(String(($('boy') || {}).value || '').replace(',', '.'));
    if (!(en > 0 && boy > 0)) return null;
    return {G: Math.round(en * 10), Y: Math.round(boy * 10)};
  }
  function guvenli(o) { var g = Math.max(3, Math.min(25, Math.min(o.G, o.Y) * 0.05)); return /^(branda|mesh)-/.test(KOD) ? Math.max(g, 30) : g; } // branda/mesh: kuşgözü payı
  function guvenliEk(o) { return KOD === 'roll-up-baski' ? {guvenliAlt: 80, guvenliUst: 30} : {}; } // roll-up: alt 8 cm kasete girer
  var DTF = /^(soguk|sicak)-dtf-/.test(KOD), koyuDama = false; // DTF: zeminsiz baskı; önizleme zemini açık/koyu seçilir (baskıya gitmez)
  function sec(o, ek) { var x = {G: o.G, Y: o.Y, guvenli: guvenli(o), gorseller: gorseller(true), koyuDama: koyuDama}, e = guvenliEk(o); for (var k in e) x[k] = e[k]; for (k in (ek || {})) x[k] = ek[k]; return x; }

  // ---- durum
  var S = {mod: 'dosya', istek: '', logo: null, foto: null, taslaklar: [], secili: -1, gecmis: [], onayli: null, olcu: null, degisiklik: 0, tur: 0, bekliyor: false};
  try { var k = JSON.parse(sessionStorage.getItem('ipl-tasarim-' + KOD) || 'null'); if (k) { S.degisiklik = k.d || 0; S.tur = k.t || 0; } } catch (e) {}
  function sayacSakla() { try { sessionStorage.setItem('ipl-tasarim-' + KOD, JSON.stringify({d: S.degisiklik, t: S.tur})); } catch (e) {} }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function gorseller(onizleme) { var g = {}; if (S.logo) g.logo = onizleme ? S.logo.kucuk : S.logo.url; if (S.foto) g.foto = onizleme ? S.foto.kucuk : S.foto.url; return g; }
  function cift() { var r = D.querySelector('input[name=yon]:checked'); return !!(r && r.value === 'cift'); }
  // Önizleme: çift yönde ön ve arka yüz yan yana (altında yazıyla)
  function onizle(d, o) {
    var on = T.svg(d, sec(o, {filigran: true}));
    if (!cift() || !d.arka) return on;
    var ar = T.svg(d.arka, sec(o, {filigran: true}));
    return {svg: '<div class="tyuzler"><figure>' + on.svg + '<figcaption>Ön yüz</figcaption></figure><figure>' + ar.svg + '<figcaption>Arka yüz</figcaption></figure></div>', tasan: on.tasan || ar.tasan, cakisan: on.cakisan || ar.cakisan};
  }

  // ---- arayüz
  var css = D.createElement('style');
  css.textContent = '.tyok{margin:12px 0 0;font-size:15px;color:var(--soft)}.tyok a{color:var(--ink);font-weight:500}.tsec{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:16px}' +
    '.tsec .opt b{font-size:17px}.tai{display:grid;gap:14px}.tai textarea{font:inherit;font-size:17px;width:100%;min-height:96px;border:1px solid var(--line);border-radius:8px;padding:12px 14px;resize:vertical}' +
    '.tai textarea:focus{outline:none;border-color:var(--ink)}.torn{display:flex;flex-wrap:wrap;gap:8px}.torn button{font:inherit;font-size:14px;text-align:left;border:1px solid var(--line);background:var(--stone);border-radius:8px;padding:8px 12px;cursor:pointer;color:var(--soft)}' +
    '.torn button:hover{border-color:var(--ink)}.tek{display:grid;grid-template-columns:1fr 1fr;gap:10px}.tek .drop{padding:14px}.tek .drop.var{border-style:solid;border-color:var(--ok);background:var(--okbg)}' +
    '.tgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:start}.tkart{border:1px solid var(--line);border-radius:10px;padding:10px;background:#fff;cursor:pointer;display:grid;gap:8px}' +
    '.tkart svg,.tbuyuk svg{width:100%;height:auto;display:block;box-shadow:0 1px 4px rgba(0,0,0,.15);border-radius:2px;max-height:520px}.tkart.on{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)}.tkart small{color:var(--mute);font-size:13px}' +
    '.tbuyuk{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}.tbuyuk .tsag{display:grid;gap:10px}.tbuyuk textarea{min-height:70px}' +
    '.tbtn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border-radius:999px;font:inherit;font-weight:500;border:1px solid #3E5843;background:#3E5843;color:#FEFBF4;cursor:pointer}.tbtn:hover{background:#2E4737;border-color:#2E4737}' +
    '.tbtn.ghost{background:#fff;color:var(--ink);border-color:var(--ink)}.tbtn.ghost:hover{background:#FAF2E6}.tbtn:disabled{background:#CED2C8;border-color:#CED2C8;color:#5A6E5D;cursor:not-allowed}.tsatir{display:flex;gap:10px;flex-wrap:wrap;align-items:center}' +
    '.tyuk{display:flex;gap:10px;align-items:center;color:var(--soft);font-size:15px}.tyuk i{width:18px;height:18px;border:2px solid var(--line);border-top-color:var(--ink);border-radius:50%;animation:tdon 1s linear infinite}@keyframes tdon{to{transform:rotate(360deg)}}' +
    '.tform{display:grid;grid-template-columns:1fr 1fr;gap:10px}.tform label{display:flex;flex-direction:column;gap:6px;font-size:14px;color:var(--soft)}.tform input{font:inherit;font-size:17px;height:48px;border:1px solid var(--line);border-radius:8px;padding:0 12px}' +
    '.tform .gen{grid-column:1/-1}.tpal{display:flex;gap:8px;flex-wrap:wrap}.tpal label{cursor:pointer}.tpal input{position:absolute;opacity:0}.tpal span{display:flex;width:56px;height:30px;border-radius:6px;overflow:hidden;border:2px solid transparent}' +
    '.tpal span i{flex:1}.tpal input:checked+span{border-color:var(--ink)}' +
    '.tadim{display:flex;gap:8px;font-size:14px}.tadim span{padding:6px 12px;border-radius:999px;border:1px solid var(--line);color:var(--mute)}.tadim span.on{border-color:var(--ink);color:var(--ink);font-weight:500}.tadim span.bitti{color:var(--ok);border-color:var(--ok)}.tonkucuk{display:flex;gap:12px;align-items:center}.tonkucuk>div{width:150px;flex:none}.tonkucuk svg{width:100%;height:auto;display:block;box-shadow:0 1px 4px rgba(0,0,0,.15)}.tyuzler{display:grid;gap:8px}.tyuzler figure{margin:0}.tyuzler figcaption{font-size:13px;color:var(--mute);margin-top:4px}.tlink{font:inherit;font-size:15px;background:none;border:0;padding:0;color:var(--ink);text-decoration:underline;cursor:pointer}.tsablonbuyuk{max-width:560px}.tsablonbuyuk svg{width:100%;height:auto;display:block;box-shadow:0 2px 10px rgba(0,0,0,.15)}' +
    '@media (max-width:700px){.tsec{grid-template-columns:1fr}.tgrid{grid-template-columns:1fr 1fr}.tgrid.tek-sutun{grid-template-columns:1fr}.tbuyuk{grid-template-columns:1fr}.tek{grid-template-columns:1fr}.tform{grid-template-columns:1fr}}';
  css.textContent += '.ttuval{background:var(--stone);border-radius:10px;padding:18px;text-align:center}.ttuval-ic{margin:0 auto}.ttuval-ic svg{display:block;width:100%;height:auto;box-shadow:0 2px 12px rgba(0,0,0,.18);background:#fff}' +
    '.tsohbet{display:grid;gap:6px}.tsohbet p{margin:0;unicode-bidi:plaintext;padding:8px 12px;border-radius:10px;font-size:15px;max-width:85%}.tsohbet .siz{background:#2E4737;color:#FEFBF4;justify-self:end}.tsohbet .yz{background:var(--stone);justify-self:start}' +
    '.tyaz{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end}.tyaz textarea{min-height:56px}.tyukle{font-size:15px;border:1px dashed var(--line);border-radius:999px;padding:6px 14px;cursor:pointer;color:var(--soft)}.tyukle:hover{border-color:var(--ink)}' +
    '.tsekme{font:inherit;font-size:15px;padding:8px 16px;border-radius:999px;border:1px solid var(--line);background:#FEFBF4;cursor:pointer}.tsekme.on{border-color:#3E5843;background:#3E5843;color:#FEFBF4}' +
    '.ttuval-ic{position:relative;cursor:zoom-in}.ttuval-bos{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:12px;color:#8FA08F;font-size:15px;pointer-events:none}' +
    '.tsohbet{max-height:180px;overflow-y:auto}.taraclar{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.tonaybtn{width:100%}.tneden{margin:6px 0 0;font-size:14px;color:var(--soft)}.thak{font-size:13px;color:var(--mute);margin:0}' +
    '.tbuyut{position:fixed;inset:0;z-index:9999;background:rgba(20,20,20,.88);display:flex;align-items:center;justify-content:center;padding:16px;cursor:zoom-out}.tbuyut svg{max-width:100%;max-height:100%;width:auto;height:auto;background:#fff}' +
    '@media (max-width:700px){.tyaz{grid-template-columns:1fr}.tyaz .tbtn{width:100%}.ttuval{padding:10px}.taraclar{display:grid;grid-template-columns:1fr 1fr;gap:8px}.taraclar .tyukle,.taraclar .tlink{text-align:center;min-height:44px;display:flex;align-items:center;justify-content:center}.tai{padding-bottom:8px}}';
  D.head.appendChild(css);

  // Dosya bölümünü bul: dosya yükleme kutusunun olduğu adım
  var giris = $('dosya') || $('pdf'), drop = $('drop');
  if (!giris || !drop) return;
  var kartvizitTuru = !!D.querySelector('input[name=mod]'); // sayfanın kendi tasarım seçimi var (kartvizit, davetiye, folyo yazı)
  var dosyaDeger = giris.id === 'pdf' ? 'pdf' : 'dosya';
  var bolum = drop.closest('section.step');

  var kap = D.createElement('div');
  kap.innerHTML =
    (kartvizitTuru ? '' : '<div class="tsec" role="radiogroup" aria-label="Tasarım">' +
      '<label class="opt"><input type="radio" name="tmod" value="dosya" checked><b>Dosyam hazır</b><small>Tasarım dosyanızı yükleyin.</small></label>' +
      '<label class="opt"><input type="radio" name="tmod" value="sablon"><b>Hazır şablon seç</b><small>Bir şablon seçin, yazınızı girin.</small></label>' +
      '<label class="opt"><input type="radio" name="tmod" value="ai"><b>Yapay zekâ ile tasarla</b><small>Ne istediğinizi yazın, yapay zekâ tasarlasın.</small></label></div>') +
    '<div id="tSablon" hidden></div><div id="tAi" hidden></div>';
  if (kartvizitTuru && !KAPALI) {
    // Kartvizit ve davetiyede seçim zaten "01 Tasarım" adımında: üçüncü seçenek oraya eklenir, panel PDF adımında açılır
    var opts = D.querySelector('input[name=mod]').closest('.opts');
    var ls = opts.querySelectorAll('label.opt');
    if (KOD !== 'folyo-yazi-kesim') { ls[0].querySelector('b').textContent = 'Hazır şablon seç'; ls[0].querySelector('small').textContent = 'Bir şablon seçin, yazınızı girin.'; }
    ls[1].querySelector('b').textContent = 'Dosyam hazır'; ls[1].querySelector('small').textContent = KOD === 'folyo-yazi-kesim' ? 'Kesim dosyanızı yükleyin.' : 'Tasarım dosyanızı (PDF) yükleyin.';
    opts.insertBefore(ls[1], ls[0]);
    var l3 = D.createElement('label'); l3.className = 'opt';
    l3.innerHTML = '<input type="radio" name="mod" value="' + dosyaDeger + '" data-ai="1"><b>Yapay zekâ ile tasarla</b><small>Ne istediğinizi yazın, yapay zekâ tasarlasın.</small>';
    opts.appendChild(l3);
    opts.style.gridTemplateColumns = 'repeat(3,minmax(0,1fr))';
  }
  if (!KAPALI) drop.parentNode.insertBefore(kap, drop);
  else if (!kartvizitTuru) {
    var wa = D.createElement('p'); wa.className = 'tyok';
    // yabancı dil sayfalarında satır o dilde (sözlük çalışma anında üretilen metne ulaşmadığı için burada)
    var WD = { tr: ['Dosyanız yok mu? ', 'WhatsApp\'tan yazın', ', tasarımı birlikte hazırlayalım.', 'Merhaba, {u} için tasarım desteği istiyorum.'],
      en: ['No file? ', 'Message us on WhatsApp', ' and we will prepare the design together.', 'Hello, I would like design help for {u}.'],
      de: ['Keine Datei? ', 'Schreiben Sie uns auf WhatsApp', ', wir gestalten das Design gemeinsam.', 'Hallo, ich möchte Hilfe beim Design für {u}.'],
      fr: ['Pas de fichier ? ', 'Écrivez-nous sur WhatsApp', ', nous préparerons le design ensemble.', 'Bonjour, je souhaite de l\'aide pour le design : {u}.'],
      es: ['¿No tiene archivo? ', 'Escríbanos por WhatsApp', ' y preparamos el diseño juntos.', 'Hola, quiero ayuda con el diseño para {u}.'],
      it: ['Non hai un file? ', 'Scrivici su WhatsApp', ' e prepariamo il design insieme.', 'Buongiorno, vorrei aiuto con il design per {u}.'],
      ru: ['Нет файла? ', 'Напишите нам в WhatsApp', ', и мы вместе подготовим дизайн.', 'Здравствуйте, мне нужна помощь с дизайном: {u}.'],
      ar: ['ليس لديك ملف؟ ', 'راسلنا عبر واتساب', ' وسنُعدّ التصميم معًا.', 'مرحبًا، أريد مساعدة في تصميم {u}.'],
      fa: ['فایل ندارید؟ ', 'در واتساپ به ما پیام دهید', ' تا طرح را با هم آماده کنیم.', 'سلام، برای طراحی {u} کمک می‌خواهم.'],
      ur: ['فائل نہیں ہے؟ ', 'واٹس ایپ پر لکھیں', '، ہم مل کر ڈیزائن تیار کریں گے۔', 'السلام علیکم، مجھے {u} کے ڈیزائن میں مدد چاہیے۔'] };
    var wd = WD[window.IPL_DIL] || WD.tr, urunAdi = ((D.querySelector('h1') || {}).textContent || 'baskı').trim();
    wa.innerHTML = wd[0] + '<a href="https://wa.me/905325237364?text=' + encodeURIComponent(wd[3].replace('{u}', urunAdi)) + '" target="_blank" rel="noopener">' + wd[1] + '</a>' + wd[2];
    drop.parentNode.insertBefore(wa, drop.nextSibling);
  }
  var sonuc = $('dosyaSonuc') || $('pdfSonuc');
  if (sonuc) new MutationObserver(function () { // tasarlanan dosyada piksel bilgisi gösterilmez (vektör tasarım)
    if (!S.onayli || S.mod === 'dosya') return;
    sonuc.querySelectorAll('.filecard').forEach(function (k) { k.style.display = 'none'; });
  }).observe(sonuc, {childList: true, subtree: true});
  var baslik = bolum.querySelector('h2');
  var baslikIlk = baslik ? baslik.lastChild.textContent : '';

  function modDegis(m) {
    S.mod = m;
    drop.style.display = m === 'dosya' ? '' : 'none';
    $('tAi').hidden = m !== 'ai'; $('tSablon').hidden = m !== 'sablon';
    if (baslik) baslik.lastChild.textContent = m === 'dosya' ? baslikIlk : m === 'ai' ? (kartvizitTuru ? 'Yapay zekâ ile tasarım' : ' ' + 'Tasarım') : ' ' + 'Tasarım';
    if (m !== 'dosya' && !S.onayli) dosyaTemizle();
    if (m === 'ai') aiCiz(); if (m === 'sablon') sablonCiz();
    if (m === 'dosya' && S.onayli) { S.onayli = null; dosyaTemizle(); }
    if (typeof window.ciz === 'function') { try { window.ciz(); } catch (e) {} } // alt ipucu seçilen yola göre güncellensin
  }
  if (KAPALI) { /* seçim yok: her zaman dosya yükleme */ }
  else if (kartvizitTuru) {
    D.querySelectorAll('input[name=mod]').forEach(function (r) { r.addEventListener('change', function () {
      if (!r.checked) return;
      var ai = r.hasAttribute('data-ai');
      if (r.value === dosyaDeger) modDegis(ai ? 'ai' : 'dosya'); else if (S.mod !== 'dosya') { S.mod = 'dosya'; S.onayli = null; }
    }); });
    if (baslik) baslik.lastChild.textContent = ' ' + baslikIlk.trim();
  } else {
    D.querySelectorAll('input[name=tmod]').forEach(function (r) { r.addEventListener('change', function () { if (r.checked) modDegis(r.value); }); });
    if (baslik) { baslikIlk = ' ' + 'Tasarım'; baslik.lastChild.textContent = baslikIlk; }
  }

  // ---- onaylanan tasarımı sayfanın dosya akışına bağlama
  function dosyaTemizle() {
    if (!giris.files || !giris.files.length) return;
    var dt = new DataTransfer(); giris.files = dt.files; giris.dataset.iplTemizle = '1'; giris.dispatchEvent(new Event('change', {bubbles: true}));
  }
  function resimUret(d, o) { // filigranlı önizleme PNG (dosya kartında görünür)
    return T.hazirla([d]).then(function () {
      var s = T.svg(d, sec(o, {filigran: true, yaziYol: true})).svg;
      return new Promise(function (ok) {
        var im = new Image(); im.onload = function () {
          var sc = Math.min(1, 900 / Math.max(o.G, o.Y) * 10), w = Math.max(60, Math.round(o.G * sc / 10 * 10)), h = Math.max(60, Math.round(o.Y * sc / 10 * 10));
          var r = 900 / Math.max(w, h); w = Math.round(w * r); h = Math.round(h * r);
          var cv = D.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(im, 0, 0, w, h);
          cv.toBlob(function (b) { ok(b); }, 'image/png');
        };
        im.onerror = function () { ok(null); };
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
      });
    });
  }
  function onayla(d, o) {
    S.onayli = {duzen: d, olcu: o};
    resimUret(d, o).then(function (b) {
      var ad = kartvizitTuru ? 'yapay-zeka-tasarimi.pdf' : (KOD === 'folyo-yazi-kesim' ? 'tasarim.pdf' : 'tasarim.png');
      var f = new File([b || new Blob([''])], ad, {type: b && !/pdf$/.test(ad) ? 'image/png' : 'application/pdf'});
      f.iplPx = {w: Math.round(o.G / 25.4 * 300), h: Math.round(o.Y / 25.4 * 300)}; // vektör tasarım: çözünürlük sorunu yok
      f.iplTasarim = true;
      var dt = new DataTransfer(); dt.items.add(f); giris.files = dt.files;
      giris.dispatchEvent(new Event('change', {bubbles: true}));
      aiCiz(); if (S.mod === 'sablon') sablonCiz();
      setTimeout(function () { var k = bolum.querySelector('.tonay'); if (k) k.scrollIntoView({behavior: 'smooth', block: 'center'}); }, 60);
    });
  }
  // Sipariş gönderilirken: onaylı tasarımın filigransız baskı PDF'i (yalnızca bize gider)
  window.IPLTasarimDosya = function () {
    if (!S.onayli || S.mod === 'dosya') return null;
    var o = S.onayli.olcu;
    return T.pdf(S.onayli.duzen, {G: o.G, Y: o.Y, gorseller: gorseller(false), guvenli: guvenli(o), cift: cift()}).then(function (r) {
      if (!r || !r.blob) return null;
      return {blob: r.blob, ad: KOD + '-' + (S.mod === 'ai' ? 'yapay-zeka' : 'sablon') + '-tasarim-' + (o.G < 300 ? o.G + 'x' + o.Y + 'mm' : Math.round(o.G / 10) + 'x' + Math.round(o.Y / 10) + 'cm') + '.pdf', tur: 'application/pdf'};
    });
  };
  window.IPLTasarimMod = function () { return S.mod; };
  window.IPLTasarimOzet = function () { // sipariş mesajına eklenir
    if (!S.onayli || S.mod === 'dosya') return '';
    return (S.mod === 'ai' ? 'Tasarım: yapay zekâ ile sitede tasarlandı' : 'Tasarım: hazır şablonla sitede tasarlandı') + ' (baskı PDF\'i ekte)' + (S.istek && S.mod === 'ai' ? '\nMüşterinin isteği: ' + S.istek : '');
  };

  // ---- görsel yükleme (logo / fotoğraf)
  // Logo/fotoğraf: PNG, JPG, WEBP, GIF, HEIC (tarayıcı açabiliyorsa), SVG, PDF ve PDF uyumlu AI kabul edilir.
  // Dosya türü bazı bilgisayarlarda boş ya da "image/jpg" geldiği için uzantıya da bakılır.
  // PNG/JPG dışındakiler baskıya uygun çözünürlükte PNG'ye çevrilir (en uzun kenar 3000 px).
  var GORSEL_KABUL = '.png,.jpg,.jpeg,.jfif,.webp,.gif,.heic,.heif,.svg,.pdf,.ai,image/png,image/jpeg,image/webp,image/svg+xml,application/pdf';
  var GORSEL_HATA = 'Bu dosya burada açılamadı. Logonuzu PNG, JPG, SVG veya PDF olarak kaydedip yeniden yükleyin. CDR veya EPS dosyanız varsa "Dosyam hazır" seçeneğiyle gönderebilirsiniz.';
  var GORSEL_UZUN = 3000, GORSEL_ALAN = 12e6, GORSEL_MB = 60; // baskı PDF'i logoyu en fazla 3000 px kullanır; iPhone tuval sınırı için alan sınırı
  var GORSEL_BUYUK = 'Dosya çok büyük (en fazla 60 MB). Logonuzu daha küçük bir dosya olarak kaydedip yeniden yükleyin.';
  function gorselTuru(f) {
    var ad = (f.name || '').toLowerCase(), uz = ad.slice(ad.lastIndexOf('.') + 1), t = (f.type || '').toLowerCase();
    if (t === 'application/pdf' || uz === 'pdf' || uz === 'ai') return 'pdf';
    if (t === 'image/svg+xml' || uz === 'svg') return 'svg';
    if (/^(png|jpe?g|jfif)$/.test(uz) || /^image\/(png|jpe?g|pjpeg)$/.test(t)) return 'dogrudan'; // PNG/JPG: tür boş ya da "image/jpg" gelse de
    if (/^image\//.test(t) || /^(webp|gif|heic|heif|bmp|avif)$/.test(uz)) return 'resim';
    return '';
  }
  function olcuSinirla(w, h, buyut) { // uzun kenar en fazla GORSEL_UZUN, alan en fazla GORSEL_ALAN
    var sc = GORSEL_UZUN / Math.max(w, h);
    if (!buyut) sc = Math.min(1, sc);
    sc = Math.min(sc, Math.sqrt(GORSEL_ALAN / (w * h)));
    return {w: Math.max(1, Math.round(w * sc)), h: Math.max(1, Math.round(h * sc))};
  }
  function tuvaldenGorsel(cv, ad, oran) {
    return new Promise(function (ok, red) {
      try {
        cv.toBlob(function (b) {
          try {
            if (!b) throw new Error('blob');
            var sc = Math.min(1, 1400 / Math.max(cv.width, cv.height)), k = D.createElement('canvas');
            k.width = Math.max(1, Math.round(cv.width * sc)); k.height = Math.max(1, Math.round(cv.height * sc)); k.getContext('2d').drawImage(cv, 0, 0, k.width, k.height);
            var px = {w: cv.width, h: cv.height}, kucuk = k.toDataURL('image/png');
            k.width = k.height = 0; cv.width = cv.height = 0; // iPhone'da belleği hemen bırak
            ok({url: URL.createObjectURL(b), kucuk: kucuk, oran: oran, ad: ad, px: px});
          } catch (e) { red(new Error(GORSEL_HATA)); }
        }, 'image/png');
      } catch (e) { red(new Error(GORSEL_HATA)); }
    });
  }
  function pdfjsAl() {
    var kaynak = ['/siparis/kutuphane/pdfjs-4.10.38/', 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/'];
    function dene(i) { return import(kaynak[i] + 'pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = kaynak[i] + 'pdf.worker.min.mjs'; return m; }, function (e) { if (i + 1 < kaynak.length) return dene(i + 1); throw e; }); }
    if (!pdfjsAl.p) { pdfjsAl.p = dene(0); pdfjsAl.p.catch(function () { pdfjsAl.p = null; }); }
    return pdfjsAl.p;
  }
  function pdfGorsel(f) { // PDF/AI'nin ilk sayfası, saydam zeminle; küçük sayfalar da büyütülerek 3000 px'e çizilir
    return f.arrayBuffer().then(function (veri) {
      return pdfjsAl().then(function (pdfjs) {
        return pdfjs.getDocument({data: veri, isEvalSupported: false}).promise.then(function (doc) {
          return doc.getPage(1).then(function (s) {
            var v1 = s.getViewport({scale: 1}), o = olcuSinirla(v1.width, v1.height, true), v = s.getViewport({scale: o.w / v1.width});
            var cv = D.createElement('canvas'); cv.width = o.w; cv.height = o.h;
            return s.render({canvasContext: cv.getContext('2d'), viewport: v, background: 'rgba(0,0,0,0)'}).promise.then(function () {
              return tuvaldenGorsel(cv, f.name, v1.width / v1.height);
            });
          }).then(function (g) { try { doc.destroy(); } catch (e) {} return g; }, function (e) { try { doc.destroy(); } catch (x) {} throw e; });
        });
      });
    });
  }
  function svgHazirla(f) { // ölçüsü yazılmamış SVG'ye viewBox'tan ölçü eklenir; yoksa tarayıcılar 0 ya da 300x150 sayar
    return f.text().then(function (m) {
      var d = new DOMParser().parseFromString(m, 'image/svg+xml'), k = d.documentElement;
      if (!k || k.nodeName.toLowerCase() !== 'svg') throw new Error('svg');
      var vb = (k.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number), w = parseFloat(k.getAttribute('width')), h = parseFloat(k.getAttribute('height'));
      var vw = vb.length === 4 && vb[2] > 0 ? vb[2] : 0, vh = vb.length === 4 && vb[3] > 0 ? vb[3] : 0;
      if (!(w > 0 && h > 0) || /%/.test((k.getAttribute('width') || '') + (k.getAttribute('height') || ''))) {
        if (vw && vh) { w = vw; h = vh; } else { w = w > 0 ? w : 1000; h = h > 0 ? h : 1000; }
      }
      if (!vw || !vh) k.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      k.setAttribute('width', w); k.setAttribute('height', h);
      if (!k.getAttribute('preserveAspectRatio')) k.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      return {blob: new Blob([new XMLSerializer().serializeToString(d)], {type: 'image/svg+xml'}), w: w, h: h};
    });
  }
  function resimAc(kaynak, tur, f, enBuyuk, svgOlcu) {
    return new Promise(function (ok, red) {
      var url = URL.createObjectURL(kaynak), im = new Image(), bitti = false;
      function hata() { if (bitti) return; bitti = true; URL.revokeObjectURL(url); red(new Error(GORSEL_HATA)); }
      im.onload = function () {
        try {
          var w = svgOlcu ? svgOlcu.w : im.naturalWidth, h = svgOlcu ? svgOlcu.h : im.naturalHeight;
          if (!w || !h) return hata();
          if (tur === 'dogrudan') { // asıl dosya olduğu gibi kullanılır (baskı kalitesi korunur), yalnızca önizleme küçültülür
            var sc = Math.min(1, enBuyuk / Math.max(w, h)), cv = D.createElement('canvas');
            cv.width = Math.max(1, Math.round(w * sc)); cv.height = Math.max(1, Math.round(h * sc)); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
            var png = /\.png$/i.test(f.name || '') || /png/i.test(f.type || ''), kucuk = cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.85);
            cv.width = cv.height = 0; bitti = true;
            return ok({url: url, kucuk: kucuk, oran: w / h, ad: f.name, px: {w: w, h: h}});
          }
          var o = olcuSinirla(w, h, tur === 'svg'), c2 = D.createElement('canvas');
          c2.width = o.w; c2.height = o.h; c2.getContext('2d').drawImage(im, 0, 0, o.w, o.h);
          bitti = true; URL.revokeObjectURL(url);
          tuvaldenGorsel(c2, f.name, w / h).then(ok, red);
        } catch (e) { hata(); }
      };
      im.onerror = hata;
      im.src = url;
    });
  }
  function gorselOku(f, enBuyuk) {
    if (!f) return Promise.reject(new Error(GORSEL_HATA));
    if (f.size > GORSEL_MB * 1048576) return Promise.reject(new Error(GORSEL_BUYUK));
    var tur = gorselTuru(f);
    if (!tur) return Promise.reject(new Error(GORSEL_HATA));
    if (tur === 'pdf') return pdfGorsel(f).catch(function () { throw new Error(GORSEL_HATA); });
    if (tur === 'svg') return svgHazirla(f).then(function (s) { return resimAc(s.blob, 'svg', f, enBuyuk, s); }).catch(function () { throw new Error(GORSEL_HATA); });
    return resimAc(f, tur, f, enBuyuk);
  }
  window.IPLGorselOku = gorselOku; window.IPLGorselKabul = GORSEL_KABUL; // kartvizit sayfasının kendi logo alanı da aynı okuyucuyu kullanır
  function yukleKutusu(tur, baslik, alt) {
    var v = S[tur];
    return '<label class="drop' + (v ? ' var' : '') + '"><input type="file" accept="' + GORSEL_KABUL + '" data-tg="' + tur + '"><b>' + (v ? esc(v.ad) + ' eklendi' : baslik) + '</b><span class="small">' + (v ? 'Değiştirmek için tıklayın' : alt) + '</span></label>';
  }
  function yukleBagla(kok, sonra) {
    kok.querySelectorAll('input[data-tg]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var tur = inp.getAttribute('data-tg');
        var dosya = inp.files[0]; inp.value = ''; // aynı dosya yeniden seçilebilsin
        gorselOku(dosya, 1400).then(function (g) { S[tur] = g; sonra(); }, function (e) { alert(e.message); });
      });
    });
  }

  // ---- C) Yapay zekâ: ölçüsünde boş beyaz bir alan + sohbet. Müşteri ne istediğini yazar, yapay zekâ doğrudan bu alana tasarlar;
  //      "şunu değiştir" diye devam eder, beğenince onaylar. Çift yönlü üründe "Ön yüz / Arka yüz" sekmeleri.
  // Sayfa hesaplama penceresinin içinde açıldıysa (iframe) yükseklik pencereninkinden alınır; yoksa tuval aşırı büyür
  function ekranH() { try { return (window.top || window).innerHeight || innerHeight; } catch (e) { return innerHeight; } }
  function yukleniyor(m) { return '<div class="tyuk"><i></i>' + m + '</div>'; }
  var Y = {aktif: 'on', on: [], arka: [], sohbet: [], bekliyor: false, hata: ''};  // on/arka: tasarım geçmişi (son eleman güncel)
  // Sayfa yanlışlıkla yenilenirse tasarım kaybolmasın (yalnızca bu sekmede, ölçüyle birlikte)
  function yAnahtar() { return 'ipl-tasarim-y-' + KOD + '-' + JSON.stringify(olcu()); }
  // Tasarım kalmadıysa ("Baştan başla") kayıt tamamen silinir; boş kayıt yüklenmez (yoksa aiCiz ↔ yYukle sonsuz döngüye girip sayfayı donduruyordu)
  function ySakla() { try { if (!Y.on.length && !Y.arka.length) { sessionStorage.removeItem(yAnahtar()); return; } sessionStorage.setItem(yAnahtar(), JSON.stringify({aktif: Y.aktif, on: Y.on.slice(-10), arka: Y.arka.slice(-10), sohbet: Y.sohbet.slice(-40), istek: S.istek})); } catch (e) {} }
  function yYukle() { try { var k = JSON.parse(sessionStorage.getItem(yAnahtar()) || 'null'); if (k && ((k.on || []).length || (k.arka || []).length) && !Y.on.length && !Y.arka.length) { Y.aktif = k.aktif || 'on'; Y.on = k.on || []; Y.arka = k.arka || []; Y.sohbet = k.sohbet || []; S.istek = k.istek || ''; return true; } } catch (e) {} return false; }
  function guncel(y) { var g = Y[y || Y.aktif]; return g.length ? g[g.length - 1] : null; }
  function bos(o) { // boş beyaz alan
    var W = o.G * 10, H = o.Y * 10;
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg"><rect width="' + W + '" height="' + H + '" fill="#FFFFFF"/></svg>';
  }
  function aiCiz() {
    sonOlcu = JSON.stringify(olcu());
    var p = $('tAi'), o = olcu(), ornek = ORNEK[KOD] || ORNEK['afis-baski'], h = [];
    if (!o) { p.innerHTML = olcuSecici(STD[KOD] ? 'Bir ölçü seçin ya da yukarıya kendi ölçünüzü yazın. Hemen o ölçüde boş bir alan çıkar.' : 'Önce yukarıdan ölçüyü (genişlik ve yükseklik) girin. Hemen o ölçüde boş bir alan çıkar.'); olcuBagla(p, aiCiz); return; }
    if (yYukle()) { T.hazirla(Y.on.concat(Y.arka)).then(aiCiz); }
    var olcuMetin = o.G < 300 ? o.G.toLocaleString('tr-TR') + ' × ' + o.Y.toLocaleString('tr-TR') + ' mm' : (o.G / 10).toLocaleString('tr-TR') + ' × ' + (o.Y / 10).toLocaleString('tr-TR') + ' cm';
    if (S.onayli) {
      var r = onizle(S.onayli.duzen, S.onayli.olcu);
      p.innerHTML = '<div class="tbuyuk tonay"><div>' + r.svg + '</div><div class="tsag"><div class="msg ok">Tasarımınız onaylandı. Siparişinizle birlikte bize ulaşır.</div>' +
        '<p class="small" style="margin:0">Önizlemedeki filigran yalnızca ekranda görünür. Ödemeniz alındıktan sonra tasarımınız filigransız basılır.</p>' +
        '<div class="tsatir"><button type="button" class="tbtn ghost" id="tDuzenle">Tasarıma geri dön</button></div></div></div>';
      $('tDuzenle').onclick = function () { S.onayli = null; dosyaTemizle(); aiCiz(); };
      return;
    }
    var ciftMi = cift(), d = guncel(), r2 = d ? T.svg(d, sec(o, {filigran: true})) : null;
    h.push('<div class="tai">');
    if (ciftMi) h.push('<div class="tadim">' + ['on', 'arka'].map(function (y) {
      return '<button type="button" class="tsekme' + (Y.aktif === y ? ' on' : '') + '" data-yuz="' + y + '">' + (y === 'on' ? 'Ön yüz' : 'Arka yüz') + (guncel(y) ? ' ✓' : '') + '</button>';
    }).join('') + '</div>');
    // tuval: ölçüsünde beyaz alan ya da güncel tasarım
    h.push('<div class="ttuval"><div class="ttuval-ic" id="tTuval" title="Büyütmek için dokunun" style="width:min(100%, ' + Math.round(ekranH() * (matchMedia('(max-width:700px)').matches ? 0.5 : 0.58) * o.G / o.Y) + 'px)">' + (d ? r2.svg : bos(o) + '<span class="ttuval-bos">Tasarımınız burada görünecek</span>') + '</div><p class="small" style="margin:6px 0 0;text-align:center"><bdi dir="ltr">' + olcuMetin + '</bdi>' + (ciftMi ? ' · ' + (Y.aktif === 'on' ? 'Ön yüz' : 'Arka yüz') : '') + '</p>' + (DTF && d ? '<p class="small" style="margin:6px 0 0;text-align:center">' + 'Zeminsiz basılır; damalı alan baskıda boştur. Beyaz alanlar beyaz mürekkeple basılır.' + ' <button type="button" class="tlink" id="tDama">' + (koyuDama ? 'Açık zeminde göster' : 'Koyu zeminde göster') + '</button></p>' : '') + '</div>');
    if (d && (r2.cakisan || r2.tasan)) h.push('<div class="msg warn">' + (r2.cakisan ? 'Bazı yazılar üst üste biniyor.' : 'Bazı yazılar kenara çok yakın.') + ' <button type="button" class="tlink" id="tOto">Otomatik düzelt</button></div>');
    // sohbet geçmişi (bu yüz için)
    var mesajlar = Y.sohbet.filter(function (m) { return m.yuz === Y.aktif && m.kim === 'siz'; });
    if (mesajlar.length) h.push('<p class="thak">İstekleriniz:</p><div class="tsohbet" id="tSohbet">' + mesajlar.map(function (m) { return '<p class="' + m.kim + '">' + esc(m.metin) + '</p>'; }).join('') + '</div>');
    if (Y.hata) h.push('<div class="msg bad">' + esc(Y.hata) + '</div>');
    if (Y.bekliyor) h.push(yukleniyor((d ? 'Değişiklik yapılıyor…' : 'Tasarım hazırlanıyor…') + ' <span id="tSure" dir="ltr"></span>') + '<p class="thak">' + 'Genellikle 15–40 saniye sürer. Lütfen sayfayı kapatmayın.' + '</p>');
    else {
      var ipucu = d ? 'Ne değişsin? Örnek: Başlığı büyüt, zemini lacivert yap, telefonu en alta al' :
        (Y.aktif === 'arka' ? 'Arka yüzde ne olsun? Örnek: Ortada büyük logo, altında web adresi' : 'Ne yazılsın, nasıl görünsün? Firma adı, telefon, renk…');
      h.push('<div class="tyaz"><textarea id="tMesaj" maxlength="1500" rows="2" placeholder="' + esc(ipucu) + '"></textarea><button type="button" class="tbtn' + (d ? ' ghost' : '') + '" id="tGonder">' + (d ? 'Değiştir' : 'Tasarla') + '</button></div>');
      if (!d && Y.aktif === 'on') h.push('<p class="thak">Örnekler (dokunun, sonra kendinize göre değiştirin):</p><div class="torn">' + ornek.map(function (x, i) { return '<button type="button" data-i="' + i + '">' + esc(x) + '</button>'; }).join('') + '</div>');
      h.push('<div class="taraclar">' + yukleDugme('logo', 'Logo ekle') + (FOTO_UYGUN ? yukleDugme('foto', 'Fotoğraf ekle') : '') +
        (Y[Y.aktif].length > 1 ? '<button type="button" class="tlink" id="tGeri">Geri al</button>' : '') +
        (d ? '<button type="button" class="tlink" id="tSifir">' + (Y.silOnay ? 'Emin misiniz? Evet, tasarımı sil' : 'Baştan başla') + '</button>' : '') + '</div>');
    }
    if (d) h.push('<p class="thak">Kalan değişiklik hakkı: ' + Math.max(0, DEGISIKLIK_HAKKI - S.degisiklik) + '</p>');
    // onay
    function binen(y) { var g = guncel(y); return !!(g && T.svg(g, sec(o, {})).cakisan); }
    var eksikArka = ciftMi && !guncel('arka'), hazir = !!guncel('on') && !binen('on') && !(ciftMi && binen('arka')) && !Y.bekliyor;
    function neden() { return '<p class="tneden">' + (Y.bekliyor ? 'Tasarım hazırlanırken bekleyin.' : 'Onaylamadan önce üst üste binen yazıları düzeltin (“Otomatik düzelt”e basın).') + '</p>'; }
    if (guncel('on')) {
      if (eksikArka && Y.aktif === 'on') h.push('<button type="button" class="tbtn tonaybtn" id="tArkaya"' + (hazir ? '' : ' disabled') + '>Ön yüz bitti, arka yüze geç</button>' + (hazir ? '' : neden()));
      else if (eksikArka) h.push('<button type="button" class="tlink" id="tArkaBos">Arka yüz düz renk olsun</button>');
      else {
        var digerYuz = Y.aktif === 'on' ? 'arka' : 'on';
        var digerUyari = ciftMi && binen(digerYuz);
        if (digerUyari) h.push('<div class="msg warn">' + (digerYuz === 'on' ? 'Ön yüzde üst üste binen yazılar var.' : 'Arka yüzde üst üste binen yazılar var.') + ' <button type="button" class="tlink" data-yuz="' + digerYuz + '">' + (digerYuz === 'on' ? 'Ön yüze geçin' : 'Arka yüze geçin') + '</button> ' + 've “Otomatik düzelt”e basın.' + '</div>');
        h.push('<button type="button" class="tbtn tonaybtn" id="tOnay"' + (hazir ? '' : ' disabled') + '>Tasarım bitti, onayla</button>' + (hazir || digerUyari ? '' : neden()));
      }
    }
    h.push('<p class="small" style="margin:0">Tasarım ücretsizdir; yalnızca baskıyı ödersiniz. Önizlemede filigran vardır, ödemeden sonra filigransız basılır. Bilinen marka logoları ve başkasına ait tasarımlar kullanılamaz.</p></div>');
    p.innerHTML = h.join('');
    var ms = $('tMesaj');
    if (ms) ms.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); gonder(); } });
    if ($('tGonder')) $('tGonder').onclick = function () { gonder(); };
    p.querySelectorAll('.torn button').forEach(function (b) { b.onclick = function () { ms.value = ornek[+b.getAttribute('data-i')]; ms.focus(); }; });
    p.querySelectorAll('[data-yuz]').forEach(function (b) { b.onclick = function () { Y.aktif = b.getAttribute('data-yuz'); Y.hata = ''; aiCiz(); }; });
    yukleBagla(p, function () { aiCiz(); });
    if ($('tGeri')) $('tGeri').onclick = function () { Y[Y.aktif].pop(); Y.silOnay = false; ySakla(); aiCiz(); };
    if ($('tSifir')) $('tSifir').onclick = function () {
      if (!Y.silOnay) { Y.silOnay = true; aiCiz(); return; }
      Y.silOnay = false; Y[Y.aktif] = []; Y.sohbet = Y.sohbet.filter(function (m) { return m.yuz !== Y.aktif; }); ySakla(); aiCiz();
    };
    var sh = $('tSohbet'); if (sh) sh.scrollTop = sh.scrollHeight;
    if ($('tTuval')) $('tTuval').onclick = function () {
      // hesaplama penceresinin içindeysek büyük görünüm üst sayfada açılır (iframe çok uzun olduğundan ortalanamaz)
      var UD = D; try { if (window.top !== window && window.top.document) UD = window.top.document; } catch (e) {}
      var b = UD.createElement('div'); b.className = 'tbuyut';
      b.setAttribute('style', 'position:fixed;inset:0;z-index:2147483000;background:rgba(20,20,20,.88);display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out');
      b.innerHTML = this.querySelector('svg').outerHTML; var sv = b.querySelector('svg'); sv.removeAttribute('width'); sv.removeAttribute('height');
      sv.setAttribute('style', 'max-width:100%;max-height:100%;width:auto;height:100%;background:#fff;box-shadow:0 10px 40px rgba(0,0,0,.4)');
      function kapa(e) { if (!e || e.type === 'click' || e.key === 'Escape') { b.remove(); UD.removeEventListener('keydown', kapa, true); D.removeEventListener('keydown', kapa, true); if (e && e.stopPropagation) e.stopPropagation(); } }
      b.onclick = kapa; UD.addEventListener('keydown', kapa, true); D.addEventListener('keydown', kapa, true); UD.body.appendChild(b);
    };
    if ($('tDama')) $('tDama').onclick = function () { koyuDama = !koyuDama; aiCiz(); };
    if ($('tOto')) $('tOto').onclick = function () { gonder(OTO_DUZELT, true); };
    if ($('tArkaya')) $('tArkaya').onclick = function () { Y.aktif = 'arka'; aiCiz(); var m = $('tMesaj'); if (m) m.focus(); };
    if ($('tArkaBos')) $('tArkaBos').onclick = function () { var on = guncel('on'); Y.arka.push({zemin: on.zemin, ogeler: []}); ySakla(); aiCiz(); };
    if ($('tOnay')) $('tOnay').onclick = function () {
      var on = guncel('on'), son = {zemin: on.zemin, ogeler: on.ogeler, ad: on.ad};
      if (cift() && guncel('arka')) son.arka = {zemin: guncel('arka').zemin, ogeler: guncel('arka').ogeler};
      S.olcu = o; onayla(son, o);
    };
  }
  function yukleDugme(tur, ad) {
    var v = S[tur];
    return '<label class="tyukle"><input type="file" accept="' + GORSEL_KABUL + '" data-tg="' + tur + '" hidden>' + (v ? '✓ ' + esc(v.ad.length > 18 ? v.ad.slice(0, 16) + '…' : v.ad) : '+ ' + ad) + '</label>';
  }
  // Sunucu hata kodlarının müşteriye görünen metni (sayfanın diline çevrilir)
  var HATA = {
    'kapali': 'Yapay zekâ ile tasarım şu an kapalı. Tasarımınızı WhatsApp\'tan (+90 532 523 73 64) birlikte hazırlayalım.',
    'gecersiz': 'Tasarım hazırlanamadı. Lütfen tekrar deneyin.',
    'onyuz': 'Önce ön yüzü onaylayın.',
    'kisa': 'Ne tasarlamak istediğinizi birkaç kelimeyle yazın.',
    'taslak-yok': 'Değiştirilecek tasarım bulunamadı. Lütfen tekrar deneyin.',
    'gunluk': 'Bugünkü yapay zekâ tasarım hakkınız doldu. Yarın devam edebilir ya da WhatsApp\'tan (+90 532 523 73 64) bize yazabilirsiniz; tasarımı birlikte tamamlayalım.',
    'yogun': 'Yapay zekâ tasarım şu an çok yoğun. Tasarımınızı WhatsApp\'tan (+90 532 523 73 64) birlikte hazırlayalım.',
    'hazirlanamadi': 'Tasarım hazırlanamadı. Lütfen biraz sonra tekrar deneyin.',
    'uygun-degil': 'Bu isteği tasarlayamıyoruz. Lütfen isteğinizi değiştirip tekrar deneyin.',
    'acik-yaz': 'Tasarım hazırlanamadı. İsteğinizi biraz daha açık yazıp tekrar deneyin.'
  };
  // uzaktan okunan işler (afiş, branda, mesh…) için yazı boyu denetimi; küçük basılan işlerde uygulanmaz
  var KUCUK_IS = /^(kartvizit|davetiye|sticker|soguk-dtf|sicak-dtf|duvar)/.test(KOD);
  var OTO_BUYUT = 'Uzaktan okunacak yazılar büyüsün: telefon en büyük yazının en az %50 boyutunda, slogan ve alt başlık en az %35 boyutunda olsun; gerekirse uzun yazıyı iki satıra böl. ';
  var OTO_DUZELT = 'Yazılar birbirinin üstüne binmesin; hiçbir şekil yazıların üstüne binmesin ya da yazıyı kesmesin (yazıyı şeklin tamamen içine al ya da şekli yazıdan ayır); yazı ile şekil arasında yazı boyunun en az %10 kadar boşluk olsun; her şey kenarlardan güvenli uzaklıkta dursun. Bunun dışında hiçbir şeyi değiştirme.';
  var ZAMAN_SINIRI = 90000; // 90 sn içinde cevap gelmezse istek kesilir, müşteri tekrar deneyebilir
  function istek(veri) {
    var ac = window.AbortController ? new AbortController() : null, zs = ac ? setTimeout(function () { ac.abort(); }, ZAMAN_SINIRI) : 0;
    return fetch(API, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(veri), signal: ac ? ac.signal : undefined})
      .then(function (r) { clearTimeout(zs); return r; }, function (e) { clearTimeout(zs); throw new Error(e && e.name === 'AbortError' ? 'Tasarım zamanında hazırlanamadı. Lütfen tekrar deneyin ya da WhatsApp\'tan (+90 532 523 73 64) bize yazın.' : 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.'); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !(j.taslaklar && j.taslaklar.length)) throw new Error(HATA[j.kod] || (window.IPL_DIL && window.IPL_DIL !== 'tr' ? HATA['hazirlanamadi'] : j.message) || 'Tasarım hazırlanamadı. Lütfen tekrar deneyin.'); return j; }); });
  }
  function temelVeri(o) {
    return {urun: KOD, tek: true, genislik: o.G, yukseklik: o.Y, istek: S.istek, gorseller: {logo: !!S.logo, foto: !!S.foto, logoOran: S.logo ? S.logo.oran : 1, fotoOran: S.foto ? S.foto.oran : 1}};
  }
  // Müşterinin mesajı: alan boşsa ilk tasarım, doluysa değişiklik
  function gonder(oto, ucretsiz) {
    var o = olcu(); if (!o || Y.bekliyor) return;
    var t = oto || (($('tMesaj') || {}).value || '').trim();
    if (t.length < 2) { Y.hata = 'Ne istediğinizi birkaç kelimeyle yazın.'; return aiCiz(); }
    if (!ucretsiz && S.degisiklik >= DEGISIKLIK_HAKKI) { Y.hata = 'Değişiklik hakkınız doldu. Tasarımı onaylayabilir ya da WhatsApp\'tan bize yazabilirsiniz.'; return aiCiz(); }
    var yuz = Y.aktif, d = guncel(yuz), v;
    if (yuz === 'on' && !d) S.istek = t;
    v = temelVeri(o);
    if (!S.istek) v.istek = t;
    if (d) { v.onceki = d; v.degisiklik = t; }
    if (yuz === 'arka') { v.arkaYuz = true; v.on = guncel('on'); if (!d) v.arkaIstek = t; }
    if (!oto) Y.sohbet.push({kim: 'siz', metin: t, yuz: yuz});
    Y.bekliyor = true; Y.hata = ''; Y.silOnay = false; aiCiz();
    var bas = Date.now(), saat = setInterval(function () { var e = $('tSure'); if (!Y.bekliyor) return clearInterval(saat); if (e) { var sn = Math.round((Date.now() - bas) / 1000); e.textContent = Math.floor(sn / 60) + ':' + ('0' + sn % 60).slice(-2); } }, 1000); // süre dilden bağımsız 0:12 biçiminde
    // Gelen tasarım sitenin kendi ölçüsüyle denetlenir; yazı/şekil çakışması ya da kenara taşma varsa müşteri görmeden
    // bir kez ücretsiz otomatik düzeltme istenir (hak düşmez). Düzeltme başarısız olursa ilk tasarım gösterilir.
    // sorun sayısı: yazı–yazı, kenar taşması, şekil–yazı, uzaktan okunacak işte fazla küçük kalan yazı
    function denetle(dd) { var r = T.svg(dd, sec(o, {})); return (r.cakisan ? 1 : 0) + (r.sikisik ? 1 : 0) + (r.tasan ? 1 : 0) + (r.sekilCakisan ? 1 : 0) + (kucukMu(r) ? 1 : 0); }
    function kucukMu(r) { return !KUCUK_IS && (r.kucukOran < 0.3 || r.telefonOran < 0.45); }
    istek(v).then(function (j) {
      return T.hazirla(j.taslaklar).then(function () {
        var dd = j.taslaklar[0];
        if (oto) return dd;
        // en fazla iki otomatik düzeltme; ikincisi yalnızca ilk düzeltme yetmediyse ve bekleme 35 saniyeyi geçmediyse
        function duzelt(dd, kalan) {
          var p = denetle(dd); if (!p || !kalan || Date.now() - bas > 35000) return dd;
          var v2 = temelVeri(o); v2.onceki = dd; var rr = T.svg(dd, sec(o, {})); v2.degisiklik = (rr.neden && rr.neden.length ? rr.neden.slice(0, 4).join('; ') + '. ' : '') + (kucukMu(rr) ? OTO_BUYUT : '') + OTO_DUZELT;
          if (yuz === 'arka') { v2.arkaYuz = true; v2.on = guncel('on'); }
          return istek(v2).then(function (j2) {
            return T.hazirla(j2.taslaklar).then(function () { var y = j2.taslaklar[0]; return denetle(y) > p ? dd : duzelt(y, kalan - 1); });
          }, function () { return dd; });
        }
        return duzelt(dd, 2);
      }).then(function (dd) {
        Y.bekliyor = false; if (!ucretsiz) { S.degisiklik++; sayacSakla(); }
        Y[yuz].push(dd); ySakla();
        aiCiz();
      });
    }).catch(function (e) { Y.bekliyor = false; Y.hata = e.message; aiCiz(); });
  }

  // ---- B) Hazır şablon: kısa form + 6 farklı karakterde şablon × renk paleti, aynı motorla
  var PALET = [['#0F2A44', '#E8B04B', '#FFFFFF'], ['#1E5B45', '#FAF2E6', '#C9A24A'], ['#111111', '#FFFFFF', '#D9772B'], ['#7A1F2B', '#FAF2E6', '#111111'], ['#2F6FB0', '#FFFFFF', '#0F2A44'], ['#4C6551', '#FAF2E6', '#B08A3E']];
  var SFONT = [['Montserrat', 'Modern'], ['Playfair Display', 'Zarif'], ['Oswald', 'Güçlü'], ['Poppins', 'Yumuşak']];
  var SF = {baslik: '', alt: '', bilgi: '', palet: 0, secili: 0, font: 'Montserrat', boy: 1};
  function parlak(h) { var r = parseInt(h.substr(1, 2), 16), g = parseInt(h.substr(3, 2), 16), b = parseInt(h.substr(5, 2), 16); return (r * 299 + g * 587 + b * 114) / 1000; }
  function zit(zemin, tercih) { // zemin üzerinde okunur yazı rengi: tercih yeterince zıtsa o, değilse siyah/beyaz
    return Math.abs(parlak(zemin) - parlak(tercih)) > 110 ? tercih : (parlak(zemin) > 140 ? '#111111' : '#FFFFFF');
  }
  function sablonlar(o, f) {
    var G = o.G, Y = o.Y, m = Math.min(G, Y), gv = guvenli(o), ek = guvenliEk(o), gUst = ek.guvenliUst || gv, gAlt = ek.guvenliAlt || gv;
    var p = PALET[f.palet], dik = Y > G * 1.2, tek = KOD === 'folyo-yazi-kesim', k = [0.8, 1, 1.22][f.boy];
    var b = f.baslik || 'Başlığınız', a = f.alt || '', bi = f.bilgi || '', W = G - 2 * gv;
    var bb = Math.min(m * 0.22, G * 0.9 / Math.max(4, b.length) * 1.7) * k, ab = bb * 0.45, ib = bb * 0.36;
    var Yi = Y - gUst - gAlt, ust = gUst + Yi * (dik ? 0.25 : 0.38), alt = Y - gAlt - ib * 0.4;
    function y(t, yy, boy, renk, font, kalin, zemin, gw) { return t ? {tur: 'yazi', metin: t, x: G / 2, y: yy, boyut: boy, font: font || f.font, kalin: kalin !== false, renk: zemin ? zit(zemin, renk) : renk, hiza: 'orta', genislik: gw || W} : null; }
    function dz(ad, zemin, og) { return {ad: ad, zemin: tek ? '#FFFFFF' : zemin, ogeler: og.filter(Boolean).map(function (x) { if (tek && x.renk) x.renk = '#111111'; return x; })}; }
    var acik = p[1] === '#FFFFFF' ? '#FAF2E6' : p[1];
    var L = [
      dz('Sade ve kurumsal', '#FFFFFF', [y(b, ust, bb, p[0], null, true, '#FFFFFF'), y(a, ust + bb * 0.95, ab, '#4C6551', null, false), {tur: 'cizgi', x1: G * 0.35, y1: ust + bb * 1.45, x2: G * 0.65, y2: ust + bb * 1.45, renk: p[0], kalinlik: Math.max(0.3, m * 0.006)}, y(bi, alt, ib, p[0], null, false, '#FFFFFF')]),
      dz('Üst bant', '#FFFFFF', [tek ? null : {tur: 'kutu', x: 0, y: 0, w: G, h: gUst + Yi * (dik ? 0.34 : 0.5), renk: p[0]}, y(b, gUst + Yi * (dik ? 0.2 : 0.3), bb, '#FFFFFF', null, true, p[0]), y(a, gUst + Yi * (dik ? 0.5 : 0.7), ab, p[0], null, false, '#FFFFFF'), y(bi, alt, ib, '#4C6551', null, false)]),
      dz('Koyu ve iddialı', p[0], [y(b, ust, bb * 1.08, p[1], null, true, p[0]), y(a, ust + bb * 1.05, ab, p[2], null, false, p[0]), y(bi, alt, ib, '#FFFFFF', null, false, p[0])]),
      dz('Zarif çerçeve', acik, [{tur: 'cerceve', x: gv, y: gUst, w: G - 2 * gv, h: Y - gUst - gAlt, renk: p[0], kalinlik: Math.max(0.5, m * 0.01), yaricap: 0}, {tur: 'cerceve', x: gv + m * 0.02, y: gUst + m * 0.02, w: G - 2 * gv - m * 0.04, h: Y - gUst - gAlt - m * 0.04, renk: p[0], kalinlik: Math.max(0.2, m * 0.003), yaricap: 0},
        y(b, gUst + Yi / 2 - bb * 0.1, bb * 0.9, p[0], f.font === 'Montserrat' ? 'Playfair Display' : null, true, acik, W - m * 0.12), y(a, gUst + Yi / 2 + bb * 0.75, ab, '#4C6551', null, false, null, W - m * 0.12), y(bi, Y - gAlt - m * 0.06, ib, p[0], null, false, acik, W - m * 0.12)]),
      dz('Renkli şerit', '#FFFFFF', [tek ? null : (dik ? {tur: 'kutu', x: 0, y: Y - gAlt - Yi * 0.2, w: G, h: gAlt + Yi * 0.2, renk: p[0]} : {tur: 'kutu', x: 0, y: 0, w: G * 0.1, h: Y, renk: p[0]}),
        y(b, ust, bb, '#111111'), y(a, ust + bb * 0.95, ab, p[0], null, false, '#FFFFFF'), y(bi, dik ? Y - gAlt - Yi * 0.08 : alt, ib, dik && !tek ? '#FFFFFF' : '#4C6551', null, false, dik && !tek ? p[0] : '#FFFFFF')]),
      dz('Kampanya', acik, [tek ? null : {tur: 'daire', cx: G / 2, cy: gUst + Yi * (dik ? 0.3 : 0.36), r: Math.min(G * 0.4, Yi * (dik ? 0.24 : 0.3)), renk: p[0]}, y(b, gUst + Yi * (dik ? 0.3 : 0.36) + bb * 0.3, bb * 0.8, '#FFFFFF', null, true, p[0], Math.min(W, 2 * Math.min(G * 0.4, Yi * (dik ? 0.24 : 0.3)) * 0.85)),
        y(a, gUst + Yi * (dik ? 0.66 : 0.88), ab, p[0], null, true, acik), y(bi, alt, ib, '#4C6551', null, false)])
    ];
    if (S.logo) L.forEach(function (d) { var lh = m * 0.12, lw = Math.min(G * 0.3, lh * S.logo.oran); d.ogeler.push({tur: 'gorsel', kaynak: 'logo', x: G / 2 - lw / 2, y: gUst + m * 0.02, w: lw, h: lh}); });
    return L;
  }
  function sablonCiz() {
    sonOlcu = JSON.stringify(olcu());
    var p = $('tSablon'), o = olcu();
    if (!o) { p.innerHTML = olcuSecici(STD[KOD] ? 'Bir ölçü seçin ya da yukarıya kendi ölçünüzü yazın.' : 'Şablonları görmek için önce yukarıdan ölçüyü (genişlik ve yükseklik) girin.'); olcuBagla(p, sablonCiz); return; }
    if (S.onayli) {
      var r = onizle(S.onayli.duzen, S.onayli.olcu);
      p.innerHTML = '<div class="tbuyuk tonay"><div>' + r.svg + '</div><div class="tsag"><div class="msg ok">Tasarımınız hazır. Siparişinizle birlikte bize ulaşır.</div><p class="small" style="margin:0">Filigran yalnızca ekranda görünür; ödemeden sonra tasarımınız filigransız basılır.</p><div class="tsatir"><button type="button" class="tbtn ghost" id="tSDuz">Tasarımı değiştir</button></div></div></div>';
      $('tSDuz').onclick = function () { S.onayli = null; dosyaTemizle(); sablonCiz(); };
      return;
    }
    p.innerHTML = '<div class="tai"><div class="tform"><label class="gen">Başlık (en büyük yazı)<input id="sfB" maxlength="60" value="' + esc(SF.baslik) + '" placeholder="ör. Moda Kahve"></label>' +
      '<label>Alt yazı (isteğe bağlı)<input id="sfA" maxlength="80" value="' + esc(SF.alt) + '" placeholder="ör. Taze kahve, ev yapımı tatlılar"></label>' +
      '<label>Bilgi satırı (isteğe bağlı)<input id="sfI" maxlength="80" value="' + esc(SF.bilgi) + '" placeholder="ör. 0532 000 00 00 · Kadıköy"></label></div>' +
      '<div class="tsatir" style="gap:22px;align-items:flex-start">' +
      (KOD === 'folyo-yazi-kesim' ? '' : '<div><p class="small" style="margin:0 0 6px">Renk</p><div class="tpal">' + PALET.map(function (pl, i) { return '<label><input type="radio" name="sfP" value="' + i + '"' + (i === SF.palet ? ' checked' : '') + '><span>' + pl.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span></label>'; }).join('') + '</div></div>') +
      '<div><p class="small" style="margin:0 0 6px">Yazı tipi</p><div class="tpal">' + SFONT.map(function (fn) { return '<label><input type="radio" name="sfF" value="' + fn[0] + '"' + (fn[0] === SF.font ? ' checked' : '') + '><span style="width:auto;padding:4px 10px;align-items:center;border-color:var(--line);font-family:\'' + fn[0] + '\'">' + fn[1] + '</span></label>'; }).join('') + '</div></div>' +
      '<div><p class="small" style="margin:0 0 6px">Yazı boyu</p><div class="tpal">' + ['Küçük', 'Normal', 'Büyük'].map(function (t, i) { return '<label><input type="radio" name="sfY" value="' + i + '"' + (i === SF.boy ? ' checked' : '') + '><span style="width:auto;padding:4px 10px;align-items:center;border-color:var(--line)">' + t + '</span></label>'; }).join('') + '</div></div></div>' +
      '<div class="tek">' + yukleKutusu('logo', 'Logonuz varsa ekleyin', 'İsteğe bağlı · PNG, JPG, SVG veya PDF') + '</div>' +
      '<div class="tgrid" id="sfGrid"></div><div class="tsablonbuyuk" id="sfBuyuk"></div><button type="button" class="tbtn" id="sfOnay">Bu şablonla devam et</button>' +
      '<p class="small" style="margin:0">Önizlemede filigran vardır; ödemeden sonra tasarımınız filigransız basılır.</p></div>';
    function grid() {
      var L2 = sablonlar(o, SF);
      $('sfGrid').innerHTML = L2.map(function (d, i) { return '<div class="tkart' + (i === SF.secili ? ' on' : '') + '" data-i="' + i + '">' + onizle(d, o).svg + '<small>' + (i + 1) + '. ' + d.ad + '</small></div>'; }).join('');
      $('sfGrid').querySelectorAll('.tkart').forEach(function (k) { k.onclick = function () { SF.secili = +k.getAttribute('data-i'); grid(); }; });
      var rb = onizle(L2[SF.secili], o);
      $('sfBuyuk').innerHTML = '<p class="small" style="margin:0 0 6px">Seçili şablon: <b>' + (SF.secili + 1) + '. ' + L2[SF.secili].ad + '</b></p>' + rb.svg +
        (rb.tasan ? '<div class="msg warn">Yazı kenara çok yakın. Yazı boyunu “Küçük” yapın ya da yazıyı kısaltın.</div>' : '') + (rb.cakisan ? '<div class="msg warn">Yazılar üst üste biniyor. Yazı boyunu “Küçük” yapın ya da yazıyı kısaltın.</div>' : '');
    }
    var L = sablonlar(o, SF);
    T.hazirla(L.concat(SFONT.map(function (fn) { return {ogeler: [{tur: 'yazi', font: fn[0], kalin: true}, {tur: 'yazi', font: fn[0], kalin: false}]}; }))).then(grid); grid();
    [['sfB', 'baslik'], ['sfA', 'alt'], ['sfI', 'bilgi']].forEach(function (x) { $(x[0]).addEventListener('input', function (e) { SF[x[1]] = e.target.value; e.target.removeAttribute('aria-invalid'); grid(); }); });
    p.querySelectorAll('input[name=sfP]').forEach(function (r) { r.addEventListener('change', function () { SF.palet = +r.value; grid(); }); });
    p.querySelectorAll('input[name=sfF]').forEach(function (r) { r.addEventListener('change', function () { SF.font = r.value; grid(); }); });
    p.querySelectorAll('input[name=sfY]').forEach(function (r) { r.addEventListener('change', function () { SF.boy = +r.value; grid(); }); });
    yukleBagla(p, sablonCiz);
    $('sfOnay').onclick = function () { if (!SF.baslik.trim()) { $('sfB').focus(); $('sfB').setAttribute('aria-invalid', 'true'); return; } onayla(sablonlar(o, SF)[SF.secili], o); };
  }

  // Ölçü değişince açık panel yenilenir
  var sonOlcu = '';
  D.querySelectorAll('input[name=yon]').forEach(function (r) { r.addEventListener('change', function () { // tek/çift yön değişti
    if (S.mod !== 'ai') return;
    if (cift() && S.onayli && !S.onayli.duzen.arka) { S.onayli = null; dosyaTemizle(); Y.aktif = 'arka'; } // ön yüz hazır, arka yüze geç
    if (!cift()) Y.aktif = 'on';
    aiCiz();
  }); });
  ['en', 'boy'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('change', function () {
    var o = JSON.stringify(olcu()); if (o === sonOlcu) return; sonOlcu = o; // aynı ölçüde yeniden çizme (tıklamayı yutmasın)
    // ölçü değişti: eski onay geçersiz; o ölçüdeki tasarım saklı kalır (geri dönülürse gelir), yeni ölçüde boş alandan başlanır
    if (S.onayli && o !== JSON.stringify(S.onayli.olcu)) { S.onayli = null; dosyaTemizle(); }
    Y.on = []; Y.arka = []; Y.sohbet = []; Y.aktif = 'on'; Y.silOnay = false;
    if (S.mod === 'ai') aiCiz(); if (S.mod === 'sablon') sablonCiz();
  }); });
  T.hazirla([]);
})();
