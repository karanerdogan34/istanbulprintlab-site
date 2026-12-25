"""Değişen fotoğraflar telefonlarda eski haliyle kalmasın.

/img/ altındaki dosyalar tarayıcıda uzun süre saklanır. Aynı adla yeni bir fotoğraf konursa siteye daha önce girmiş
ziyaretçi eskisini görmeye devam eder (25 Aralık 2026: hazır ürünlerde çizimler böyle kaldı). Bu yüzden:
  - content/gorsel_ilk.json her görselin ilk yayındaki parmak izini tutar.
  - Dosyanın bugünkü parmak izi farklıysa sayfalardaki adresine ?v=<parmak izi> eklenir; telefon yenisini indirir.
  - Listede olmayan yeni görseller, derleme depoda yapılırken listeye eklenir.
"""
import glob
import hashlib
import json
import os
import re

KAYIT = 'content/gorsel_ilk.json'
UZANTI = r'(?:webp|jpe?g|png|svg|gif|avif|mp4)'


def iz(yol):
    with open(yol, 'rb') as f:
        return hashlib.md5(f.read()).hexdigest()[:8]


def dosyalar(kok='site'):
    out = {}
    for yer, _, fs in os.walk(os.path.join(kok, 'img')):
        for f in fs:
            if re.search(r'\.%s$' % UZANTI, f, re.I):
                p = os.path.join(yer, f)
                out['/' + os.path.relpath(p, kok).replace(os.sep, '/')] = p
    return out


def uygula(dist, kok='site'):
    ilk = json.load(open(KAYIT, encoding='utf-8')) if os.path.exists(KAYIT) else {}
    bugun = {a: iz(p) for a, p in dosyalar(kok).items()}
    yeni = {a: h for a, h in bugun.items() if a not in ilk}
    if yeni:
        ilk.update(yeni)
        with open(KAYIT, 'w', encoding='utf-8') as f:
            json.dump(dict(sorted(ilk.items())), f, ensure_ascii=False, indent=0)
            f.write('\n')
    degisen = {a: h for a, h in bugun.items() if ilk[a] != h}
    if not degisen:
        return 0, 0
    kalip = re.compile(r'/img/[A-Za-z0-9_./-]+\.%s(?![A-Za-z0-9?])' % UZANTI)
    n = 0
    for f in glob.glob(dist + '/**/*', recursive=True):
        if not f.endswith(('.html', '.json', '.js', '.css', '.xml')) or '/yonetim/' in f or '/admin/' in f:
            continue
        s = open(f, encoding='utf-8').read()
        s2 = kalip.sub(lambda m: m.group(0) + '?v=' + degisen[m.group(0)] if m.group(0) in degisen else m.group(0), s)
        if s2 != s:
            open(f, 'w', encoding='utf-8').write(s2)
            n += 1
    return len(degisen), n
