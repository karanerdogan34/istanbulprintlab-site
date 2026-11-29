# -*- coding: utf-8 -*-
"""Sipariş panelleri, ödeme ve 404 sayfalarındaki Türkçe yazılar (düğmeler, adımlar, uyarılar...) panelden değiştirilir.
content/metinler.json: {"degisiklikler": [{"eski": "...", "yeni": "..."}]}
Değiştirme, çeviri motorunun güvenli değiştiricisiyle (HTML yazısı, JSON-LD, JS dizgisi bağlamına göre kaçışlı) yapılır.
Derleme ayrıca panel için bu sayfalardaki yazıların listesini yonetim/metinler.json'a yazar."""
import glob
import json
import os

import cok_dil

KAYNAK = 'content/metinler.json'
SAYFA_ADLARI = {'odeme/index.html': 'Ödeme sayfası', 'odeme/basarili/index.html': 'Ödeme başarılı sayfası',
                'odeme/hata/index.html': 'Ödeme başarısız sayfası', '404.html': 'Bulunamadı (404) sayfası'}


def sayfalar(dist):
    L = sorted(f[len(dist) + 1:] for f in glob.glob('%s/siparis/*/index.html' % dist))
    return L + [k for k in SAYFA_ADLARI if os.path.exists(os.path.join(dist, k))]


def degisiklikler(kaynak=KAYNAK):
    if not os.path.exists(kaynak):
        return {}
    try:
        d = json.load(open(kaynak, encoding='utf-8'))
    except ValueError:
        return {}
    C = {}
    for x in d.get('degisiklikler') or []:
        e, y = str(x.get('eski') or ''), str(x.get('yeni') or '')
        if e.strip() and y.strip() and e != y and '{{' not in y:
            C[e] = y
    return C


def uygula(dist):
    C = degisiklikler()
    n = 0
    liste = {}
    # Panelde yalnızca ziyaretçinin gördüğü gerçek yazılar listelenir: çeviri sözlüğünde karşılığı olanlar ya da Türkçe harf içerenler.
    import re
    SOZ = set(cok_dil.sozluk('en')) | set(C.values())
    gercek = lambda t: (t in SOZ or re.search(r'[çğıöşüÇĞİÖŞÜ]', t)) and not re.search(r'[=;{}]|^[\W\d_]+$', t)
    for k in sayfalar(dist):
        p = os.path.join(dist, k)
        s = open(p, encoding='utf-8').read()
        if C:
            s2 = cok_dil.cevir(s, C)
            if s2 != s:
                open(p, 'w', encoding='utf-8').write(s2)
                n += 1
                s = s2
        gor = []
        bolge = s
        if not k.startswith('siparis/') and '<main' in s and '</main>' in s:  # menü ve alt kısım burada değil, kendi ekranlarında değişir
            bolge = s[s.index('<main'):s.index('</main>')]
        for t in cok_dil.metinler(bolge):
            if t not in gor and cok_dil.TR_HARF.search(t) and len(t) > 1 and gercek(t):
                gor.append(t)
        liste[k] = gor
    ad = {k: SAYFA_ADLARI.get(k) or k.replace('siparis/', '').replace('/index.html', '') for k in liste}
    yol = os.path.join(dist, 'yonetim', 'metinler.json')
    os.makedirs(os.path.dirname(yol), exist_ok=True)
    open(yol, 'w', encoding='utf-8').write(json.dumps({'adlar': ad, 'sayfalar': liste}, ensure_ascii=False))
    return n
