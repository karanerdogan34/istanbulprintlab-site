# -*- coding: utf-8 -*-
"""Derlenmiş sayfalar için küçük, ek kütüphane gerektirmeyen HTML ağacı.

Her öğe kaynaktaki konumunu bilir (açılış başı, açılış sonu, kapanış sonu); böylece sayfa
yeniden yazılmadan yalnızca ilgili parça kesilip taşınabilir. Panel işlemleri (silme, taşıma,
kopyalama, yeni bölüm) ve koruma denetimi bu ağaç üzerinde çalışır."""
import re
from html.parser import HTMLParser

BOS = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
# Kapanış etiketi yazılmasa da kendiliğinden kapanan öğeler (tarayıcı kuralının sade hali)
OTO_KAPAT = {'p': {'p', 'div', 'section', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'table', 'figure', 'form', 'blockquote'},
             'li': {'li'}, 'option': {'option'}, 'dt': {'dt', 'dd'}, 'dd': {'dt', 'dd'}}


class Oge:
    __slots__ = ('etiket', 'oz', 'cocuk', 'ust', 'bas', 'acilis_son', 'son')

    def __init__(self, etiket, oz, ust, bas, acilis_son):
        self.etiket, self.oz, self.ust, self.bas, self.acilis_son = etiket, oz, ust, bas, acilis_son
        self.cocuk, self.son = [], None

    def get(self, k, v=None):
        return self.oz.get(k, v)

    def siniflar(self):
        return (self.oz.get('class') or '').split()

    def hepsi(self):
        for c in self.cocuk:
            yield c
            yield from c.hepsi()

    def uyar(self, secici):
        return _uyar(self, secici)

    def ara(self, secici):
        return next((o for o in self.hepsi() if _uyar(o, secici)), None)

    def atalar(self):
        p = self.ust
        while p is not None and p.etiket != '#belge':
            yield p
            p = p.ust

    def __repr__(self):
        return '<%s %s>' % (self.etiket, ' '.join('%s=%r' % kv for kv in list(self.oz.items())[:3]))


class _Kurucu(HTMLParser):
    def __init__(self, kaynak):
        super().__init__(convert_charrefs=False)
        self.kaynak = kaynak
        self.satir_bas = [0]
        for s in kaynak.split('\n'):
            self.satir_bas.append(self.satir_bas[-1] + len(s) + 1)
        self.kok = Oge('#belge', {}, None, 0, 0)
        self.yigin = [self.kok]

    def konum(self):
        s, k = self.getpos()
        return self.satir_bas[s - 1] + k

    def handle_starttag(self, tag, attrs):
        bas = self.konum()
        son = bas + len(self.get_starttag_text())
        kapanacak = OTO_KAPAT.get(self.yigin[-1].etiket)
        if kapanacak and tag in kapanacak and len(self.yigin) > 1:
            self.yigin[-1].son = bas
            self.yigin.pop()
        o = Oge(tag, {k: (v if v is not None else '') for k, v in attrs}, self.yigin[-1], bas, son)
        self.yigin[-1].cocuk.append(o)
        if tag in BOS or self.get_starttag_text().endswith('/>'):
            o.son = son
        else:
            self.yigin.append(o)

    def handle_startendtag(self, tag, attrs):
        bas = self.konum()
        son = bas + len(self.get_starttag_text())
        o = Oge(tag, {k: (v if v is not None else '') for k, v in attrs}, self.yigin[-1], bas, son)
        o.son = son
        self.yigin[-1].cocuk.append(o)

    def handle_endtag(self, tag):
        bas = self.konum()
        for i in range(len(self.yigin) - 1, 0, -1):
            if self.yigin[i].etiket == tag:
                son = self.kaynak.find('>', bas) + 1
                for o in self.yigin[i + 1:]:
                    o.son = bas
                self.yigin[i].son = son
                del self.yigin[i:]
                return


def kur(kaynak):
    k = _Kurucu(kaynak)
    k.feed(kaynak)
    k.close()
    for o in k.yigin[1:]:
        o.son = len(kaynak)
    return k.kok


# ---- basit seçiciler: etiket, #kimlik, .sınıf, [öz], [öz=değer], ve bunların birleşimi ----
_PARCA = re.compile(r'([a-z0-9]+)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=([^\]]+))?\]')


def _uyar(o, secici):
    if o.etiket.startswith('#'):
        return False
    for m in _PARCA.finditer(secici.strip()):
        et, kim, sin, oz, deg = m.groups()
        if et and o.etiket != et:
            return False
        if kim and o.oz.get('id') != kim:
            return False
        if sin and sin not in o.siniflar():
            return False
        if oz:
            if oz not in o.oz:
                return False
            if deg is not None and o.oz.get(oz) != deg.strip('"\''):
                return False
    return True
