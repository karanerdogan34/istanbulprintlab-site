# -*- coding: utf-8 -*-
"""Panelden eklenen hazır bölümler (content/duzen.json -> "bolumler").

Her bölüm: {"id", "sayfa", "tur", "veri": {...}, "yer": {çapa bilgisi, "konum": "sonra"|"once"} ya da null, "diller": [...]}
Şablonlar site/yonetim/bloklar.json'dadır; panel (app.js tplIsle) ile aynı kuralla işlenir:
  {{alan}}       yazı (kaçışlı, **kalın**)
  {{@alan}}      öznitelik değeri (fotoğraf adresi, bağlantı adresi, fotoğraf açıklaması)
  {{ipl:alan}}   panel kimliği: Türkçede duzen|[yol], yabancı dilde ceviri|["Türkçe yazı"]
  {{#liste}}..{{/liste}}  listedeki her öğe için tekrar
Türkçe sayfada bölüm çapanın yanına eklenir. Yabancı dil sayfasında çapa bulunursa aynı yere,
bulunamazsa sayfa içeriğinin sonuna eklenir; yazılar content/ceviriler.json'daki çevirilerle gelir."""
import html
import json
import os
import re

import ipl_dom
import panel_duzen

_B = None


def bloklar():
    global _B
    if _B is None:
        p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site', 'yonetim', 'bloklar.json')
        _B = json.load(open(p, encoding='utf-8'))
    return _B


def _md(t):
    s = html.escape(str(t or ''), quote=False)
    return re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', s)


def isle(sablon, veri, yol, cevir=None, dil=None, dist=None):
    """Şablonu işler. cevir: Türkçe yazı -> o dildeki çeviri (yoksa Türkçe kalır). dil None ise Türkçe."""
    def dongu(m):
        L = veri.get(m.group(1)) if isinstance(veri, dict) else None
        if not isinstance(L, list):
            return ''
        return ''.join(isle(m.group(2), x if isinstance(x, dict) else {}, yol + [m.group(1), i], cevir, dil, dist) for i, x in enumerate(L))
    s = re.sub(r'\{\{#(\w+)\}\}(.*?)\{\{/\1\}\}', dongu, sablon, flags=re.S)

    def alan(m):
        tur, a = m.group(1) or '', m.group(2)
        v = str((veri or {}).get(a) or '')
        if tur == '@':
            if a == 'foto' or a.endswith('_foto'):
                return html.escape(v, quote=True) if v.startswith('/') and not v.startswith('//') else ''
            if a == 'adres':
                ok = re.match(r'^(https://|mailto:|tel:|/|#)', v) and not re.search(r'["<>\s]', v)
                v = v if ok else '#teklif'
                return html.escape(panel_duzen._href_dile(v, dil, dist) if dil and dist else v, quote=True)
            return html.escape(cevir(v) if (dil and cevir) else v, quote=True)
        if tur == 'ipl:':
            if dil:
                if a == 'foto' or a.endswith('_foto') or not v:
                    return ''
                return ' data-ipl="%s"' % html.escape('ceviri|' + json.dumps([v], ensure_ascii=False), quote=True)
            return ' data-ipl="%s"' % html.escape('duzen|[' + ', '.join(json.dumps(x, ensure_ascii=False) for x in yol + [a]) + ']', quote=True)
        return _md(cevir(v) if (dil and cevir) else v)
    return re.sub(r'\{\{(ipl:|@)?(\w+)\}\}', alan, s)


def html_uret(b, n, cevir=None, dil=None, dist=None):
    tanim = next((x for x in bloklar()['bloklar'] if x['tur'] == b.get('tur')), None)
    if tanim is None:
        return ''
    ic = isle(tanim['sablon'], b.get('veri') or {}, ['bolumler', n, 'veri'], cevir, dil, dist)
    return '<section class="ib ib-%s" data-ib="%s"><div class="wrap">%s</div></section>' % (
        html.escape(b['tur'], quote=True), html.escape(str(b.get('id') or ''), quote=True), ic)


def _ekle(s, b, html_, dil):
    """Bölümü sayfaya ekler. Döner: (yeni kaynak, hata metni ya da '')."""
    yer = b.get('yer')
    if yer:
        kok = ipl_dom.kur(s)
        o, neden = panel_duzen.bul(s, kok, yer, dil)
        if o is not None:
            if yer.get('konum') == 'once':
                return s[:o.bas] + html_ + s[o.bas:], ''
            return s[:o.son] + html_ + s[o.son:], ''
        if not dil:
            return s, neden
    # çapa yoksa (ya da yabancı dilde bulunamazsa) içeriğin sonuna: sayfanın içerik kabı (main > .view) varsa onun içine
    kok = ipl_dom.kur(s)
    m = kok.ara('main')
    if m is None:
        return s, 'sayfada içerik alanı yok'
    kap = next((c for c in m.cocuk if 'view' in c.siniflar()), None)
    if kap is not None and s[:kap.son].endswith('</div>'):
        i = kap.son - len('</div>')
    else:
        i = s.rfind('</main>')
    return s[:i] + html_ + s[i:], ''


def _cevirmen(dil, kok='.'):
    """Türkçe yazı -> dildeki çeviri (content/ceviriler.json)."""
    p = os.path.join(kok, 'content', 'ceviriler.json')
    try:
        V = json.load(open(p, encoding='utf-8'))
    except (OSError, ValueError):
        V = {}

    def c(t):
        d = V.get(t)
        return d[dil] if isinstance(d, dict) and isinstance(d.get(dil), str) and d[dil].strip() else t
    return c


def uygula(dist, kok='.'):
    """Bütün bölümleri ekler. Döner: (eklenen, rapor listesi)."""
    D = panel_duzen.oku(kok)
    rapor = []
    tamam = 0
    css = '<style id="ib-stil">%s</style>' % bloklar()['css']
    yer_tutucu = set(bloklar().get('yer_tutucular') or [])
    for n, b in enumerate(D.get('bolumler') or []):
        yol = str(b.get('sayfa') or '')
        if not panel_duzen.YOL_RE.match(yol) or panel_duzen.panel_koruma.sayfa_korumali(yol):
            rapor.append({'id': b.get('id'), 'sayfa': yol, 'neden': 'sayfa geçersiz ya da korumalı'})
            continue
        # Doldurulmamış hazır yazı/fotoğraf kaldıysa bölüm yayına çıkmaz (panel yayından önce de durdurur)
        def metinler(v):
            return [v] if isinstance(v, str) else [y for x in (v.values() if isinstance(v, dict) else v if isinstance(v, list) else []) for y in metinler(x)]
        if any(t in yer_tutucu for t in metinler(b.get('veri') or {})):
            rapor.append({'id': b.get('id'), 'sayfa': yol, 'neden': 'doldurulmamış hazır yazı ya da fotoğraf var'})
            continue
        p = panel_duzen._dosya(dist, yol)
        if not os.path.exists(p):
            rapor.append({'id': b.get('id'), 'sayfa': yol, 'neden': 'sayfa yok'})
            continue
        s = open(p, encoding='utf-8').read()
        karsilik = panel_duzen._karsiliklar(s)
        s2, hata = _ekle(s, b, html_uret(b, n), None)
        if hata:
            rapor.append({'id': b.get('id'), 'sayfa': yol, 'neden': hata})
            continue
        if 'id="ib-stil"' not in s2:
            s2 = s2.replace('</head>', css + '</head>', 1)
        open(p, 'w', encoding='utf-8').write(s2)
        tamam += 1
        ps = next((x for x in D.get('sayfalar') or [] if x.get('yol') == yol), None)  # panelden açılan sayfa: bütün dil sürümlerine
        for dil in sorted(set(b.get('diller') or []) | set((ps or {}).get('diller') or [])):
            if dil not in karsilik:
                continue
            q = panel_duzen._dosya(dist, karsilik[dil])
            if not os.path.exists(q):
                continue
            y = open(q, encoding='utf-8').read()
            y2, hata = _ekle(y, b, html_uret(b, n, _cevirmen(dil, kok), dil, dist), dil)
            if hata:
                rapor.append({'id': b.get('id'), 'sayfa': karsilik[dil], 'neden': hata})
                continue
            if 'id="ib-stil"' not in y2:
                y2 = y2.replace('</head>', css + '</head>', 1)
            open(q, 'w', encoding='utf-8').write(y2)
    return tamam, rapor
