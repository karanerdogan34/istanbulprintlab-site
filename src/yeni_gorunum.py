"""Yeni site görünümü (ana sayfadaki krem zemin, yuvarlak menü, koyu kahve bölümler) bütün sayfalara.

Ana sayfa `body.uf` görünümünü kendi <style> bloğunda taşır. Diğer sayfalar eski siyah-beyaz
görünümde kalıyordu. Bu adım, derlenmiş sitede ana sayfanın görünüm kurallarını alır ve
yönetim paneli, sipariş panelleri (iframe) dışındaki her sayfaya uygular. Tek kaynak ana sayfa
olduğu için görünüm değişikliği yalnız ana sayfada yapılır, her sayfaya kendiliğinden geçer.
"""
import glob
import os
import re

HARIC = ('yonetim/', 'admin/', 'siparis/', 'yayin-durumu/')
# koyu bölümdeki beyaz butonlar (ör. "Devam") yeni görünümde kayboluyordu; kısa sayfalarda alt boşluk
EK = ('body.uf .btn.white{background:var(--kagit);border-color:var(--kagit);color:var(--ink)}'
      'body.uf .btn.white:hover{background:#fff;border-color:#fff;color:var(--ink)}'
      'body.uf{min-height:100vh}'
      'body.uf .card,body.uf form.card{border-radius:14px}body.uf .inp{border-radius:10px}body.uf .chip,body.uf .opt{border-radius:999px}')
ISARET = '/*yeni-gorunum*/'


def _uf_kurallari(dist):
    s = open(os.path.join(dist, 'index.html'), encoding='utf-8').read()
    for st in re.findall(r'<style[^>]*>(.*?)</style>', s, re.S):
        if 'body.uf{' in st:
            i = st.find('/* Hesaplama paneli')
            return st[:i] if i > 0 else st
    raise RuntimeError('Ana sayfada yeni görünüm kuralları (body.uf) bulunamadı')


def uygula(dist):
    uf = _uf_kurallari(dist)
    n = 0
    for f in glob.glob(os.path.join(dist, '**', '*.html'), recursive=True):
        r = os.path.relpath(f, dist).replace(os.sep, '/')
        if r.startswith(HARIC) or '/siparis/' in r:
            continue
        s = open(f, encoding='utf-8').read()
        if ISARET in s or '</head>' not in s or not re.search(r'<body[\s>]', s):
            continue
        zaten = re.search(r'<body[^>]*class="[^"]*\buf\b', s)
        css = ISARET + ('' if zaten else uf) + EK
        s2 = s.replace('</head>', '<style>%s</style>\n</head>' % css, 1)
        if not zaten:
            s2 = re.sub(r'<body([^>]*)>', lambda m: ('<body%s>' % m.group(1).replace('class="', 'class="uf ', 1)) if 'class="' in m.group(1) else '<body%s class="uf">' % m.group(1), s2, count=1)
        open(f, 'w', encoding='utf-8').write(s2)
        n += 1
    return n
