# -*- coding: utf-8 -*-
"""content/en_ek_sayfalar.json -> site/en/<slug>/index.html

Türkçe sayfası olup İngilizcesi olmayan sayfaların İngilizce karşılıklarını, mevcut İngilizce ürün
sayfasının (custom-wallpaper) kabuğuyla üretir: üst menü, alt bilgi ve betikler aynı kalır; başlık,
açıklama, adresler, hreflang, içerik haritası (breadcrumb), SSS ve sayfa içeriği yazılır.
Çalıştırma: python3 tools/en_ek_sayfa_uret.py  (çıktılar depoya eklenir; derleme bu dosyaları kopyalar)
"""
import html
import json
import os
import re

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://www.istanbulprintlab.com'
SABLON = os.path.join(KOK, 'site', 'en', 'custom-wallpaper', 'index.html')
SABLON_TR = '/duvar-kagidi-baski/'
SABLON_EN = '/en/custom-wallpaper/'
WA = 'https://wa.me/905325237364'

CSS = ('<style>.hz{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:56px;padding-top:24px;padding-bottom:40px;align-items:start}'
       '.hz>.crop img,.hz>img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:6px}.hz ul{margin:20px 0 0;padding-left:20px;display:grid;gap:8px}'
       '.hz .row{margin-top:26px}.hz-kare{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;padding-bottom:40px}'
       '.hz-kare img{width:100%;height:auto;aspect-ratio:1/1;object-fit:cover;border-radius:6px}'
       '.ek-sec{padding-top:8px;padding-bottom:48px}.ek-sec>p{max-width:820px;margin-top:10px}'
       '.ek-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin-top:22px}'
       '.ek-k{border:1px solid var(--line);border-radius:12px;padding:18px}.ek-k h3{font-size:17px;margin:0 0 6px}.ek-k p{font-size:15px;margin:0}'
       '.ek-spec{max-width:900px}html[dir=rtl] .ek-spec th{padding-left:18px;padding-right:0}html[dir=rtl] .ek-spec td{padding-right:0}.ek-faq details{border-bottom:1px solid var(--line);padding:14px 0}.ek-faq summary{cursor:pointer;font-weight:600}'
       '.ek-faq details p{margin-top:8px}.ek-calc{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}'
       '@media (max-width:900px){.hz{grid-template-columns:1fr;gap:28px}.hz-kare{grid-template-columns:repeat(2,minmax(0,1fr))}}</style>')

# Ürün sayfalarının hepsinde aynı yurt dışı bilgisi
YURTDISI = [
    ('Production', 'Made in our workshop in Kadıköy, Istanbul. We send you a digital proof to approve before production starts.'),
    ('Shipping', 'Worldwide, in export packing. The shipping cost is quoted for your address before you pay for it.'),
    ('Customs', 'Prices for abroad exclude Turkish VAT. Import VAT, duties and clearance fees in your country are paid by the receiver (DAP).'),
    ('Payment', 'Card payment on our secure page or bank transfer. Details on your quote.'),
]
KURUMSAL = {'about', 'business-customers', 'shipping-and-payment'}


def E(s):
    return html.escape(s, quote=True)


def zengin(s):
    """izin verilen tek HTML: <a href="/..."> ya da https bağlantısı"""
    parcalar = re.split(r'(<a href="(?:/[^"]*|https://[^"]*)">|</a>)', s)
    return ''.join(p if re.match(r'^(<a href="(?:/[^"]*|https://[^"]*)">|</a>)$', p) else html.escape(p, quote=False) for p in parcalar)


def duz(s):
    return re.sub(r'<[^>]+>', '', s)


def govde(d):
    wa = '%s?text=%s' % (WA, re.sub(r'%20', '%20', __import__('urllib.parse').parse.quote('Hello, I would like a quote for %s.' % d['crumb'].lower())))
    sol = '<div class="crop"><i class="cm" aria-hidden="true"></i><img class="ph" src="%s" alt="%s" width="1080" height="810"></div>' % (E(d['img']), E(d['img_alt']))
    madde = ''.join('<li>%s</li>' % zengin(x) for x in d.get('bullets', []))
    calc = ''
    if d.get('calc'):
        calc = '<div class="ek-calc">%s</div>' % ''.join('<a class="link" href="%s">%s →</a>' % (E(a), E(b)) for a, b in d['calc'])
    not_ = d.get('cta') or 'Send the size, quantity and where it will be used; we prepare a numbered quote, usually within 1–2 business days.'
    sag = ('<div><span class="tag">%s</span>\n<h1 style="margin-top:8px">%s</h1>\n<p class="lead" style="margin-top:10px">%s</p>\n<ul>%s</ul>\n'
           '<div class="row"><a class="btn" href="/en/#teklif" style="flex:1">Get a quote</a><a class="btn ghost" href="%s">WhatsApp us</a></div>\n'
           '%s<p class="note" style="margin-top:14px">%s</p></div>') % (E(d['tag']), E(d['h1']), zengin(d['lead']), madde, E(wa), calc, zengin(not_))
    s = ('<div class="wrap crumbs"><a href="/en/">Home</a> / %s%s</div>\n<section class="wrap hz">\n%s\n%s\n</section>\n') % (
        '' if d['slug'] in KURUMSAL | {'our-work'} else '<a href="/en/#print">What we print</a> / ', E(d['crumb']), sol, sag)
    if d.get('gallery'):
        s += '<section class="wrap hz-kare">%s</section>\n' % ''.join(
            '<img class="ph" src="%s" alt="%s" width="1000" height="1000" loading="lazy">' % (E(a), E(b)) for a, b in d['gallery'])
    if d.get('spec'):
        s += ('<section class="wrap ek-sec"><h2 class="h2">Details</h2><table class="spec ek-spec" style="margin-top:18px"><tbody>\n%s</tbody></table></section>\n'
              % ''.join('<tr><th scope="row">%s</th><td>%s</td></tr>\n' % (E(a), zengin(b)) for a, b in d['spec']))
    for b in d.get('sections', []):
        s += ('<section class="wrap ek-sec" id="%s"><h2 class="h2">%s</h2><p class="muted">%s</p>%s</section>\n'
              % (E(b['id']), E(b['h2']), zengin(b['p']), ('<div class="ek-grid">%s</div>' % ''.join('<div class="ek-k"><h3>%s</h3><p class="muted">%s</p></div>' % (E(a), zengin(t)) for a, t in b['items'])) if b['items'] else ''))
    if d['slug'] not in KURUMSAL:
        s += ('<section class="wrap ek-sec" id="international"><h2 class="h2">Ordering from abroad</h2><div class="ek-grid">%s</div>'
              '<p class="note" style="margin-top:14px"><a class="link" href="/en/shipping-and-payment/">Shipping, customs and payment →</a></p></section>\n'
              % ''.join('<div class="ek-k"><h3>%s</h3><p class="muted">%s</p></div>' % (E(a), E(d['kargo'] if a == 'Shipping' and d.get('kargo') else t)) for a, t in YURTDISI))
    if d.get('faq'):
        s += ('<section class="wrap ek-sec ek-faq" id="faq"><h2 class="h2">Frequently asked questions</h2><div style="margin-top:12px;max-width:900px">%s</div></section>\n'
              % ''.join('<details><summary>%s</summary><p>%s</p></details>' % (E(q), zengin(a)) for q, a in d['faq']))
    return '<div class="view" data-view="en-%s" data-tr="%s" lang="en">\n%s</div>\n' % (d['slug'], d['tr'].strip('/'), s)


def sema(d, url):
    out = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + '/en/'},
        {"@type": "ListItem", "position": 2, "name": duz(d['crumb']), "item": url}]}]
    if d.get('faq'):
        out.append({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": duz(a)}} for q, a in d['faq']]})
    return ''.join('<script type="application/ld+json">%s</script>\n' % json.dumps(x, ensure_ascii=False).replace('<', '\\u003c') for x in out)


def uret():
    sablon = open(SABLON, encoding='utf-8').read()
    veri = json.load(open(os.path.join(KOK, 'content', 'en_ek_sayfalar.json'), encoding='utf-8'))
    yazilan = []
    for d in veri['sayfalar']:
        if d.get('elle'):  # site/en altında sonradan elle güncellendi; üzerine yazılmaz
            continue
        yol = '/en/%s/' % d['slug']
        url = SITE + yol
        s = sablon
        # başlık ve açıklamalar
        eski_t = re.search(r'<title>(.*?)</title>', s).group(1)
        eski_d = re.search(r'<meta name="description" content="([^"]*)">', s).group(1)
        s = s.replace('<title>%s</title>' % eski_t, '<title>%s</title>' % E(d['title']))
        s = s.replace('content="%s"' % eski_t, 'content="%s"' % E(d['title']))
        s = s.replace('content="%s"' % eski_d, 'content="%s"' % E(d['desc']))
        # adresler ve dil karşılıkları
        s = s.replace(SITE + SABLON_EN, url).replace(SITE + SABLON_TR, SITE + d['tr'])
        s = s.replace('href="%s"' % SABLON_TR, 'href="%s"' % d['tr'])
        # içerik haritası şeması -> yeni şema (+ SSS)
        s = re.sub(r'<script type="application/ld\+json">\{"@context": "https://schema.org", "@type": "BreadcrumbList".*?</script>\n?', lambda m: sema(d, url), s, count=1, flags=re.S)
        # sayfa içeriği
        i = s.index('<div class="view"', s.index('<main id="icerik">'))
        j = s.index('</main>')
        s = s[:i] + govde(d) + s[j:]
        s = s.replace('</head>', CSS + '</head>', 1)
        assert 'custom-wallpaper' not in s.split('<footer>')[0], d['slug']
        hedef = os.path.join(KOK, 'site', 'en', d['slug'], 'index.html')
        os.makedirs(os.path.dirname(hedef), exist_ok=True)
        open(hedef, 'w', encoding='utf-8').write(s)
        yazilan.append(yol)
    return yazilan


if __name__ == '__main__':
    print('\n'.join(uret()))
