# -*- coding: utf-8 -*-
"""Panelde yapısal işlemlerin (silme, taşıma, kopyalama, yeni bölüm) kapalı olduğu yerler.

Tanım site/yonetim/koruma.json dosyasındadır; panel (app.js) aynı dosyayı okur.
Derleme bu modülle her işlemi bir kez daha denetler: panelden gelen kayıt ne olursa olsun
fiyat hesaplayıcısına, formlara ve sipariş/ödeme sayfalarına dokunulmaz."""
import json
import os
import re

_YOL = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site', 'yonetim', 'koruma.json')
_TANIM = None


def tanim():
    global _TANIM
    if _TANIM is None:
        _TANIM = json.load(open(_YOL, encoding='utf-8'))
    return _TANIM


def sayfa_korumali(yol):
    """Sayfanın tamamı yapısal işlemlere kapalı mı (sipariş, ödeme, yönetim...)?"""
    return any(re.search(d, yol or '/') for d in tanim()['sayfalar'])


def oge_korumali(o):
    """Öğe korumalı mı: kendisi, içindekilerden biri ya da üst öğelerinden biri korumalı seçiciye uyuyorsa evet."""
    S = tanim()['secici']
    if o is None or o.etiket.startswith('#') or o.etiket in ('html', 'head', 'body'):
        return True
    if any(o.uyar(s) for s in S):
        return True
    if any(c.uyar(s) for c in o.hepsi() for s in S):
        return True
    return any(a.uyar(s) for a in o.atalar() for s in S)
