/* IPL dosya kontrolü: her dosya türü yüklendiği anda tarayıcıda kontrol edilir.
   - JPG/PNG: piksel ölçüsü (mevcut ölçüye göre netlik kontrolü motor.js'de)
   - PDF ve PDF uyumlu AI: pdf.js ile sayfa ölçüsü, içindeki fotoğrafların çözünürlüğü, eğriye çevrilmemiş yazı
   - EPS ve PostScript tabanlı AI: Ghostscript (tarayıcıda) ile PDF'e çevrilir, yazılar eğriye çevrilir, sonra PDF gibi kontrol edilir
   - TIFF: piksel ölçüsü (UTIF)
   - SVG / DXF: ölçü, yazı, küçük parça (kesim için)
   - CDR / DWG: içi tarayıcıda açılamaz; sürüm okunur, müşteriye iki yol sunulur
   - DTF: arka plan otomatik silinebilir (düz zeminde kenardan silme; karmaşık zeminde U²-Net modeli)
   Dönüştürülen dosyada (eğri, PDF, arka plan) baskı dosyası ile müşterinin asıl dosyası birlikte ZIP olarak gönderilir. */
(function () {
  'use strict';
  // Kütüphaneler önce kendi sitemizden, açılmazsa yedek olarak jsDelivr'den yüklenir.
  var KUT = '/siparis/kutuphane/', JSD = 'https://cdn.jsdelivr.net/npm/';
  var CDN = {
    pdfjs: [KUT + 'pdfjs-4.10.38/', JSD + 'pdfjs-dist@4.10.38/legacy/build/'],
    gs: [KUT + 'gs-0.0.2/', JSD + '@jspawn/ghostscript-wasm@0.0.2/'],
    utif: [KUT + 'utif2-4.1.0/UTIF.js', JSD + 'utif2@4.1.0/UTIF.js'],
    ort: [KUT + 'ort-1.20.1/', JSD + 'onnxruntime-web@1.20.1/dist/'],
    u2: KUT + 'u2netp.onnx'
  };
  if (window.IPL_CDN) for (var _k in window.IPL_CDN) CDN[_k] = window.IPL_CDN[_k]; // yalnız deneme ortamı
  function sirayla(liste, fn) { // ilk kaynak açılmazsa sıradakini dener
    liste = [].concat(liste);
    function dene(i) { return fn(liste[i]).catch(function (e) { if (i + 1 < liste.length && !(e && e.kalici)) return dene(i + 1); throw e; }); }
    return dene(0);
  }
  var KABUL = ['pdf', 'ai', 'eps', 'svg', 'cdr', 'dwg', 'dxf', 'jpg', 'jpeg', 'png', 'tif', 'tiff'];
  var KABUL_ATTR = '.pdf,.ai,.eps,.svg,.cdr,.dwg,.dxf,.jpg,.jpeg,.png,.tif,.tiff';
  // Sepetli sayfada müşteri elindeki dosyayı yükler. Resimler baskı için çevrilir; sistemin açamadığı türü baskıdan önce biz kontrol ederiz.
  var RESIM_EK = ['heic', 'heif', 'webp', 'gif', 'bmp', 'avif'];
  var KABUL_GENIS = KABUL.concat(RESIM_EK, ['psd', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp', 'indd', 'idml', 'pub', 'key', 'pages', 'plt', 'skp', 'zip', 'rar', '7z']);
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  // iPhone: listede HEIC yazmazsa telefon fotoğrafı kendiliğinden JPG olarak verir
  var GENIS_ATTR = (IOS ? 'image/jpeg,image/png,' : '') + KABUL_GENIS.filter(function (x) { return !IOS || (x !== 'heic' && x !== 'heif'); }).map(function (x) { return '.' + x; }).join(',');
  function genis() { return sepetMi() || !!window.IPL_DOSYA_SAYFASI; }
  var WA = 'https://wa.me/905325237364?text=';
  var AZAMI_PIKSEL = 16000000; // iPhone tuvali sınırı (~16,7 MP)

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); }
  function uzanti(ad) { return (String(ad || '').split('.').pop() || '').toLowerCase(); }
  function ilk(file, n) { return file.slice(0, n).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function yazi8(u8, a, b) { var s = ''; for (var i = a || 0; i < Math.min(u8.length, b || u8.length); i++) s += String.fromCharCode(u8[i]); return s; }
  function scriptYukle(src) {
    return new Promise(function (ok, red) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { red(new Error('yüklenemedi')); }; document.head.appendChild(s); });
  }
  var _pdfjs = null;
  function pdfjsYukle() {
    if (!_pdfjs) _pdfjs = sirayla(CDN.pdfjs, function (k) { return import(k + 'pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = k + 'pdf.worker.min.mjs'; return m; }); });
    _pdfjs.catch(function () { _pdfjs = null; }); // açılamadıysa bir sonraki dosyada yeniden dener
    return _pdfjs;
  }

  // ---- Ghostscript (tarayıcıda, ayrı işçide): EPS/AI → PDF, yazıları eğriye çevirme
  function gsCalistir(veri, args) {
    return sirayla(CDN.gs, function (k) { return gsKaynak(k, veri.slice(0), args); });
  }
  function gsKaynak(k, veri, args) {
    if (k.charAt(0) === '/') k = location.origin + k; // işçi blob adresinden çalışır: tam adres gerekir
    return new Promise(function (ok, red) {
      var kod = "import Module from '" + k + "gs.mjs';" +
        "self.onmessage=async(e)=>{try{const gs=await Module({locateFile:(p)=>'" + k + "'+p,print(){},printErr(){}});" +
        "gs.FS.writeFile('girdi',new Uint8Array(e.data.veri));const k=gs.callMain(e.data.args);let o=null;try{o=gs.FS.readFile('cikti.pdf');}catch(_){}" +
        "if(o&&o.length>200)self.postMessage({kod:k,o:o},[o.buffer]);else self.postMessage({hata:'cikti yok '+k});}catch(err){self.postMessage({hata:String(err&&err.message||err)});}};";
      var w;
      try { w = new Worker(URL.createObjectURL(new Blob([kod], {type: 'text/javascript'})), {type: 'module'}); } catch (e) { red(e); return; }
      var sure = setTimeout(function () { w.terminate(); red(new Error('zaman aşımı')); }, 180000);
      w.onmessage = function (e) { clearTimeout(sure); w.terminate(); if (e.data.hata) { var h = new Error(e.data.hata); h.kalici = /^cikti yok/.test(e.data.hata); red(h); } else ok(new Blob([e.data.o], {type: 'application/pdf'})); };
      w.onerror = function (e) { clearTimeout(sure); w.terminate(); red(new Error(e.message || 'işçi hatası')); };
      w.postMessage({veri: veri, args: args});
    });
  }
  function pdfeCevir(file, eps) {
    return file.arrayBuffer().then(function (b) {
      return gsCalistir(b, ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=pdfwrite', '-dNoOutputFonts', '-dCompatibilityLevel=1.5'].concat(eps ? ['-dEPSCrop'] : []).concat(['-sOutputFile=cikti.pdf', 'girdi']));
    });
  }

  // ---- PDF çözümleme
  function carp(a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; }
  function pdfCozumle(veri) {
    return pdfjsYukle().then(function (pdfjs) {
      return pdfjs.getDocument({data: veri, isEvalSupported: false}).promise.then(function (doc) {
        return doc.getPage(1).then(function (page) {
          var vp = page.getViewport({scale: 1});
          return Promise.all([page.getOperatorList(), page.getTextContent()]).then(function (r) {
            var ops = r[0], O = pdfjs.OPS, st = [], ctm = vp.transform.slice(), gorseller = [];
            for (var i = 0; i < ops.fnArray.length; i++) {
              var fn = ops.fnArray[i], a = ops.argsArray[i];
              if (fn === O.save) st.push(ctm.slice());
              else if (fn === O.restore) ctm = st.pop() || ctm;
              else if (fn === O.transform) ctm = carp(ctm, a);
              else if (fn === O.paintFormXObjectBegin) { st.push(ctm.slice()); if (a && a[0]) ctm = carp(ctm, a[0]); }
              else if (fn === O.paintFormXObjectEnd) ctm = st.pop() || ctm;
              else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageXObjectRepeat) {
                var w = 0, h = 0, o = a && a[0];
                if (o && typeof o === 'object') { w = o.width; h = o.height; } else { w = a[1]; h = a[2]; }
                var dw = Math.hypot(ctm[0], ctm[1]), dh = Math.hypot(ctm[2], ctm[3]); // görünüm noktası (1/72 inç)
                if (w > 1 && h > 1 && dw > 0 && dh > 0) gorseller.push({w: w, h: h, dw: dw, dh: dh});
              }
            }
            var yazi = r[1].items.some(function (it) { return it.str && it.str.trim(); });
            var metinOrnek = r[1].items.map(function (it) { return it.str || ''; }).join(' ').slice(0, 400);
            var sayfaAlan = vp.width * vp.height;
            gorseller = gorseller.filter(function (g) { return g.dw * g.dh > sayfaAlan * 0.01; }); // çok küçük süsler sayılmaz
            // önizleme
            var s = Math.min(2, 600 / Math.max(vp.width, vp.height)), v2 = page.getViewport({scale: s});
            var cv = document.createElement('canvas'); cv.width = Math.ceil(v2.width); cv.height = Math.ceil(v2.height);
            var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
            return page.render({canvasContext: cx, viewport: v2}).promise.then(function () {
              return new Promise(function (ok) { cv.toBlob(function (b) { ok(b ? URL.createObjectURL(b) : null); }, 'image/png'); });
            }, function () { return null; }).then(function (url) {
              var mmG = vp.width / 72 * 25.4;
              // kesim ölçümü için ayrı, daha keskin bir kare (en uzun kenar 1600 px)
              var harfMm = null;
              try {
                var s3 = Math.min(4, 1600 / Math.max(vp.width, vp.height)), v3 = page.getViewport({scale: s3});
                var cv3 = document.createElement('canvas'); cv3.width = Math.ceil(v3.width); cv3.height = Math.ceil(v3.height);
                var cx3 = cv3.getContext('2d'); cx3.fillStyle = '#fff'; cx3.fillRect(0, 0, cv3.width, cv3.height);
                return page.render({canvasContext: cx3, viewport: v3}).promise.then(function () {
                  harfMm = enKucukHarfRaster(cv3, mmG); // {mm, en, boy}
                  return {sayfa: doc.numPages, mm: {w: mmG, h: vp.height / 72 * 25.4}, gorseller: gorseller, yazi: yazi, url: url, metinOrnek: metinOrnek, harfMm: harfMm};
                }, function () {
                  return {sayfa: doc.numPages, mm: {w: mmG, h: vp.height / 72 * 25.4}, gorseller: gorseller, yazi: yazi, url: url, metinOrnek: metinOrnek, harfMm: null};
                });
              } catch (_) {}
              return {sayfa: doc.numPages, mm: {w: mmG, h: vp.height / 72 * 25.4}, gorseller: gorseller, yazi: yazi, url: url, metinOrnek: metinOrnek, harfMm: null};
            });
          });
        });
      });
    });
  }

  // ---- kesim işlerinde gerçek en küçük harf yüksekliği
  // Fiyat kademesi en küçük harfe göre belirlendiği için müşterinin beyanına güvenmiyoruz:
  // dosyanın görüntüsündeki bağlantılı mürekkep parçalarının yüksekliği ölçülür, nokta/aksan
  // gibi kırıntılar elenir, kalanların en küçüğü gerçek harf yüksekliği sayılır.
  function enKucukHarfRaster(cv, mmGenislik) {
    try {
      var w = cv.width, h = cv.height;
      if (!(w > 0 && h > 0 && mmGenislik > 0)) return null;
      var p = cv.getContext('2d').getImageData(0, 0, w, h).data;
      var n = w * h, ink = new Uint8Array(n), i, j;
      for (i = 0, j = 0; i < n; i++, j += 4) {
        var a = p[j + 3], l = p[j] * 0.299 + p[j + 1] * 0.587 + p[j + 2] * 0.114;
        ink[i] = (a > 40 && l < 200) ? 1 : 0;
      }
      var etiket = new Uint8Array(n), yigin = new Int32Array(n), kutu = [];
      for (var b = 0; b < n; b++) {
        if (!ink[b] || etiket[b]) continue;
        var bas = 0, son = 0; yigin[son++] = b; etiket[b] = 1;
        var x0 = b % w, y0 = (b / w) | 0, x1 = x0, y1 = y0, alan = 0;
        while (bas < son) {
          var k = yigin[bas++], kx = k % w, ky = (k / w) | 0; alan++;
          if (kx < x0) x0 = kx; if (kx > x1) x1 = kx; if (ky < y0) y0 = ky; if (ky > y1) y1 = ky;
          if (kx > 0 && ink[k - 1] && !etiket[k - 1]) { etiket[k - 1] = 1; yigin[son++] = k - 1; }
          if (kx < w - 1 && ink[k + 1] && !etiket[k + 1]) { etiket[k + 1] = 1; yigin[son++] = k + 1; }
          if (ky > 0 && ink[k - w] && !etiket[k - w]) { etiket[k - w] = 1; yigin[son++] = k - w; }
          if (ky < h - 1 && ink[k + w] && !etiket[k + w]) { etiket[k + w] = 1; yigin[son++] = k + w; }
        }
        if (alan >= 8) kutu.push({y: y1 - y0 + 1, x0: x0, x1: x1, y0: y0, y1: y1, alan: alan});
      }
      if (!kutu.length) return null;
      var boylar = kutu.map(function (x) { return x.y; }).sort(function (a2, b2) { return a2 - b2; });
      var ortanca = boylar[(boylar.length / 2) | 0];
      var esik = Math.max(3, ortanca * 0.12);                 // kırıntılar elenir
      var aday = kutu.filter(function (x) { return x.y >= esik; });
      // i/ö/ü noktası, ğ/ş işareti, nokta, virgül, kesme ve tire harf sayılmaz; ama küçük puntolu ayrı bir satır sayılır
      function satir(c) { return aday.filter(function (q) { return Math.abs((q.y0 + q.y1) - (c.y0 + c.y1)) <= c.y && q.y > c.y * 0.6 && q.y < c.y * 1.7; }); }
      // işaret, harfinin tam üstünde/altında ve ortasında durur; bir harfte en çok iki tanedir (ü, ö)
      function sahip(c) { return aday.filter(function (q) { var bosluk = Math.max(q.y0 - c.y1, c.y0 - q.y1);
        return q !== c && c.y < q.y * 0.5 && bosluk < q.y * 0.45 && Math.abs((q.x0 + q.x1) - (c.x0 + c.x1)) / 2 <= Math.max((q.x1 - q.x0) * 0.36, q.y * 0.2); })[0]; }
      function isaretSatiri(st) { var hs = st.map(sahip); return hs.every(function (h) { return h && hs.filter(function (x) { return x === h; }).length <= 2; }); }
      function yaninda(c) { return aday.some(function (q) { return q !== c && c.y < q.y * 0.5 && c.y0 >= q.y0 - q.y * 0.15 && c.y1 <= q.y1 + q.y * 0.4; }); }
      var kalan = aday.filter(function (c) {
        if (c.y >= ortanca * 0.75 && aday.length < 3) return true;
        var st = satir(c);
        if (isaretSatiri(st)) return false;
        return !(yaninda(c) && st.length <= 3);
      });
      if (!kalan.length) kalan = aday; if (!kalan.length) return null;
      var enKucukPx = Math.min.apply(null, kalan.map(function (x) { return x.y; }));
      var X0 = Math.min.apply(null, kutu.map(function (x) { return x.x0; })), X1 = Math.max.apply(null, kutu.map(function (x) { return x.x1; }));
      var Y0 = Math.min.apply(null, kutu.map(function (x) { return x.y0; })), Y1 = Math.max.apply(null, kutu.map(function (x) { return x.y1; }));
      // mm: dosyanın kendi ölçüsünde; en/boy: yazının toplam genişliğine ve yüksekliğine oranı (müşteri başka ölçü girerse harf de ona göre küçülür)
      return {mm: enKucukPx * (mmGenislik / w), en: enKucukPx / (X1 - X0 + 1), boy: enKucukPx / (Y1 - Y0 + 1)};
    } catch (_) { return null; }
  }

  // ---- CDR / DWG sürümü
  var CDR_SURUM = {14: 'X4', 15: 'X5', 16: 'X6', 17: 'X7', 18: 'X8', 19: '2017', 20: '2018', 21: '2019', 22: '2020', 23: '2021', 24: '2022', 25: '2023', 26: '2024', 27: '2025', 28: '2026'};
  function cdrHarf(c) { if (c >= '0' && c <= '9') return +c; if (c >= 'A' && c <= 'Z') return 10 + c.charCodeAt(0) - 65; if (c >= 'a' && c <= 'z') return 10 + c.charCodeAt(0) - 97; return null; }
  function cdrSurum(file) {
    return ilk(file, 16).then(function (h) {
      if (yazi8(h, 0, 4) === 'RIFF' && yazi8(h, 8, 11).toUpperCase() === 'CDR') return cdrHarf(yazi8(h, 11, 12));
      if (h[0] !== 0x50 || h[1] !== 0x4b) return null;
      // ZIP (X4 ve sonrası): content/riffData.cdr ya da content/root.dat girdisinin ilk baytları
      return file.slice(0, Math.min(file.size, 4 * 1048576)).arrayBuffer().then(function (b) {
        var u = new Uint8Array(b), dv = new DataView(b), p = 0;
        function sonraki() {
          while (p + 30 < u.length) {
            if (dv.getUint32(p, true) === 0x04034b50) {
              var yon = dv.getUint16(p + 8, true), boy = dv.getUint32(p + 18, true), n = dv.getUint16(p + 26, true), ek = dv.getUint16(p + 28, true);
              var ad = yazi8(u, p + 30, p + 30 + n), bas = p + 30 + n + ek;
              p = bas + (boy || 0);
              if (/content\/(riffData\.cdr|root\.dat)$/i.test(ad)) {
                var parca = u.slice(bas, bas + Math.min(boy || 65536, 65536));
                if (yon === 0) return Promise.resolve(parca);
                if (yon === 8 && typeof DecompressionStream === 'function') {
                  var ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(parca).catch(function () {}); w.close().catch(function () {});
                  var rd = ds.readable.getReader();
                  return rd.read().then(function (x) { try { rd.cancel(); } catch (_) {} return x.value || null; }, function () { return null; });
                }
                return Promise.resolve(null);
              }
              if (!boy) return Promise.resolve(null);
            } else p++;
          }
          return Promise.resolve(null);
        }
        return sonraki().then(function (r) { return r && yazi8(r, 0, 4) === 'RIFF' ? cdrHarf(yazi8(r, 11, 12)) : null; });
      });
    }).catch(function () { return null; });
  }
  var DWG_SURUM = {AC1015: '2000', AC1018: '2004', AC1021: '2007', AC1024: '2010', AC1027: '2013', AC1032: '2018'};

  // ---- TIFF
  function tiffOku(file) {
    return (window.UTIF ? Promise.resolve() : sirayla(CDN.utif, scriptYukle)).then(function () {
      return file.arrayBuffer().then(function (buf) {
        var ifds = window.UTIF.decode(buf), f = ifds[0];
        var w = f.width || (f.t256 && f.t256[0]), h = f.height || (f.t257 && f.t257[0]), url = null;
        if (w * h <= 25000000) {
          try {
            window.UTIF.decodeImage(buf, f);
            var rgba = window.UTIF.toRGBA8(f), cv = document.createElement('canvas'), s = Math.min(1, 600 / Math.max(w, h));
            var tam = document.createElement('canvas'); tam.width = w; tam.height = h; tam.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer), w, h), 0, 0);
            cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s)); cv.getContext('2d').drawImage(tam, 0, 0, cv.width, cv.height);
            url = cv.toDataURL('image/jpeg', 0.85);
          } catch (_) {}
        }
        return {px: {w: w, h: h}, url: url};
      });
    });
  }

  // ---- SVG
  function svgBirim(v, vb) {
    if (!v) return null;
    var m = String(v).trim().match(/^([\d.]+)\s*(mm|cm|in|pt|pc|px)?$/i); if (!m) return null;
    var n = parseFloat(m[1]), b = (m[2] || 'px').toLowerCase();
    return n * {mm: 1, cm: 10, 'in': 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96}[b];
  }
  function svgHarf(s, w, h) {
    return new Promise(function (ok) {
      var o = Math.min(1600 / Math.max(w, h), 4 * 96 / 25.4), gw = Math.max(1, Math.round(w * o)), gh = Math.max(1, Math.round(h * o));
      var k = s.cloneNode(true);
      if (!k.getAttribute('viewBox')) k.setAttribute('viewBox', '0 0 ' + (w * 96 / 25.4) + ' ' + (h * 96 / 25.4));
      k.setAttribute('width', gw); k.setAttribute('height', gh);
      var im = new Image(), sure = setTimeout(function () { ok(null); }, 8000);
      im.onload = function () { clearTimeout(sure); try { var cv = document.createElement('canvas'); cv.width = gw; cv.height = gh; var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, gw, gh); cx.drawImage(im, 0, 0, gw, gh); ok(enKucukHarfRaster(cv, w)); } catch (_) { ok(null); } };
      im.onerror = function () { clearTimeout(sure); ok(null); };
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(k));
    });
  }
  function svgOku(file) {
    return file.text().then(function (t) {
      var d = new DOMParser().parseFromString(t, 'image/svg+xml'), s = d.documentElement;
      if (!s || s.nodeName.toLowerCase() !== 'svg') throw new Error('svg değil');
      var vb = (s.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
      var w = svgBirim(s.getAttribute('width')), h = svgBirim(s.getAttribute('height'));
      if (!(w && h) && vb.length === 4) { w = vb[2] * 25.4 / 96; h = vb[3] * 25.4 / 96; }
      var yazi = d.getElementsByTagName('text').length > 0, gorsel = d.getElementsByTagName('image').length > 0;
      // en küçük parça: görünmez bir kapta çizilip her şeklin kutusu ölçülür
      var enKucuk = null;
      try {
        var kap = document.createElement('div'); kap.style.cssText = 'position:absolute;left:-99999px;top:0;width:1000px;height:1000px;overflow:hidden';
        var kopya = document.importNode(s, true); kopya.setAttribute('width', '1000'); kopya.setAttribute('height', '1000');
        kap.appendChild(kopya); document.body.appendChild(kap);
        var kok = kopya.getBBox(), olcek = (w || 1) / Math.max(kok.width || 1, 1);
        kopya.querySelectorAll('path,polygon,rect,circle,ellipse').forEach(function (el) {
          var b = el.getBBox(), m = Math.min(b.width, b.height) * olcek; if (m > 0 && (enKucuk === null || m < enKucuk)) enKucuk = m;
        });
        // kopyanın görünüm ölçeği: viewBox → mm
        if (vb.length === 4 && w) { olcek = w / vb[2]; enKucuk = null;
          kopya.querySelectorAll('path,polygon,rect,circle,ellipse').forEach(function (el) { var b = el.getBBox(), m = Math.min(b.width, b.height) * olcek; if (m > 0 && (enKucuk === null || m < enKucuk)) enKucuk = m; }); }
        document.body.removeChild(kap);
      } catch (_) {}
      var url = null; try { url = URL.createObjectURL(new Blob([t], {type: 'image/svg+xml'})); } catch (_) {}
      // içinde hiç çizilebilir nesne yoksa dosya boş demektir (boş SVG 'uygun' görünüyordu)
      var nesneSay = d.querySelectorAll('path,polygon,polyline,rect,circle,ellipse,line,text,tspan,image,use,foreignObject').length;
      var sonucSvg = {mm: w && h ? {w: w, h: h} : null, yazi: yazi, gorsel: gorsel, enKucukMm: enKucuk, url: url, harfMm: null, bosSvg: nesneSay === 0};
      if (sonucSvg.bosSvg || !(w && h)) return sonucSvg;
      // kesim fiyatı için en küçük harf: şekil kutularından değil, çizilmiş halinden ölçülür
      // (bütün yazı tek yolda birleştirilmişse kutu yazının tamamını verir ve fiyat olduğundan düşük çıkardı)
      return svgHarf(s, w, h).then(function (hm) { sonucSvg.harfMm = hm; return sonucSvg; }, function () { return sonucSvg; });
    });
  }

  // ---- DXF
  var DXF_BIRIM = {1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000};
  function dxfOku(file) {
    return file.text().then(function (t) {
      var L = t.split(/\r?\n/).map(function (x) { return x.trim(); });
      function baslik(ad) { var i = L.indexOf(ad); if (i < 0) return null; var o = {}; for (var j = i + 1; j < i + 14 && j + 1 < L.length; j += 2) { if (L[j] === '9') break; o[L[j]] = parseFloat(L[j + 1]); } return o; }
      var birimKod = (baslik('$INSUNITS') || {})['70'], birim = DXF_BIRIM[birimKod] || null;
      var mn = baslik('$EXTMIN'), mx = baslik('$EXTMAX'), w = null, h = null;
      if (mn && mx && isFinite(mx['10'] - mn['10'])) { w = mx['10'] - mn['10']; h = mx['20'] - mn['20']; }
      if (!(w > 0 && h > 0) || Math.abs(w) > 1e9) { // EXT yoksa noktalardan
        var xs = [], ys = [];
        for (var i = 0; i + 1 < L.length; i += 2) { if (L[i] === '10') xs.push(parseFloat(L[i + 1])); if (L[i] === '20') ys.push(parseFloat(L[i + 1])); }
        if (xs.length) { w = Math.max.apply(null, xs) - Math.min.apply(null, xs); h = Math.max.apply(null, ys) - Math.min.apply(null, ys); }
      }
      var yazi = /\n\s*(TEXT|MTEXT)\s*\n/.test('\n' + t + '\n');
      // dosyada çizilmiş bir nesne var mı? (boş ya da bozuk DXF'i ayırt etmek için)
      var nesne = /\n\s*(LINE|LWPOLYLINE|POLYLINE|CIRCLE|ARC|SPLINE|ELLIPSE|TEXT|MTEXT|ATTDEF|INSERT|HATCH|POINT|SOLID|3DFACE|REGION|BODY|3DSOLID|SURFACE|MESH|TRACE|DIMENSION|LEADER|MLEADER|MLINE|XLINE|RAY|SHAPE|WIPEOUT|IMAGE|ACAD_PROXY_ENTITY|ACAD_TABLE|TOLERANCE|HELIX|LWPOLYLINE)\s*\n/.test('\n' + t + '\n');
      // bosDxf: dosyada hiç çizim yok (gerçekten boş/bozuk). olcusuzDxf: çizim var ama ölçü okunamadı (blok/INSERT vb.) — reddetmeyip elle bakarız.
      return {mm: w > 0 && h > 0 ? {w: w * (birim || 1), h: h * (birim || 1)} : null, birimBelli: !!birim, yazi: yazi,
              bosDxf: !nesne && !(w > 0 && h > 0), olcusuzDxf: nesne && !(w > 0 && h > 0)};
    });
  }

  // ---- resim
  function seffafMi(im) {
    try {
      var s = Math.min(1, 400 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * s)), h = Math.max(1, Math.round(im.naturalHeight * s));
      var cv = document.createElement('canvas'); cv.width = w; cv.height = h; var cx = cv.getContext('2d'); cx.drawImage(im, 0, 0, w, h);
      var p = cx.getImageData(0, 0, w, h).data; for (var i = 3; i < p.length; i += 4) if (p[i] < 250) return true; return false;
    } catch (e) { return null; }
  }
  function resimOku(file) {
    return new Promise(function (ok, red) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { ok({px: file.iplPx || {w: im.naturalWidth, h: im.naturalHeight}, url: url, seffaf: uzanti(file.name) === 'png' ? seffafMi(im) : false, im: im}); };
      im.onerror = function () { red(new Error('resim açılamadı')); };
      im.src = url;
    });
  }

  // ---- dosyayı tanı ve oku
  // bilgi: {ad, uz, grup: resim|pdf|vektor|ikili, px, mm, url, yazi, gorseller, sayfa, cevrildi, surum, hata, ...}
  function oku(file) {
    var uz = uzanti(file.name), b = {ad: file.name, uz: uz, file: file, grup: null};
    if (file.iplTasarim) { b.grup = 'resim'; b.tasarim = true; b.px = file.iplPx; return resimOku(file).then(function (r) { b.url = r.url; b.seffaf = true; return b; }, function () { return b; }); }
    return ilk(file, 1024).then(function (h) {
      var bas = yazi8(h, 0, 8);
      if (h[0] === 0x89 && bas.slice(1, 4) === 'PNG' || (h[0] === 0xff && h[1] === 0xd8)) {
        b.grup = 'resim'; return resimOku(file).then(function (r) { b.px = r.px; b.url = r.url; b.seffaf = r.seffaf; return b; });
      }
      if (bas.slice(0, 4) === 'II*\u0000' || bas.slice(0, 4) === 'MM\u0000*') {
        b.grup = 'resim'; b.tiff = true; return tiffOku(file).then(function (r) { b.px = r.px; b.url = r.url; return b; });
      }
      if (bas.slice(0, 5) === '%PDF-' || yazi8(h, 0, 1024).indexOf('%PDF-') >= 0) {
        b.grup = 'pdf'; return file.arrayBuffer().then(pdfCozumle).then(function (r) {
          for (var k in r) b[k] = r[k];
          if (/without PDF Content|PDF içeriği olmadan/i.test(r.metinOrnek || '')) { b.grup = 'ikili'; b.neden = 'ai'; } // "PDF uyumlu" kapalı kaydedilmiş Illustrator dosyası
          return b;
        });
      }
      if (bas.slice(0, 4) === '%!PS' || (h[0] === 0xc5 && h[1] === 0xd0 && h[2] === 0xd3 && h[3] === 0xc6)) {
        // EPS ya da eski (PostScript tabanlı) AI: PDF'e çevrilip kontrol edilir
        b.grup = 'pdf'; b.donusum = 'eps';
        return pdfeCevir(file, true).then(function (pdf) {
          b.cevrilmis = pdf; b.cevrildi = 'pdf';
          return pdf.arrayBuffer().then(pdfCozumle).then(function (r) { for (var k in r) b[k] = r[k]; b.yazi = false; return b; });
        }, function () { b.grup = 'ikili'; b.neden = 'eps'; return b; });
      }
      if (uz === 'cdr' || (bas.slice(0, 4) === 'RIFF' && yazi8(h, 8, 11).toUpperCase() === 'CDR')) {
        b.grup = 'ikili'; b.neden = 'cdr'; return cdrSurum(file).then(function (v) { b.surum = v; return b; });
      }
      if (/^AC10\d\d/.test(bas.slice(0, 6))) { b.grup = 'ikili'; b.neden = 'dwg'; b.surum = DWG_SURUM[bas.slice(0, 6)] || null; return b; }
      if (RESIM_EK.indexOf(uz) >= 0) { // WebP, GIF, BMP, AVIF ve (Safari'de) HEIC: tarayıcı açabiliyorsa baskı için JPG/PNG'ye çevrilir
        return resimOku(file).then(function (r) {
          b.grup = 'resim'; b.px = r.px; b.url = r.url; b.seffaf = seffafMi(r.im) === true;
          return new Promise(function (ok) { var cv = tuval(r.px.w, r.px.h); cv.getContext('2d').drawImage(r.im, 0, 0); cv.toBlob(function (x) { if (x && x.size > 1000) { b.cevrilmis = x; b.cevrilmisAd = b.seffaf ? '.png' : '.jpg'; } ok(b); }, b.seffaf ? 'image/png' : 'image/jpeg', 0.95); });
        }, function () { b.grup = 'ikili'; b.neden = 'bilinmiyor'; return b; });
      }
      var t = yazi8(h, 0, 1024);
      if (uz === 'svg' || /<svg[\s>]/i.test(t)) { b.grup = 'vektor'; return svgOku(file).then(function (r) { for (var k in r) b[k] = r[k]; return b; }); }
      if (uz === 'dxf' || /^\s*0\s*\r?\n\s*SECTION/.test(t)) { b.grup = 'vektor'; b.dxf = true; return dxfOku(file).then(function (r) { for (var k in r) b[k] = r[k]; return b; }); }
      if (uz === 'ai') { b.grup = 'ikili'; b.neden = 'ai'; return b; }
      b.grup = 'ikili'; b.neden = 'bilinmiyor'; return b;
    }).catch(function (e) { b.grup = 'ikili'; b.neden = 'acilamadi'; b.hata = String(e && e.message || e); return b; });
  }

  // ---- durum: sonuc = uygun | onay | uygun-degil | yazi | iki-secenek | bekle | arka
  // C: ürün ayarı (ppi), enCm/boyCm: baskı ölçüsü, o: {dtf, kesim, sabitMm}
  function oranKontrol(dw, dh, enCm, boyCm) {
    var dikey = (dh >= dw) === (boyCm >= enCm), pw = dikey ? dw : dh, ph = dikey ? dh : dw;
    return {dondur: !dikey, sapma: Math.round(Math.abs(pw / ph - enCm / boyCm) / (enCm / boyCm) * 100)};
  }
  function ppiEsik(C, enCm, boyCm) {
    var p = C.ppi || {uygun: 250, uyari: 180};
    return (C.ppi_kucuk && Math.max(enCm, boyCm) < C.ppi_kucuk.sinir_cm) ? C.ppi_kucuk : p;
  }
  var GW_SEPET = document.documentElement.classList.contains('gw') && !(window.IPL_DIL && window.IPL_DIL !== 'tr'); // Yeni düzeninde ödeme sepette yapılır (yalnız Türkçe; yabancı dilde sepet yok)
  var M_UYGUN = window.IPL_DOSYA_SAYFASI ? '✓ Dosyanız baskıya uygun.' : GW_SEPET ? '✓ Dosyanız baskıya uygun. Sepete ekleyebilirsiniz.' : '✓ Dosyanız baskıya uygun. Ödemenizi hemen yapabilirsiniz.';
  function durum(C, b, enCm, boyCm, o) {
    o = o || {};
    if (!b) return null;
    if (b.grup === 'ikili') {
      var t = {cdr: 'Sistemimiz CorelDRAW (CDR) dosyalarının içini otomatik kontrol edemiyor.', dwg: 'Sistemimiz AutoCAD (DWG) dosyalarının içini otomatik kontrol edemiyor.',
        eps: 'Bu EPS dosyasını sistemimiz açamadı.', ai: 'Bu Illustrator (AI) dosyası "PDF uyumlu" seçeneği kapalı kaydedildiği için sistemimiz içini açamıyor.'}[b.neden] || 'Bu dosyayı sistemimiz açamadı.';
      if (b.neden === 'cdr' && b.surum && b.surum > 20) t += ' ' + 'Dosyanız CorelDRAW 2018 sürümünden daha yeni bir sürümle kaydedilmiş; atölyemizdeki CorelDRAW 2018 ile açılmayabilir.' + ' (CorelDRAW ' + (CDR_SURUM[b.surum] || b.surum) + ')';
      return {sonuc: 'iki-secenek', metin: t};
    }
    if (o.sabitMm) { enCm = o.sabitMm.w / 10; boyCm = o.sabitMm.h / 10; }
    // boş dosya hemen söylenir, ölçü girilmesi beklenmez
    if (b.bosSvg) return {sonuc: 'uygun-degil', metin: '✗ SVG dosyanızın içinde çizim bulunamadı; dosya boş ya da bozuk görünüyor. Dosyayı tasarım programınızda açıp yeniden kaydedin ya da bize WhatsApp\'tan ulaşın.'};
    if (!(enCm > 0 && boyCm > 0)) return {sonuc: 'bekle', metin: 'Dosyanızın baskıya uygun olup olmadığını görmek için önce ölçüyü yazın.'};
    var notlar = [], sonuc = 'uygun';
    if (o.kesim && !b.tasarim && (b.grup === 'resim' || (b.gorseller && b.gorseller.length))) {
      return {sonuc: 'iki-secenek', metin: 'Folyo kesim için dosyanın çizim (vektörel) olması gerekir; bu dosya resim olarak kaydedilmiş.', yol1: 'Yazınızı ya da logonuzu çizim olarak (PDF, AI, SVG ya da DXF) kaydedip yeniden yükleyin. Sistem hemen kontrol eder, ödemenizi hemen yaparsınız.'};
    }
    if (b.grup === 'resim') {
      if (b.tasarim) return {sonuc: 'uygun', metin: GW_SEPET ? '✓ Tasarımınız baskıya hazır. Sepete ekleyebilirsiniz.' : '✓ Tasarımınız baskıya hazır. Ödemenizi hemen yapabilirsiniz.'};
      var k = window.IPLMotor.dosyaKontrol({ppi: (C.ppi || {uygun: 250, uyari: 180}), ppi_kucuk: C.ppi_kucuk}, b.px, enCm, boyCm);
      if (o.payCm > 0 && (o.ek || k.oranSapma > 2)) { // duvar kağıdı: dosyaya kesim/birleşme payı eklenmiş olabilir
        var kp = window.IPLMotor.dosyaKontrol({ppi: (C.ppi || {uygun: 250, uyari: 180}), ppi_kucuk: C.ppi_kucuk}, b.px, enCm + 2 * o.payCm, boyCm + 2 * o.payCm);
        // parçalı siparişte çözünürlük her zaman gerçekten basılan (paylı) ölçüye göre; şekil, duvar ya da paylı ölçüden hangisine uyuyorsa ona göre
        if (o.ek) { if (k.oranSapma < kp.oranSapma) { kp.oranSapma = k.oranSapma; kp.dondur = k.dondur; } k = kp; }
        else if (kp.oranSapma < k.oranSapma) k = kp;
      }
      if (k.sonuc === 'uygun-degil') return {sonuc: 'uygun-degil', metin: '✗ Dosyanız baskıya uygun değil: bu ölçüde basılırsa bulanık çıkar.'};
      if (k.sonuc === 'inceleme') { sonuc = 'onay'; notlar.push('Dosyanız bu ölçü için biraz düşük kalitede: baskı olur ama yakından bakınca hafif bulanık görünebilir.'); }
      if (k.dondur) { sonuc = 'onay'; notlar.push(o.sabitMm ? 'Dosyanız baskı ölçüsüne göre ters: biri yatay, diğeri dikey.' : 'Dosyanız ile girdiğiniz ölçü ters: biri yatay, diğeri dikey.'); }
      if (k.oranSapma > 2) { sonuc = 'onay'; notlar.push(o.sabitMm ? 'Dosyanızın şekli baskı ölçüsünden farklı: baskıda kenarlar kesilebilir ya da boş kalabilir.' : 'Dosyanızın şekli girdiğiniz ölçüden farklı: baskıda kenarlar kesilebilir ya da boş kalabilir.'); }
      if (o.dtf && !b.seffaf && !b.arkaOnay) {
        return {sonuc: 'arka', metin: (b.uz === 'png' ? 'Bu PNG dosyasında şeffaf alan yok: tasarımın arka planı da dikdörtgen olarak basılır.' : 'Bu dosyada şeffaf alan yok: tasarımın arka planı da dikdörtgen olarak basılır.') + (notlar.length ? ' ' + notlar.join(' ') : ''), alt: sonuc};
      }
    } else {
      // pdf ya da vektör: ölçü/oran, içindeki fotoğraflar, yazılar
      if (b.mm) {
        var r = oranKontrol(b.mm.w, b.mm.h, enCm, boyCm);
        if (o.payCm > 0 && r.sapma > 2) { var rp = oranKontrol(b.mm.w, b.mm.h, enCm + 2 * o.payCm, boyCm + 2 * o.payCm); if (rp.sapma < r.sapma) r = rp; }
        if (r.dondur) { sonuc = 'onay'; notlar.push(o.sabitMm ? 'Dosyanız baskı ölçüsüne göre ters: biri yatay, diğeri dikey.' : 'Dosyanız ile girdiğiniz ölçü ters: biri yatay, diğeri dikey.'); }
        if (r.sapma > 2) { sonuc = 'onay'; notlar.push(o.sabitMm ? 'Dosyanızın şekli baskı ölçüsünden farklı: baskıda kenarlar kesilebilir ya da boş kalabilir.' : 'Dosyanızın şekli girdiğiniz ölçüden farklı: baskıda kenarlar kesilebilir ya da boş kalabilir.'); }
      }
      if (b.gorseller && b.gorseller.length && b.mm) {
        var olcek = (Math.max(enCm, boyCm) + (o.payCm > 0 && o.ek ? 2 * o.payCm : 0)) * 10 / Math.max(b.mm.w, b.mm.h), en = 1e9;
        b.gorseller.forEach(function (g) { var ppi = Math.min(g.w / (g.dw / 72 * olcek), g.h / (g.dh / 72 * olcek)); if (ppi < en) en = ppi; });
        var e = ppiEsik(C, enCm, boyCm);
        if (en < e.uyari) return {sonuc: 'uygun-degil', metin: '✗ Dosyanızdaki fotoğraf bu ölçüde basılırsa bulanık çıkar.'};
        if (en < e.uygun) { sonuc = 'onay'; notlar.push('Dosyanızdaki fotoğraf bu ölçü için biraz düşük kalitede: baskı olur ama yakından bakınca hafif bulanık görünebilir.'); }
      }
      if (b.grup === 'vektor' && b.gorsel) return {sonuc: 'iki-secenek', metin: 'Dosyanızın içinde fotoğraf var; sistemimiz SVG içindeki fotoğrafı kontrol edemiyor.'};
      // boş ya da bozuk DXF: içinde çizim yoksa "uygun" denmemeli
      if (b.dxf && b.bosDxf) return {sonuc: 'uygun-degil', metin: '✗ DXF dosyanızın içinde çizim bulunamadı; dosya boş ya da bozuk görünüyor. Dosyayı tasarım programınızda açıp yeniden kaydedin ya da bize WhatsApp\'tan ulaşın.'};
      // çizim var ama ölçüsünü okuyamadık (ör. çizim blok içinde): "uygun" demiyoruz, ama reddetmiyoruz da — biz bakarız
      if (b.dxf && b.olcusuzDxf) return {sonuc: 'iki-secenek', metin: 'DXF dosyanızda çizim var ama ölçüsünü otomatik okuyamadık.'};
      if (b.dxf && !b.birimBelli) notlar.push('DXF dosyanızda ölçü birimi yazmıyor; milimetre kabul ettik.');
      if (o.kesim && b.enKucukMm !== null && b.enKucukMm !== undefined && b.enKucukMm > 0) {
        var gercek = b.enKucukMm * (b.mm ? Math.max(enCm, boyCm) * 10 / Math.max(b.mm.w, b.mm.h) : 1);
        if (gercek < 3) return {sonuc: 'uygun-degil', metin: '✗ Dosyanızda 3 mm\'den küçük parçalar var: bunlar kesimde kopar ya da yapıştırılamaz. Bize WhatsApp\'tan ya da e-postayla ulaşın, birlikte çözelim.'};
      }
      if (b.yazi) {
        if (b.grup === 'vektor') return {sonuc: 'iki-secenek', metin: 'Dosyanızdaki yazılar eğriye çevrilmemiş.'};
        return {sonuc: 'yazi', metin: 'Dosyanızdaki yazılar eğriye çevrilmemiş. Yazı tipi bizde farklı görünebilir.' + (notlar.length ? ' ' + notlar.join(' ') : ''), alt: sonuc};
      }
      if (b.sayfa > 1 && !o.ciftSayfa) notlar.push('Dosyanızda birden fazla sayfa var; yalnızca ilk sayfa basılır.');
    }
    if (sonuc === 'uygun') return {sonuc: 'uygun', metin: (o.ek ? '✓ Bu parçanın dosyası baskıya uygun.' : M_UYGUN) + (notlar.length ? ' ' + notlar.join(' ') : '')};
    return {sonuc: 'onay', metin: notlar.join(' ')};
  }

  // ---- arka plan silme
  function tuval(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function duzZeminSil(cx, w, h) {
    var d = cx.getImageData(0, 0, w, h), p = d.data, n = w * h;
    // kenar piksellerinin baskın rengi
    var say = {}, en = 0, baskin = null;
    function anahtar(i) { return (p[i] >> 4) + ',' + (p[i + 1] >> 4) + ',' + (p[i + 2] >> 4); }
    var kenar = [];
    for (var x = 0; x < w; x++) { kenar.push(x, (h - 1) * w + x); }
    for (var y = 0; y < h; y++) { kenar.push(y * w, y * w + w - 1); }
    kenar.forEach(function (k) { var a = anahtar(k * 4); say[a] = (say[a] || 0) + 1; if (say[a] > en) { en = say[a]; baskin = k; } });
    var br = p[baskin * 4], bg = p[baskin * 4 + 1], bb = p[baskin * 4 + 2];
    function fark(i) { var dr = p[i] - br, dg = p[i + 1] - bg, db = p[i + 2] - bb; return Math.sqrt(dr * dr + dg * dg + db * db); }
    var uyan = kenar.filter(function (k) { return fark(k * 4) < 30; }).length / kenar.length;
    if (uyan < 0.9) return false; // düz zemin değil
    var TOL = 38, zemin = new Uint8Array(n), kuyruk = new Int32Array(n), bas = 0, son = 0;
    kenar.forEach(function (k) { if (!zemin[k] && fark(k * 4) < TOL) { zemin[k] = 1; kuyruk[son++] = k; } });
    while (bas < son) {
      var i = kuyruk[bas++], xx = i % w, yy = (i / w) | 0;
      var kom = [xx > 0 ? i - 1 : -1, xx < w - 1 ? i + 1 : -1, yy > 0 ? i - w : -1, yy < h - 1 ? i + w : -1];
      for (var j = 0; j < 4; j++) { var q = kom[j]; if (q >= 0 && !zemin[q] && fark(q * 4) < TOL) { zemin[q] = 1; kuyruk[son++] = q; } }
    }
    for (var m = 0; m < n; m++) {
      if (zemin[m]) { p[m * 4 + 3] = 0; continue; }
      // zemine komşu kenar pikselleri: yumuşak geçiş
      var mx = m % w, my = (m / w) | 0;
      if ((mx > 0 && zemin[m - 1]) || (mx < w - 1 && zemin[m + 1]) || (my > 0 && zemin[m - w]) || (my < h - 1 && zemin[m + w])) {
        var f = fark(m * 4); if (f < TOL * 2) p[m * 4 + 3] = Math.round(255 * Math.min(1, (f - TOL * 0.5) / (TOL * 1.5)));
      }
    }
    cx.putImageData(d, 0, 0);
    return true;
  }
  var _ort = null;
  function modelSil(cv, w, h) {
    if (!_ort) {
      _ort = sirayla(CDN.ort, function (k) {
        return (window.ort ? Promise.resolve() : scriptYukle(k + 'ort.wasm.min.js')).then(function () {
          window.ort.env.wasm.wasmPaths = k; window.ort.env.wasm.numThreads = 1;
          return window.ort.InferenceSession.create(CDN.u2, {executionProviders: ['wasm']});
        });
      });
      _ort.catch(function () { _ort = null; });
    }
    return _ort.then(function (ses) {
      var S = 320, k = tuval(S, S), kx = k.getContext('2d'); kx.drawImage(cv, 0, 0, S, S);
      var d = kx.getImageData(0, 0, S, S).data, g = new Float32Array(3 * S * S), mu = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
      for (var i = 0; i < S * S; i++) for (var c = 0; c < 3; c++) g[c * S * S + i] = (d[i * 4 + c] / 255 - mu[c]) / sd[c];
      var feeds = {}; feeds[ses.inputNames[0]] = new window.ort.Tensor('float32', g, [1, 3, S, S]);
      return ses.run(feeds).then(function (out) {
        var m = out[ses.outputNames[0]].data, mn = 1e9, mx = -1e9;
        for (var j = 0; j < m.length; j++) { if (m[j] < mn) mn = m[j]; if (m[j] > mx) mx = m[j]; }
        var mk = tuval(S, S), mkx = mk.getContext('2d'), md = mkx.createImageData(S, S);
        for (var q = 0; q < S * S; q++) { var v = (m[q] - mn) / ((mx - mn) || 1); v = Math.min(1, Math.max(0, (v - 0.15) / 0.7)); md.data[q * 4 + 3] = Math.round(v * 255); }
        mkx.putImageData(md, 0, 0);
        var cx = cv.getContext('2d'); cx.globalCompositeOperation = 'destination-in'; cx.imageSmoothingQuality = 'high'; cx.drawImage(mk, 0, 0, w, h); cx.globalCompositeOperation = 'source-over';
        return true;
      });
    });
  }
  function arkaPlanSil(b) {
    var im = new Image();
    return new Promise(function (ok, red) { im.onload = ok; im.onerror = function () { red(new Error('açılamadı')); }; im.src = b.url; }).then(function () {
      var w = im.naturalWidth, h = im.naturalHeight;
      if (w * h > AZAMI_PIKSEL) throw new Error('buyuk');
      var cv = tuval(w, h), cx = cv.getContext('2d'); cx.drawImage(im, 0, 0);
      var duz = duzZeminSil(cx, w, h);
      return (duz ? Promise.resolve(true) : modelSil(cv, w, h)).then(function () {
        // silinen alanları kırmızı gösteren önizleme (küçük)
        var s = Math.min(1, 900 / Math.max(w, h)), pw = Math.round(w * s), ph = Math.round(h * s);
        var on = tuval(pw, ph), ox = on.getContext('2d'); ox.drawImage(im, 0, 0, pw, ph);
        var kc = tuval(pw, ph), kcx = kc.getContext('2d'); kcx.drawImage(cv, 0, 0, pw, ph);
        var od = ox.getImageData(0, 0, pw, ph), kd = kcx.getImageData(0, 0, pw, ph).data;
        for (var i = 0; i < pw * ph; i++) { var a = kd[i * 4 + 3] / 255; od.data[i * 4] = Math.round(od.data[i * 4] * a + (220 * 0.6 + od.data[i * 4] * 0.4) * (1 - a)); od.data[i * 4 + 1] = Math.round(od.data[i * 4 + 1] * a + od.data[i * 4 + 1] * 0.4 * (1 - a)); od.data[i * 4 + 2] = Math.round(od.data[i * 4 + 2] * a + od.data[i * 4 + 2] * 0.4 * (1 - a)); }
        ox.putImageData(od, 0, 0);
        return new Promise(function (ok) {
          cv.toBlob(function (png) { ok({png: png, url: URL.createObjectURL(png), kirmizi: on.toDataURL('image/jpeg', 0.85), kucuk: kc.toDataURL('image/png'), yontem: duz ? 'duz' : 'model'}); }, 'image/png');
        });
      });
    });
  }

  // ---- ZIP (sıkıştırmasız): baskı dosyası + müşterinin asıl dosyası
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(dosyalar) { // [{ad, blob}]
    return Promise.all(dosyalar.map(function (d) { return d.blob.arrayBuffer().then(function (b) { return {ad: new TextEncoder().encode(d.ad), veri: new Uint8Array(b)}; }); })).then(function (L) {
      var parcalar = [], merkez = [], ofs = 0, z = new Date();
      var dosZaman = (z.getHours() << 11) | (z.getMinutes() << 5) | (z.getSeconds() >> 1), dosTarih = ((z.getFullYear() - 1980) << 9) | ((z.getMonth() + 1) << 5) | z.getDate();
      L.forEach(function (f) {
        var crc = crc32(f.veri), y = new DataView(new ArrayBuffer(30));
        y.setUint32(0, 0x04034b50, true); y.setUint16(4, 20, true); y.setUint16(6, 0x0800, true); y.setUint16(8, 0, true); y.setUint16(10, dosZaman, true); y.setUint16(12, dosTarih, true);
        y.setUint32(14, crc, true); y.setUint32(18, f.veri.length, true); y.setUint32(22, f.veri.length, true); y.setUint16(26, f.ad.length, true);
        parcalar.push(y.buffer, f.ad, f.veri);
        var m = new DataView(new ArrayBuffer(46));
        m.setUint32(0, 0x02014b50, true); m.setUint16(4, 20, true); m.setUint16(6, 20, true); m.setUint16(8, 0x0800, true);
        m.setUint16(12, dosZaman, true); m.setUint16(14, dosTarih, true); m.setUint32(16, crc, true); m.setUint32(20, f.veri.length, true); m.setUint32(24, f.veri.length, true); m.setUint16(28, f.ad.length, true); m.setUint32(42, ofs, true);
        merkez.push(m.buffer, f.ad);
        ofs += 30 + f.ad.length + f.veri.length;
      });
      var mb = merkez.reduce(function (s, x) { return s + (x.byteLength || x.length); }, 0), e = new DataView(new ArrayBuffer(22));
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, L.length, true); e.setUint16(10, L.length, true); e.setUint32(12, mb, true); e.setUint32(16, ofs, true);
      return new Blob(parcalar.concat(merkez, [e.buffer]), {type: 'application/zip'});
    });
  }

  // Sepetli Türkçe ürün sayfası mı? (siparis-wa.js aynı koşulu kullanır)
  function sepetMi() { return document.documentElement.classList.contains('gw') && window.parent !== window && !(window.IPL_DIL && window.IPL_DIL !== 'tr'); }
  // Sepetli sayfada formda ürünün KENDİ tutarı görünür; en az sipariş tutarı ve kargo sepetin toplamında eklenir.
  function tutar(r, ornek) { var y = sepetMi() ? window.IPLMotor.urunHali(r) : r; if (!ornek) window.IPLSonTutar = y; return y; }
  // En az sipariş tutarının altında kalan işte büyük yazılan tutar müşterinin ÖDEYECEĞİ tutardır; ürünün kendi tutarı üstünde satır olarak kalır
  // (2 Ocak 2027: büyük yazıda 419,58 ₺ görüp kasada 999 ₺ çıkınca sipariş yarım kalıyordu). Fiyat hesabı değişmez, yalnız gösterim.
  function azMi(r) { return !!(r && r.durum === 'tamam' && r.tekAsgari && r.tekBasina > r.genelToplam); }
  function toplamSatiri(r, tl) {
    var s = function (ad, x, b) { return '<div class="line' + (b ? ' big' : '') + '"><span>' + ad + '</span><span>' + tl(x) + '</span></div>'; };
    if (!azMi(r)) return s(r.tekBasina != null ? 'Ürün tutarı (KDV dahil)' : 'Toplam (KDV dahil)', r.toplam, 1);
    return s('Ürün tutarı (KDV dahil)', r.toplam) + s('En az sipariş tutarına tamamlama', Math.round((r.asgariToplam - r.toplam) * 100) / 100) +
      s('Ödenecek tutar', r.tekBasina, 1);
  }
  function sepetNotu(r, tl) {
    var tam = function (x) { return tl(x).replace(/,00(?=\D|$)/, ''); };
    if (!r || r.durum !== 'tamam' || !(r.tekBasina > r.genelToplam)) return '';
    var kargo = r.tekKargo ? 'Kargo ' + tam(r.tekKargo) + ', sepetiniz ' + tam(r.kargoEsik) + ' ve üzerindeyse ücretsiz.' : '';
    if (azMi(r)) return '<div class="sepet-not">' + esc('En az sipariş ' + tam(r.asgariToplam) + ', sepetinizin toplamına uygulanır. Sepete başka ürün eklerseniz tamamlama tutarı azalır. ' + kargo) + '</div>';
    return '<div class="sepet-not"><b>' + esc('Yalnız bu ürünü alırsanız, kargo dahil: ' + tl(r.tekBasina)) + '</b><br>' + esc(kargo) + '</div>';
  }

  // ---- arayüz denetleyicisi
  function aiSecici() { return document.querySelector('input[name=tmod][value=ai],input[name=mod][data-ai]'); }
  function bekleKutusu(mesaj) { return '<div class="msg" style="display:flex;gap:10px;align-items:center"><span class="ipl-don" aria-hidden="true"></span><span>' + esc(mesaj) + '</span></div>'; }
  function kur(o) {
    // o: {input, drop, sonuc (kap), C, olcu(): {en, boy} (cm), ciz(), dtf, kesim, sabitMm, ciftSayfa, urunAd}
    var input = o.input, ctl = {bilgi: null, hazirlik: null, ozelOnay: false, bekliyor: null};
    input.setAttribute('accept', KABUL_ATTR);
    setTimeout(function () { if (genis()) input.setAttribute('accept', GENIS_ATTR); }, 0);
    function yeniDosya(file) {
      if (!file) return;
      var uz = uzanti(file.name);
      // Kabul edilmeyen tür: uyarıyı denetleyici durumuna yazıyoruz; doğrudan DOM'a yazılınca sayfanın bir sonraki çizimi siliyordu.
      if ((genis() ? KABUL_GENIS : KABUL).indexOf(uz) < 0 && !file.iplTasarim) {
        ctl.bilgi = null; ctl.asil = null; ctl.baski = null; ctl.bekliyor = null; ctl.bekleyen = null; ctl.ozelOnay = false;
        if (genis()) ctl.hata = (uz ? '“.' + uz + '” dosyaları' : 'Bu dosya türü') + ' baskıda kullanılamıyor. Tasarımınızı PDF ya da resim olarak yükleyin.';
        else ctl.hata = (uz ? '“.' + uz + '” dosyaları' : 'Bu dosya türü') + ' baskıya uygun değil. PDF, AI, EPS, SVG, CDR, DWG, DXF, JPG, PNG ya da TIFF yükleyin. Word, PowerPoint, HEIC ve WEBP dosyalarını önce PDF ya da JPG olarak kaydedin.';
        o.ciz();
        return;
      }
      if (ctl.bilgi && ctl.bilgi.url && /^blob:/.test(ctl.bilgi.url)) try { URL.revokeObjectURL(ctl.bilgi.url); } catch (_) {}
      ctl.bilgi = null; ctl.ozelOnay = false; ctl.asil = file; ctl.baski = null; ctl.hata = '';
      ctl.bekliyor = /\.(eps|ai)$/i.test(file.name) ? 'Dosyanız açılıyor ve PDF\'e çevriliyor… İlk seferde 30 saniye kadar sürebilir, sonrakiler hızlıdır. Lütfen sayfayı kapatmayın.' : 'Dosyanız kontrol ediliyor…';
      o.ciz();
      var bu = ctl.bekleyen = {};
      oku(file).then(function (b) {
        if (ctl.bekleyen !== bu) return;
        ctl.bilgi = b; ctl.bekliyor = null;
        if (b.cevrilmis && b.cevrilmisAd) ctl.baski = {blob: b.cevrilmis, ad: file.name.replace(/\.[^.]+$/, '') + b.cevrilmisAd, neden: b.uz.toUpperCase() + ' resmi baskı için ' + b.cevrilmisAd.slice(1).toUpperCase() + ' olarak kaydedildi'};
        else if (b.cevrilmis) ctl.baski = {blob: b.cevrilmis, ad: file.name.replace(/\.[^.]+$/, '') + '-baskiya-hazir.pdf', neden: 'EPS/AI dosyası PDF\'e çevrildi, yazılar eğriye çevrildi'};
        o.ciz();
      });
    }
    input.addEventListener('change', function (e) {
      if (!e.target.files[0] && e.target.dataset.iplTemizle) { delete e.target.dataset.iplTemizle; ctl.bilgi = null; ctl.asil = null; ctl.baski = null; yaz(o.sonuc, ''); o.ciz(); return; }
      yeniDosya(e.target.files[0]);
    });
    if (o.drop) {
      ['dragenter', 'dragover'].forEach(function (ev) { o.drop.addEventListener(ev, function (e) { e.preventDefault(); o.drop.classList.add('on'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { o.drop.addEventListener(ev, function (e) { e.preventDefault(); o.drop.classList.remove('on'); }); });
      o.drop.addEventListener('drop', function (e) { var f = e.dataTransfer.files[0]; if (!f) return; try { var dt = new DataTransfer(); dt.items.add(f); input.files = dt.files; input.dispatchEvent(new Event('change', {bubbles: true})); } catch (_) { yeniDosya(f); } });
    }
    ctl.ozet = function () { var b = ctl.bilgi; return b ? {ad: b.ad, url: (ctl.baski && ctl.baski.url) || b.url, px: b.px, tur: b.uz} : null; };
    // gönder düğmesinin altındaki "ne eksik" yazısı
    ctl.neden = function (d) {
      d = d || ctl.durum(); if (!d) return '';
      return {bekle: ctl.bekliyor ? 'Dosyanız kontrol ediliyor, lütfen bekleyin.' : 'Önce ölçüyü yazın.', onay: 'Dosya uyarısını okuyup onay kutusunu işaretleyin.', arka: 'Arka planı silin ya da arka planıyla basılmasını onaylayın.', 'uygun-degil': 'Dosyanız baskıya uygun değil. Yeni bir dosya yükleyin ya da bize WhatsApp\'tan veya e-postayla ulaşın.'}[d.sonuc] || '';
    };
    // Müşteri dosyayı ödemeden sonra gönderecekse dosya eksik sayılmaz; seçim siparis-wa.js'te
    ctl.sonra = function () { return typeof window.IPLDosyaSonra === 'function' && window.IPLDosyaSonra(); };
    ctl.var = function () { return ctl.sonra() || !!(ctl.bilgi || ctl.bekliyor); };
    ctl.durum = function () {
      if (ctl.bekliyor) return {sonuc: 'bekle', metin: ctl.bekliyor};
      if (!ctl.bilgi) return null;
      // ölçüsü olmayan ürün (hazır levhada logo, çok parçalı sipariş): tür tanınır, kalan kontrolü biz yaparız
      if (genis() && !o.olcu && !o.sabitMm && ctl.bilgi.grup !== 'ikili' && !ctl.bilgi.bosSvg) return {sonuc: 'uygun', metin: '✓ Dosyanız alındı. Baskıdan önce biz kontrol ederiz, bir sorun olursa sizi ararız.'};
      var x = o.olcu ? o.olcu() : {};
      var anahtar = (x.en || '') + 'x' + (x.boy || '');
      if (ctl.onayOlcu !== anahtar) { ctl.ozelOnay = false; if (ctl.bilgi.arkaOnay && !ctl.baski) ctl.bilgi.arkaOnay = false; ctl.onayOlcu = anahtar; } // ölçü değişince onay yenilenir
      var d = durum(o.C, ctl.bilgi, x.en, x.boy, {dtf: o.dtf, kesim: o.kesim, sabitMm: o.sabitMm, ciftSayfa: o.ciftSayfa, payCm: o.payCm, ek: o.ek || (o.parcali ? o.parcali() : false)});
      // yazılar sistemde çevrildiyse müşteri yazıların aynı göründüğünü onaylamadan ödeme açılmaz (yazı tipi değişmiş olabilir)
      if (d && ctl.baski && ctl.baski.egri && (d.sonuc === 'uygun' || d.sonuc === 'onay')) { d.metin = 'Yazılarınız eğriye çevrildi. Küçük resme bakın: yazılarınız aynı görünüyorsa onay kutusunu işaretleyin.' + (d.sonuc === 'onay' ? ' ' + d.metin : ''); d.sonuc = 'onay'; d.egri = true; }
      return d;
    };
    // gönderilebilir: talep olarak gönderilebilir; odenebilir: hemen kartla ödenebilir
    ctl.gonderilebilir = function (d) { if (ctl.sonra()) return true; d = d || ctl.durum(); return !!d && !(genis() && kesimResim(d)) && (d.sonuc === 'uygun' || d.sonuc === 'iki-secenek' || d.sonuc === 'yazi' || (d.sonuc === 'onay' && (ctl.ozelOnay || tekOnay(d)))); };
    ctl.odenebilir = function (d) { if (ctl.sonra()) return true; d = d || ctl.durum(); return !!d && (d.sonuc === 'uygun' || (genis() && !kesimResim(d) && (d.sonuc === 'iki-secenek' || d.sonuc === 'yazi')) || (d.sonuc === 'onay' && (ctl.ozelOnay || tekOnay(d)))); };
    // Sepetli sayfada kalite/şekil uyarısı için ayrı kutu yok: müşteri uyarıyı okuyup formun sonundaki tek onay kutusunu işaretler
    function tekOnay(d) { return !d.egri && genis(); }
    // folyo kesimde resim dosyası kesilemez: çizim dosyası gerekir
    function kesimResim(d) { return !!(o.kesim && d.sonuc === 'iki-secenek' && ctl.bilgi && (ctl.bilgi.grup === 'resim' || (ctl.bilgi.gorseller && ctl.bilgi.gorseller.length))); }
    ctl.html = function (d) {
      if (ctl.sonra()) return '';
      d = d || ctl.durum();
      var b = ctl.bilgi, h = '';
      if (ctl.bekliyor) return bekleKutusu(ctl.bekliyor);
      if (!b) return ctl.hata ? '<div class="msg bad">' + esc(ctl.hata) + (sepetMi() ? ' ' + 'Dosyanızı ödemeden sonra da gönderebilirsiniz.' : '') + '</div>' : ''; // desteklenmeyen tür (HEIC, Word): uyarı görünsün
      var ayrinti = b.px ? b.px.w + ' × ' + b.px.h + ' px' : (b.mm ? Math.round(b.mm.w) + ' × ' + Math.round(b.mm.h) + ' mm' : (b.uz || '').toUpperCase());
      if (ctl.baski && ctl.baski.on) ayrinti += ' · ' + ctl.baski.on;
      h += '<div class="filecard">' + (b.url ? '<img alt="" src="' + esc(ctl.baski && ctl.baski.url ? ctl.baski.url : b.url) + '"' + (o.dtf ? ' style="background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/12px 12px"' : '') + '>' : '') + '<div><b style="font-weight:500">' + esc(b.ad) + '</b><div class="small" style="margin:0">' + esc(ayrinti) + '</div></div></div>';
      if (ctl.hata) h += '<div class="msg bad">' + esc(ctl.hata) + '</div>';
      if (!d) return h;
      var sinif = {uygun: 'ok', onay: 'warn', 'uygun-degil': 'bad', yazi: 'warn', 'iki-secenek': 'warn', bekle: 'warn', arka: 'warn'}[d.sonuc] || 'warn';
      var tek = d.sonuc === 'onay' && tekOnay(d);
      h += '<div class="msg ' + sinif + '">' + esc(tek ? 'Dosyanız basılabilir, ama bir uyarımız var. ' + d.metin : d.metin) + '</div>';
      var wa = WA + encodeURIComponent('Merhaba, yüklediğim dosya hakkında yardım istiyorum.' + ' (' + (o.urunAd || '') + ', ' + b.ad + ')');
      if (genis() && (kesimResim(d) || d.sonuc === 'uygun-degil')) {
        h += '<p class="small" style="margin:8px 0 6px">' + esc(kesimResim(d) ? 'Çizim dosyanızı (PDF, AI, SVG, DXF ya da CDR) yükleyin. Yoksa dosyanızı birlikte hazırlayalım.' : 'Fotoğrafın ya da tasarımın küçültülmemiş, ilk hâlini yükleyin. Yoksa dosyanızı birlikte hazırlayalım.') + '</p><div class="ipl-dugmeler"><button type="button" class="btn ghost" data-ipl-dosya="yeni">Yeni dosya yükle</button>' +
          (aiSecici() && !o.ek ? '<button type="button" class="btn ghost" data-ipl-dosya="ai">Yapay zekâ ile sıfırdan yeni tasarım oluştur</button>' : '') + '<a class="btn ghost" href="' + wa + '" target="_blank" rel="noopener">Dosya hazırlatmak için WhatsApp\'tan yazın</a></div>';
      } else if (genis() && d.sonuc === 'iki-secenek') {
        h += '<p class="small" style="margin:8px 0 0">' + esc('Dosyanızı bu hâliyle gönderebilirsiniz. Baskıdan önce biz kontrol ederiz, bir sorun olursa sizi ararız.') + ' <button type="button" class="linkbtn" data-ipl-dosya="yeni">' + esc('Başka dosya yükle') + '</button></p>';
      } else if (genis() && d.sonuc === 'yazi') {
        h += '<div class="ipl-dugmeler"><button type="button" class="btn ghost" data-ipl-dosya="egri">Yazıları otomatik eğriye çevir</button></div><p class="small" style="margin:6px 0 0">' + esc('Dilerseniz bu hâliyle de gönderebilirsiniz. Baskıdan önce biz kontrol ederiz, bir sorun olursa sizi ararız.') + '</p>';
      } else if (d.sonuc === 'uygun-degil') {
        h += '<p class="small" style="margin:8px 0 6px">Ne yapabilirsiniz?</p><div class="ipl-dugmeler">' +
          '<button type="button" class="btn ghost" data-ipl-dosya="yeni">Yeni dosya yükle</button>' +
          (aiSecici() && !o.ek ? '<button type="button" class="btn ghost" data-ipl-dosya="ai">Yapay zekâ ile sıfırdan yeni tasarım oluştur</button>' : '') +
          '<a class="btn ghost" href="' + wa + '" target="_blank" rel="noopener">WhatsApp\'tan yardım al</a>' +
          '<a class="btn ghost" href="mailto:info@istanbulprintlab.com?subject=' + encodeURIComponent('Dosyam hakkında yardım') + '&body=' + encodeURIComponent('Merhaba, yüklediğim dosya hakkında yardım istiyorum.' + ' (' + (o.urunAd || '') + ', ' + b.ad + ')') + '">' + esc('E-postayla yardım al') + '</a></div>';
      } else if (d.sonuc === 'onay') {
        if (d.egri && b.url) h += '<p class="small" style="margin:6px 0 0"><a href="' + esc(b.url) + '" target="_blank" rel="noopener">' + esc('Küçük resmi büyük göster') + '</a></p>';
        if (tek) h += '<p class="small" style="margin:6px 0 0">' + esc('Sizin için uygunsa devam edin; değilse') + ' <button type="button" class="linkbtn" data-ipl-dosya="yeni">' + esc('başka dosya yükleyin') + '</button>.</p>';
        else h += '<label class="ipl-onay"><input type="checkbox" data-ipl-dosya="onay"' + (ctl.ozelOnay ? ' checked' : '') + '> <span>' + (d.egri ? 'Yazılarımı kontrol ettim, aynı görünüyor.' : 'Gördüm, bu hâliyle basılmasını onaylıyorum.') + '</span></label>' +
          '<p class="small" style="margin:6px 0 0">' + esc('Ya da dosyanızı düzeltip yeniden yükleyin.') + ' <button type="button" class="linkbtn" data-ipl-dosya="yeni">' + esc('Yeni dosya yükle') + '</button></p>';
      } else if (d.sonuc === 'yazi') {
        h += '<div class="ipl-dugmeler"><button type="button" class="btn" data-ipl-dosya="egri">Yazıları otomatik eğriye çevir</button></div>' +
          '<p class="small" style="margin:6px 0 0">' + esc('Ya da yazıları kendiniz eğriye çevirip yeniden yükleyin.') + ' <button type="button" class="linkbtn" data-ipl-dosya="yeni">' + esc('Yeni dosya yükle') + '</button></p>';
      } else if (d.sonuc === 'iki-secenek') {
        h += '<p class="small" style="margin:8px 0 4px"><b style="font-weight:600">İki yolunuz var:</b></p><ol class="small ipl-yol" style="margin:0 0 6px;padding-inline-start:20px">' +
          '<li>' + esc(d.yol1 || 'Dosyanızı PDF olarak kaydedip yeniden yükleyin. Sistem hemen kontrol eder, ödemenizi hemen yaparsınız.') + ' <button type="button" class="linkbtn" data-ipl-dosya="yeni">' + esc('Yeni dosya yükle') + '</button></li>' +
          '<li>Bu dosyayla siparişinizi gönderin. Biz kontrol edip onaylayınca ödeme bağlantınızı göndeririz.</li></ol>';
      } else if (d.sonuc === 'arka') {
        h += '<div class="ipl-dugmeler"><button type="button" class="btn" data-ipl-dosya="arka">Arka planı otomatik sil</button></div>' +
          '<label class="ipl-onay"><input type="checkbox" data-ipl-dosya="arkaonay"> <span>Arka planıyla birlikte (dikdörtgen) basılsın.</span></label>';
      }
      return h;
    };
    // düğmeler (olay devri)
    o.sonuc.addEventListener('click', function (e) {
      var t = e.target.closest('[data-ipl-dosya]'); if (!t) return;
      var a = t.getAttribute('data-ipl-dosya');
      if (a === 'yeni') { e.preventDefault(); input.click(); }
      else if (a === 'ai') { e.preventDefault(); var m = aiSecici(); if (m) { m.click(); (m.closest('label') || m).scrollIntoView({behavior: 'smooth', block: 'center'}); } }
      else if (a === 'egri') { e.preventDefault(); egriyeCevir(); }
      else if (a === 'arka') { e.preventDefault(); arkaSil(); }
    });
    // onay kutuları: formun kendi "input" dinleyicisi sayfayı yeniden çizmeden önce yakalanır (yakalama evresi)
    function kutu(e) {
      var t = e.target && e.target.closest && e.target.closest('input[data-ipl-dosya]'); if (!t) return;
      var a = t.getAttribute('data-ipl-dosya');
      if (a === 'onay') ctl.ozelOnay = t.checked;
      else if (a === 'arkaonay' && ctl.bilgi) { ctl.bilgi.arkaOnay = t.checked; ctl.ozelOnay = t.checked; }
    }
    o.sonuc.addEventListener('input', kutu, true);
    o.sonuc.addEventListener('change', function (e) { kutu(e); if (e.target && e.target.closest && e.target.closest('input[data-ipl-dosya]')) o.ciz(); }, true);
    function egriyeCevir() {
      var b = ctl.bilgi; if (!b) return;
      ctl.bekliyor = 'Yazılar eğriye çevriliyor… İlk seferde 30 saniye kadar sürebilir, sonrakiler hızlıdır. Lütfen sayfayı kapatmayın.'; o.ciz();
      pdfeCevir(ctl.asil, false).then(function (pdf) {
        return pdf.arrayBuffer().then(pdfCozumle).then(function (r) {
          for (var k in r) b[k] = r[k];
          b.yazi = r.yazi; // çevrildiyse artık yazı yok
          ctl.baski = {blob: pdf, ad: ctl.asil.name.replace(/\.[^.]+$/, '') + '-egri.pdf', neden: 'Yazılar sistemde eğriye çevrildi (müşteri görünümü onayladı)', on: 'yazılar eğriye çevrildi', egri: true};
          ctl.ozelOnay = false; ctl.bekliyor = null; o.ciz();
        });
      }).catch(function () {
        ctl.bekliyor = null; ctl.hata = 'Yazılar otomatik çevrilemedi. Yazıları eğriye çevirip yeniden yükleyin ya da bu dosyayla gönderin; biz kontrol edip onaylayınca ödeme bağlantınızı göndeririz.'; o.ciz();
      });
    }
    function arkaSil() {
      var b = ctl.bilgi; if (!b || !b.url) return;
      ctl.bekliyor = 'Arka plan siliniyor… İlk seferde 30 saniye kadar sürebilir, sonrakiler hızlıdır. Lütfen sayfayı kapatmayın.'; o.ciz();
      arkaPlanSil(b).then(function (r) { ctl.bekliyor = null; o.ciz(); onizle(r); }, function (e) {
        ctl.bekliyor = null; ctl.hata = (e && e.message === 'buyuk' ? 'Dosyanız çok büyük olduğu için arka planı burada silemiyoruz.' : 'Arka plan otomatik silinemedi.') + ' ' + 'Arka planı silinmiş (şeffaf) bir PNG yükleyin ya da WhatsApp\'tan yazın.'; o.ciz();
      });
    }
    function onizle(r) {
      var p = document.createElement('div'); p.className = 'ipl-perde';
      p.innerHTML = '<div class="ipl-pencere" role="dialog" aria-modal="true" aria-label="Arka planı silinmiş tasarım">' +
        '<h3 style="margin:0 0 6px">Arka planı silinmiş hâli</h3><p class="small" style="margin:0 0 10px">Kontrol edin: tasarımınızdan bir parça silinmiş mi? Silinen yerler ilk resimde kırmızıyla gösteriliyor. Resme dokunarak büyütebilirsiniz.</p>' +
        '<div class="ipl-iki"><figure><img src="' + r.kirmizi + '" alt=""><figcaption class="small">Silinen yerler kırmızı</figcaption></figure>' +
        '<figure><img class="ipl-sonuc dama" src="' + r.kucuk + '" alt=""><figcaption class="small">Basılacak hâli</figcaption></figure></div>' +
        '<div class="ipl-zemin small">Zemin: <button type="button" data-z="dama">Damalı</button> <button type="button" data-z="acik">Açık</button> <button type="button" data-z="koyu">Koyu</button></div>' +
        '<label class="ipl-onay"><input type="checkbox" id="iplArkaOnay"> <span>Kontrol ettim, bu hâliyle basılsın.</span></label>' +
        '<div class="ipl-dugmeler"><button type="button" class="btn" id="iplArkaTamam" disabled>Onayla ve devam et</button><button type="button" class="btn ghost" id="iplArkaVazgec">Vazgeç</button></div></div>';
      document.body.appendChild(p);
      var son = p.querySelector('.ipl-sonuc');
      p.querySelectorAll('[data-z]').forEach(function (z) { z.onclick = function () { son.className = 'ipl-sonuc ' + z.getAttribute('data-z'); }; });
      p.querySelectorAll('figure img').forEach(function (im) { im.onclick = function () { im.classList.toggle('buyuk'); }; });
      var ok = p.querySelector('#iplArkaOnay'), tm = p.querySelector('#iplArkaTamam');
      ok.onchange = function () { tm.disabled = !ok.checked; };
      p.querySelector('#iplArkaVazgec').onclick = function () { p.remove(); };
      tm.onclick = function () {
        p.remove();
        var b = ctl.bilgi; b.seffaf = true; b.arkaOnay = true;
        ctl.baski = {blob: r.png, ad: ctl.asil.name.replace(/\.[^.]+$/, '') + '-arka-plansiz.png', neden: 'Arka plan sistemde silindi (müşteri onayladı)', url: r.url, on: 'arka planı silindi'};
        o.ciz();
      };
    }
    // sipariş gönderilirken yüklenecek dosya: dönüştürüldüyse baskı dosyası + asıl dosya (ZIP)
    ctl.gonderilecek = function () {
      if (!ctl.asil || !ctl.baski) return null;
      var adsiz = ctl.asil.name.replace(/\.[^.]+$/, '');
      return zip([{ad: 'BASKI-' + ctl.baski.ad, blob: ctl.baski.blob}, {ad: 'MUSTERININ-ASIL-DOSYASI-' + ctl.asil.name, blob: ctl.asil}]).then(function (z) {
        return {blob: z, ad: adsiz + '-baski-ve-asil.zip', tur: 'application/zip', not: ctl.baski.neden};
      });
    };
    if (o.ek) return ctl; // ek parça (duvar kağıdı): sayfanın ortak işlevleri ana dosyaya aittir
    window.IPLDosyaHazir = function () { return ctl.gonderilecek(); };
    // atölye için sipariş notu: müşterinin dosya kontrolünde onayladığı ya da bizim bakmamız gereken durum
    window.IPLDosyaNot = function () {
      var b = ctl.bilgi, d = ctl.durum(); if (!b || !d || b.tasarim) return '';
      if (b.arkaOnay && !ctl.baski) return 'Müşteri tasarımın arka planıyla (dikdörtgen) basılmasını seçti.';
      if (ctl.sonra()) return '';
      if (d.sonuc === 'onay' && (ctl.ozelOnay || tekOnay(d))) return 'Dosya kontrolü uyarısı: ' + d.metin + ' — Müşteri bu hâliyle basılmasını onayladı.';
      if (d.sonuc === 'iki-secenek') return 'Dosya otomatik kontrol edilemedi: ' + d.metin + (genis() ? ' — Baskıdan önce açıp kontrol edin; sorun varsa müşteriyi arayın.' : ' — Kontrol edip ödeme bağlantısı gönderin.');
      if (d.sonuc === 'yazi') return 'Dosyadaki yazılar eğriye çevrilmemiş; kontrol edin.';
      return '';
    };
    window.IPLDosyaNotu = function () { return ctl.baski ? ctl.baski.neden : ''; };
    return ctl;
  }

  // stil
  var css = '.ipl-dugmeler{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.ipl-dugmeler .btn{flex:1 1 auto}.ipl-onay{display:flex;gap:8px;align-items:flex-start;margin-top:10px;cursor:pointer}.ipl-onay input{margin-top:3px}' +
    '.linkbtn{background:none;border:0;padding:0;color:inherit;text-decoration:underline;font:inherit;cursor:pointer}' +
    '.ipl-don{width:16px;height:16px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:ipldon .8s linear infinite;flex:none}@keyframes ipldon{to{transform:rotate(360deg)}}' +
    '.ipl-perde{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px}' +
    '.ipl-pencere{background:#fff;color:#111;border-radius:14px;max-width:720px;width:100%;max-height:92vh;max-height:92dvh;overflow:auto;padding:16px}' +
    '.ipl-iki{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ipl-iki figure{margin:0;text-align:center}.ipl-iki img{width:100%;height:auto;border:1px solid #ddd;border-radius:8px;cursor:zoom-in;transition:transform .2s}' +
    '.ipl-iki img.buyuk{transform:scale(2);transform-origin:center;position:relative;z-index:2;cursor:zoom-out}' +
    '.ipl-sonuc.dama{background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/14px 14px}.ipl-sonuc.acik{background:#fff}.ipl-sonuc.koyu{background:#222}' +
    '.ipl-zemin{margin:8px 0}.ipl-zemin button{border:1px solid #ccc;background:#fff;border-radius:6px;padding:4px 8px;margin-inline-start:4px;cursor:pointer}' +
    '@media(max-width:520px){.ipl-iki{grid-template-columns:1fr}}';
  try { var st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st); } catch (_) {}

  // sonuç kutusu yalnızca içerik değiştiğinde yeniden yazılır: müşteri bir alandan çıkıp düğmeye/kutuya basarken
  // (alanın "change" olayıyla sayfa yeniden çizilince) tıklanan öğe silinmesin
  function yaz(el, h) { if (!el || el.__iplSon === h) return; el.__iplSon = h; el.innerHTML = h; }
  // ---- ZIP (sıkıştırmasız, akışlı): büyük dosyalar belleğe kopyalanmaz; CRC 4 MB'lık dilimlerle hesaplanır,
  // ZIP, asıl dosyalara başvuran bir Blob olarak kurulur (telefonda 3 × 50 MB dosyada da bellek taşmaz)
  function crcBlob(blob) {
    var DILIM = 4 * 1048576, c = 0xFFFFFFFF, ofs = 0;
    function adim() {
      if (ofs >= blob.size) return Promise.resolve((c ^ 0xFFFFFFFF) >>> 0);
      var parca = blob.slice(ofs, ofs + DILIM); ofs += DILIM;
      return parca.arrayBuffer().then(function (b) { var u = new Uint8Array(b); for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return adim(); });
    }
    return adim();
  }
  function zipAkis(dosyalar) { // [{ad, blob}]
    var L = [];
    return dosyalar.reduce(function (p, d) { return p.then(function () { return crcBlob(d.blob).then(function (crc) { L.push({ad: new TextEncoder().encode(d.ad), blob: d.blob, crc: crc}); }); }); }, Promise.resolve()).then(function () {
      var parcalar = [], merkez = [], ofs = 0, z = new Date();
      var dosZaman = (z.getHours() << 11) | (z.getMinutes() << 5) | (z.getSeconds() >> 1), dosTarih = ((z.getFullYear() - 1980) << 9) | ((z.getMonth() + 1) << 5) | z.getDate();
      L.forEach(function (f) {
        var n = f.blob.size, y = new DataView(new ArrayBuffer(30));
        y.setUint32(0, 0x04034b50, true); y.setUint16(4, 20, true); y.setUint16(6, 0x0800, true); y.setUint16(8, 0, true); y.setUint16(10, dosZaman, true); y.setUint16(12, dosTarih, true);
        y.setUint32(14, f.crc, true); y.setUint32(18, n, true); y.setUint32(22, n, true); y.setUint16(26, f.ad.length, true);
        parcalar.push(y.buffer, f.ad, f.blob);
        var m = new DataView(new ArrayBuffer(46));
        m.setUint32(0, 0x02014b50, true); m.setUint16(4, 20, true); m.setUint16(6, 20, true); m.setUint16(8, 0x0800, true);
        m.setUint16(12, dosZaman, true); m.setUint16(14, dosTarih, true); m.setUint32(16, f.crc, true); m.setUint32(20, n, true); m.setUint32(24, n, true); m.setUint16(28, f.ad.length, true); m.setUint32(42, ofs, true);
        merkez.push(m.buffer, f.ad);
        ofs += 30 + f.ad.length + n;
      });
      var mb = merkez.reduce(function (s, x) { return s + (x.byteLength || x.length); }, 0), e = new DataView(new ArrayBuffer(22));
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, L.length, true); e.setUint16(10, L.length, true); e.setUint32(12, mb, true); e.setUint32(16, ofs, true);
      return new Blob(parcalar.concat(merkez, [e.buffer]), {type: 'application/zip'});
    });
  }
  window.IPLDosya = {sepetMi: sepetMi, tutar: tutar, sepetNotu: sepetNotu, toplamSatiri: toplamSatiri, azMi: azMi, kur: kur, yaz: yaz, oku: oku, durum: durum, KABUL: KABUL, KABUL_ATTR: KABUL_ATTR, _zip: zip, zipAkis: zipAkis, _arkaPlanSil: arkaPlanSil, _pdfeCevir: pdfeCevir, _cdrSurum: cdrSurum};
})();

// Yeni görünümü: uzun bilgi cümleleri (ör. GREENGUARD) küçük etiket kutusu yerine düz not olarak gösterilir.
(function () {
  function isaretle() { var c = document.getElementById('chips'); if (!c) return; [].forEach.call(c.querySelectorAll('.chip'), function (e) { e.classList.toggle('uzun', (e.textContent || '').length > 45); }); }
  function kur() { var c = document.getElementById('chips'); if (!c) return; isaretle(); try { new MutationObserver(isaretle).observe(c, { childList: true, subtree: true, characterData: true }); } catch (x) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', kur); else kur();
})();
