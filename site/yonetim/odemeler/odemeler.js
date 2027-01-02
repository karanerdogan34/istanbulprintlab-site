/* Yönetim: ödeme kayıtları listesi. Metinler textContent ile yazılır (müşteri girdisi HTML olarak işlenmez). */
(function () {
  var V = [], K = null, liste = document.getElementById('liste'), m = document.getElementById('mesaj');
  var tl = function (k, p) { return (k / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (p === 'USD' ? 'USD' : p === 'EUR' ? 'EUR' : 'TL'); };
  var DURUM = { basarili: 'ÖDENDİ', mukerrer: 'MÜKERRER ÖDEME — iade gerekebilir', inceleme: 'ÖDEME ALINDI — İNCELEYİN', basarisiz: 'Başarısız', baslatildi: 'Ödeme sayfası açıldı (sonuç yok)' };
  function el(etiket, metin, stil) { var e = document.createElement(etiket); if (metin != null) e.textContent = metin; if (stil) e.style.cssText = stil; return e; }
  // Test ödemesini kalıcı silme: iki adımlıdır (önce sorar, sonra siler). Gerçek ödemede düğme çıkmaz; sunucu da reddeder.
  function silDugmesi(L, yazi, soru) {
    var kap = el('div', null, 'margin:8px 0'), st = 'padding:8px 12px;border-radius:999px;font-size:14px;cursor:pointer;margin:0 8px 0 0;', b = el('button', yazi, st + 'border:1px solid #B61D0F;background:#fff;color:#B61D0F');
    b.type = 'button';
    b.onclick = function () {
      kap.textContent = '';
      kap.appendChild(el('div', soru + ' Geri alınamaz.', 'font-size:14px;margin:0 0 6px'));
      var e = el('button', 'Evet, kalıcı sil', st + 'border:1px solid #B61D0F;background:#B61D0F;color:#fff'), v = el('button', 'Vazgeç', st + 'border:1px solid #3E5843;background:#fff;color:#3E5843');
      e.type = v.type = 'button'; v.onclick = function () { kap.textContent = ''; kap.appendChild(b); };
      e.onclick = function () {
        e.disabled = v.disabled = true; e.textContent = 'Siliniyor…';
        var P = L.slice(0, 50).map(function (d) { return d.oid; });
        fetch('/.netlify/functions/odeme-sil', { method: 'POST', credentials: 'same-origin', headers: { 'x-yonetim': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ oidler: P, onay: P.length }) })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j.silinen) throw new Error(j.message || 'Silinemedi.');
            V = V.filter(function (d) { return j.silinen.indexOf(d.oid) < 0; }); ciz();
            var t = j.silinen.length ? j.silinen.length + ' test ödemesi kalıcı olarak silindi.' : '';
            if (j.silinmeyen.length) t += ' ' + j.silinmeyen.length + ' kayıt silinmedi: ' + j.silinmeyen[0].neden + '.';
            m.textContent = t.trim() + ' ' + m.textContent;
          })
          .catch(function (x) { kap.textContent = ''; kap.appendChild(el('div', x.message, 'color:#B61D0F;font-size:14px;margin:0 0 6px')); kap.appendChild(b); });
      };
      kap.appendChild(e); kap.appendChild(v);
    };
    kap.appendChild(b); return kap;
  }
  function ciz() {
    var sadece = document.getElementById('sadeceOdenen').checked, testGizle = document.getElementById('testGizle').checked;
    var L = V.filter(function (d) { return (!sadece || d.durum === 'basarili' || d.durum === 'mukerrer' || d.durum === 'inceleme') && (!testGizle || !d.test); });
    liste.textContent = '';
    m.textContent = L.length ? L.length + ' kayıt' : 'Kayıt yok.';
    // Sistem uyarısı: ödeme bildirim aktarıcısı / zamanlanmış kontrol
    var uy = [], simdi = Date.now();
    if (!K || !K.zaman) uy.push('Otomatik ödeme kontrolü henüz çalışmadı.');
    else {
      if (simdi - Date.parse(K.zaman) > 25 * 60e3) uy.push('Otomatik ödeme kontrolü ' + Math.round((simdi - Date.parse(K.zaman)) / 60e3) + ' dakikadır çalışmadı.');
      var ak = K.aktarici || {};
      if (ak.hata) uy.push('Bildirim aktarıcısına ulaşılamıyor (' + ak.hata + '). Son başarılı kontrol: ' + (K.sonBasarili ? new Date(K.sonBasarili).toLocaleString('tr-TR') : '-'));
      if (ak.bekleyen && ak.enEski && simdi - ak.enEski > 15 * 60e3) uy.push('Aktarıcıda 15 dakikadan uzun süredir siteye işlenemeyen ' + ak.bekleyen + ' bildirim var.');
      if (ak.karantina) uy.push(ak.karantina + ' bildirim karantinada (site reddetti). PayTR panelinden kontrol edin; geçici bir hataysa aşağıdaki "Karantinadakileri yeniden dene" düğmesini kullanın.');
      if (K.sorgu && K.sorgu.bildirilmedi) uy.push('PayTR\'ın başarılı gördüğü ama siteye ulaşmayan ' + K.sorgu.bildirilmedi + ' ödeme var — aşağıdaki kayıtlara bakın.');
    }
    uy.forEach(function (t) { liste.appendChild(el('div', 'UYARI: ' + t, 'border:1px solid #B61D0F;color:#B61D0F;border-radius:10px;padding:10px 12px;margin:0 0 10px;font-size:13px;font-weight:600;background:#FBE9E7')); });
    var T = testGizle ? [] : V.filter(function (d) { return d.test; }).slice(0, 50); // tek seferde en fazla 50
    if (T.length > 1) liste.appendChild(silDugmesi(T, 'Test ödemelerini sil (' + T.length + ')', T.length + ' test ödemesi kalıcı olarak silinsin mi? Gerçek ödemelere dokunulmaz.'));
    L.forEach(function (d) {
      var k = el('div', null, 'border:1px solid #CED2C8;border-radius:12px;padding:12px 14px;margin:0 0 10px;background:#fff');
      var ok = d.durum === 'basarili', uyari = d.durum === 'mukerrer' || d.durum === 'inceleme';
      k.appendChild(el('div', (DURUM[d.durum] || d.durum) + (d.test ? ' · TEST' : ''), 'font-weight:700;font-size:13px;color:' + (uyari ? '#B61D0F' : ok ? '#3E5843' : '#6F8572')));
      k.appendChild(el('div', d.siparisNo + ' — ' + d.aciklama, 'font-weight:600;margin-top:4px'));
      k.appendChild(el('div', 'Sipariş tutarı: ' + tl(d.kurus, d.para) + (d.sonuc && d.sonuc.toplam ? ' · Müşterinin ödediği: ' + tl(d.sonuc.toplam, d.para) + ' · ' + (d.sonuc.taksit || '1') + ' taksit' : ''), 'font-size:14px;margin-top:2px'));
      if (d.kur && d.kur.tlKurus) k.appendChild(el('div', 'Dövizle ödeme: TL karşılığı ' + tl(d.kur.tlKurus) + ' · kullanılan kur 1 ' + d.para + ' = ' + String(d.kur.satis).replace('.', ',') + ' TL (TCMB satış kuru ' + String(d.kur.tcmb).replace('.', ',') + ', müşteri %' + Math.round((d.kur.pay || 0) * 100) + ' fazla döviz öder' + (d.kur.tarih ? '; kur tarihi ' + d.kur.tarih : '') + ')', 'font-size:13px;color:#5A6E5D;margin-top:2px'));
      k.appendChild(el('div', new Date(d.zaman).toLocaleString('tr-TR') + ' · PayTR no: ' + d.oid, 'font-size:12px;color:#6F8572;margin-top:2px'));
      var mu = d.musteri || {}, f = d.fatura || {};
      k.appendChild(el('div', mu.ad + ' · ' + mu.telefon + ' · ' + mu.eposta, 'font-size:14px;margin-top:8px'));
      k.appendChild(el('div', 'Adres: ' + mu.adres, 'font-size:14px'));
      if (mu.not) k.appendChild(el('div', 'Müşterinin notu: ' + mu.not, 'font-size:14px;font-weight:600'));
      k.appendChild(el('div', f.tur === 'kurumsal' ? 'Kurumsal fatura: ' + f.unvan + ' · ' + f.vergiDairesi + ' VD · VKN ' + f.vkn : 'Bireysel fatura' + (f.tckn ? ' · TCKN ' + f.tckn : ''), 'font-size:14px;font-weight:600'));
      if (d.sonuc && d.sonuc.not) k.appendChild(el('div', 'DİKKAT: ' + d.sonuc.not + ' — PayTR panelinden kontrol edin.', 'font-size:13px;color:#B61D0F'));
      else if (d.sonuc && d.sonuc.tutarUyumlu === false) k.appendChild(el('div', 'DİKKAT: Ödenen tutar sipariş tutarından düşük görünüyor — PayTR panelinden kontrol edin.', 'font-size:13px;color:#B61D0F'));
      if (d.sorguUyari) k.appendChild(el('div', 'DİKKAT: ' + d.sorguUyari, 'font-size:13px;color:#B61D0F'));
      if (d.sonuc && d.sonuc.kaynak === 'durum-sorgu') k.appendChild(el('div', 'Not: Bu sonuç PayTR bildirimi yerine durum sorgusuyla alındı.', 'font-size:12px;color:#6F8572'));
      if (d.durum === 'basarisiz' && d.sonuc) k.appendChild(el('div', 'Sebep: ' + (d.sonuc.mesaj || d.sonuc.kod || '-'), 'font-size:13px;color:#6F8572'));
      if (d.test) k.appendChild(silDugmesi([d], 'Test kaydını sil', d.siparisNo + ' (' + (mu.ad || '-') + ') test ödemesi kalıcı olarak silinsin mi?'));
      liste.appendChild(k);
    });
  }
  fetch('/.netlify/functions/odeme-liste', { method: 'POST', credentials: 'same-origin', headers: { 'x-yonetim': '1' } })
    .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
    .then(function (s) { if (!s.ok) throw new Error(s.j.message || 'Liste alınamadı.'); V = s.j.odemeler || []; K = s.j.kontrol || null; ciz(); })
    .catch(function (e) { m.textContent = e.message; });
  var kb = document.getElementById('karantinaDene');
  if (kb) kb.onclick = function () {
    kb.disabled = true; m.textContent = 'Karantinadaki bildirimler yeniden deneniyor…';
    fetch('/.netlify/functions/odeme-karantina', { method: 'POST', credentials: 'same-origin', headers: { 'x-yonetim': '1' } })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (s) {
        if (!s.ok) throw new Error(s.j.message || 'İşlem yapılamadı.');
        var t = 'Karantina: ' + s.j.toplam + ' kayıt, ' + s.j.kurtarilan + ' kurtarıldı, ' + s.j.reddedilen + ' hâlâ reddediliyor.';
        if (s.j.temizlenen) t += ' ' + s.j.temizlenen + ' kayıt temizlendi.';
        m.textContent = t;
        // Kurtarılamayanlar ne, panelde tek tek görünsün; sonra elle temizlenebilsin.
        var kap = document.getElementById('karantinaAyrinti');
        if (kap) {
          var kalanlar = (s.j.ayrinti || []).filter(function (x) { return x.sonuc !== 'islendi'; });
          if (!kalanlar.length) { kap.innerHTML = ''; return; }
          kap.innerHTML = '<div class="uyari"><b>Kurtarılamayan bildirimler</b><ul style="margin:8px 0 0;padding-left:18px">'
            + kalanlar.map(function (x) {
                return '<li>Sipariş <b>' + (x.siparis || '(numarasız)') + '</b> · durum: ' + (x.durum || '-')
                  + (x.tutar ? ' · tutar: ' + (Number(x.tutar) / 100).toLocaleString('tr-TR') + ' TL' : '')
                  + (x.test ? ' · TEST' : '') + '<br><small>Sebep: ' + x.sonuc + '</small></li>';
              }).join('')
            + '</ul><p style="margin:10px 0 0"><small>Bu bildirimler PayTR imzası ya da sipariş numarası geçersiz olduğu için işlenemiyor; gerçek bir ödemeye karşılık gelmiyorlar. Ödemeler listesinde eksik sipariş yoksa temizleyebilirsiniz.</small></p>'
            + '<button class="dugme tehlike" id="karantinaTemizle">Bu ' + kalanlar.length + ' kaydı karantinadan temizle</button></div>';
          var tb = document.getElementById('karantinaTemizle');
          if (tb) tb.onclick = function () {
            if (!window.confirm('Karantinadaki ' + kalanlar.length + ' kayıt kalıcı olarak silinecek. Bu işlem geri alınamaz. Devam edilsin mi?')) return;
            tb.disabled = true; m.textContent = 'Karantina temizleniyor…';
            fetch('/.netlify/functions/odeme-karantina', { method: 'POST', credentials: 'same-origin', headers: { 'x-yonetim': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ temizle: true, idler: kalanlar.map(function (x) { return x.id; }) }) })
              .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
              .then(function (s2) {
                if (!s2.ok) throw new Error(s2.j.message || 'Temizlenemedi.');
                if ((s2.j.temizlenen || 0) < kalanlar.length) throw new Error((s2.j.temizlenen || 0) + ' / ' + kalanlar.length + ' kayıt temizlendi; kalanlar hâlâ karantinada.');
                m.textContent = 'Karantina temizlendi: ' + s2.j.temizlenen + ' kayıt çıkarıldı.';
                kap.innerHTML = '';
                if (K && K.aktarici) K.aktarici.karantina = Math.max(0, (K.aktarici.karantina || 0) - s2.j.temizlenen);
                var son = m.textContent; ciz(); m.textContent = son;
              })
              .catch(function (e) { m.textContent = e.message; tb.disabled = false; });
          };
        }
      })
      .catch(function (e) { m.textContent = e.message; })
      .then(function () { kb.disabled = false; });
  };
  document.getElementById('sadeceOdenen').onchange = ciz;
  document.getElementById('testGizle').onchange = ciz;
})();
