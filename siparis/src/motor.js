/* IPL fiyat motoru — tarayıcıda ve sunucuda (Netlify Function) aynı kod çalışır.
   Sunucu, ödeme öncesi fiyatı bu motorla yeniden hesaplar; tarayıcıdaki tutara güvenilmez. */
(function (kok) {
  'use strict';

  function yuvarla(x) { var v = Number(Math.abs(x).toFixed(6)); var r = Number(Math.round(Number(v + 'e2')) + 'e-2'); return x < 0 ? -r : r; } // kuruşta yarım yukarı

  // Türkçe sayı yazımı: "1.000" bin demektir, 1 değil. Nokta hem binlik ayracı hem ondalık
  // olabildiği için ayracı konumundan çözeriz; çözemezsek NaN döner ve kullanıcıya hata gösterilir.
  function sayi(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined) return NaN;
    var s = String(v).trim().replace(/\s/g, '');
    if (!s) return NaN;
    if (!/^[\d.,]+$/.test(s)) return NaN;
    var nokta = (s.match(/\./g) || []).length, virgul = (s.match(/,/g) || []).length;
    if (virgul > 1) return NaN;
    if (virgul === 1 && nokta > 0) {
      // "1.234,5" — nokta binlik, virgül ondalık
      if (s.indexOf(',') < s.lastIndexOf('.')) return NaN;
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (virgul === 1) {
      // "1,000" Türkçede 1, İngilizcede 1000 demek — belirsiz; tahmin etmek yerine hata veriyoruz
      if (/^\d+,\d{3}$/.test(s)) return NaN;
      s = s.replace(',', '.');
    } else if (nokta > 1) {
      // yalnızca düzgün binlik yazım sayıdır: "1.000.000" evet, "1.5.5" hayır (yazım hatası)
      if (!/^\d{1,3}(\.\d{3})+$/.test(s)) return NaN;
      s = s.replace(/\./g, '');            // "1.000.000" — hepsi binlik
    } else if (nokta === 1) {
      var par = s.split('.');
      // son grup tam 3 hane ve başta rakam varsa binlik ayracıdır: "1.000" = 1000, "10.5" = 10,5
      if (par[0].length > 0 && par[1].length === 3) s = par[0] + par[1];
    }
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    return parseFloat(s);
  }

  // Rulo ürünler: folyo, branda, sticker, one way vision, mesh, afiş, poster
  function ruloHesapla(cfg, genel, g) {
    var hatalar = [], teklif = null, uyarilar = [];
    var cer = null;
    if (cfg.cerceve && g.cerceve && g.cerceve !== 'yok') {
      var olc = null, rnk = null;
      for (var a = 0; a < cfg.cerceve.olculer.length; a++) if (cfg.cerceve.olculer[a].kod === g.cerceve) olc = cfg.cerceve.olculer[a];
      for (var b = 0; b < cfg.cerceve.renkler.length; b++) if (cfg.cerceve.renkler[b].kod === g.cerceveRenk) rnk = cfg.cerceve.renkler[b];
      if (!olc) return {durum: 'hata', hatalar: [{alan: 'cerceve', mesaj: 'Çerçeve ölçüsü seçin.'}]};
      if (!rnk) return {durum: 'hata', hatalar: [{alan: 'cerceve', mesaj: 'Çerçeve rengi seçin.'}]};
      cer = {ad: olc.ad + ' ' + rnk.ad, fiyat: olc.fiyat[rnk.grup]};
      g = {malzeme: g.malzeme, laminasyon: g.laminasyon, en: olc.en, boy: olc.boy, adet: g.adet};
    }
    var en = sayi(g.en), boy = sayi(g.boy), adet = sayi(g.adet);
    if (!(en > 0)) hatalar.push({alan: 'en', mesaj: 'Genişliği santimetre olarak girin (ör. 120).'});
    if (!(boy > 0)) hatalar.push({alan: 'boy', mesaj: 'Yüksekliği santimetre olarak girin (ör. 80).'});
    if (!(adet >= 1) || Math.floor(adet) !== adet) hatalar.push({alan: 'adet', mesaj: 'Adet 1 veya daha büyük bir tam sayı olmalı.'});
    var malz = null;
    for (var i = 0; i < cfg.malzemeler.length; i++) if (cfg.malzemeler[i].kod === g.malzeme) malz = cfg.malzemeler[i];
    if (!malz) hatalar.push({alan: 'malzeme', mesaj: 'Malzeme seçin.'});
    var lam = cfg.laminasyon ? (g.laminasyon || 'yok') : 'yok';
    if (cfg.laminasyon && cfg.laminasyon.secenekler.indexOf(lam) < 0) hatalar.push({alan: 'laminasyon', mesaj: 'Laminasyon seçin.'});
    // ek parçalar (farklı ölçü/tasarım): "en x boy x adet;..." — çerçeveli posterde kullanılmaz
    var ekP = [];
    if (!cer && g.ekParcalar) String(g.ekParcalar).split(';').forEach(function (t) { t = t.trim(); if (!t) return; var m = t.split(/x/i); ekP.push({en: sayi(m[0]), boy: sayi(m[1]), adet: sayi(m[2])}); });
    if (ekP.length + 1 > 6) hatalar.push({alan: 'parca', mesaj: 'Tek siparişte en fazla 6 parça olabilir.'});
    ekP.forEach(function (p, i) { if (!(p.en > 0 && p.boy > 0) || !(p.adet >= 1) || Math.floor(p.adet) !== p.adet) hatalar.push({alan: 'parca' + (i + 2), mesaj: 'Parça ' + (i + 2) + ': ' + 'Genişliği, yüksekliği ve adedi girin.'}); });
    if (hatalar.length) return {durum: 'hata', hatalar: hatalar};

    if (cfg.sekiller && g.sekil === 'ozel') return {durum: 'teklif', mesaj: cfg.ozel_mesaj, uyarilar: []};
    var netEn = (malz && malz.net_en) || cfg.net_en;
    var tumP = [{en: en, boy: boy, adet: adet}].concat(ekP);
    for (var pi = 0; pi < tumP.length && !teklif; pi++) {
    var kisa = Math.min(tumP[pi].en, tumP[pi].boy), uzun = Math.max(tumP[pi].en, tumP[pi].boy), on = tumP.length > 1 ? 'Parça ' + (pi + 1) + ': ' : '';
    if (cfg.max_boy && (kisa > cfg.net_en || uzun > cfg.max_boy)) {
      teklif = on + 'Tek parça en fazla ' + cfg.net_en + ' × ' + cfg.max_boy + ' cm basılabilir. Daha büyük işleri parça parça üretiriz; bize yazın, size özel fiyat verelim.';
    } else if (kisa > netEn) {
      teklif = on + 'Bu ölçü tek parça basılamaz: iki kenar da ' + netEn + ' cm\'den büyük. Kenarlardan biri en fazla ' + netEn + ' cm olmalı. Daha büyük işleri parça parça üretiriz; bize yazın, size özel fiyat verelim.';
    } else if (uzun > genel.tek_parca_max_boy) {
      teklif = on + 'Tek parça en fazla ' + (genel.tek_parca_max_boy / 100) + ' metre basılabilir. Daha uzun işleri parça parça üretiriz; bize yazın, size özel fiyat verelim.';
    }
    }
    if (malz && malz.uyari) uyarilar.push(malz.uyari);
    if (teklif) return {durum: 'teklif', mesaj: teklif, uyarilar: uyarilar};

    var m2Parca = en * boy / 10000;
    var m2 = 0, topAdet = 0;
    tumP.forEach(function (p) { m2 += p.en * p.boy / 10000 * p.adet; topAdet += p.adet; });
    var baski = yuvarla(m2 * malz.m2);
    var cerOn = cer ? yuvarla(cer.fiyat * adet) : 0; // çerçeveli posterde asgari tutar, baskı + çerçeve toplamına bakar
    var tamamlama = 0; // en az tutar tek yerden: asgariUygula
    var lamBedel = (cfg.laminasyon && lam !== 'yok') ? yuvarla(m2 * malz.m2 * (cfg.laminasyon.carpan - 1)) : 0;
    var kgAdet = 0, kgBedel = 0;
    if (cfg.kusgozu) {
      kgAdet = sayi(g.kusgozu || 0);
      if (!(kgAdet >= 0) || Math.floor(kgAdet) !== kgAdet) return {durum: 'hata', hatalar: [{alan: 'kusgozu', mesaj: 'Kuşgözü adedi 0 veya daha büyük bir tam sayı olmalı.'}]};
      if (kgAdet > 0 && kgAdet < 4) return {durum: 'hata', hatalar: [{alan: 'kusgozu', mesaj: 'Kuşgözü en az 4 adet olmalı (her köşeye bir tane), ya da 0 yazın.'}]};
      // Üst sınır: kuşgözleri kenara dizilir, aralarında en az 10 cm olmalı. Sınırsız girilirse fark edilmeden yüksek tutar eklenirdi.
      var kgCevre = 2 * (en + boy), kgEnFazla = Math.max(4, Math.floor(kgCevre / 10));
      if (kgAdet > kgEnFazla) return {durum: 'hata', hatalar: [{alan: 'kusgozu', mesaj: 'Bu ölçüdeki iş için en fazla ' + kgEnFazla + ' kuşgözü takılabilir (kenar uzunluğu ' + Math.round(kgCevre) + ' cm, aralarında en az 10 cm olmalı). Daha sık kuşgözü isterseniz bize yazın.'}]};
      kgBedel = kgAdet * topAdet * cfg.kusgozu.fiyat; // her parçanın her adedine aynı sayıda kuşgözü
    }
    var cerBedel = cerOn;
    var araToplam = yuvarla(baski + tamamlama + lamBedel + kgBedel + cerBedel);
    var kmax = ('kargo_max_m2' in malz) ? malz.kargo_max_m2 : (('kargo_max_m2' in cfg) ? cfg.kargo_max_m2 : genel.kargo_max_m2); // m² sınırı üzerinde ücretsiz kargo yok, kargo ayrıca bildirilir
    var kdv = yuvarla(araToplam * genel.kdv_orani);
    return {
      durum: 'tamam',
      uyarilar: uyarilar,
      kalemler: {
        m2: yuvarla(m2), m2Parca: yuvarla(m2Parca), birimM2: malz.m2,
        baski: yuvarla(baski), asgariFarki: yuvarla(tamamlama), laminasyon: yuvarla(lamBedel),
        kusgozuAdet: kgAdet * topAdet, kusgozu: yuvarla(kgBedel),
        parcalar: tumP.map(function (p) { return {en: p.en, boy: p.boy, adet: p.adet, m2: yuvarla(p.en * p.boy / 10000 * p.adet)}; }),
        cerceve: cerBedel, cerceveAd: cer ? cer.ad : null, cerceveBirim: cer ? cer.fiyat : 0
      },
      araToplam: yuvarla(araToplam), kdv: yuvarla(kdv), toplam: yuvarla(araToplam + kdv),
      kargoUcretsiz: araToplam >= genel.kargo_ucretsiz_esik && !(kmax && m2 > kmax),
      kargoAyrica: !!(kmax && m2 > kmax), kargoMaxM2: kmax || null
    };
  }

  // Dosya uygunluğu: gerçek baskı ölçüsündeki efektif PPI ve oran kontrolü
  function dosyaKontrol(cfg, px, enCm, boyCm) {
    var enIn = enCm / 2.54, boyIn = boyCm / 2.54;
    var dikey = (px.h >= px.w) === (boyCm >= enCm);
    var pw = dikey ? px.w : px.h, ph = dikey ? px.h : px.w;
    var ppi = Math.min(pw / enIn, ph / boyIn);
    var oranDosya = pw / ph, oranBaski = enCm / boyCm;
    var sapma = Math.abs(oranDosya - oranBaski) / oranBaski;
    var esik = (cfg.ppi_kucuk && Math.max(enCm, boyCm) < cfg.ppi_kucuk.sinir_cm) ? cfg.ppi_kucuk : cfg.ppi;
    var sonuc = ppi >= esik.uygun ? 'uygun' : (ppi >= esik.uyari ? 'inceleme' : 'uygun-degil');
    return {ppi: Math.round(ppi), sonuc: sonuc, oranSapma: Math.round(sapma * 100), dondur: !dikey};
  }

  // Kesimli ürünler (sticker/etiket): şekil + parça ölçüsü + adet → rulo hesabına çevrilir
  function kesimHesapla(cfg, genel, g) {
    var K = cfg.kesim, sekil = g.sekil || 'dikdortgen';
    if (sekil === 'ozel') return {durum: 'teklif', mesaj: K.ozel_mesaj, uyarilar: []};
    var en = sayi(g.en), boy = sekil === 'dikdortgen' ? sayi(g.boy) : en, adet = sayi(g.adet), hatalar = [];
    var etiket = sekil === 'yuvarlak' ? 'Çapı' : (sekil === 'kare' ? 'Kenar uzunluğunu' : 'Genişliği');
    if (!(en > 0)) hatalar.push({alan: 'en', mesaj: etiket + ' santimetre olarak girin.'});
    if (sekil === 'dikdortgen' && !(boy > 0)) hatalar.push({alan: 'boy', mesaj: 'Yüksekliği santimetre olarak girin.'});
    if (!(adet >= 1) || Math.floor(adet) !== adet) hatalar.push({alan: 'adet', mesaj: 'Adet 1 veya daha büyük bir tam sayı olmalı.'});
    if (hatalar.length) return {durum: 'hata', hatalar: hatalar};
    if (Math.min(en, boy) < K.min_cm) return {durum: 'teklif', mesaj: K.min_cm + ' cm\'den küçük kesimler için sitede hazır fiyat yok; bize yazın, size özel fiyat verelim.', uyarilar: []};
    if (adet > K.max_adet) return {durum: 'teklif', mesaj: K.max_adet + ' adetten fazla sticker için bize yazın, size özel fiyat verelim.', uyarilar: []};
    var r = ruloHesapla(cfg, genel, {malzeme: g.malzeme, laminasyon: g.laminasyon, en: en, boy: boy, adet: adet});
    if (r.durum === 'tamam') { r.kalemler.sekil = sekil; r.kalemler.parca = sekil === 'yuvarlak' ? ('Ø ' + en + ' cm') : (en + ' × ' + boy + ' cm'); }
    return r;
  }

  // Folyo yazı kesim ve transfer: m² × harf yüksekliği kademesi
  function yaziHesapla(cfg, genel, g) {
    var hatalar = [];
    var en = sayi(g.en), boy = sayi(g.boy), adet = sayi(g.adet), harf = sayi(g.harf);
    if (!(en > 0)) hatalar.push({alan: 'en', mesaj: 'Yazının toplam genişliğini santimetre olarak girin.'});
    if (!(boy > 0)) hatalar.push({alan: 'boy', mesaj: 'Yazının toplam yüksekliğini santimetre olarak girin.'});
    if (!(harf > 0)) hatalar.push({alan: 'harf', mesaj: 'En küçük harfin yüksekliğini santimetre olarak girin.'});
    if (!(adet >= 1) || Math.floor(adet) !== adet) hatalar.push({alan: 'adet', mesaj: 'Adet 1 veya daha büyük bir tam sayı olmalı.'});
    var renk = null;
    for (var i = 0; i < cfg.renkler.length; i++) if (cfg.renkler[i].kod === g.renk) renk = cfg.renkler[i];
    if (!renk) hatalar.push({alan: 'renk', mesaj: 'Renk seçin.'});
    if (hatalar.length) return {durum: 'hata', hatalar: hatalar};
    if (harf > boy) return {durum: 'hata', hatalar: [{alan: 'harf', mesaj: 'Harf yüksekliği yazının toplam yüksekliğinden büyük olamaz.'}]};
    if (renk.teklif) return {durum: 'teklif', mesaj: (renk.kod === 'diger' ? 'Listede olmayan renkler stok durumuna göre fiyatlandırılır. İstediğiniz rengi yazarak bize ulaşın, fiyat verelim.' : renk.ad + ' kesim folyosu için sitede hazır fiyat yok; bize yazın, size özel fiyat verelim.'), uyarilar: []};
    if (g.stil === 'el') return {durum: 'teklif', mesaj: 'El yazısı, ince ve birbirine bağlı harfler ile karmaşık logolar için sitede hazır fiyat yok; bize yazın, size özel fiyat verelim.', uyarilar: []};
    var kisa = Math.min(en, boy), uzun = Math.max(en, boy);
    if (kisa > cfg.max_en) return {durum: 'teklif', mesaj: cfg.max_en + ' cm\'yi aşan işler renkli kesim folyosuyla tek parça kesilemez; bu işin baskılı kesimle yapılması gerekir. Bize yazın, size özel fiyat verelim.', uyarilar: []};
    if (uzun > genel.tek_parca_max_boy) return {durum: 'teklif', mesaj: 'Tek parça en fazla ' + (genel.tek_parca_max_boy / 100) + ' metre basılabilir. Daha uzun işler için bize yazın, size özel fiyat verelim.', uyarilar: []};
    var kademe = null;
    for (var k = 0; k < cfg.kademeler.length; k++) if (harf >= cfg.kademeler[k].min_harf) { kademe = cfg.kademeler[k]; break; }
    if (!kademe) return {durum: 'teklif', mesaj: cfg.kademeler[cfg.kademeler.length - 1].min_harf + ' cm\'den küçük harfler için sitede hazır fiyat yok; bize yazın, size özel fiyat verelim.', uyarilar: []};
    var m2 = en * boy / 10000 * adet;
    var baski = yuvarla(m2 * kademe.m2);
    var tamamlama = 0; // en az tutar tek yerden: asgariUygula
    var araToplam = yuvarla(baski + tamamlama), kdv = yuvarla(araToplam * genel.kdv_orani);
    return {
      durum: 'tamam', uyarilar: [],
      kalemler: {m2: yuvarla(m2), birimM2: kademe.m2, kademe: kademe.ad, baski: yuvarla(baski), asgariFarki: yuvarla(tamamlama), laminasyon: 0, kusgozu: 0, renk: renk.ad},
      araToplam: yuvarla(araToplam), kdv: yuvarla(kdv), toplam: yuvarla(araToplam + kdv),
      kargoUcretsiz: araToplam >= genel.kargo_ucretsiz_esik && !(m2 > genel.kargo_max_m2), kargoAyrica: m2 > genel.kargo_max_m2, kargoMaxM2: genel.kargo_max_m2
    };
  }

  // Adet ve yön tablolu ürünler (kartvizit vb.)
  function adetliHesapla(cfg, genel, g) {
    var satir = null;
    for (var i = 0; i < cfg.paketler.length; i++) if (String(cfg.paketler[i].adet) === String(g.paket)) satir = cfg.paketler[i];
    if (!satir) return {durum: 'hata', hatalar: [{alan: 'paket', mesaj: 'Adet seçin.'}]};
    var yon = g.yon === 'cift' ? 'cift' : 'tek';
    var kopya = sayi(g.kopya || 1);
    if (!(kopya >= 1) || Math.floor(kopya) !== kopya) return {durum: 'hata', hatalar: [{alan: 'kopya', mesaj: 'Farklı isim/tasarım sayısı 1 veya daha büyük olmalı.'}]};
    var birim = satir[yon], baski = yuvarla(birim * kopya);
    var tamamlama = 0; // en az tutar tek yerden: asgariUygula
    var araToplam = yuvarla(baski + tamamlama), kdv = yuvarla(araToplam * genel.kdv_orani);
    return {durum: 'tamam', uyarilar: [],
      kalemler: {paket: satir.adet, yon: yon, birim: birim, kopya: kopya, baski: baski, asgariFarki: tamamlama, adetBasi: yuvarla(birim / satir.adet)},
      araToplam: araToplam, kdv: kdv, toplam: yuvarla(araToplam + kdv),
      kargoUcretsiz: !!cfg.kargo_hep_ucretsiz || araToplam >= genel.kargo_ucretsiz_esik, kargoAyrica: false}; // kartvizitte kargo her zaman ücretsiz
  }


  // Sabit fiyatlı hazır ürünler (roll-up): ölçü sabit, adet × birim fiyat; max_adet üstü teklifle
  function sabitHesapla(cfg, genel, g) {
    var adet = sayi(g.adet);
    if (!(adet >= 1) || Math.floor(adet) !== adet) return {durum: 'hata', hatalar: [{alan: 'adet', mesaj: 'Adet 1 veya daha büyük bir tam sayı olmalı.'}]};
    if (cfg.max_adet && adet > cfg.max_adet) return {durum: 'teklif', mesaj: cfg.max_adet + ' adetten fazla siparişler teklifle fiyatlandırılır. WhatsApp\'tan yazın, fiyatı size iletelim.'};
    var birim = cfg.birim, sec = null;
    if (cfg.olculer && cfg.olculer.length) {  // tek sayfada birden çok ölçü: fiyat seçilen ölçüden gelir
      for (var oi = 0; oi < cfg.olculer.length; oi++) if (cfg.olculer[oi].kod === g.olcuSec || cfg.olculer[oi].ad === g.olcuSec) sec = cfg.olculer[oi];
      if (!sec) return {durum: 'hata', hatalar: [{alan: 'olculer', mesaj: 'Ölçü seçin.'}]};
      birim = sec.birim;
    }
    var baski = yuvarla(birim * adet);
    if (!(birim > 0)) return {durum: 'hata', hatalar: [{alan: 'urun', mesaj: 'Fiyat tanımlı değil.'}]};
    var tamamlama = 0; // en az tutar tek yerden: asgariUygula
    var araToplam = yuvarla(baski + tamamlama), kdv = yuvarla(araToplam * genel.kdv_orani);
    return {durum: 'tamam', uyarilar: [], secimKargoYok: !!(sec && sec.kargo_yok),
      kalemler: {adet: adet, birim: birim, baski: baski, asgariFarki: tamamlama},
      araToplam: araToplam, kdv: kdv, toplam: yuvarla(araToplam + kdv),
      kargoUcretsiz: !!cfg.kargo_hep_ucretsiz, kargoAyrica: false};
  }


  // DTF transfer: tasarımlar rulo enine (aralıklı, gerekirse döndürülerek) dizilir; kullanılan uzunluk metre ile fiyatlanır
  function dtfYerlesim(E, a, w, h, adet) {
    var en = null;
    [[w, h, false], [h, w, true]].forEach(function (o) {
      if (o[0] > E) return;
      var sutun = Math.max(1, Math.floor((E + a) / (o[0] + a)));
      var sira = Math.ceil(adet / sutun), L = sira * o[1] + (sira - 1) * a;
      if (!en || L < en.uzunluk - 1e-9) en = {sutun: Math.min(sutun, adet), sira: sira, uzunluk: L, pw: o[0], ph: o[1], dondu: o[2]};
    });
    return en;
  }
  function dtfHesapla(cfg, genel, g) {
    var en = sayi(g.en), boy = sayi(g.boy), adet = sayi(g.adet), hatalar = [];
    if (!(en > 0)) hatalar.push({alan: 'en', mesaj: 'Tasarımın genişliğini santimetre olarak girin.'});
    if (!(boy > 0)) hatalar.push({alan: 'boy', mesaj: 'Tasarımın yüksekliğini santimetre olarak girin.'});
    if (!(adet >= 1) || Math.floor(adet) !== adet) hatalar.push({alan: 'adet', mesaj: 'Adet 1 veya daha büyük bir tam sayı olmalı.'});
    if (hatalar.length) return {durum: 'hata', hatalar: hatalar};
    if (Math.min(en, boy) < cfg.min_cm) return {durum: 'teklif', mesaj: cfg.min_cm + ' cm\'den küçük tasarımlar için sitede hazır fiyat yok; bize yazın, size özel fiyat verelim.', uyarilar: []};
    if (cfg.tabaka) { // sıcak DTF: sabit ölçülü tabaka, tabaka başına fiyat
      var T = cfg.tabaka, a = cfg.aralik_cm, en2 = null;
      [[en, boy, false], [boy, en, true]].forEach(function (o) {
        if (o[0] > T.en || o[1] > T.boy) return;
        var sut = Math.floor((T.en + a) / (o[0] + a)), sir = Math.floor((T.boy + a) / (o[1] + a)), kap = sut * sir;
        if (!en2 || kap > en2.kap) en2 = {sutun: sut, sira: sir, kap: kap, pw: o[0], ph: o[1], dondu: o[2]};
      });
      if (!en2) return {durum: 'teklif', mesaj: 'Sıcak DTF\'de tek parça en fazla ' + T.en + ' × ' + T.boy + ' cm olabilir. Daha büyük tasarımlar için bize yazın, size özel fiyat verelim.', uyarilar: []};
      var tabaka = Math.ceil(adet / en2.kap);
      var bs = yuvarla(tabaka * T.fiyat), tm = 0;
      var at = yuvarla(bs + tm), kd = yuvarla(at * genel.kdv_orani);
      return {durum: 'tamam', uyarilar: [],
        kalemler: {tabaka: tabaka, tabakaEn: T.en, tabakaBoy: T.boy, birimTabaka: T.fiyat, kapasite: en2.kap, sutun: en2.sutun, sira: en2.sira, dondu: en2.dondu, pw: en2.pw, ph: en2.ph, baski: bs, asgariFarki: tm},
        araToplam: at, kdv: kd, toplam: yuvarla(at + kd), m2: yuvarla(tabaka * T.en * T.boy / 10000),
        kargoUcretsiz: at >= genel.kargo_ucretsiz_esik && !(tabaka * T.en * T.boy / 10000 > genel.kargo_max_m2), kargoAyrica: tabaka * T.en * T.boy / 10000 > genel.kargo_max_m2, kargoMaxM2: genel.kargo_max_m2};
    }
    if (Math.min(en, boy) > cfg.rulo_en) return {durum: 'teklif', mesaj: 'UV DTF en fazla ' + cfg.rulo_en + ' cm enindeki ruloya basılır; tasarımın kenarlarından en az biri ' + cfg.rulo_en + ' cm veya daha kısa olmalı. Daha büyük işler için bize yazın, size özel fiyat verelim.', uyarilar: []};
    var y = dtfYerlesim(cfg.rulo_en, cfg.aralik_cm, en, boy, adet);
    var uzunluk = Math.ceil(y.uzunluk - 1e-9); // tam santimetreye yukarı
    if (uzunluk > genel.tek_parca_max_boy) return {durum: 'teklif', mesaj: 'Bu sipariş ' + (uzunluk / 100).toLocaleString('tr-TR') + ' metre rulo gerektiriyor. Tek seferde en fazla ' + (genel.tek_parca_max_boy / 100) + ' metre basılabilir; daha uzun işler için bize yazın, size özel fiyat verelim.', uyarilar: []};
    var baski = yuvarla(uzunluk / 100 * cfg.metre_fiyat);
    var tamamlama = 0; // en az tutar tek yerden: asgariUygula
    var araToplam = yuvarla(baski + tamamlama), kdv = yuvarla(araToplam * genel.kdv_orani);
    return {durum: 'tamam', uyarilar: [],
      kalemler: {uzunluk: uzunluk, ruloEn: cfg.rulo_en, birimMetre: cfg.metre_fiyat, sutun: y.sutun, sira: y.sira, dondu: y.dondu, pw: y.pw, ph: y.ph, baski: baski, asgariFarki: tamamlama},
      araToplam: araToplam, kdv: kdv, toplam: yuvarla(araToplam + kdv), m2: yuvarla(cfg.rulo_en * uzunluk / 10000),
      kargoUcretsiz: araToplam >= genel.kargo_ucretsiz_esik && !(cfg.rulo_en * uzunluk / 10000 > genel.kargo_max_m2), kargoAyrica: cfg.rulo_en * uzunluk / 10000 > genel.kargo_max_m2, kargoMaxM2: genel.kargo_max_m2};
  }


  // Duvar kağıdı: duvar ölçüsü + her kenarda emniyet payı; üretim alanı m² ile fiyatlanır, rulo enine göre eşit şeritlere bölünür.
  // Parçalı duvar (kapı/pencere çevresi): g.ekParcalar = "90x40;150x250" — her parça kendi payı ve şeritleriyle ayrı hesaplanır,
  // m² ve baskı tutarı toplanır; asgari tutar ve kargo TOPLAM üzerinden bir kez uygulanır. Ek parça yoksa sonuç eskisiyle aynıdır.
  var DUVAR_MAX_PARCA = 6;
  var PARCALI_RULO = {'folyo-baski': 1, 'one-way-vision-baski': 1, 'branda-baski': 1, 'mesh-baski': 1, 'afis-baski': 1, 'poster-baski': 1};
  function ekParcalarCoz(x) {
    var L = [];
    String(x || '').split(';').forEach(function (t) { t = t.trim(); if (!t) return; var m = t.split(/x/i); L.push({en: sayi(m[0]), boy: sayi(m[1])}); });
    return L;
  }
  function duvarHesapla(cfg, genel, g) {
    var en = sayi(g.en), boy = sayi(g.boy), hatalar = [];
    if (!(en > 0)) hatalar.push({alan: 'en', mesaj: 'Duvarın genişliğini santimetre olarak girin (ör. 320).'});
    if (!(boy > 0)) hatalar.push({alan: 'boy', mesaj: 'Duvarın yüksekliğini santimetre olarak girin (ör. 260).'});
    var ek = ekParcalarCoz(g.ekParcalar);
    if (ek.length + 1 > DUVAR_MAX_PARCA) hatalar.push({alan: 'parca', mesaj: 'Tek siparişte en fazla 6 parça olabilir.'});
    ek.forEach(function (p, i) { if (!(p.en > 0 && p.boy > 0)) hatalar.push({alan: 'parca' + (i + 2), mesaj: 'Parça ' + (i + 2) + ': ' + 'Genişliği ve yüksekliği santimetre olarak girin.'}); });
    var malz = null;
    for (var i = 0; i < cfg.malzemeler.length; i++) if (cfg.malzemeler[i].kod === g.malzeme) malz = cfg.malzemeler[i];
    if (!malz) hatalar.push({alan: 'malzeme', mesaj: 'Malzeme seçin.'});
    if (hatalar.length) return {durum: 'hata', hatalar: hatalar};
    if (malz.teklif) return {durum: 'teklif', mesaj: malz.ad + ' standart fiyatlandırmanın dışındadır. Duvar ölçünüzü ve görselinizi WhatsApp\'tan gönderin, fiyatı size iletelim.', uyarilar: []};
    var p = cfg.emniyet_cm || 0, parcalar = [], m2 = 0, serit = 0;
    var liste = [{en: en, boy: boy}].concat(ek);
    for (var j = 0; j < liste.length; j++) {
      var uEn = liste[j].en + 2 * p, uBoy = liste[j].boy + 2 * p;
      if (uBoy > genel.tek_parca_max_boy || uEn > genel.tek_parca_max_boy) return {durum: 'teklif', mesaj: (liste.length > 1 ? 'Parça ' + (j + 1) + ': ' : '') + 'Duvarın kenarları en fazla ' + (genel.tek_parca_max_boy / 100) + ' metre olabilir. Daha büyük işler için bize yazın, size özel fiyat verelim.', uyarilar: []};
      var s = Math.ceil(uEn / malz.serit_en - 1e-9), pm2 = uEn * uBoy / 10000;
      parcalar.push({en: liste[j].en, boy: liste[j].boy, uretimEn: uEn, uretimBoy: uBoy, serit: s, seritEn: Math.round(uEn / s * 10) / 10, m2: yuvarla(pm2)});
      m2 += pm2; serit += s;
    }
    var baski = yuvarla(m2 * malz.m2);
    var tamamlama = 0; // en az tutar tek yerden: asgariUygula
    var araToplam = yuvarla(baski + tamamlama), kdv = yuvarla(araToplam * genel.kdv_orani), ilk = parcalar[0];
    return {durum: 'tamam', uyarilar: [],
      kalemler: {m2: yuvarla(m2), birimM2: malz.m2, uretimEn: ilk.uretimEn, uretimBoy: ilk.uretimBoy, serit: serit, seritEn: ilk.seritEn, baski: baski, asgariFarki: tamamlama, parcalar: parcalar},
      araToplam: araToplam, kdv: kdv, toplam: yuvarla(araToplam + kdv),
      kargoUcretsiz: !cfg.kargo_hep_alici && araToplam >= genel.kargo_ucretsiz_esik && !(m2 > genel.kargo_max_m2), kargoAyrica: !cfg.kargo_hep_alici && m2 > genel.kargo_max_m2, kargoMaxM2: genel.kargo_max_m2};
  }

  // En az sipariş tutarı (Karan Bey, 28 Ara 2026): laminasyon, kuşgözü ve çerçeve DAHİL ürün toplamına bakar; ürün ürün değil SİPARİŞİN toplamına
  // bir kez uygulanır. hesapla() tek ürünlük siparişin tutarını verir; sepette ürünlerin kendi tutarları (urunAra) toplanıp sunucuda (sepet-odeme) tamamlanır.
  function asgariUygula(cfg, genel, r) {
    if (!r || r.durum !== 'tamam') return r;
    r.urunAra = r.araToplam; r.urunKdv = yuvarla(r.araToplam * genel.kdv_orani); r.urunToplam = yuvarla(r.urunAra + r.urunKdv);
    r.asgariToplam = yuvarla(genel.asgari_baski * (1 + genel.kdv_orani)); r.kargoEsik = genel.kargo_ucretsiz_esik;
    r.asgariYok = !!cfg.asgari_yok; // takvim tek adet satılır (Karan Bey, 1 Ara 2026)
    var fark = !cfg.asgari_yok && r.araToplam < genel.asgari_baski ? yuvarla(genel.asgari_baski - r.araToplam) : 0;
    r.kalemler.asgariFarki = fark;
    r.araToplam = yuvarla(r.araToplam + fark); r.kdv = yuvarla(r.araToplam * genel.kdv_orani); r.toplam = yuvarla(r.araToplam + r.kdv);
    return r;
  }
  // Sepetli ürün formunda gösterilen hâl: ürünün kendi tutarı (en az tutar ve kargo sepette eklenir). tekBasina: yalnız bu ürün alınırsa ödenecek tutar.
  function urunHali(r) {
    if (!r || r.durum !== 'tamam' || r.yurtdisi || typeof r.urunAra !== 'number') return r;
    var y = {}, a; for (a in r) y[a] = r[a];
    y.kalemler = {}; for (a in r.kalemler) y.kalemler[a] = r.kalemler[a];
    y.tekBasina = r.genelToplam; y.tekAsgari = r.kalemler.asgariFarki > 0; y.tekKargo = r.kargoUcret || 0;
    y.kalemler.asgariFarki = 0; y.araToplam = r.urunAra; y.kdv = r.urunKdv; y.toplam = r.urunToplam; y.kargoUcret = 0; y.genelToplam = r.urunToplam;
    if (r.kampanya) { y.kampanya = {}; for (a in r.kampanya) y.kampanya[a] = r.kampanya[a]; y.kampanya.eskiAraToplam = r.kampanya.eskiUrunAra; y.kampanya.indirim = yuvarla(r.kampanya.eskiUrunAra - r.urunAra); }
    return y;
  }

  // Kargo kuralı (tek yerden): KDV dahil toplam eşiğin altındaysa sabit kargo ücreti, eşik ve üzerinde ücretsiz.
  // kargo_yok: kargoyla gönderilmez (foreks, fotoblok, ayaklı pano) · kargo_hep_ucretsiz: kartvizit
  // kargo_hep_alici: kargo her tutarda alıcıya ait (şu an kullanılmıyor) · kargoAyrica: m² sınırı aşıldı → ücret ayrıca bildirilir
  function kargoUygula(cfg, genel, r) {
    if (!r || r.durum !== 'tamam') return r;
    var ucret = genel.kargo_ucreti || 0;
    r.kargoYok = false; r.kargoUcret = 0;
    if (cfg.kargo_yok || r.secimKargoYok) { r.kargoYok = true; r.kargoUcretsiz = false; r.kargoAyrica = false; }
    else if (cfg.kargo_hep_ucretsiz) { r.kargoUcretsiz = true; r.kargoAyrica = false; }
    else if (cfg.kargo_hep_alici || r.kargoAyrica) { r.kargoUcretsiz = false; }
    else if (r.toplam >= genel.kargo_ucretsiz_esik) { r.kargoUcretsiz = true; }
    else { r.kargoUcretsiz = false; r.kargoUcret = ucret; }
    r.genelToplam = yuvarla(r.toplam + r.kargoUcret);
    return r;
  }

  // ---- Kampanya (indirim) ----
  // cfg.kampanya = {oran: 15, baslangic: 'YYYY-MM-DD', bitis: 'YYYY-MM-DD'} — iki gün de dahil, Türkiye saatiyle.
  // İndirim birim fiyatlara uygulanır (m², metre, tabaka, paket); asgari tutar ve kargo kuralları indirimli tutar üzerinden işler.
  function bugun(simdi) { var t = (typeof simdi === 'number' ? simdi : Date.now()) + 3 * 3600 * 1000; return new Date(t).toISOString().slice(0, 10); }
  function kampanyaAktif(cfg, simdi) {
    var k = cfg && cfg.kampanya;
    if (!k || !(k.oran > 0 && k.oran < 100) || !/^\d{4}-\d{2}-\d{2}$/.test(k.baslangic || '') || !/^\d{4}-\d{2}-\d{2}$/.test(k.bitis || '')) return null;
    var g = bugun(simdi);
    return (g >= k.baslangic && g <= k.bitis) ? k : null;
  }
  function indirimli(cfg, oran, kdv) {
    var c = JSON.parse(JSON.stringify(cfg)), f = 1 - oran / 100;
    var y = function (v) { return Math.round(v * f); };
    (c.malzemeler || []).forEach(function (m) { if (typeof m.m2 === 'number' && m.m2 > 0) m.m2 = y(m.m2); });
    (c.kademeler || []).forEach(function (m) { if (typeof m.m2 === 'number') m.m2 = y(m.m2); });
    (c.paketler || []).forEach(function (m) { ['tek', 'cift'].forEach(function (t) { if (typeof m[t] === 'number') m[t] = y(m[t]); }); });
    if (typeof c.metre_fiyat === 'number') c.metre_fiyat = y(c.metre_fiyat);
    if (c.olculer) c.olculer.forEach(function (o) { // seçenekli üründe KDV dahil fiyat tam liraya yuvarlanır; kampanya_disi seçenek (ör. çerçeveli) indirimsiz
      if (typeof o.birim === 'number' && !o.kampanya_disi) { o.eskiBirim = o.birim; o.birim = yuvarla(Math.round(yuvarla(o.birim * (1 + (kdv || 0)) * f)) / (1 + (kdv || 0))); } });
    if (typeof c.birim === 'number') c.birim = y(c.birim);
    if (c.tabaka && typeof c.tabaka.fiyat === 'number') c.tabaka.fiyat = y(c.tabaka.fiyat);
    delete c.kampanya;
    return c;
  }

  function hesapla(fiyatlar, urunKod, girdi) {
    var cfg0 = fiyatlar.urunler[urunKod];
    var k = kampanyaAktif(cfg0, girdi && girdi._simdi);
    if (!k) return hesapla1(fiyatlar, urunKod, girdi, cfg0);
    var r = hesapla1(fiyatlar, urunKod, girdi, indirimli(cfg0, k.oran, fiyatlar.genel.kdv_orani));
    if (r && r.durum === 'tamam') {
      var r0 = hesapla1(fiyatlar, urunKod, girdi, cfg0);
      if (r0 && r0.durum === 'tamam' && r0.urunAra > r.urunAra) r.kampanya = {oran: k.oran, baslangic: k.baslangic, bitis: k.bitis, eskiAraToplam: r0.araToplam, indirim: yuvarla(r0.araToplam - r.araToplam), eskiUrunAra: r0.urunAra};
    }
    return r;
  }

  // Sipariş özetindeki indirim satırı (Türkçe; yabancı dillerde sayfa çevirisi değiştirir)
  function kampanyaSatiri(r, tl, E) {
    if (!r || !r.kampanya) return '';
    E = E || ['İndirimsiz tutar', 'Kampanya indirimi', 'fiyata dahil', 'Kampanya süresi'];
    var t = function (g) { var x = String(g || '').split('-'); return x[2] + '.' + x[1] + '.' + x[0]; };
    var y = /^(en|de|fr|es|it|ru)/.test((typeof document !== 'undefined' && document.documentElement.lang) || 'tr') ? r.kampanya.oran + '%' : '%' + r.kampanya.oran;
    return '<div class="line kmp"><span>' + E[0] + '</span><span><s>' + tl(r.kampanya.eskiAraToplam) + '</s></span></div>' +
      '<div class="line kmp"><span>' + E[1] + ' ' + y + ' (' + E[2] + ') <small>' + E[3] + ': ' + (r.kampanya.baslangic ? t(r.kampanya.baslangic) + ' – ' : '') + t(r.kampanya.bitis) + '</small></span><span>−' + tl(r.kampanya.indirim) + '</span></div>';
  }

  function hesapla1(fiyatlar, urunKod, girdi, cfg) {
    var G = fiyatlar.genel;
    if (!cfg) return {durum: 'hata', hatalar: [{alan: 'urun', mesaj: 'Ürün bulunamadı.'}]};
    var r;
    // parçalı sipariş (farklı ölçü/tasarım): yalnızca izinli rulo ürünlerinde ve duvar kağıdında; diğerlerinde yok sayılır
    if (girdi && girdi.ekParcalar && cfg.tur === 'rulo' && !PARCALI_RULO[urunKod]) { var gk = {}; for (var a in girdi) if (a !== 'ekParcalar') gk[a] = girdi[a]; girdi = gk; }
    if (cfg.tur === 'rulo' && cfg.kesim) r = kesimHesapla(cfg, G, girdi);
    else if (cfg.tur === 'rulo') r = ruloHesapla(cfg, G, girdi);
    else if (cfg.tur === 'yazi') r = yaziHesapla(cfg, G, girdi);
    else if (cfg.tur === 'kartvizit' || cfg.tur === 'davetiye') r = adetliHesapla(cfg, G, girdi);
    else if (cfg.tur === 'dtf') r = dtfHesapla(cfg, G, girdi);
    else if (cfg.tur === 'duvar') r = duvarHesapla(cfg, G, girdi);
    else if (cfg.tur === 'sabit') r = sabitHesapla(cfg, G, girdi);
    else if (cfg.tur === 'hazir') r = sabitHesapla(cfg, G, girdi); // hazır ürünler (yönlendirme levhası, bayrak tabela): adet × birim fiyat
    else return {durum: 'hata', hatalar: [{alan: 'urun', mesaj: 'Bu ürün türü henüz tanımlı değil.'}]};
    r = asgariUygula(cfg, G, r);
    if (girdi && girdi.yurtdisi && !cfg.yalniz_tr && r && r.durum === 'tamam') return yurtdisiUygula(G, r);
    return kargoUygula(cfg, G, r);
  }

  // Yurt dışına gönderilen siparişler: KDV hariç Türkiye fiyatının %20 üstü, KDV yok (doğarsa ayrıca), kargo alıcıya ait ve ayrıca bildirilir.
  // Ürün bedeli (kargo hariç) sitede hemen ödenir; yurt dışı kargo ücreti en uygun firma bulunduktan sonra ayrıca bildirilir.
  function yurtdisiUygula(genel, r) {
    var c = genel.yurtdisi_carpan || 1.2, k = r.kalemler || {};
    ['baski', 'asgariFarki', 'laminasyon', 'kusgozu', 'cerceve', 'birim', 'adetBasi'].forEach(function (a) { if (typeof k[a] === 'number') k[a] = yuvarla(k[a] * c); });
    r.araToplam = yuvarla(r.araToplam * c); r.kdv = 0; r.toplam = r.araToplam;
    r.yurtdisi = true; r.yurtdisiCarpan = c;
    r.kargoYok = false; r.kargoUcretsiz = false; r.kargoAyrica = false; r.kargoYurtdisi = true; r.kargoUcret = 0; // ürün bedeli hemen ödenir, kargo sonra
    r.genelToplam = r.toplam;
    return r;
  }

  function kargoYazi(r) {
    if (r.kargoYurtdisi) return 'Fiyata dahil değil · yurt dışı kargo ücreti ayrıca bildirilir';
    if (r.tekKargo > 0) return r.tekAsgari ? r.tekKargo.toLocaleString('tr-TR') + ' ₺, ödenecek tutara dahil' : 'Sepette eklenir';
    if (r.kargoYok) return 'Kargoyla gönderilmez · atölyeden ücretsiz teslim veya nakliye (bedeli önceden bildirilir)';
    if (r.kargoUcretsiz) return 'Ücretsiz';
    if (r.kargoAyrica) return 'Ayrıca bildirilir';
    if (r.kargoUcret > 0) return r.kargoUcret.toLocaleString('tr-TR') + ' ₺ (KDV dahil)';
    return 'Alıcı ödemeli';
  }

  // Ölçü kutusuna metre yazılmış olabilir (10 cm'den küçük kenar): uyarır, tek dokunuşla santimetreye çevirir. Siparişi engellemez.
  function metreUyari(yer, kutular, ciz, enFazla) { // dönen değer: müşteri henüz cevap vermediyse true (sipariş düğmesi beklesin)
    if (!yer) return false;
    var v = (kutular || []).map(function (k) { return sayi(k.value); });
    var var_ = v.length === 2 && v[0] > 0 && v[1] > 0 && (v[0] < 10 || v[1] < 10);
    if (!var_) { if (yer.innerHTML) yer.innerHTML = ''; return false; }
    var y = v.map(function (x) { return Math.round((x < 10 ? x * 100 : x) * 10) / 10; }), im = v.join('x');
    if (yer.getAttribute('data-tamam') === im) { if (yer.innerHTML) yer.innerHTML = ''; return false; }
    if (yer.getAttribute('data-iz') === im && yer.innerHTML) return true;
    yer.setAttribute('data-iz', im);
    var oner = !(enFazla && Math.min(y[0], y[1]) > enFazla); // metre sayılsa tek parça basılamayacak ölçüde düzeltme önerilmez
    yer.innerHTML = '<div class="msg warn"><b>Ölçüyü santimetre olarak yazın.</b> ' + (oner ? '<span>Metre yazdıysanız düzeltmek için dokunun:</span> <button type="button" class="linkbtn" data-cevir>' + y[0].toLocaleString('tr-TR') + ' × ' + y[1].toLocaleString('tr-TR') + ' cm</button><br>' : '') + '<button type="button" class="linkbtn" data-dogru>Hayır, ölçü doğru</button></div>';
    var c = yer.querySelector('[data-cevir]');
    if (c) c.addEventListener('click', function () {
      kutular[0].value = String(y[0]).replace('.', ','); kutular[1].value = String(y[1]).replace('.', ','); ciz();
    });
    yer.querySelector('[data-dogru]').addEventListener('click', function () { yer.setAttribute('data-tamam', im); ciz(); });
    return true;
  }
  var M = {hesapla: hesapla,metreUyari: metreUyari,  urunHali: urunHali, dosyaKontrol: dosyaKontrol, sayi: sayi, kargoYazi: kargoYazi, kampanyaAktif: kampanyaAktif, indirimli: indirimli, kampanyaSatiri: kampanyaSatiri, bugun: bugun};
  if (typeof module === 'object' && module.exports) module.exports = M; else kok.IPLMotor = M;
})(typeof self !== 'undefined' ? self : this);
