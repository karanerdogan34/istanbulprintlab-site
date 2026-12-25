# -*- coding: utf-8 -*-
"""Panelden eklenen adres yönlendirmeleri (content/yonlendirmeler.json) -> dist/_redirects'in en başı.
Netlify'da ilk eşleşen kural geçerli olduğundan panel kuralları sitedeki genel kurallardan (örn. /urun/*) önce gelir.
Hatalı kural derlemeyi durdurmaz; atlanır ve derleme kaydına yazılır."""
import json
import os
import re

KAYNAK = 'content/yonlendirmeler.json'
ESKI = re.compile(r'^/[A-Za-z0-9._~%/-]*$')
YASAK = re.compile(r'^/(yonetim|admin|\.netlify|api|img|css|js|siparis|odeme)(/|$)')


def _hedef_var(dist, yeni):
    if re.match(r'^https://[a-z0-9.-]+(/[^\s]*)?$', yeni):
        return True
    yol = yeni.split('#', 1)[0].split('?', 1)[0]
    if yol == '/':
        return True
    if not yol.startswith('/') or '..' in yol:
        return False
    f = os.path.join(dist, yol.strip('/'))
    return os.path.isfile(os.path.join(f, 'index.html')) or os.path.isfile(f)


def uygula(dist, kaynak=KAYNAK):
    if not os.path.exists(kaynak):
        return 0
    try:
        K = json.load(open(kaynak, encoding='utf-8')).get('kurallar') or []
    except ValueError:
        raise SystemExit('content/yonlendirmeler.json okunamadı (bozuk JSON).')
    satirlar, goruldu = [], set()
    kok = lambda a: str(a or '').split('#', 1)[0].rstrip('/')
    eskiler = {kok(x.get('eski')) for x in K}
    for x in K:
        eski, yeni = str(x.get('eski') or '').strip(), str(x.get('yeni') or '').strip()
        neden = ('eski adres / ile başlamalı ve boşluk içermemeli' if not ESKI.match(eski) or eski == '/' else
                 'bu adres yönlendirilemez' if YASAK.match(eski) else
                 'aynı eski adres iki kez' if eski.rstrip('/') in goruldu else
                 'yeni adres sitede yok' if not _hedef_var(dist, yeni) else
                 'eski ve yeni adres aynı' if eski.rstrip('/') == yeni.rstrip('/') else
                 'zincir ya da döngü (yeni adres başka bir yönlendirmenin eski adresi)' if kok(yeni) in eskiler else '')
        if neden:
            print('  Uyarı: yönlendirme atlandı (%s → %s): %s' % (eski, yeni, neden))
            continue
        goruldu.add(eski.rstrip('/'))
        kod = '301' if x.get('kalici', True) else '302'
        for e in sorted({eski.rstrip('/') or '/', eski.rstrip('/') + '/'}):
            satirlar.append('%s  %s  %s\n' % (e, yeni, kod))
    if satirlar:
        rd = os.path.join(dist, '_redirects')
        # önce oku, sonra yaz: open(rd,'w') dosyayı hemen boşaltır; tek satırda okununca eski kurallar siliniyordu
        eski_kurallar = open(rd, encoding='utf-8').read()
        open(rd, 'w', encoding='utf-8').write(''.join(satirlar) + eski_kurallar)
    return len(satirlar)
