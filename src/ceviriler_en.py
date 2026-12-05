# -*- coding: utf-8 -*-
"""Panelden düzeltilen, İngilizce kaynaklı çeviriler (content/ceviriler.json içinde "en:" ile başlayan kayıtlar).

Yabancı dil sayfalarının bir kısmı İngilizce sayfalardan ceviri/<dil>.json sözlüğüyle üretilir.
Panel bu yazıları "en:<İngilizce kaynak>" kimliğiyle açar ve düzeltmeyi aynı anahtarla yazar:
  {"en:<İngilizce kaynak>": {"en": "...", "de": "...", ...}}
Düzeltmeler derlemenin en sonunda, her dilin sayfalarındaki yazıya uygulanır (uygula). Sözlük
anahtarları (İngilizce kaynak) değişmez; düzeltme kaldırılınca eski çeviri geri gelir."""
import glob
import html
import json
import os
import re

DOSYA = 'content/ceviriler.json'  # panelin çeviri dosyası; İngilizce kaynaklı kayıtlar "en:" ile başlar
DILLER = ('en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'fa', 'ur')


def oku(kok='.'):
    """{"<İngilizce kaynak>": {"en": "...", "de": "...", ...}} — content/ceviriler.json içindeki "en:" kayıtları."""
    p = os.path.join(kok, DOSYA)
    if not os.path.exists(p):
        return {}
    try:
        d = json.load(open(p, encoding='utf-8'))
    except ValueError:
        return {}
    out = {}
    for k, v in (d.items() if isinstance(d, dict) else []):
        if isinstance(k, str) and k.startswith('en:') and len(k) > 3 and isinstance(v, dict):
            out[k[3:]] = {dl: t.strip() for dl, t in v.items() if dl in DILLER and isinstance(t, str) and t.strip() and '<' not in t}
    return out


def sozluge_ekle(C, dil, kok='.'):
    """ceviri/<dil>.json sözlüğüne panel düzeltmelerini ekler (dil != en)."""
    for k, v in oku(kok).items():
        if v.get(dil):
            C[k] = v[dil]
    return C


def uygula(dist, kok='.'):
    """Derlemenin sonunda: her dilin sayfalarında, düzeltilen yazının bugünkü hâli yeni yazıyla değiştirilir.
    Bugünkü hâl: İngilizcede kaynak yazının kendisi; diğer dillerde ceviri/<dil>.json çevirisi (yoksa çevrilmemiş İngilizce).
    Sözlük anahtarları değişmez; böylece düzeltme geri alınınca eski hâl geri gelir. Değişen sayfa sayısını döndürür."""
    import diller
    D = oku(kok)
    if not D:
        return 0
    n = 0
    for dil in DILLER:
        C0 = {}
        f = os.path.join(kok, 'ceviri', '%s.json' % dil)
        if dil != 'en' and os.path.exists(f):
            C0 = json.load(open(f, encoding='utf-8'))
        R = {}
        for k, v in D.items():
            if v.get(dil):
                eski = k if dil == 'en' else (C0.get(k) or k)
                if eski != v[dil]:
                    R[eski] = v[dil]
        if not R:
            continue
        for p in glob.glob(os.path.join(dist, dil, '**', 'index.html'), recursive=True):
            if '/siparis/' in p.replace(os.sep, '/') or '/odeme/' in p.replace(os.sep, '/'):
                continue
            s = open(p, encoding='utf-8').read()
            parcalar = diller._parcala(s)
            for i2, q in enumerate(parcalar):
                if i2 % 2:
                    continue
                parcalar[i2] = diller.METIN_RE.sub(lambda m: '>%s<' % html.escape(diller._cevir_metin(html.unescape(m.group(1)), R), quote=False)
                                                   if diller._gecerli(html.unescape(m.group(1))) else m.group(0), q)
            s2 = ''.join(parcalar)
            if s2 != s:
                open(p, 'w', encoding='utf-8').write(s2)
                n += 1
    return n
