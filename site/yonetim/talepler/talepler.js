/* Yönetim: sipariş talepleri listesi. Müşteri girdileri textContent ile yazılır (HTML olarak işlenmez). */
(function () {
  var liste = document.getElementById('liste'), m = document.getElementById('mesaj'), gk = document.getElementById('google');
  var DOSYA = { yok: 'Dosya yok', yukleniyor: 'Dosya yükleniyor / tamamlanmadı', tamam: 'Dosya geldi', hata: 'DOSYA YÜKLENEMEDİ', baglanti: 'Dosya alınamadı (Drive bağlantısı yok)', kota: 'Dosya alınamadı (günlük kota doldu)' };
  function el(etiket, metin, stil) { var e = document.createElement(etiket); if (metin != null) e.textContent = metin; if (stil) e.style.cssText = stil; return e; }
  function bag(metin, href) { var a = el('a', metin, 'display:inline-block;margin:8px 8px 0 0;padding:8px 12px;border:1px solid #3E5843;border-radius:999px;color:#3E5843;text-decoration:none;font-size:14px'); a.href = href; if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
  var q = new URLSearchParams(location.search).get('google');
  var DONUS = { tamam: 'Google hesabı bağlandı. Talepler artık info@ adresine mail olarak gelecek, dosyalar Drive\'a yüklenecek.', hata: 'Google bağlantısı tamamlanamadı, tekrar deneyin.', 'yanlis-hesap': 'Yanlış hesap seçildi. Bağlarken info@istanbulprintlab.com hesabını seçin.' };
  function ciz(j) {
    gk.textContent = '';
    if (q && DONUS[q]) gk.appendChild(el('div', DONUS[q], 'font-weight:600;margin-bottom:6px;color:' + (q === 'tamam' ? '#3E5843' : '#B61D0F')));
    var go = j.google || {};
    var iyi = go.bagli && !go.calismiyor;
    gk.appendChild(el('div', iyi ? 'Google bağlı: ' + go.hesap + ' (mail + Drive çalışıyor' + (go.sonKontrol ? ' · son kontrol ' + new Date(go.sonKontrol).toLocaleString('tr-TR') : '') + ')'
      : go.calismiyor ? 'GOOGLE BAĞLANTISI KOPMUŞ (' + (go.ilkHata ? new Date(go.ilkHata).toLocaleString('tr-TR') + ' itibarıyla' : '') + ') — talepler kaydediliyor ve yedek kanaldan mail geliyor, ama müşteri dosyaları alınamıyor. Hemen aşağıdaki "Google bağlantısını yenile"ye basın. Sebep: ' + (go.hata || '-')
      : 'Google bağlı değil — talepler kaydediliyor ama MAİL GİTMİYOR ve dosya alınamıyor. ' + (go.neden || ''), 'color:' + (iyi ? '#3E5843' : '#B61D0F') + (iyi ? '' : ';font-weight:600')));
    var b = bag(go.bagli ? 'Google bağlantısını yenile' : 'info@ Google hesabını bağla', '/.netlify/functions/google-baglan'); gk.appendChild(b);
    TUM = j.talepler || [];
    filtreCiz();
    listeCiz();
  }
  // Sipariş akışı: ödenen siparişler mail ile gelir; ödenmeyenler burada "yarım kalan" olarak durur (mail gitmez).
  var DURUM = { odendi: ['ÖDENDİ', '#3E5843'], yarim: ['YARIM KALAN — ödenmedi (mail gitmedi)', '#B5651D'], sorunlu: ['Ödeme açılamadı — bize düştü, dönüş yapın', '#B61D0F'], talep: ['Teklif / sipariş talebi', '#6F8572'] };
  var FILTRE = [['hepsi', 'Hepsi'], ['odendi', 'Ödenen'], ['yarim', 'Yarım kalan'], ['talep', 'Teklif / talep'], ['bekleyen', 'Teslim edilmemiş ödenenler']], secili = 'hepsi', TUM = [], fk = null;
  function uyar(k, f) { return f === 'hepsi' || (f === 'talep' ? k.durum === 'talep' || k.durum === 'sorunlu' : f === 'bekleyen' ? k.durum === 'odendi' && !k.test && !(k.asama && k.asama.ad === 'teslim') : k.durum === f); }
  function filtreCiz() {
    if (!fk) { fk = el('div', null, 'margin:10px 0 12px;padding:0 16px;display:flex;flex-wrap:wrap;gap:6px'); liste.parentNode.insertBefore(fk, liste); }
    fk.textContent = '';
    FILTRE.forEach(function (f) {
      var n = TUM.filter(function (k) { return uyar(k, f[0]); }).length;
      var b = el('button', f[1] + ' (' + n + ')', 'padding:7px 12px;border-radius:999px;border:1px solid #3E5843;font-size:14px;cursor:pointer;' + (secili === f[0] ? 'background:#3E5843;color:#fff' : 'background:#fff;color:#3E5843'));
      b.type = 'button'; b.onclick = function () { secili = f[0]; filtreCiz(); listeCiz(); }; fk.appendChild(b);
    });
  }
  // Kalıcı silme iki adımlıdır: ilk dokunuş soruyu gösterir, ikincisi siler. Ödenmiş siparişte düğme yoktur (sunucu da reddeder).
  function silDugmesi(k) {
    var kap = el('div', null, 'margin-top:8px'), st = 'padding:8px 12px;border-radius:999px;font-size:14px;cursor:pointer;margin:0 8px 0 0;', b = el('button', 'Kaydı sil', st + 'border:1px solid #B61D0F;background:#fff;color:#B61D0F');
    b.type = 'button';
    b.onclick = function () {
      kap.textContent = '';
      kap.appendChild(el('div', k.no + ' (' + (k.ad || k.telefon || k.urunAd) + ') kalıcı olarak silinsin mi? Geri alınamaz.', 'font-size:14px;margin:0 0 6px'));
      var e = el('button', 'Evet, kalıcı sil', st + 'border:1px solid #B61D0F;background:#B61D0F;color:#fff'), v = el('button', 'Vazgeç', st + 'border:1px solid #3E5843;background:#fff;color:#3E5843');
      e.type = v.type = 'button'; v.onclick = function () { kap.textContent = ''; kap.appendChild(b); };
      e.onclick = function () {
        e.disabled = v.disabled = true; e.textContent = 'Siliniyor…';
        fetch('/.netlify/functions/talep-sil', { method: 'POST', credentials: 'same-origin', headers: { 'x-yonetim': '1', 'content-type': 'application/json' }, body: JSON.stringify({ no: k.no, onay: k.no }) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.message || 'Silinemedi.'); }); })
          .then(function () { TUM = TUM.filter(function (x) { return x.no !== k.no; }); filtreCiz(); listeCiz(); m.textContent = k.no + ' kalıcı olarak silindi.'; })
          .catch(function (x) { kap.textContent = ''; kap.appendChild(el('div', x.message, 'color:#B61D0F;font-size:14px;margin:0 0 6px')); kap.appendChild(b); });
      };
      kap.appendChild(e); kap.appendChild(v);
    };
    kap.appendChild(b); return kap;
  }
  // Siparişin aşaması: yalnız sizin takibiniz içindir, müşteriye mesaj gitmez. Aynı düğmeye tekrar basmak işareti kaldırır.
  var ASAMA = [['hazirlaniyor', 'Hazırlanıyor'], ['kargoda', 'Kargoda'], ['teslim', 'Teslim edildi']];
  function asamaKutusu(k) {
    var kap = el('div', null, 'margin-top:10px;border-top:1px solid #E4E6DF;padding-top:8px'), a = k.asama;
    var ad = a && ASAMA.filter(function (x) { return x[0] === a.ad; })[0];
    kap.appendChild(el('div', ad ? 'Aşama: ' + ad[1] + ' · ' + new Date(a.zaman).toLocaleString('tr-TR') : 'Aşama: işaretlenmedi', 'font-size:13px;font-weight:600;margin-bottom:6px'));
    function yaz(asama, kargo, b) {
      kap.querySelectorAll('button').forEach(function (x) { x.disabled = true; }); if (b) b.textContent = 'Kaydediliyor…';
      var g = { no: k.no, asama: asama }; if (kargo !== undefined) g.kargo = kargo;
      fetch('/.netlify/functions/talep-asama', { method: 'POST', credentials: 'same-origin', headers: { 'x-yonetim': '1', 'content-type': 'application/json' }, body: JSON.stringify(g) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.message || 'Kaydedilemedi.'); return j; }); })
        .then(function (j) { k.asama = j.asama; filtreCiz(); listeCiz(); })
        .catch(function (x) { var y = asamaKutusu(k); y.appendChild(el('div', x.message, 'font-size:13px;color:#B61D0F;margin-top:6px')); kap.replaceWith(y); });
    }
    ASAMA.forEach(function (x) {
      var s = ad && ad[0] === x[0], b = el('button', x[1], 'padding:8px 12px;border-radius:999px;font-size:14px;cursor:pointer;margin:0 6px 6px 0;border:1px solid #3E5843;' + (s ? 'background:#3E5843;color:#fff' : 'background:#fff;color:#3E5843'));
      b.type = 'button'; b.setAttribute('aria-pressed', s ? 'true' : 'false'); b.onclick = function () { yaz(s ? '' : x[0], undefined, b); }; kap.appendChild(b);
    });
    if (ad && ad[0] !== 'hazirlaniyor') {
      var f = el('form', null, 'display:flex;gap:6px;flex-wrap:wrap'), i = el('input', null, 'flex:1 1 180px;min-width:0;padding:8px 10px;border:1px solid #CED2C8;border-radius:8px;font-size:16px'), t = el('button', 'Kaydet', 'padding:8px 12px;border-radius:999px;font-size:14px;cursor:pointer;border:1px solid #3E5843;background:#fff;color:#3E5843');
      i.value = a.kargo || ''; i.maxLength = 80; i.placeholder = 'Kargo firması ve takip no'; i.setAttribute('aria-label', 'Kargo firması ve takip numarası'); t.type = 'submit';
      f.onsubmit = function (e) { e.preventDefault(); yaz(a.ad, i.value, t); }; f.appendChild(i); f.appendChild(t); kap.appendChild(f);
    }
    return kap;
  }
  function listeCiz() {
    var L = TUM.filter(function (k) { return uyar(k, secili); });
    liste.textContent = '';
    m.textContent = L.length ? L.length + ' kayıt' : 'Bu bölümde kayıt yok.';
    L.forEach(function (k) {
      var d = k.dosya || { durum: 'yok' }, kart = el('div', null, 'border:1px solid #CED2C8;border-radius:12px;padding:12px 14px;margin:0 0 10px;background:#fff');
      kart.appendChild(el('div', k.no + ' · ' + new Date(k.zaman).toLocaleString('tr-TR'), 'font-size:12px;color:#6F8572'));
      var du = DURUM[k.durum] || DURUM.talep;
      if (k.durum === 'odendi' && k.test) du = ['ÖDENDİ (TEST ÖDEMESİ — ÜRETİME ALMAYIN)', '#B61D0F'];
      kart.appendChild(el('div', du[0] + (k.durum === 'yarim' ? (k.odemeAcildi ? ' · ödeme sayfası açıldı' : ' · ödemeye geçmedi') + (k.hatirlatma ? ' · bir kez telefonla bilgi araması için izin VAR' : ' · arama izni YOK') : ''), 'font-size:12px;font-weight:700;margin-top:4px;color:' + du[1]));
      kart.appendChild(el('div', k.urunAd + (k.toplam ? ' — ' + k.toplam : ''), 'font-weight:600;margin-top:2px'));
      kart.appendChild(el('div', (k.telefon || 'Telefon ödeme sayfasında alınır') + (k.ad ? ' · ' + k.ad : ''), 'font-size:15px;margin-top:4px'));
      kart.appendChild(el('div', (k.dosyaSonra && d.durum === 'yok' ? (k.durum === 'odendi' ? 'DOSYA BEKLENİYOR (müşteri ödemeden sonra gönderecek)' : 'Dosyayı ödemeden sonra gönderecek') : DOSYA[d.durum]) + (d.ad ? ': ' + d.ad + ' (' + (d.boyut < 1048576 ? Math.max(1, Math.round(d.boyut / 1024)) + ' KB' : (d.boyut / 1048576).toFixed(1) + ' MB') + ')' : ''), 'font-size:13px;margin-top:4px;color:' + (d.durum === 'tamam' ? '#3E5843' : d.durum === 'yok' ? '#6F8572' : '#B61D0F')));
      if (k.mail && !k.mail.ilk && k.durum !== 'yarim' && k.durum !== 'odendi') kart.appendChild(el('div', k.mail.yedek ? 'Google maili gidemedi; bildirim yedek kanaldan gönderildi.' : 'Bu talep için mail gönderilemedi.', 'font-size:13px;color:#B61D0F'));
      if (k.not) kart.appendChild(el('div', 'Not: ' + k.not, 'font-size:14px;margin-top:4px'));
      var det = el('details', null, 'margin-top:6px'); det.appendChild(el('summary', 'Seçimler', 'font-size:14px;cursor:pointer'));
      det.appendChild(el('pre', k.ozet, 'white-space:pre-wrap;font:13px/1.45 system-ui;margin:6px 0 0')); kart.appendChild(det);
      // KVKK: yarım kalan siparişte yalnız izin veren müşteri bir kez telefonla aranır (WhatsApp'tan yazılmaz)
      if (k.tel && (k.durum !== 'yarim' || k.hatirlatma)) kart.appendChild(bag('Ara', 'tel:+' + k.tel));
      if (k.tel && k.durum !== 'yarim') kart.appendChild(bag('WhatsApp', 'https://wa.me/' + k.tel + '?text=' + encodeURIComponent('Merhaba, istanbulprintlab.com üzerinden gönderdiğiniz ' + k.no + ' numaralı sipariş talebiniz hakkında yazıyoruz.')));
      if (d.link) kart.appendChild(bag('Dosyayı aç', d.link));
      if (k.durum !== 'yarim') kart.appendChild(asamaKutusu(k));
      if (k.durum !== 'odendi') kart.appendChild(silDugmesi(k));
      liste.appendChild(kart);
    });
  }
  fetch('/.netlify/functions/talep-liste', { method: 'POST', credentials: 'same-origin', headers: { 'x-yonetim': '1' } })
    .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
    .then(function (s) { if (!s.ok) throw new Error(s.j.message || 'Liste alınamadı.'); ciz(s.j); })
    .catch(function (e) { m.textContent = e.message; });
})();
