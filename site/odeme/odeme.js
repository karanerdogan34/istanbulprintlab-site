/* Müşteri ödeme sayfası: imzalı bağlantıyı sunucuya doğrulatır, müşteri bilgilerini alır ve PayTR'ın güvenli ödeme çerçevesini açar. */
(function () {
  var API = '/.netlify/functions/odeme-baslat';
  var l = new URLSearchParams(location.search).get('l') || '';
  var $ = function (id) { return document.getElementById(id); };
  var bilgi = $('odBilgi'), form = $('odForm'), mesaj = $('odMesaj'), dugme = $('odDugme'), cerceve = $('odCerceve');
  var tl = function (k, p) { return (k / 100).toLocaleString((document.documentElement.lang || 'tr').slice(0, 2) === 'tr' ? 'tr-TR' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (p === 'USD' ? 'USD' : p === 'EUR' ? 'EUR' : 'TL'); };
  // Ödeme para birimi: Türkçe sayfada TL, Almanca/Fransızca/İspanyolca/İtalyanca sayfada EUR, diğer dillerde USD varsayılan; müşteri değiştirebilir.
  var dil = (document.documentElement.lang || 'tr').slice(0, 2), D = null, para = 'TL';
  var varsayilan = dil === 'tr' ? 'TL' : /^(de|fr|es|it)$/.test(dil) ? 'EUR' : 'USD';
  function tutarlariYaz() {
    var x = para === 'TL' || !D.dovizler ? { kurus: D.kurus, kargoKurus: D.kargoKurus } : D.dovizler[para];
    $('odTutar').textContent = tl(x.kurus, para);
    if (x.kargoKurus > 0) { $('odUrun').textContent = tl(x.kurus - x.kargoKurus, para); $('odKargo').textContent = tl(x.kargoKurus, para); $('odKalem').hidden = false; }
    $('odTaksitNot').textContent = para !== 'TL' ? 'Dövizle ödemelerde tek çekim yapılır; taksit yoktur. Döviz tutarı, TCMB\'nin yayımladığı son döviz kuru ve fiyatlandırma payımız esas alınarak hesaplanır; ödemeden önce kesinleşir.' + ' Uygulanan kur: 1 ' + para + ' = ' + x.kur.toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' TL.'
      : D.maxTaksit === 1 ? 'Bu sipariş için tek çekim ödeme alınır.'
      : 'Taksit seçenekleri ödeme ekranında kartınıza göre gösterilir' + (D.maxTaksit > 1 ? ' (en fazla ' + D.maxTaksit + ' taksit)' : '') + '. Taksitli ödemelerde bankanın vade farkı toplam tutara eklenir; tek çekimde yukarıdaki tutar çekilir.';
  }
  try { sessionStorage.setItem('ipl_odeme_link', location.href); } catch (e) {}
  // Neyin ödendiği: fotoğraf, ürün adı, seçimler, adet ve tutar (sunucudaki sipariş kaydından)
  function kalemleriYaz(d) {
    var L = d.kalemler || []; if (!L.length) return;
    var kap = document.createElement('div'); kap.id = 'odKalemler'; kap.style.cssText = 'margin:0 0 14px';
    L.forEach(function (x) {
      var s = document.createElement('div'); s.style.cssText = 'display:flex;gap:14px;align-items:flex-start;padding:12px 0;border-bottom:1px solid #CED2C8';
      if (x.gorsel) { var im = document.createElement('img'); im.src = x.gorsel; im.alt = ''; im.width = 64; im.height = 64; im.style.cssText = 'width:64px;height:64px;object-fit:cover;flex:0 0 64px'; s.appendChild(im); }
      var o = document.createElement('div'); o.style.cssText = 'flex:1;min-width:0';
      var b = document.createElement('b'); b.textContent = x.ad + (String(x.adet) !== '1' ? ' × ' + x.adet : ''); o.appendChild(b);
      (x.secim || []).forEach(function (t) { var q = document.createElement('div'); q.className = 'muted'; q.style.cssText = 'font-size:14px;line-height:1.45;overflow-wrap:anywhere'; q.textContent = t; o.appendChild(q); });
      s.appendChild(o);
      var f = document.createElement('div'); f.style.cssText = 'white-space:nowrap;font-size:15px'; f.textContent = tl(x.kurus, 'TL'); s.appendChild(f);
      kap.appendChild(s);
    });
    if (d.asgariFarkKurus > 0) { var a = document.createElement('div'); a.className = 'muted'; a.style.cssText = 'display:flex;justify-content:space-between;gap:12px;padding:10px 0 0;font-size:14px'; a.innerHTML = '<span></span><span></span>'; a.firstChild.textContent = 'En az sipariş tutarına tamamlama'; a.lastChild.textContent = tl(d.asgariFarkKurus, 'TL'); kap.appendChild(a); }
    var ac = $('odAciklama').parentNode; ac.parentNode.insertBefore(kap, ac); ac.hidden = true;
  }
  // Türkçe sayfa: il ve ilçe ayrı, isteğe bağlı sipariş notu, havale/EFT yolu ve kabul edilen kartlar
  var ILLER = 'Adana,Adıyaman,Afyonkarahisar,Ağrı,Aksaray,Amasya,Ankara,Antalya,Ardahan,Artvin,Aydın,Balıkesir,Bartın,Batman,Bayburt,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,Diyarbakır,Düzce,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkari,Hatay,Iğdır,Isparta,İstanbul,İzmir,Kahramanmaraş,Karabük,Karaman,Kars,Kastamonu,Kayseri,Kilis,Kırıkkale,Kırklareli,Kırşehir,Kocaeli,Konya,Kütahya,Malatya,Manisa,Mardin,Mersin,Muğla,Muş,Nevşehir,Niğde,Ordu,Osmaniye,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Şanlıurfa,Şırnak,Tekirdağ,Tokat,Trabzon,Tunceli,Uşak,Van,Yalova,Yozgat,Zonguldak'.split(',');
  var trAlan = dil === 'tr';
  if (trAlan) (function () {
    var ta = form.elements.adres, lab = ta.closest('label');
    lab.firstChild.nodeValue = 'Açık adres (mahalle, sokak, bina ve daire no)'; ta.rows = 2; ta.setAttribute('autocomplete', 'street-address');
    var y = document.createElement('div'); y.innerHTML = '<label class="f">İl<input class="inp" name="il" list="odIller" required autocomplete="address-level1"></label><label class="f">İlçe<input class="inp" name="ilce" required autocomplete="address-level2"></label><datalist id="odIller">' + ILLER.map(function (x) { return '<option value="' + x + '">'; }).join('') + '</datalist>';
    while (y.firstChild) lab.parentNode.insertBefore(y.firstChild, lab);
    var n = document.createElement('label'); n.className = 'f span2'; n.innerHTML = 'Sipariş notu (isteğe bağlı)<textarea class="inp" name="not" rows="2" maxlength="400"></textarea>'; lab.parentNode.insertBefore(n, lab.nextSibling);
    var h = document.createElement('p'); h.className = 'muted span2'; h.style.cssText = 'font-size:14px;margin:0'; h.innerHTML = 'Visa, Mastercard ve TROY kartlar geçerlidir. Havale/EFT ile ödemek isterseniz <a target="_blank" rel="noopener">WhatsApp\'tan yazın</a>.'; dugme.parentNode.insertBefore(h, dugme.nextSibling); h.id = 'odHavale';
  })();

  form.querySelectorAll('input[name=faturaTuru]').forEach(function (r) {
    r.addEventListener('change', function () {
      var k = form.querySelector('input[name=faturaTuru]:checked').value === 'kurumsal';
      form.querySelectorAll('[data-kurumsal]').forEach(function (e) { e.hidden = !k; });
      form.querySelectorAll('[data-bireysel]').forEach(function (e) { e.hidden = k; });
    });
  });
  var wa = function (m) { return m + ' WhatsApp: +90 532 523 73 64'; };

  if (!l) { bilgi.textContent = 'Ödeme bağlantısı eksik. Lütfen size gönderdiğimiz bağlantıyı kullanın veya WhatsApp\'tan bize yazın.'; return; }

  fetch(API + '?l=' + encodeURIComponent(l)).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
    .then(function (s) {
      if (!s.ok) { bilgi.textContent = s.j.wa ? wa(s.j.message) : (s.j.message || 'Bağlantı geçersiz.'); return; }
      var d = s.j;
      bilgi.textContent = 'Aşağıdaki siparişin ödemesini kartınızla güvenle yapabilirsiniz. Tek çekim veya taksitli ödeme seçebilirsiniz.' + (d.test ? ' (TEST MODU — gerçek tahsilat yapılmaz)' : '');
      $('odNo').textContent = d.siparisNo;
      $('odAciklama').textContent = d.aciklama;
      kalemleriYaz(d);
      var hv = $('odHavale'); if (hv) hv.querySelector('a').href = 'https://wa.me/905325237364?text=' + encodeURIComponent('Merhaba, ' + d.siparisNo + ' numaralı siparişimi havale/EFT ile ödemek istiyorum.');
      if (d.nakliye) $('odNakliye').hidden = false;
      if (d.yurtdisi) $('odYurtdisi').hidden = false;
      D = d;
      para = d.dovizler ? varsayilan : 'TL';
      if (d.dovizler) {
        $('odPara').hidden = false;
        form.ownerDocument.querySelectorAll('input[name=odParaSec]').forEach(function (r) {
          r.checked = r.value === para;
          r.addEventListener('change', function () { if (r.checked) { para = r.value; tutarlariYaz(); } });
        });
      }
      tutarlariYaz();
      $('odOzet').hidden = false;
      form.hidden = false;
      // Hesaplayıcıda yazılan ad ve telefon tekrar istenmez (müşteri değiştirebilir)
      try { var kisi = JSON.parse(localStorage.getItem('ipl_talep_kisi') || '{}') || {};
        if (kisi.ad && form.elements.ad && !form.elements.ad.value) form.elements.ad.value = kisi.ad;
        if (kisi.tel && form.elements.telefon && !form.elements.telefon.value) form.elements.telefon.value = kisi.tel; } catch (e) {}
    })
    .catch(function () { bilgi.textContent = 'Ödeme bilgileri alınamadı. Lütfen sayfayı yenileyin veya WhatsApp\'tan bize yazın.'; });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = new FormData(form);
    mesaj.textContent = '';
    dugme.disabled = true; dugme.textContent = 'Ödeme sayfası hazırlanıyor…';
    fetch(API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ l: l, para: para, dil: dil, ad: f.get('ad'), eposta: f.get('eposta'), telefon: f.get('telefon'), adres: f.get('adres'), il: trAlan ? f.get('il') || '' : undefined, ilce: trAlan ? f.get('ilce') || '' : undefined, not: f.get('not') || undefined, faturaTuru: f.get('faturaTuru'), tckn: f.get('tckn'), unvan: f.get('unvan'), vergiDairesi: f.get('vergiDairesi'), vkn: f.get('vkn'), sozlesme: !!f.get('sozlesme') })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (s) {
        if (!s.ok || !s.j.token) { throw new Error(s.j.message || 'Ödeme sayfası açılamadı.'); }
        try { sessionStorage.setItem('ipl_odeme_oid', s.j.oid); } catch (e2) {}
        form.hidden = true;
        try { $('odPara').querySelectorAll('input').forEach(function (r) { r.disabled = true; }); } catch (e3) {}
        cerceve.hidden = false;
        var fr = document.createElement('iframe');
        fr.src = 'https://www.paytr.com/odeme/guvenli/' + encodeURIComponent(s.j.token);
        fr.id = 'paytriframe'; fr.title = 'PayTR güvenli ödeme';
        fr.setAttribute('frameborder', '0'); fr.setAttribute('scrolling', 'no');
        fr.style.width = '100%'; fr.style.minHeight = '620px'; fr.style.border = '0';
        cerceve.appendChild(fr);
        var sc = document.createElement('script');
        sc.src = 'https://www.paytr.com/js/iframeResizer.min.js';
        sc.onload = function () { try { window.iFrameResize({}, '#paytriframe'); } catch (er) {} };
        document.body.appendChild(sc);
        cerceve.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function (er) {
        mesaj.textContent = er.message;
        dugme.disabled = false; dugme.textContent = 'Onayla ve ödemeye geç';
      });
  });
})();
