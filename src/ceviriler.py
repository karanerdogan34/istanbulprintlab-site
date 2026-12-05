# -*- coding: utf-8 -*-
"""Panelden otomatik (Claude) ya da elle yapılan çeviriler: content/ceviriler.json
{"<Türkçe yazı>": {"en": "...", "ru": "...", ..., "_elle": ["en"]}}
Yazı (Markdown/HTML) derlemedeki gibi parçalara bölünür; Türkçe ve çeviri parçaları sırayla eşlenir ve
o dilin sözlüğüne eklenir (sözlükteki eski karşılığın yerine geçer). Parça sayısı tutmazsa o yazı atlanır."""
import json
import os

import html as H
import re

import ceviri_esleme as CE

KAYNAK = 'content/ceviriler.json'
_ONBELLEK = {}


def _ham(t):
    """Yazıyı derlemedeki gibi etiketler arasındaki parçalara böler; dil süzgeci yok (Arapça/Farsça/Rusça için de çalışır)."""
    import cok_dil
    out = []
    for m in re.finditer(r'>([^<]+)<', '<p>%s</p>' % CE._html(t)):
        x = H.unescape(m.group(1))
        if not x.strip():
            continue
        k = cok_dil.KENAR.match(x)
        out.append(k.group(2) if k else x.strip())
    return out


def ciftler(dil, metinler, kaynak=KAYNAK):
    anahtar = (dil, kaynak)
    if anahtar in _ONBELLEK:
        return _ONBELLEK[anahtar]
    out = []
    if os.path.exists(kaynak):
        try:
            V = json.load(open(kaynak, encoding='utf-8'))
        except ValueError:
            V = {}
        for tr, d in (V.items() if isinstance(V, dict) else []):
            if tr.startswith('_') or tr.startswith('en:') or not isinstance(d, dict) or not isinstance(d.get(dil), str):
                continue
            a, b = _ham(tr), _ham(d[dil])
            if len(a) == len(b):
                gecerli = set(metinler('<p>%s</p>' % CE._html(tr)))
                out += [(x, y) for x, y in zip(a, b) if x in gecerli]
    _ONBELLEK[anahtar] = out
    return out
