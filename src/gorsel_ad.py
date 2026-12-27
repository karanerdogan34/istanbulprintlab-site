"""Ürün fotoğraflarının dosya adı sitede "istanbulprintlab-" ile başlar (27 Aralık 2026).

Fotoğraf Google görsellerde ya da telefona kaydedildiğinde adında marka görünsün. Depodaki dosya adları değişmez;
panel de eski adla çalışır. Derlemenin sonunda her fotoğrafın markalı adla bir kopyası yayınlanır ve sayfalardaki
adresler ona çevrilir. Eski adresler de çalışmaya devam eder (Google'daki bağlantılar kırılmaz).
"""
import glob
import os
import re
import shutil

ON = 'istanbulprintlab-'
KLASOR = ('img/urun', 'img/urun/yabanci', 'img/urun/hazir', 'img/urun/hazir/yabanci')
# klasör adından hemen sonrası; JS içinde "'/img/urun/hazir/' + kod" gibi birleştirilen adresler de yakalanır
KALIP = re.compile(r'(/img/urun/(?:hazir/)?(?:yabanci/)?)(?!hazir/|yabanci/|%s)(?=[A-Za-z0-9\'"`$])' % ON)


def uygula(dist):
    n = s = 0
    for k in KLASOR:
        for p in glob.glob(os.path.join(dist, k, '*.*')):
            ad = os.path.basename(p)
            if os.path.isfile(p) and not ad.startswith(ON):
                shutil.copy2(p, os.path.join(dist, k, ON + ad))
                n += 1
    for f in glob.glob(dist + '/**/*', recursive=True):
        if not f.endswith(('.html', '.json', '.js', '.css', '.xml', '.txt')) or '/yonetim/' in f or '/admin/' in f:
            continue
        t = open(f, encoding='utf-8').read()
        y = KALIP.sub(lambda m: m.group(1) + ON, t)
        if y != t:
            open(f, 'w', encoding='utf-8').write(y)
            s += 1
    return n, s
