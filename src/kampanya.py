# -*- coding: utf-8 -*-
"""Kampanya (indirim) gösterimi. Kaynak: siparis/src/fiyatlar.json → urunler[kod].kampanya = {oran, baslangic, bitis}.

- Hesaplayıcı ve sunucu fiyatı motor.js'te tarihe göre kendiliğinden indirimli/indirimsiz hesaplanır.
- Bu dosya sayfalardaki görünümü ekler: Türkçe ürün sayfasında üstü çizili fiyat + indirimli fiyat + son gün,
  ana sayfa kartlarında (bütün dillerde) indirim rozeti, Türkçe kartta üstü çizili fiyat.
- Gösterilen her parça data-kb/data-ke (başlangıç/bitiş) taşır; sayfadaki küçük betik, derlemeden sonra kampanya
  başlasa ya da bitse bile ziyaretçinin gördüğünü o günün tarihine göre (Türkiye saati) değiştirir.
- Fiyat Etiketi Yönetmeliği: indirimden önceki fiyat ve indirimli fiyat birlikte, kampanyanın son günüyle gösterilir.
  İndirimden önceki 10 günde (Fiyat Etiketi Yönetmeliği, 11.10.2025 değişikliği) fiyat artışı ya da başka kampanya olmaması
  panelde denetlenir (fiyat geçmişi + kampanya_gecmisi). Başlangıç ve bitiş günü birlikte gösterilir."""
import datetime
import glob
import json
import os
import re

KAYNAK = 'siparis/src/fiyatlar.json'
TARIH = re.compile(r'^\d{4}-\d{2}-\d{2}$')
BETIK = ('<script>(function(){var t=new Date(Date.now()+108e5).toISOString().slice(0,10);'
         'document.querySelectorAll("[data-kb]").forEach(function(e){var a=t>=e.getAttribute("data-kb")&&t<=e.getAttribute("data-ke");'
         'e.hidden=e.classList.contains("kmp-on")?!a:a;});})();</script>')
STIL = ('<style>.kmp-rozet{margin:6px 0 0;font-size:14px;font-weight:600;color:#3E5843}'
        '.hs-fiyat s,.ukart s,.kol-fiyat s{color:#8a8172;font-weight:400;margin-right:4px}'
        '.ukart{position:relative}.ukart-kmp{position:absolute;top:10px;left:10px;z-index:2;background:#3E5843;color:#fff;'
        'font-style:normal;font-weight:700;font-size:13px;line-height:1;padding:6px 8px;border-radius:999px}</style>')
YUZDE_SONDA = {'en', 'de', 'fr', 'es', 'it', 'ru'}


def bugun():
    return (datetime.datetime.utcnow() + datetime.timedelta(hours=3)).strftime('%Y-%m-%d')


def gecerli(k):
    return (isinstance(k, dict) and isinstance(k.get('oran'), (int, float)) and not isinstance(k.get('oran'), bool)
            and 1 <= k['oran'] <= 90 and TARIH.match(str(k.get('baslangic', ''))) and TARIH.match(str(k.get('bitis', '')))
            and k['baslangic'] <= k['bitis'])


def kampanyalar(gun=None):
    """Bitmemiş (süren ya da başlayacak) kampanyalar: {kod: kampanya}"""
    gun = gun or bugun()
    U = json.load(open(KAYNAK, encoding='utf-8'))['urunler']
    return {kod: u['kampanya'] for kod, u in U.items() if gecerli(u.get('kampanya')) and u['kampanya']['bitis'] >= gun}


def aktif(k, gun=None):
    gun = gun or bugun()
    return bool(k) and k['baslangic'] <= gun <= k['bitis']


def denetle():
    """Bozuk kampanya kaydı derlemeyi durdurur (site eski haliyle yayında kalır)."""
    U = json.load(open(KAYNAK, encoding='utf-8'))['urunler']
    for kod, u in U.items():
        if 'kampanya' in u and u['kampanya'] is not None and not gecerli(u['kampanya']):
            raise SystemExit('Geçersiz kampanya: %s %r (oran 1–90, tarihler YYYY-AA-GG, başlangıç ≤ bitiş olmalı)' % (kod, u['kampanya']))


def _sayi(t):
    return int(t.replace('.', ''))


def _tl(n):
    return format(int(n), ',').replace(',', '.')


def _tarih(t):
    y, a, g = t.split('-')
    return '%s.%s.%s' % (g, a, y)


def _oz(k, sinif):
    return 'class="%s" data-kb="%s" data-ke="%s"%s' % (sinif, k['baslangic'], k['bitis'], '' if aktif(k) else ' hidden')


def _oz_off(k, sinif):
    return 'class="%s" data-kb="%s" data-ke="%s"%s' % (sinif, k['baslangic'], k['bitis'], ' hidden' if aktif(k) else '')


KDV = 1.2


def indirimli(n, oran):
    return int(round(n * (1 - oran / 100.0)))


def _yarim_yukari(x):
    return int(x + 0.5 + 1e-9)


def indirimli_net(kod, n, oran, U=None):
    """motor.js → indirimli() ile aynı kural: seçenekli (olculer) üründe KDV dahil fiyat tam liraya yuvarlanır."""
    U = U or json.load(open(KAYNAK, encoding='utf-8'))['urunler']
    if (U.get(kod) or {}).get('olculer'):
        return round(_yarim_yukari(n * KDV * (1 - oran / 100.0)) / KDV, 2)
    return indirimli(n, oran)


def _dahil(n):
    """KDV hariç tutar → Türkçe sayfada yazılan KDV dahil tutar"""
    v = round(n * KDV + 1e-9, 2)
    return _tl(v) if v == int(v) else '{:,.2f}'.format(v).replace(',', 'X').replace('.', ',').replace('X', '.')


def kart_fiyati(k, birim, u):
    """Hazır ürün kartı: üstü çizili eski fiyat + indirimli fiyat (KDV dahil)"""
    yeni = round(_yarim_yukari(birim * KDV * (1 - k['oran'] / 100.0)) / KDV, 2) if u.get('olculer') else indirimli(birim, k['oran'])
    return '<span %s><s>%s ₺</s> %s ₺</span><span %s>%s ₺</span>' % (_oz(k, 'kmp-on'), _dahil(birim), _dahil(yeni), _oz_off(k, 'kmp-off'), _dahil(birim))


def _betik_ekle(s):
    if 'data-kb=' not in s or BETIK in s:
        return s
    s = s.replace('</head>', STIL + '</head>', 1)
    return s.replace('</body>', BETIK + '</body>', 1) if '</body>' in s else s + BETIK


def uygula(dist, urun_sema):
    K = kampanyalar()
    if not K:
        return 0
    n = 0
    # 1) Türkçe ürün sayfaları: fiyat satırı
    for yol, kod in urun_sema.items():
        k = K.get(kod)
        f = os.path.join(dist, yol, 'index.html')
        if not k or not os.path.exists(f):
            continue
        s = open(f, encoding='utf-8').read()
        m = re.search(r'(<p class="hs-fiyat">)<b>(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?) ₺((?:&#x27;|\')den)?</b>\s*\+ KDV', s)
        if not m:
            continue
        # Türkçe sayfada bütün fiyatlar KDV dahil yazılır (kdv_dahil.py yalnız tek tutarı çevirebildiği için burada hazır yazılır)
        eski = float(m.group(2).replace('.', '').replace(',', '.')); yeni = indirimli_net(kod, eski, k['oran']); den = m.group(3) or ''
        fiyat = ('<span %s><s>%s ₺</s> <b>%s ₺%s</b></span><b %s>%s ₺%s</b>' % (_oz(k, 'kmp-on'), _dahil(eski), _dahil(yeni), den, _oz_off(k, 'kmp-off'), _dahil(eski), den))
        s = s[:m.start()] + m.group(1) + fiyat + s[m.end():]
        e = s.find('</p>', m.start())
        rozet = '<p %s>%%%s kampanya indirimi · %s – %s</p>' % (_oz(k, 'kmp-on kmp-rozet'), _tl(k['oran']), _tarih(k['baslangic']), _tarih(k['bitis']))
        s = s[:e + 4] + rozet + s[e + 4:]
        open(f, 'w', encoding='utf-8').write(_betik_ekle(s)); n += 1
    # hazır ürün ve tüm ürünler kartları: fiyat build.py'de yazıldı; burada fotoğrafa indirim rozeti ve tarih betiği eklenir
    for yol in ('hazir-urunler', 'tum-urunler'):
        f = os.path.join(dist, yol, 'index.html')
        if not os.path.exists(f):
            continue
        s = open(f, encoding='utf-8').read(); s0 = s
        for kod, k in K.items():
            s = re.sub(r'(<a class="kol-kart" href="/%s/"[^>]*>\s*<span class="kol-ph">)(?!<em)' % re.escape(kod),
                       lambda m: m.group(1) + '<em %s>−%%%s</em>' % (_oz(k, 'kmp-on ukart-kmp'), _tl(k['oran'])), s)
        if s != s0:
            open(f, 'w', encoding='utf-8').write(_betik_ekle(s)); n += 1
    # 2) Ana sayfa kartları (bütün diller)
    for f in [os.path.join(dist, 'index.html')] + glob.glob(os.path.join(dist, '*', 'index.html')):
        dil = os.path.basename(os.path.dirname(f)) if os.path.dirname(f) != dist.rstrip('/') else 'tr'
        if not os.path.exists(f):
            continue
        s = open(f, encoding='utf-8').read(); s0 = s
        for kod, k in K.items():
            yz = ('%s%%' if dil in YUZDE_SONDA else '%%%s') % _tl(k['oran'])
            def kart(m):
                a = m.group(0)
                if 'ukart-kmp' in a:
                    return a
                if dil == 'tr':
                    a = re.sub(r'<small><span>(\d{1,3}(?:\.\d{3})*) ₺</span>',
                               lambda x: '<small><span><span %s><s>%s ₺</s> %s ₺</span><span %s>%s ₺</span></span>' % (
                                   _oz(k, 'kmp-on'), x.group(1), _tl(indirimli(_sayi(x.group(1)), k['oran'])), _oz_off(k, 'kmp-off'), x.group(1)), a, count=1)
                return a[:-4] + '<em %s title="%s – %s">−%s</em></a>' % (_oz(k, 'kmp-on ukart-kmp'), _tarih(k['baslangic']), _tarih(k['bitis']), yz)
            s = re.sub(r'<a class="ukart"[^>]*data-kod="%s"[^>]*>.*?</a>' % re.escape(kod), kart, s, flags=re.S)
        if s != s0:
            open(f, 'w', encoding='utf-8').write(_betik_ekle(s)); n += 1
    return n


def sema_fiyati(kod, fiyat):
    """Ürün yapısal verisi için: derleme günü süren kampanyada indirimli fiyat, son gün ve ilk gün."""
    k = kampanyalar().get(kod)
    if k and aktif(k):
        return indirimli_net(kod, fiyat, k['oran']), k['bitis'], k['baslangic']
    return fiyat, None, None


def toplu(dist, yol, kod, net):
    """Toplu sipariş fiyatı (KDV hariç net, ör. takvim 50+ adet) kampanyada toplu_oran kadar iner. kdv_dahil.py'den SONRA çalışır:
    sayfadaki KDV dahil tutar üstü çizili eski + yeni fiyata, yapısal veride (soru-cevap) o gün geçerli tutara çevrilir."""
    k = kampanyalar().get(kod)
    f = os.path.join(dist, yol, 'index.html')
    if not k or not k.get('toplu_oran') or not os.path.exists(f):
        return 0
    eski = _dahil(net)
    yeni = _dahil(round(net * (1 - k['toplu_oran'] / 100.0), 2))
    s = open(f, encoding='utf-8').read()
    kalip = re.compile(r'(?<![\d.,])%s\s₺' % re.escape(eski))
    n = 0
    out = []
    for p in re.split(r'(<script\b.*?</script>|<style\b.*?</style>|<[^>]*>)', s, flags=re.S):
        if p.startswith('<script') and 'ld+json' in p[:80]:
            p = kalip.sub((yeni if aktif(k) else eski) + ' ₺', p)
        elif not p.startswith('<'):
            p, a = kalip.subn('<span %s><s>%s ₺</s> %s ₺</span><span %s>%s ₺</span>' % (_oz(k, 'kmp-on'), eski, yeni, _oz_off(k, 'kmp-off'), eski), p)
            n += a
        out.append(p)
    open(f, 'w', encoding='utf-8').write(_betik_ekle(''.join(out)))
    return n
