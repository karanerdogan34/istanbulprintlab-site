/* IPL tasarım motoru — "Yapay zekâ ile tasarla" ve "Hazır şablon" aynı motoru kullanır.
   Düzen (JSON, milimetre) → SVG (0,1 mm birim). Önizlemede filigran eklenir; baskı PDF'i filigransız SVG'den üretilir
   (IPLKartvizitPDF: yazılar eğriye çevrilir, renkler CMYK, 3 mm taşma payı).
   Yazılar opentype ile ölçülür; "genislik"e sığmayan yazı küçültülür. Böylece önizleme ile baskı birebir aynı olur. */
(function (kok) {
  'use strict';
  var FONT_DOSYA = {
    'Montserrat': 'Montserrat', 'Poppins': 'Poppins', 'Raleway': 'Raleway', 'Roboto': 'Roboto', 'Open Sans': 'OpenSans', 'Oswald': 'Oswald',
    'Josefin Sans': 'JosefinSans', 'Playfair Display': 'PlayfairDisplay', 'Lora': 'Lora', 'Merriweather': 'Merriweather',
    'Cormorant Garamond': 'CormorantGaramond', 'Great Vibes': 'GreatVibes', 'Allura': 'Allura', 'Parisienne': 'Parisienne', 'Dancing Script': 'DancingScript'
  };
  var yol = '/siparis/fontlar/', fontlar = {}, hazirSoz = null;
  // Yabancı alfabeler: Arapça/Farsça/Urduca yazılar Cairo ile, Kiril yazılar fontun Kiril sürümüyle çizilir
  // (Latin fontlar küçük tutuldu; bu dosyalar yalnızca gerektiğinde yüklenir).
  var AH = '\u0600-\u065F\u066B-\u06EF\u06FA-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF', ARAP = new RegExp('[' + AH + ']'), KIRIL = /[\u0400-\u04FF]/;
  var ARAP_PARCA = new RegExp('[' + AH + ']+(?:[\\s\u0640]+[' + AH + ']+)*|[^' + AH + ']+', 'g');
  var KIRIL_VAR = {'Montserrat': 1, 'Raleway': 1, 'Roboto': 1, 'Open Sans': 1, 'Oswald': 1, 'Playfair Display': 1, 'Lora': 1, 'Merriweather': 1, 'Cormorant Garamond': 1, 'Great Vibes': 1};
  var KIRIL_YEDEK = {'Poppins': 'Montserrat', 'Josefin Sans': 'Raleway', 'Allura': 'Great Vibes', 'Parisienne': 'Great Vibes', 'Dancing Script': 'Great Vibes'};
  function aile(o) { // yazının gerçekte çizileceği font ailesi
    var a = FONT_DOSYA[o.font] ? o.font : 'Montserrat', m = String(o.metin || '');
    if (/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(m)) return 'Cairo'; // Arapça harf, Arapça/Farsça rakam ya da ٪ varsa
    if (KIRIL.test(m)) return (KIRIL_VAR[a] ? a : KIRIL_YEDEK[a] || 'Montserrat') + ' Kiril';
    return a;
  }
  var FILIGRAN = {metin: 'ÖNİZLEME · IstanbulPrintLab', font: 'Montserrat', kalin: true}; // dil sayfalarında çevrilir; alfabesine uygun fontla çizilir
  function anahtar(o) { return aile(o).replace(/\s/g, '') + (o.kalin ? '-700' : '-400'); }
  // Arapça yazıyı yola çevirir: Arapça parçalar sağdan sola, numara/Latin parçalar soldan sağa okunur (telefon numarası bozulmaz)
  // sağdan sola satırda Latin/numara parçası: baştaki ve sondaki boşluk/noktalama Arapça tarafa geçer ("هاتف: 050" → "050 :هاتف")
  // yüzde işareti (% ٪): sayıdan önce Arapça harf yoksa tarayıcıdaki gibi sayının sağında kalır ("۲۰٪ تخفیف"), varsa solunda ("خصم 20٪")
  function ters(p, yuzdeEkli) {
    var m = yuzdeEkli
      ? p.match(/^([^0-9A-Za-z\u00C0-\u024F\u0400-\u04FF\u0660-\u0669\u06F0-\u06F9%\u066A]*)([\s\S]*?)([^0-9A-Za-z\u00C0-\u024F\u0400-\u04FF\u0660-\u0669\u06F0-\u06F9%\u066A]*)$/)
      : p.match(/^([^0-9A-Za-z\u00C0-\u024F\u0400-\u04FF\u0660-\u0669\u06F0-\u06F9]*)([\s\S]*?)([^0-9A-Za-z\u00C0-\u024F\u0400-\u04FF\u0660-\u0669\u06F0-\u06F9]*)$/);
    return m[3].split('').reverse().join('') + m[2] + m[1].split('').reverse().join('');
  }
  function yaziYolu(f, metin, x, y, px) {
    if (!ARAP.test(metin)) return f.getPath(metin, x, y, px, {kerning: true}).toPathData(1);
    var parcalar = metin.match(ARAP_PARCA) || [], ilkGuclu = (metin.match(new RegExp('[' + AH + 'A-Za-z\u00C0-\u024F\u0400-\u04FF]')) || [''])[0];
    if (ARAP.test(ilkGuclu)) parcalar = parcalar.map(function (p, i) { return ARAP.test(p) ? p : ters(p, !parcalar.slice(0, i).some(function (q) { return ARAP.test(q); })); }).reverse();
    var d = '', cx = x;
    parcalar.forEach(function (p) { d += f.getPath(p, cx, y, px, {kerning: true}).toPathData(1); cx += f.getAdvanceWidth(p, px, {kerning: true}); });
    return d;
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function n(x) { return String(Math.round(x * 10) / 10); }

  function scriptYukle(url) {
    return new Promise(function (ok, red) {
      if (kok.opentype) return ok();
      var s = document.createElement('script'); s.src = url; s.onload = function () { ok(); }; s.onerror = function () { red(new Error('Yazı motoru yüklenemedi.')); };
      document.head.appendChild(s);
    });
  }
  // Önizlemede tarayıcının da aynı fontları kullanması için @font-face tanımları
  function fontCss() {
    if (document.getElementById('ipl-tasarim-font')) return;
    var css = Object.keys(FONT_DOSYA).map(function (a) {
      return [400, 700].map(function (w) { return "@font-face{font-family:'" + a + "';src:url('" + yol + FONT_DOSYA[a] + '-' + w + ".woff') format('woff');font-weight:" + w + ';font-display:swap}'; }).join('');
    }).join('') + Object.keys(KIRIL_VAR).map(function (a) {
      return [400, 700].map(function (w) { return "@font-face{font-family:'" + a + " Kiril';src:url('" + yol + a.replace(/\s/g, '') + 'Kiril-' + w + ".woff') format('woff');font-weight:" + w + ';font-display:swap}'; }).join('');
    }).join('');
    var st = document.createElement('style'); st.id = 'ipl-tasarim-font'; st.textContent = css; document.head.appendChild(st);
  }
  function fontAl(k) {
    if (!fontlar[k]) fontlar[k] = fetch(yol + k + '.woff').then(function (r) { if (!r.ok) throw new Error('Font yüklenemedi'); return r.arrayBuffer(); }).then(function (b) { var f = kok.opentype.parse(b); olculer[k] = f; return f; });
    return fontlar[k];
  }
  // Düzende geçen tüm fontları yükler (ölçüm için)
  function hazirla(duzenler) {
    fontCss();
    if (!hazirSoz) hazirSoz = scriptYukle(yol + 'opentype.min.js');
    return hazirSoz.then(function () {
      var is = [fontAl('Montserrat-700'), fontAl(anahtar(FILIGRAN))];
      (duzenler || []).forEach(function (d) { ((d && d.ogeler || []).concat(d && d.arka && d.arka.ogeler || [])).forEach(function (o) { (o.tur === 'desen' ? o.ogeler || [] : [o]).forEach(function (y) { if (y.tur === 'yazi') is.push(fontAl(anahtar(y))); }); }); });
      return Promise.all(is);
    });
  }
  var olculer = {};
  function genislikOlc(o, boyut) { // mm
    var k = anahtar(o), f = olculer[k];
    if (!f) return o.metin.length * boyut * 0.55;
    return f.getAdvanceWidth(o.metin, boyut, {kerning: true});
  }

  // Basit şekiller: 0..1 kutusunda tanımlı yollar (yalnızca M, L, C, Z — PDF motoru bunları okur)
  var SEKIL = {
    yildiz: function () { var p = [], i, a, r; for (i = 0; i < 10; i++) { a = -Math.PI / 2 + i * Math.PI / 5; r = i % 2 ? 0.4 : 1; p.push([0.5 + 0.5 * r * Math.cos(a), 0.52 + 0.5 * r * Math.sin(a)]); } return 'M' + p.map(function (q) { return q[0] + ' ' + q[1]; }).join(' L') + ' Z'; },
    kalp: function () { return 'M0.5 0.28 C0.5 0.1 0.25 0 0.1 0.12 C-0.05 0.25 0.02 0.48 0.18 0.62 L0.5 0.95 L0.82 0.62 C0.98 0.48 1.05 0.25 0.9 0.12 C0.75 0 0.5 0.1 0.5 0.28 Z'; },
    ok: function () { return 'M0 0.35 L0.6 0.35 L0.6 0.1 L1 0.5 L0.6 0.9 L0.6 0.65 L0 0.65 Z'; },
    dalga: function () { return 'M0 0.5 C0.17 0.2 0.33 0.2 0.5 0.5 C0.67 0.8 0.83 0.8 1 0.5 L1 1 L0 1 Z'; },
    arti: function () { return 'M0.35 0 L0.65 0 L0.65 0.35 L1 0.35 L1 0.65 L0.65 0.65 L0.65 1 L0.35 1 L0.35 0.65 L0 0.65 L0 0.35 L0.35 0.35 Z'; },
    yaprak: function () { return 'M0.5 0 C0.95 0.25 0.95 0.75 0.5 1 C0.05 0.75 0.05 0.25 0.5 0 Z'; },
    damla: function () { return 'M0.5 0 C0.65 0.3 0.95 0.5 0.95 0.72 C0.95 0.9 0.75 1 0.5 1 C0.25 1 0.05 0.9 0.05 0.72 C0.05 0.5 0.35 0.3 0.5 0 Z'; }
  };
  var SEKIL_YOL = {};
  function yolOlcekle(d, x, y, w, h) {
    return d.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, function (_, a, b) { return n(x + (+a) * w) + ' ' + n(y + (+b) * h); });
  }
  function yuvarlakKutu(x, y, w, h, r) { // 0,1 mm birimde yol
    r = Math.min(r, w / 2, h / 2); var k = 0.5523 * r;
    return ['M' + n(x + r) + ' ' + n(y), 'L' + n(x + w - r) + ' ' + n(y), 'C' + [x + w - r + k, y, x + w, y + r - k, x + w, y + r].map(n).join(' '),
      'L' + n(x + w) + ' ' + n(y + h - r), 'C' + [x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h].map(n).join(' '),
      'L' + n(x + r) + ' ' + n(y + h), 'C' + [x + r - k, y + h, x, y + h - r + k, x, y + h - r].map(n).join(' '),
      'L' + n(x) + ' ' + n(y + r), 'C' + [x, y + r - k, x + r - k, y, x + r, y].map(n).join(' '), 'Z'].join(' ');
  }
  function stil(o) { var s = 'fill:' + o.renk; if (o.saydamlik != null && o.saydamlik < 1) s += ';opacity:' + o.saydamlik; return s; }

  /* duzen: {zemin, ogeler[]} (mm), sec: {G, Y (mm), filigran: bool, gorseller: {logo: url, foto: url}, guvenli (mm)}
     Döner: {svg, tasan: bool} — tasan: güvenli alanın dışına taşan yazı/görsel var mı */
  function svg(duzen, sec) {
    var cakisan = false, W = sec.G * 10, H = sec.Y * 10, T = 30, g = (sec.guvenli || 3) * 10, gAlt = (sec.guvenliAlt || sec.guvenli || 3) * 10, gUst = (sec.guvenliUst || sec.guvenli || 3) * 10, ic = [], tasan = false, gor = sec.gorseller || {}, kutular = [];
    // "seffaf" zemin (UV DTF / sıcak DTF): baskıda zemin yok; yalnız ekrandaki önizlemede açık damalı desen gösterilir
    if (duzen.zemin === 'seffaf') {
      if (sec.filigran) { var dq = Math.round(Math.max(W, H) / 40), da = sec.koyuDama ? '#2B2B2B' : '#FFFFFF', db = sec.koyuDama ? '#3A3A3A' : '#E6E6E6';
        ic.push('<defs><pattern id="ipl-dama" width="' + 2 * dq + '" height="' + 2 * dq + '" patternUnits="userSpaceOnUse"><rect width="' + 2 * dq + '" height="' + 2 * dq + '" fill="' + da + '"/><rect width="' + dq + '" height="' + dq + '" fill="' + db + '"/><rect x="' + dq + '" y="' + dq + '" width="' + dq + '" height="' + dq + '" fill="' + db + '"/></pattern></defs><rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#ipl-dama)"/>'); }
    } else ic.push('<rect x="' + (-T) + '" y="' + (-T) + '" width="' + (W + 2 * T) + '" height="' + (H + 2 * T) + '" style="fill:' + (duzen.zemin || '#FFFFFF') + '"/>');
    // Kenara değen zemin parçaları taşma payına uzatılır (kesimde kenarda ince zemin çizgisi kalmasın)
    function tasir(o) {
      var x = o.x * 10, y = o.y * 10, w = o.w * 10, h = o.h * 10;
      if (x <= 5) { w += x + T; x = -T; } if (y <= 5) { h += y + T; y = -T; }
      if (x + w >= W - 5) w = W + T - x; if (y + h >= H - 5) h = H + T - y;
      return {x: x, y: y, w: w, h: h};
    }
    // "desen": bir hücre bütün alana döşenir (her satır "kaydir" oranında yana kayar); en fazla 1500 öğe
    var liste = [];
    (duzen.ogeler || []).forEach(function (o) {
      if (o.tur !== 'desen') return liste.push(o);
      var say = 0;
      for (var sy = 0, satir = 0; sy < sec.Y && say < 1500; sy += o.hucreY, satir++) {
        var kx = satir % 2 ? -(o.kaydir || 0) * o.hucreG : 0;
        for (var sx = kx; sx < sec.G && say < 1500; sx += o.hucreG) {
          (o.ogeler || []).forEach(function (c) {
            var k = {}; for (var a in c) k[a] = c[a];
            ['x', 'x1', 'x2', 'cx'].forEach(function (a) { if (k[a] != null) k[a] += sx; });
            ['y', 'y1', 'y2', 'cy'].forEach(function (a) { if (k[a] != null) k[a] += sy; });
            k.desen = 1; liste.push(k); say++;
          });
        }
      }
    });
    var yaziK = [], sekilK = [], etkin = [], tel = [], neden = [], sikisik = false; // sikisik: yazılar çakışmıyor ama aralık çok dar (onayı engellemez, otomatik düzeltilir) // neden: otomatik düzeltme isteğinde yapay zekâya bildirilen sorunlar // şekil–yazı çakışması denetimi için (sıra numarasıyla)
    liste.forEach(function (o, sira) {
      if (!o.desen && /^(daire|sekil|kutu|cerceve|cizgi)$/.test(o.tur)) sekilK.push({o: o, sira: sira});
      if (o.tur === 'kutu' && !(o.yaricap > 0)) {
        var t = tasir(o);
        ic.push('<rect x="' + n(t.x) + '" y="' + n(t.y) + '" width="' + n(t.w) + '" height="' + n(t.h) + '" style="' + stil(o) + '"/>');
      } else if (o.tur === 'kutu') {
        if (o.yaricap > 0) ic.push('<path d="' + yuvarlakKutu(o.x * 10, o.y * 10, o.w * 10, o.h * 10, o.yaricap * 10) + '" style="' + stil(o) + '"/>');
        else ic.push('<rect x="' + n(o.x * 10) + '" y="' + n(o.y * 10) + '" width="' + n(o.w * 10) + '" height="' + n(o.h * 10) + '" style="' + stil(o) + '"/>');
      } else if (o.tur === 'cerceve') {
        var k = o.kalinlik * 10;
        ic.push('<path d="' + yuvarlakKutu(o.x * 10 + k / 2, o.y * 10 + k / 2, o.w * 10 - k, o.h * 10 - k, Math.max(0, o.yaricap * 10 - k / 2)) + '" style="fill:none;stroke:' + o.renk + ';stroke-width:' + n(k) + '"/>');
      } else if (o.tur === 'daire') {
        ic.push('<circle cx="' + n(o.cx * 10) + '" cy="' + n(o.cy * 10) + '" r="' + n(o.r * 10) + '" style="' + stil(o) + '"/>');
      } else if (o.tur === 'cizgi') { // dolgulu ince dörtgen (PDF motoru yolları dolgu olarak basar)
        var x1 = o.x1 * 10, y1 = o.y1 * 10, x2 = o.x2 * 10, y2 = o.y2 * 10, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, kx = -dy / L * o.kalinlik * 5, ky = dx / L * o.kalinlik * 5;
        ic.push('<path d="M' + n(x1 + kx) + ' ' + n(y1 + ky) + ' L' + n(x2 + kx) + ' ' + n(y2 + ky) + ' L' + n(x2 - kx) + ' ' + n(y2 - ky) + ' L' + n(x1 - kx) + ' ' + n(y1 - ky) + ' Z" style="fill:' + o.renk + '"/>');
      } else if (o.tur === 'sekil' && SEKIL[o.ad]) {
        var ts = tasir(o);
        ic.push('<path d="' + yolOlcekle(SEKIL[o.ad](), ts.x, ts.y, ts.w, ts.h) + '" style="' + stil(o) + '"/>');
      } else if (o.tur === 'gorsel' && gor[o.kaynak]) {
        ic.push('<image data-kaynak="' + o.kaynak + '" href="' + esc(gor[o.kaynak]) + '" x="' + n(o.x * 10) + '" y="' + n(o.y * 10) + '" width="' + n(o.w * 10) + '" height="' + n(o.h * 10) + '" preserveAspectRatio="xMidYMid meet"/>');
        if (o.x * 10 < g - 1 || o.y * 10 < gUst - 1 || (o.x + o.w) * 10 > W - g + 1 || (o.y + o.h) * 10 > H - gAlt + 1) tasan = true;
      } else if (o.tur === 'yazi') {
        var boyut = o.boyut, gen = genislikOlc(o, boyut);
        if (gen > o.genislik) { boyut = boyut * o.genislik / gen; gen = o.genislik; }
        var x = o.x * 10, sol = o.hiza === 'orta' ? x - gen * 5 : o.hiza === 'sag' ? x - gen * 10 : x;
        if (!o.desen && (sol < g - 1 || sol + gen * 10 > W - g + 1 || o.y * 10 - boyut * 7 < gUst - 1 || o.y * 10 > H - gAlt + 1)) tasan = true; // desen kopyaları kenardan taşabilir
        var kb = {x1: sol, x2: sol + gen * 10, y1: o.y * 10 - boyut * 7.2, y2: o.y * 10 + boyut * 1.8};
        // çakışma denetimi mm cinsinden; inen harf (g, p, y, ç, ş, ğ…) yoksa taban çizgisinin altı sayılmaz
        var inen = /[gjpqyçşğ,;]/.test(o.metin) ? 0.22 : 0.04;
        var yk = {x1: kb.x1 / 10, x2: kb.x2 / 10, y1: o.y - boyut * 0.7, y2: o.y + boyut * inen, sira: sira, b: boyut, tek: o.metin.trim().length <= 1, m: o.metin};
        var fo = olculer[anahtar(o)];
        if (fo && !ARAP.test(o.metin)) { try { var gb = fo.getPath(o.metin, kb.x1 / 10, o.y, boyut, {kerning: true}).getBoundingBox(); if (gb.x2 > gb.x1) { yk.x1 = gb.x1; yk.x2 = gb.x2; yk.y1 = gb.y1; yk.y2 = gb.y2; kb = {x1: gb.x1 * 10, x2: gb.x2 * 10, y1: gb.y1 * 10, y2: gb.y2 * 10}; } } catch (e) {} } // harflerin gerçek sınırı
        if (!o.desen) yaziK.push(yk);
        if (!o.desen) {
          kutular.forEach(function (k) {
            if (kb.x1 < k.x2 - 2 && kb.x2 > k.x1 + 2 && kb.y1 < k.y2 - 2 && kb.y2 > k.y1 + 2) { cakisan = true; neden.push('"' + o.metin + '" ile "' + k.m + '" yazıları üst üste biniyor'); }
            // aynı satırdaki iki yazı arasında boşluk olmalı (bitişik durmasın)
            var dik = Math.min(kb.y2, k.y2) - Math.max(kb.y1, k.y1), bosluk = Math.max(k.x1 - kb.x2, kb.x1 - k.x2), min = Math.min(boyut, k.b) * 10;
            // üst üste satırlar arasında da (ö, ü, İ noktaları dahil) az da olsa boşluk olmalı
            var yatay = Math.min(kb.x2, k.x2) - Math.max(kb.x1, k.x1), dikBosluk = Math.max(k.y1 - kb.y2, kb.y1 - k.y2);
            if (yatay > 0 && dikBosluk > -2 && dikBosluk < 0.06 * min && !(kb.x1 < k.x2 - 2 && kb.x2 > k.x1 + 2 && kb.y1 < k.y2 - 2 && kb.y2 > k.y1 + 2)) { sikisik = true; neden.push('"' + o.metin + '" ile "' + k.m + '" satırları birbirine çok yakın'); }
            if (dik > 0.3 * Math.min(kb.y2 - kb.y1, k.y2 - k.y1) && bosluk > -2 && bosluk < 0.15 * min) { sikisik = true; neden.push('"' + o.metin + '" ile "' + k.m + '" yazıları bitişik'); }
          });
          kb.b = boyut; kb.m = o.metin; kutular.push(kb); etkin.push(boyut); if (/\d{3}[\s\d]{6,}/.test(o.metin)) tel.push(boyut);
        }
        var fk = anahtar(o);
        // resme çevirmek için yazılar yola dönüştürülür (tarayıcı SVG resminde font yüklemez); Arapça her zaman yol olarak çizilir
        // (tarayıcının sağdan sola dizmesi baskıdakiyle aynı olsun diye)
        if ((sec.yaziYol || ARAP.test(o.metin)) && olculer[fk]) {
          ic.push('<path d="' + yaziYolu(olculer[fk], o.metin, sol, o.y * 10, boyut * 10) + '" style="fill:' + o.renk + '"/>');
          return;
        }
        ic.push('<text x="' + n(x) + '" y="' + n(o.y * 10) + '" style="font-family:\'' + aile(o) + '\';font-size:' + n(boyut * 10) + 'px;font-weight:' + (o.kalin ? 700 : 400) +
          ';fill:' + o.renk + (o.hiza === 'orta' ? ';text-anchor:middle' : o.hiza === 'sag' ? ';text-anchor:end' : '') + '">' + esc(o.metin) + '</text>');
      }
    });
    // Şekil yazının üstüne biniyor ya da yazıyı kısmen kesiyorsa (yazı şeklin tamamen içinde değilse) "sekilCakisan".
    // Yazı kutusundan örnek noktalar alınıp gerçek şekle (daire, çerçeve şeridi, çizgi) göre ölçülür.
    var sekilCakisan = false;
    function sekilYol(ad) { // şeklin gerçek yolu (tarayıcıda Path2D ile); 0–1000 birimde
      try { SEKIL_YOL[ad] = SEKIL_YOL[ad] || {p: new Path2D(yolOlcekle(SEKIL[ad](), 0, 0, 1000, 1000)), c: document.createElement('canvas').getContext('2d')}; return SEKIL_YOL[ad]; } catch (e) { return null; }
    }
    function yuvIc(x, y, X, Y, w, h, r) { // köşesi yuvarlatılmış dörtgenin içinde mi
      if (w <= 0 || h <= 0 || x < X || x > X + w || y < Y || y > Y + h) return false;
      r = Math.min(r, w / 2, h / 2); var cx = Math.max(X + r, Math.min(X + w - r, x)), cy = Math.max(Y + r, Math.min(Y + h - r, y));
      return Math.hypot(x - cx, y - cy) <= r + 1e-6;
    }
    sekilK.forEach(function (S) {
      var o = S.o; if (o.saydamlik != null && o.saydamlik <= 0.35) return;
      var serit = o.tur === 'cerceve' || o.tur === 'cizgi', icMi;
      if (o.tur === 'daire') icMi = function (x, y) { return Math.hypot(x - o.cx, y - o.cy) <= o.r; };
      else if (o.tur === 'cizgi') icMi = function (x, y) { var dx = o.x2 - o.x1, dy = o.y2 - o.y1, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - o.x1) * dx + (y - o.y1) * dy) / L)); return Math.hypot(x - o.x1 - t * dx, y - o.y1 - t * dy) <= o.kalinlik / 2 + 0.3; };
      else if (o.tur === 'cerceve') icMi = function (x, y) { var k = o.kalinlik + 0.3, r = o.yaricap || 0; return yuvIc(x, y, o.x - 0.3, o.y - 0.3, o.w + 0.6, o.h + 0.6, r) && !yuvIc(x, y, o.x + k, o.y + k, o.w - 2 * k, o.h - 2 * k, Math.max(0, r - k)); };
      else if (o.tur === 'sekil') { var yol = sekilYol(o.ad), px = o.w * 0.2, py = o.h * 0.2; icMi = yol ? function (x, y) { return yol.c.isPointInPath(yol.p, (x - o.x) / o.w * 1000, (y - o.y) / o.h * 1000); } : function (x, y) { return x >= o.x + px && x <= o.x + o.w - px && y >= o.y + py && y <= o.y + o.h - py; }; } // yıldız/kalp: gerçek çizgisi (yoksa kutunun iç kısmı)
      else { if (o.w * o.h >= sec.G * sec.Y * 0.5) return; icMi = function (x, y) { return yuvIc(x, y, o.x, o.y, o.w, o.h, o.yaricap || 0); }; }
      yaziK.forEach(function (k) {
        var say = 0, top = 0, i, j, w = k.x2 - k.x1, h = k.y2 - k.y1;
        for (i = 0; i < 40; i++) for (j = 0; j < 8; j++) { top++; if (icMi(k.x1 + w * (i + 0.5) / 40, k.y1 + h * (j + 0.5) / 8)) say++; }
        var f = say / top, yakin = false;
        if (f === 0) { // yazının dışındaki şekil yazıya değecek kadar yakın mı (boyun %4'ü kadar pay)
          var m = k.b * 0.04;
          for (i = 0; i < 40 && !yakin; i++) { var xx = k.x1 - m + (w + 2 * m) * (i + 0.5) / 40; if (icMi(xx, k.y1 - m) || icMi(xx, k.y2 + m)) yakin = true; }
          for (j = 0; j < 8 && !yakin; j++) { var yy = k.y1 - m + (h + 2 * m) * (j + 0.5) / 8; if (icMi(k.x1 - m, yy) || icMi(k.x2 + m, yy)) yakin = true; }
        }
        // arkadaki küçük şeklin büyük kısmı yazının altında kalıyorsa da sorun (şekil görünmez olur)
        var sb = o.tur === 'daire' ? {x1: o.cx - o.r, x2: o.cx + o.r, y1: o.cy - o.r, y2: o.cy + o.r} : o.tur === 'cizgi' ? null : {x1: o.x, x2: o.x + o.w, y1: o.y, y2: o.y + o.h};
        var gizli = sb && f < 1 && Math.max(0, Math.min(k.x2, sb.x2) - Math.max(k.x1, sb.x1)) * Math.max(0, Math.min(k.y2, sb.y2) - Math.max(k.y1, sb.y1)) > 0.12 * (sb.x2 - sb.x1) * (sb.y2 - sb.y1);
        if (serit && k.tek) return; // "P" üstündeki yasak çizgisi gibi tek harfli işaretler serbest
        if (yakin || (serit ? f > 0 : S.sira > k.sira ? f > 0 : ((f > 0.005 && f < 1) || gizli))) { sekilCakisan = true; neden.push('"' + k.m + '" yazısına bir ' + ({daire: 'daire', kutu: 'kutu', cizgi: 'çizgi', cerceve: 'çerçeve', sekil: 'şekil (' + o.ad + ')'})[o.tur] + (yakin ? ' çok yakın' : ' değiyor')); }
      });
    });
    // alanın çoğunu kaplayan zemin kutusu bir kenarda ince bir boşluk bırakıyorsa (yarım kalmış arka plan) sorun say
    liste.forEach(function (o) {
      if (o.desen || o.tur !== 'kutu' || (o.saydamlik != null && o.saydamlik < 1) || o.w * o.h < sec.G * sec.Y * 0.5) return;
      var b = [o.x, o.y, sec.G - o.x - o.w, sec.Y - o.y - o.h], dokunan = b.filter(function (v) { return v <= 1; }).length;
      var acik = b.map(function (v, i) { return v > 1 && v < (i % 2 ? sec.Y : sec.G) * 0.25; }).indexOf(true);
      if (dokunan === 3 && acik >= 0) { sekilCakisan = true; neden.push('büyük arka plan kutusu bir kenarda boşluk bırakıyor; kutuyu o kenara kadar uzat ya da boşluğu kaldır'); }
    });
    // çerçeve, altındaki aynı renkli kutunun üstünde görünmez oluyorsa (çerçevenin bir kısmı kayboluyor)
    liste.forEach(function (c) {
      if (c.desen || c.tur !== 'cerceve') return;
      liste.forEach(function (k) {
        if (k.desen || k.tur !== 'kutu' || String(k.renk).toUpperCase() !== String(c.renk).toUpperCase() || (k.saydamlik != null && k.saydamlik < 1)) return;
        var ic = k.x > c.x + c.kalinlik && k.y > c.y + c.kalinlik && k.x + k.w < c.x + c.w - c.kalinlik && k.y + k.h < c.y + c.h - c.kalinlik;
        var kesisir = k.x < c.x + c.w && k.x + k.w > c.x && k.y < c.y + c.h && k.y + k.h > c.y;
        var disari = k.x < c.x - c.kalinlik || k.y < c.y - c.kalinlik || k.x + k.w > c.x + c.w + c.kalinlik || k.y + k.h > c.y + c.h + c.kalinlik;
        if (kesisir && !ic && disari && k.w * k.h > sec.G * sec.Y * 0.08) { sekilCakisan = true; neden.push('çerçeve, aynı renkteki bir kutunun üstünde kayboluyor; kutuyu kaldır ya da çerçeveyi kutudan ayır'); }
      });
    });
    var kucukOran = etkin.length ? Math.min.apply(null, etkin) / Math.max.apply(null, etkin) : 1;
    var telefonOran = tel.length ? Math.min.apply(null, tel) / Math.max.apply(null, etkin) : 1;
    var fFil = olculer[anahtar(FILIGRAN)];
    if (sec.filigran && sec.yaziYol && fFil) {
      var adim2 = Math.max(W, H) / 3.2, fb2 = Math.max(W, H) / 40, yollar = [];
      var tek = yaziYolu(fFil, FILIGRAN.metin, 0, 0, fb2);
      for (var y2 = -H; y2 < 2 * H; y2 += adim2) for (var x2 = -W; x2 < 2 * W; x2 += adim2 * 2.2) yollar.push('<path transform="translate(' + n(x2) + ' ' + n(y2) + ')" d="' + tek + '"/>');
      ic.push('<g transform="rotate(-28 ' + n(W / 2) + ' ' + n(H / 2) + ')" style="fill:#000;opacity:.07">' + yollar.join('') + '</g><g transform="rotate(-28 ' + n(W / 2) + ' ' + n(H / 2) + ') translate(2 2)" style="fill:#FFF;opacity:.10">' + yollar.join('') + '</g>');
    } else if (sec.filigran) {
      var adim = Math.max(W, H) / 3.2, fb = Math.max(W, H) / 40, satir = [];
      for (var yy = -H; yy < 2 * H; yy += adim) for (var xx = -W; xx < 2 * W; xx += adim * 2.2)
        satir.push('<text x="' + n(xx) + '" y="' + n(yy) + '">' + esc(FILIGRAN.metin) + '</text>');
      ic.push('<g transform="rotate(-28 ' + n(W / 2) + ' ' + n(H / 2) + ')" style="font-family:\'Montserrat\';font-weight:700;font-size:' + n(fb) + 'px;fill:#000;opacity:.07;pointer-events:none">' + satir.join('') +
        '</g><g transform="rotate(-28 ' + n(W / 2) + ' ' + n(H / 2) + ')" style="font-family:\'Montserrat\';font-weight:700;font-size:' + n(fb) + 'px;fill:#FFF;opacity:.10"><g transform="translate(2 2)">' + satir.join('') + '</g></g>');
    }
    var vb = sec.tasmaGoster ? (-T) + ' ' + (-T) + ' ' + (W + 2 * T) + ' ' + (H + 2 * T) : '0 0 ' + W + ' ' + H;
    return {svg: '<svg viewBox="' + vb + '"' + (duzen.zemin === 'seffaf' ? ' data-zeminsiz="1"' : '') + ' xmlns="http://www.w3.org/2000/svg" role="img" direction="ltr" style="direction:ltr;unicode-bidi:isolate">' + ic.join('') + '</svg>', tasan: tasan, cakisan: cakisan, sekilCakisan: sekilCakisan, sikisik: sikisik, neden: neden, kucukOran: kucukOran, telefonOran: telefonOran};
  }

  // Baskı PDF'i: filigransız SVG → IPLKartvizitPDF (her ölçü)
  function pdf(duzen, sec) {
    return hazirla([duzen]).then(function () {
      var s = svg(duzen, {G: sec.G, Y: sec.Y, filigran: false, gorseller: sec.gorseller, guvenli: sec.guvenli}).svg, yz = [s];
      if (sec.cift && duzen.arka) yz.push(svg(duzen.arka, {G: sec.G, Y: sec.Y, filigran: false, gorseller: sec.gorseller, guvenli: sec.guvenli}).svg); // 2. sayfa: arka yüz
      var ilkFont = ((duzen.ogeler || []).filter(function (o) { return o.tur === 'yazi'; })[0] || {}).font || 'Montserrat';
      return kok.IPLKartvizitPDF.olustur({yuzler: yz, font: ilkFont, yol: yol, gorseller: sec.gorseller || {}, olcu: {w: sec.G * 10, h: sec.Y * 10}});
    });
  }

  kok.IPLTasarim = {
    ayarla: function (o) { if (o && o.yol) yol = o.yol; },
    hazirla: hazirla,
    svg: svg, pdf: pdf, FONTLAR: Object.keys(FONT_DOSYA)
  };
})(typeof self !== 'undefined' ? self : this);
