# -*- coding: utf-8 -*-
"""Panelde değişen Türkçe yazıların eski çevirisini korur (otomatik çeviri bağlanana kadar).
content/ceviri_esleme.json: [{"eski": "...", "yeni": "..."}] — panel yayın sırasında ekler.
Bir yazı değişince yabancı dil sözlüğünde yeni Türkçe metnin karşılığı yoktur; bu dosya sayesinde
eski Türkçe metnin çevirisi yeni metne de verilir, yabancı sayfalarda Türkçe görünmez.
Not: eski çeviri, yeni yazının anlamını yansıtmayabilir; otomatik çeviri bağlanınca yeniden çevrilir."""
import html as H
import json
import os
import re

KAYNAK = 'content/ceviri_esleme.json'
_MD_KALIN = re.compile(r'\*\*(.+?)\*\*', re.S)
_MD_BAG = re.compile(r'\[([^\]]+)\]\(([^)\s]+)\)')


def _html(t):
    t = str(t or '')
    if '<' in t:
        return t
    t = H.escape(t, quote=False)
    t = _MD_BAG.sub(lambda m: '<a href="%s">%s</a>' % (m.group(2), m.group(1)), t)
    return _MD_KALIN.sub(r'<strong>\1</strong>', t).replace('\n', '<br>')


def _parcalar(t, metinler):
    return metinler('<p>%s</p>' % _html(t))


def ciftler(metinler, kaynak=KAYNAK):
    """(eski parça, yeni parça) listesi; parça sayısı tutmayan ya da fiyat işareti içeren çiftler atlanır."""
    if not os.path.exists(kaynak):
        return []
    try:
        L = json.load(open(kaynak, encoding='utf-8'))
    except ValueError:
        return []
    out = []
    for x in L if isinstance(L, list) else []:
        e, y = str(x.get('eski') or ''), str(x.get('yeni') or '')
        if not e or not y or e == y or '{{' in e or '{{' in y:
            continue
        if re.findall(r'\d+', e) != re.findall(r'\d+', y):
            continue  # sayı değişmişse eski çeviri yanlış bilgi verir; kullanılmaz
        pe, py = _parcalar(e, metinler), _parcalar(y, metinler)
        if len(pe) == len(py):
            out += [(a, b) for a, b in zip(pe, py) if a != b]
    return out


def uygula(C, cift):
    """Sözlüğe (Türkçe -> hedef dil) eski çevirileri yeni Türkçe metinler için ekler. Sıra korunur (A->B->C zinciri)."""
    n = 0
    for a, b in cift:
        if a in C and b not in C:
            C[b] = C[a]
            n += 1
    return n
