# -*- coding: utf-8 -*-
"""Panelden yapılan sayfa düzeni işlemleri: öğe silme, yer değiştirme (↑/↓), bağlantı adresi.

Kayıt: content/duzen.json -> {"islemler": [ {...}, ... ]}
Her işlem Türkçe sayfadaki bir öğeyi "çapa" ile bulur: öğenin kendisi ya da içindeki ilk panel
kimliği (data-ipl) + kaçıncı olduğu + çapadan kaç üst öğe yukarıda olduğu + etiket adı.
Yabancı dil sayfalarında aynı öğe, çapanın Türkçe yazısını taşıyan çeviri kimliğiyle bulunur
(data-ipl="ceviri|[\"<Türkçe yazı>\"]"); etiket tutmazsa o dilde uygulanmaz ve raporlanır.

Derlemenin en sonunda (panel kimlikleri eklendikten sonra) çalışır. Korumalı alanlara
(site/yonetim/koruma.json: hesaplayıcı, form, sipariş/ödeme) hiçbir koşulda dokunulmaz."""
import html
import json
import os
import re

import ipl_dom
import panel_koruma

DOSYA = 'content/duzen.json'
DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')
YOL_RE = re.compile(r'^/(?:[a-z0-9]+(?:-[a-z0-9]+)*/)*$')
GUVENLI_HREF = re.compile(r'^(https://|http://|mailto:|tel:|/|#)', re.I)


def oku(kok='.'):
    p = os.path.join(kok, DOSYA)
    if not os.path.exists(p):
        return {'islemler': [], 'bolumler': [], 'sayfalar': []}
    try:
        d = json.load(open(p, encoding='utf-8'))
    except ValueError:
        return {'islemler': [], 'bolumler': [], 'sayfalar': []}
    for k in ('islemler', 'bolumler', 'sayfalar'):
        d.setdefault(k, [])
    return d


def _dosya(dist, yol):
    return os.path.join(dist, yol.strip('/'), 'index.html') if yol != '/' else os.path.join(dist, 'index.html')


def _karsiliklar(s):
    """Sayfanın dil karşılıkları: {dil: yol} (hreflang bağlantılarından)."""
    out = {}
    for d, y in re.findall(r'<link rel="alternate" hreflang="([a-z]{2})" href="(?:https?://[^/"]+)?(/[^"]*)"', s):
        if d in DILLER and y.startswith('/%s/' % d):
            out[d] = y
    return out


def _metin(s, o):
    """Öğenin görünen yazısı (etiketler çıkarılmış, boşluklar sadeleştirilmiş)."""
    ic = s[o.acilis_son:o.son] if o.son else ''
    ic = re.sub(r'<(script|style)\b.*?</\1>', '', ic, flags=re.S)
    ic = re.sub(r'<[^>]+>', '', ic)
    return re.sub(r'\s+', ' ', html.unescape(ic).replace('\xa0', ' ')).strip()


def bul(s, kok, op, dil=None):
    """İşlemin hedef öğesi; bulunamazsa (None, neden)."""
    if dil is None:
        aday = [o for o in kok.hepsi() if o.get('data-ipl') == op.get('capa')]
        n = int(op.get('sira') or 0)
    else:
        if not op.get('yazi'):
            return None, 'çapa yazısı yok'
        anahtar = 'ceviri|' + json.dumps([op['yazi']], ensure_ascii=False)
        aday = [o for o in kok.hepsi() if o.get('data-ipl') == anahtar]
        n = int(op.get('yazi_sira') or 0)
    if len(aday) <= n:
        return None, 'öğe bulunamadı'
    o = aday[n]
    for _ in range(int(op.get('yukari') or 0)):
        o = o.ust
        if o is None or o.etiket.startswith('#'):
            return None, 'üst öğe bulunamadı'
    if o.etiket != op.get('e'):
        return None, 'öğe yapısı farklı (%s ≠ %s)' % (o.etiket, op.get('e'))
    return o, ''


def _kardes(o, yon):
    if o.ust is None:
        return None
    L = o.ust.cocuk
    i = L.index(o)
    j = i + (1 if yon > 0 else -1)
    return L[j] if 0 <= j < len(L) else None


def _href_dile(href, dil, dist):
    """Türkçe iç bağlantının verilen dildeki karşılığı (yoksa o dilin ana sayfası)."""
    if not href.startswith('/') or href.startswith('//') or dil is None:
        return href
    yol, _, cap = href.partition('#')
    if re.match(r'^/(%s)/' % '|'.join(DILLER), yol):
        return href
    p = _dosya(dist, yol if yol.endswith('/') else yol + '/')
    if os.path.exists(p):
        k = _karsiliklar(open(p, encoding='utf-8').read()).get(dil)
        if k:
            return k + ('#' + cap if cap else '')
    return '/%s/' % dil


def uygula_islem(s, op, dil=None, dist=None):
    """Tek işlemi sayfa kaynağına uygular. Döner: (yeni kaynak, hata metni ya da '')."""
    kok = ipl_dom.kur(s)
    o, neden = bul(s, kok, op, dil)
    if o is None:
        return s, neden
    t = op.get('t')
    if t in ('sil', 'tasi') and panel_koruma.oge_korumali(o):
        return s, 'korumalı alan'
    if t == 'sil':
        bas, son = o.bas, o.son
        while bas > 0 and s[bas - 1] in ' \t':
            bas -= 1
        return s[:bas] + s[son:], ''
    if t == 'tasi':
        yon = 1 if int(op.get('yon') or 1) > 0 else -1
        k = _kardes(o, yon)
        if k is None:
            return s, 'taşınacak yer yok'
        if panel_koruma.oge_korumali(k):
            return s, 'yanındaki öğe korumalı'
        X = s[o.bas:o.son]
        if yon < 0:
            return s[:k.bas] + X + s[k.bas:o.bas] + s[o.son:], ''
        return s[:o.bas] + s[o.son:k.son] + X + s[k.son:], ''
    if t == 'baglanti':
        if o.etiket != 'a':
            return s, 'bağlantı değil'
        if any(a.etiket == 'form' for a in o.atalar()) or panel_koruma.oge_korumali(o):
            return s, 'korumalı alan'
        h = str(op.get('href') or '').strip()
        if not GUVENLI_HREF.match(h) or h.lower().startswith('javascript') or '"' in h or '<' in h:
            return s, 'adres geçersiz'
        h = _href_dile(h, dil, dist) if dist else h
        acilis = s[o.bas:o.acilis_son]
        if re.search(r'\shref="[^"]*"', acilis):
            yeni = re.sub(r'(\shref=")[^"]*(")', lambda m: m.group(1) + html.escape(h, quote=True) + m.group(2), acilis, count=1)
        else:
            yeni = acilis[:2] + ' href="%s"' % html.escape(h, quote=True) + acilis[2:]
        return s[:o.bas] + yeni + s[o.acilis_son:], ''
    return s, 'bilinmeyen işlem'


def uygula(dist, kok='.'):
    """Hazır bölümleri ve bütün düzen işlemlerini uygular; sonucu /yonetim/duzen-durum.json'a yazar. Döner: (uygulanan, uygulanamayan)."""
    D = oku(kok)
    import panel_sayfa  # önce yeni sayfalar, sonra hazır bölümler, en son silme/taşıma/bağlantı işlemleri
    import panel_bolum
    _, rapor = panel_sayfa.uygula(dist, kok)
    tamam, r2 = panel_bolum.uygula(dist, kok)
    rapor += r2
    # Dil karşılıkları, işlemler uygulanmadan önce Türkçe sayfalardan okunur
    for op in D['islemler']:
        yol = str(op.get('sayfa') or '')
        if not YOL_RE.match(yol) or panel_koruma.sayfa_korumali(yol):
            rapor.append({'id': op.get('id'), 'sayfa': yol, 'neden': 'sayfa geçersiz ya da korumalı'})
            continue
        p = _dosya(dist, yol)
        if not os.path.exists(p):
            rapor.append({'id': op.get('id'), 'sayfa': yol, 'neden': 'sayfa yok'})
            continue
        s = open(p, encoding='utf-8').read()
        karsilik = _karsiliklar(s)
        s2, hata = uygula_islem(s, op, None, dist)
        if hata:
            rapor.append({'id': op.get('id'), 'sayfa': yol, 'neden': hata})
            continue
        open(p, 'w', encoding='utf-8').write(s2)
        tamam += 1
        for dil in op.get('diller') or []:
            if dil not in karsilik:
                continue
            q = _dosya(dist, karsilik[dil])
            if not os.path.exists(q) or panel_koruma.sayfa_korumali(karsilik[dil]):
                continue
            y = open(q, encoding='utf-8').read()
            y2, hata = uygula_islem(y, op, dil, dist)
            if hata:
                rapor.append({'id': op.get('id'), 'sayfa': karsilik[dil], 'neden': hata})
                continue
            open(q, 'w', encoding='utf-8').write(y2)
    import panel_tema  # renk ve yazı tipi (yalnız body.uf sayfaları)
    tema_hata = []
    try:
        _, h = panel_tema.uygula(dist, D.get('tema') or {})
        tema_hata = ['%s (okunurluk %.2f, en az %.1f)' % x for x in h]
    except Exception as e:  # tema hatası siteyi durdurmasın
        print('Tema uygulanamadı:', e)
        tema_hata = ['renk ayarı okunamadı']
    os.makedirs(os.path.join(dist, 'yonetim'), exist_ok=True)
    with open(os.path.join(dist, 'yonetim', 'duzen-durum.json'), 'w', encoding='utf-8') as f:
        json.dump({'uygulanmayan': rapor, 'tema_hata': tema_hata}, f, ensure_ascii=False)
    return tamam, len(rapor)
