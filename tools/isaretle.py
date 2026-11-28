# -*- coding: utf-8 -*-
"""Bir sayfanın <main> bölümündeki başlık, paragraf, madde ve fotoğraflara panelin düzenleme işaretini (data-y / data-g) ekler.
Yalnızca sade yazılı öğeler işaretlenir (içinde kutu, liste ya da görsel olan öğeye dokunulmaz). Görünüm değişmez."""
import re
import sys

IZINLI = re.compile(r'^(?:[^<]|<(?:strong|b)>|</(?:strong|b)>|<br\s*/?>|<a\s+href="[^"<>]*"(?:\s+(?:target|rel)="[^"<>]*")*>|</a>)*$')


def isaretle(yol):
    s = open(yol, encoding='utf-8').read()
    m0, m1 = s.find('<main'), s.find('</main>')
    if m0 < 0 or m1 < m0 or s.find('<main', m0 + 1) >= 0:
        return 0, 0
    bolum = s[m0:m1]
    ny = max([int(x) for x in re.findall(r'data-y="y(\d+)"', s)] or [0])
    ng = max([int(x) for x in re.findall(r'data-g="g(\d+)"', s)] or [0])
    out, i, sy, sg = [], 0, 0, 0
    re_ac = re.compile(r'<(h1|h2|h3|p|li)(\s[^<>]*)?>|<img\s[^<>]*>')
    for m in re_ac.finditer(bolum):
        t = m.group(0)
        if t.startswith('<img'):
            if 'data-g=' in t or 'class="ph' not in t:
                continue
            ng += 1; sg += 1
            yeni = t[:-1].rstrip('/').rstrip() + ' data-g="g%d">' % ng
        else:
            if 'data-y=' in t:
                continue
            et = m.group(1)
            son = bolum.find('</%s>' % et, m.end())
            if son < 0:
                continue
            ic = bolum[m.end():son]
            if re.search(r'<%s[\s>]' % et, ic) or not ic.strip() or not IZINLI.match(ic) or '{{' in ic:
                continue
            ny += 1; sy += 1
            yeni = t[:-1] + ' data-y="y%d">' % ny
        out.append(bolum[i:m.start()]); out.append(yeni); i = m.end()
    out.append(bolum[i:])
    s2 = s[:m0] + ''.join(out) + s[m1:]
    if s2 != s:
        open(yol, 'w', encoding='utf-8').write(s2)
    return sy, sg


if __name__ == '__main__':
    for y in sys.argv[1:]:
        print(y, *isaretle(y))
