# -*- coding: utf-8 -*-
"""Türkçe sayfaların üst menüsü, telefon menüsü ve alt kısımdaki bağlantı listeleri: content/menu.json.
Yönetim panelinden düzenlenir. Yalnızca Türkçe sayfalara uygulanır (yabancı dil sayfaları kendi çevrilmiş menülerini korur).
Bir sayfada menü bulunamazsa o sayfaya dokunulmaz."""
import html
import json
import os
import re

YABANCI = re.compile(r'^(en|ru|ar|de|fr|es|it|ur|fa|yonetim|admin)(/|$)')
ADRES = re.compile(r'^(/[A-Za-z0-9._~/\-]*(\?[A-Za-z0-9=&_-]+)?(#[A-Za-z0-9_-]+)?|#[A-Za-z0-9_-]+|https://[^\s"<>]+|tel:\+?[0-9]+|mailto:[^\s"<>]+)$')


class MenuHatasi(Exception):
    pass


def _e(s):
    return html.escape(str(s or ''), quote=True)


def _dogrula(M):
    def b(L, yer):
        if not isinstance(L, list):
            raise MenuHatasi('%s bir liste olmalı' % yer)
        for x in L:
            ad, adres = str(x.get('ad') or '').strip(), str(x.get('adres') or '').strip()
            if not ad or not adres or not ADRES.match(adres):
                print('  menü: geçersiz bağlantı atlandı (%s): %r -> %r' % (yer, ad, adres))
                x['_atla'] = True
    b(M.get('ust_menu'), 'Üst menü')
    if not [x for x in M['ust_menu'] if not x.get('_atla')]:
        raise MenuHatasi('Üst menü boş olamaz')
    b(M.get('mobil_ek', []), 'Telefon menüsü ekleri')
    for g in M.get('alt_menu', []):
        if not str(g.get('baslik') or '').strip():
            raise MenuHatasi('Alt kısım: başlıksız liste')
        b(g.get('baglantilar'), 'Alt kısım / ' + g['baslik'])
    for ad, P in (M.get('paneller') or {}).items():
        if isinstance(P, dict):
            b(P.get('liste') or [], 'Açılır menü / ' + ad)
            b(P.get('kartlar') or [], 'Açılır menü fotoğrafları / ' + ad)
            for x in P.get('kartlar') or []:
                if not str(x.get('gorsel') or '').startswith('/img/'):
                    x['_atla'] = True


def _adres(h, sayfa, kaynak=''):
    """Aynı sayfadaki bölüme giden bağlantı yalnız #bolum olarak yazılır (sayfa yeniden yüklenmesin).
    #bolum bağlantısı, o bölüm bu sayfada yoksa ana sayfadaki bölüme gider."""
    if h.startswith('#'):
        return h if ('id="%s"' % h[1:]) in kaynak else '/' + h
    if '#' in h and h.split('#', 1)[0] == sayfa:
        return '#' + h.split('#', 1)[1]
    return h


def _a(x, sayfa, cls='', kaynak=''):
    return '<a%s href="%s">%s</a>' % (' class="%s"' % cls if cls else '', _e(_adres(x['adres'], sayfa, kaynak)), _e(x['ad']))


TEKLIF_RE = re.compile(r'(<section id="teklif"[^>]*>.*?<h2 class="h2" style="font-size:64px;line-height:1\.02"[^>]*>)(.*?)(</h2>\s*<p class="lead"[^>]*>)(.*?)(</p>)', re.S)


def teklif_esitle(dist):
    """"Projenizi birlikte üretelim" bölümü her Türkçe sayfada var; panelde ana sayfadaki hali değişince bütün Türkçe sayfalara aynen uygulanır."""
    ana = os.path.join(dist, 'index.html')
    m = TEKLIF_RE.search(open(ana, encoding='utf-8').read()) if os.path.exists(ana) else None
    if not m:
        return 0
    baslik, yazi = m.group(2), m.group(4)
    n = 0
    for kok, _, dosyalar in os.walk(dist):
        goreli = os.path.relpath(kok, dist).replace(os.sep, '/')
        if goreli == '.' or YABANCI.match(goreli):
            continue
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(kok, f)
            s = open(yol, encoding='utf-8').read()
            s2 = TEKLIF_RE.sub(lambda x: x.group(1) + baslik + x.group(3) + yazi + x.group(5), s, count=1)
            if s2 != s:
                open(yol, 'w', encoding='utf-8').write(s2)
                n += 1
    return n


MM_CSS = """<style id="mm-css">
header.site{position:sticky}
.nav .mm-item{display:flex;align-items:center}
.nav .mm-top{display:inline-flex;align-items:center;gap:6px}
.nav .mm-top svg{transition:transform .15s ease}
.nav .mm-item.acik .mm-top svg{transform:rotate(180deg)}
.mm-panel{display:none;position:absolute;left:12px;right:12px;top:calc(100% + 8px);max-width:1180px;margin:0 auto;background:var(--paper,#FEFBF4);border:1px solid var(--line,#CED2C8);border-radius:16px;box-shadow:0 18px 40px rgba(46,71,55,.12);z-index:70}
.mm-item.acik .mm-panel{display:block}
.mm-panel::before{content:"";position:absolute;left:0;right:0;top:-12px;height:12px}
.mm-in{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,3fr);gap:32px;padding:28px 32px}
.mm-list{list-style:none;margin:0;padding:0;font-size:15px;font-weight:400;line-height:1.3}
.mm-list.iki{columns:2;column-gap:24px}
.mm-list li{break-inside:avoid;margin:0 0 10px}
.nav .mm-list a.mm-hepsi{font-weight:600}
.mm-list li.mm-bas{column-span:all;margin-bottom:14px}
.nav .mm-panel a{color:var(--ink,#3E5843);text-decoration:none}
.nav .mm-list a:hover{text-decoration:underline;text-underline-offset:3px}
.mm-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.mm-card{display:block}
.mm-card .mm-ph{display:block;aspect-ratio:1/1;border-radius:10px;overflow:hidden;background:var(--stone,#FAF2E6)}
.mm-card img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s ease}
.mm-card:hover img{transform:scale(1.03)}
.mm-card span.mm-ad{display:block;text-align:center;margin-top:10px;font-size:15px;font-weight:500}
#mobileNav details.mm-acc{padding:0;margin:0;background:none;border:0;border-radius:0;border-bottom:1px solid var(--line,#CED2C8)}
#mobileNav details.mm-acc>summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;padding:12px 0}
#mobileNav details.mm-acc>summary::-webkit-details-marker{display:none}
#mobileNav details.mm-acc>summary::after{content:"+";font-weight:400;font-size:24px;line-height:1}
#mobileNav details.mm-acc[open]>summary::after{content:"\\2013"}
#mobileNav details.mm-acc a{font-size:16px;font-weight:400;padding:9px 0 9px 12px;border-bottom:0}
#mobileNav details.mm-acc a.mm-hepsi{font-weight:500}
#mobileNav details.mm-acc>div{padding-bottom:10px}
@media (prefers-reduced-motion:reduce){.nav .mm-top svg,.mm-card img{transition:none}}
</style>"""

MM_JS = """<script id="mm-js">(function(){
var items=[].slice.call(document.querySelectorAll('.nav .mm-item'));if(!items.length)return;
var t=null,tur='mouse';
document.addEventListener('pointerdown',function(e){tur=e.pointerType||'mouse'},true);
function kapat(x){x.classList.remove('acik');var a=x.querySelector('.mm-top');if(a)a.setAttribute('aria-expanded','false')}
// Panel fotoğrafları sayfa açılırken inmez (her sayfada ~1 MB tasarruf); fare menüye gelince ya da panel açılınca yüklenir
function yukle(k){[].forEach.call(k.querySelectorAll('img[data-src]'),function(i){i.src=i.getAttribute('data-src');i.removeAttribute('data-src')})}
var nv=document.querySelector('.nav');if(nv)nv.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse')yukle(nv)},{once:true});
function ac(x){yukle(x);items.forEach(function(y){if(y!==x)kapat(y)});x.classList.add('acik');var a=x.querySelector('.mm-top');if(a)a.setAttribute('aria-expanded','true')}
items.forEach(function(x){
 x.addEventListener('pointerenter',function(e){if(e.pointerType!=='mouse')return;clearTimeout(t);t=setTimeout(function(){ac(x)},80)});
 x.addEventListener('pointerleave',function(e){if(e.pointerType!=='mouse')return;clearTimeout(t);t=setTimeout(function(){kapat(x)},150)});
 x.addEventListener('focusin',function(){ac(x)});
 x.addEventListener('focusout',function(e){if(!x.contains(e.relatedTarget))kapat(x)});
 var a=x.querySelector('.mm-top');
 if(a)a.addEventListener('click',function(e){if(tur!=='mouse'&&!x.classList.contains('acik')){e.preventDefault();ac(x)}});
});
document.addEventListener('keydown',function(e){if(e.key==='Escape')items.forEach(kapat)});
document.addEventListener('click',function(e){items.forEach(function(x){if(!x.contains(e.target))kapat(x)})});
})();</script>"""

OK_SVG = '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 3.5l3 3 3-3"/></svg>'


def _panel(x, P, sayfa, kaynak, i):
    """Masaüstü: başlık + fareyle açılan panel (solda liste, sağda 4 fotoğraflı kart)."""
    liste = [y for y in P.get('liste', []) if not y.get('_atla')]
    kart = [y for y in P.get('kartlar', []) if not y.get('_atla')][:4]
    li = '<li class="mm-bas"><a class="mm-hepsi" href="%s">Tümünü gör</a></li>' % _e(_adres(x['adres'], sayfa, kaynak)) + ''.join('<li>%s</li>' % _a(y, sayfa, '', kaynak) for y in liste)
    kr = ''.join('<a class="mm-card" href="%s"><span class="mm-ph"><img data-src="%s" alt="%s" decoding="async" width="400" height="400"></span><span class="mm-ad">%s</span></a>' % (
        _e(_adres(y['adres'], sayfa, kaynak)), _e(y.get('gorsel', '')), _e(y['ad']), _e(y['ad'])) for y in kart)
    return ('<div class="mm-item"><a class="mm-top" href="%s" aria-haspopup="true" aria-expanded="false" aria-controls="mm-p%d">%s%s</a>'
            '<div class="mm-panel" id="mm-p%d"><div class="mm-in"><ul class="mm-list%s">%s</ul><div class="mm-cards">%s</div></div></div></div>') % (
        _e(_adres(x['adres'], sayfa, kaynak)), i, _e(x['ad']), OK_SVG, i, ' iki' if len(liste) > 8 else '', li, kr)


def _mobil(x, P, sayfa, kaynak):
    """Telefon: dokununca açılan liste; en üstte başlığın kendi sayfası."""
    liste = [y for y in P.get('liste', []) if not y.get('_atla')]
    ic = '<a class="mm-hepsi" href="%s">Tümünü gör</a>' % _e(_adres(x['adres'], sayfa, kaynak)) + ''.join(_a(y, sayfa, '', kaynak) for y in liste)
    return '<details class="mm-acc"><summary>%s</summary><div>%s</div></details>' % (_e(x['ad']), ic)


def _ekle(s, kimlik, parca, once):
    """Sayfaya stil/betik bir kez eklenir; varsa yenisiyle değiştirilir."""
    s = re.sub(r'<%s id="%s">.*?</%s>' % (parca.split(' ')[0][1:], kimlik, parca.split(' ')[0][1:]), '', s, flags=re.S)
    return s.replace(once, parca + '\n' + once, 1) if once in s else s


def uygula(dist, kaynak='content/menu.json', kapali=(), gizli=()):
    if not os.path.exists(kaynak):
        return 0
    M = json.load(open(kaynak, encoding='utf-8'))
    _dogrula(M)
    PAN = {k: v for k, v in (M.get('paneller') or {}).items() if isinstance(v, dict)}
    PAN_ADRES = {v['adres']: v for v in PAN.values() if v.get('adres')}
    pan = lambda x: PAN_ADRES.get(x['adres']) or PAN.get(x['ad'])  # başlığın yazısı panelden değişse de açılır menüsü kalır
    for L in [M.get('ust_menu') or [], M.get('mobil_ek') or []] + [g.get('baglantilar') or [] for g in M.get('alt_menu', [])] + [P.get('liste') or [] for P in PAN.values()] + [P.get('kartlar') or [] for P in PAN.values()]:
        for x in L:  # kapatılan hizmete giden bağlantı menüden çıkar
            if str(x.get('adres') or '').split('#', 1)[0] in kapali:
                x['_atla'] = True
            ad = str(x.get('adres') or '')  # ana sayfada gizlenen bölüme giden bağlantı da çıkar
            if '#' in ad and ad.split('#', 1)[0] in ('', '/') and ad.split('#', 1)[1] in gizli:
                x['_atla'] = True
    tem = lambda L: [x for x in (L or []) if not x.get('_atla')]
    M['ust_menu'], M['mobil_ek'] = tem(M['ust_menu']), tem(M.get('mobil_ek'))
    for g in M.get('alt_menu', []):
        g['baglantilar'] = tem(g['baglantilar'])
    n = 0
    for kok, _, dosyalar in os.walk(dist):
        goreli = os.path.relpath(kok, dist).replace(os.sep, '/')
        if goreli != '.' and YABANCI.match(goreli):
            continue
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(kok, f)
            sayfa = '/' if goreli == '.' else '/' + goreli + '/'
            if f != 'index.html':
                sayfa = sayfa + f
            s = open(yol, encoding='utf-8').read()
            s2 = s
            ust = '\n'.join(_panel(x, pan(x), sayfa, s, i) if pan(x) else _a(x, sayfa, '', s) for i, x in enumerate(M['ust_menu']))
            s2 = re.sub(r'(<nav class="nav hide-sm" aria-label="Ana menü">\n).*?(\n</nav>)', lambda m: m.group(1) + ust + m.group(2), s2, count=1, flags=re.S)
            ek = [_a(x, sayfa, 'sub sub1' if i == 0 else 'sub', s) for i, x in enumerate(M.get('mobil_ek', []))]
            mob = '\n'.join([_mobil(x, pan(x), sayfa, s) if pan(x) else _a(x, sayfa, '', s) for x in M['ust_menu']] + ek)
            s2 = re.sub(r'(<nav id="mobileNav" aria-label="Mobil menü" hidden>\n).*?(\n</nav>)', lambda m: m.group(1) + mob + m.group(2), s2, count=1, flags=re.S)
            for g in M.get('alt_menu', []):
                ic = ''.join(_a(x, sayfa, '', s) for x in g['baglantilar'])
                s2 = re.sub(r'(<nav aria-label="%s"><b>)[^<]*(</b>).*?(</nav>)' % re.escape(g.get('etiket') or g['baslik']),
                            lambda m: m.group(1) + _e(g['baslik']) + m.group(2) + ic + m.group(3), s2, count=1, flags=re.S)
            if PAN and 'class="mm-item"' in s2:
                s2 = _ekle(s2, 'mm-css', MM_CSS, '</head>')
                s2 = _ekle(s2, 'mm-js', MM_JS, '</body>')
            if s2 != s:
                open(yol, 'w', encoding='utf-8').write(s2)
                n += 1
    return n


def mobil_diller(dist):
    """Telefon menüsünün sonundaki tek "English" bağlantısı yerine tüm diller: adresler sayfanın kendi dil seçicisinden alınır."""
    n = 0
    for kok, _, dosyalar in os.walk(dist):
        for f in dosyalar:
            if not f.endswith('.html'):
                continue
            yol = os.path.join(kok, f)
            s = open(yol, encoding='utf-8').read()
            a = s.find('<nav id="mobileNav"')
            b = s.find('</nav>', a)
            d = re.search(r'<details class="dilsec"><summary.*?</summary><div>(.*?)</div></details>', s, re.S)
            if a < 0 or b < 0 or not d or 'mm-dil' in s[a:b]:
                continue
            m = re.search(r'<a class="sub" href="/en/"[^>]*>[^<]*</a>\n?$', s[a:b])
            if not m:
                continue
            yeni = '<details class="mm-acc mm-dil"><summary>Dil / Language</summary><div>%s</div></details>\n' % d.group(1)
            s = s[:a + m.start()] + yeni + s[b:]
            open(yol, 'w', encoding='utf-8').write(s)
            n += 1
    return n
