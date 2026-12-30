"""Ana sayfa, George & Willy düzeni (Duet dökümü 4.2; Aralık 2026). Yalnız Türkçe ana sayfa (dist/index.html).

Sıra (Yeni'ye göre, IPL'de karşılığı olmayanlar atlanır ya da gerçek içerikle değiştirilir):
  1. Bölünmüş slayt (iki görsel yan yana, masaüstü 2.4 / telefon 0.8, otomatik geçiş yok, oklar)
  2. Öne çıkan baskılar: yatay kayan ürün kartları (Yeni "Çok satanlar"; satış verisi olmadığı için "Öne çıkan")
  3. Kısa metin (ortalı başlık + 1 paragraf)
  4. İki büyük görsel kart (Baskılara git / Hazır ürünlere git)
  5. Yılbaşı kampanyası (mevcut bölüm, görsel + metin)
  6. Müşteri yorumları slaytı (yalnız gerçek Google yorumları)
  7. Görsel + metin: GREENGUARD Gold (Yeni'deki basın alıntısının yerine, gerçek belge)
  8. Tam genişlik atölye videosu (yalnız hareket azaltma kapalıysa kendiliğinden oynar)
  9. Görsel + metin: atölyemiz
 10. SEO metni: H1 + paragraf + "Devamını göster"; ardından mevcut SSS
Basın logoları yok (gerçek basın alıntısı yok, uydurulmaz).
"""
import os
import re
from html import escape as E

import json
from sayfalar import m2h

# Ana sayfanın bütün yazı, fotoğraf ve videoları content/anasayfa.json → "yeni_ana" içinden gelir; panelden değiştirilir (17 Ara 2026).
KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def veri():
    with open(os.path.join(KOK, 'content', 'anasayfa.json'), encoding='utf-8') as f:
        return json.load(f).get('yeni_ana') or {}


def _boyut(y, vars_=(1200, 1000)):
    """Fotoğrafın gerçek ölçüsü (sayfa yüklenirken yer kayması olmasın)."""
    try:
        from PIL import Image
        with Image.open(os.path.join(KOK, 'site', _img(y).lstrip('/'))) as im:
            return 'width="%d" height="%d"' % im.size
    except Exception:
        return 'width="%d" height="%d"' % vars_


def _img(y):
    y = str(y or '').strip()
    return y if y.startswith('/') else '/img/' + y

OK_SOL = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6l-6 6 6 6"/></svg>'
OK_SAG = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6l6 6-6 6"/></svg>'

CSS = """<style id="gwa-css">
.gwa-slayt{position:relative;overflow:hidden;background:#2E4737}
.gwa-sl{display:none;position:relative}
.gwa-sl.on{display:block;animation:gwaSol .6s ease}
@keyframes gwaSol{from{opacity:.25}to{opacity:1}}
.gwa-cift{display:grid;grid-template-columns:1fr 1fr;aspect-ratio:2.4/1}
.gwa-cift img{width:100%;height:100%;object-fit:cover;display:block}
.gwa-vid{display:block;position:relative}.gwa-vid picture,.gwa-vid video{position:absolute;inset:0;width:100%;height:100%}
.gwa-vid video{object-fit:cover;object-position:50% 45%;display:block;opacity:0;transition:opacity .4s ease}.gwa-vid video.oynuyor{opacity:1}
.gwa-vid video,.gwa-vid img{filter:brightness(1.28) saturate(1.08) contrast(1.04)}
.gwa-sl-vid .gwa-yazi{background:radial-gradient(ellipse 46% 52% at 50% 50%,rgba(0,0,0,.34),rgba(0,0,0,0) 100%)}
body.uf .gwa-sl-vid .gwa-yazi h2,.gwa-sl-vid .gwa-yazi p{text-shadow:0 1px 3px rgba(0,0,0,.6),0 2px 18px rgba(0,0,0,.5)}
.gwa-yazi{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;background:linear-gradient(0deg,rgba(0,0,0,.55),rgba(0,0,0,.32));color:#FEFBF4}
body.uf .gwa-yazi h2{font-family:Petrona,Georgia,serif;font-weight:700;font-size:48px;line-height:1.15;margin:0 0 10px;color:#FEFBF4;text-shadow:0 1px 12px rgba(0,0,0,.35)}
.gwa-yazi p{margin:0 0 22px;font-size:17px;max-width:560px}
.gwa-yazi .btn{background:#FEFBF4;color:#3E5843;border-color:#FEFBF4}
.gwa-yazi .btn:hover{background:#fff}
.gwa-ok{position:absolute;top:50%;transform:translateY(-50%);z-index:2;width:44px;height:44px;display:grid;place-items:center;border:0;background:rgba(254,251,244,.85);color:#3E5843;cursor:pointer}
.gwa-ok.sol{left:0;border-radius:0 3px 3px 0}.gwa-ok.sag{right:0;border-radius:3px 0 0 3px}
.gwa-ok:hover{background:#FEFBF4}
.gwa-nok{position:absolute;bottom:6px;left:0;right:0;display:flex;justify-content:center;z-index:2}
.gwa-nok button{width:26px;height:26px;padding:0;border:0;background:transparent;cursor:pointer;display:grid;place-items:center}
.gwa-nok button::before{content:'';width:9px;height:9px;box-sizing:border-box;border-radius:50%;border:1px solid #FEFBF4}
.gwa-nok button[aria-current=true]::before{background:#FEFBF4}
.gwa-bolum{padding-top:72px;padding-bottom:0}
.gwa-bas{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:24px}
.gwa-bas h2{margin:0}
.gwa-bas-sag{display:flex;align-items:center;gap:8px}
.gwa-bas-sag a{color:#3E5843;text-decoration:underline;text-underline-offset:3px;margin-right:8px}
.gwa-bas-sag button{width:40px;height:40px;display:grid;place-items:center;border:1px solid #ACB8AA;border-radius:3px;background:none;color:#3E5843;cursor:pointer}
.gwa-bas-sag button:hover{border-color:#3E5843}
.gwa-ray{display:grid;grid-auto-flow:column;grid-auto-columns:calc((100% - 60px)/4);gap:20px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding-bottom:4px}
.gwa-ray::-webkit-scrollbar{display:none}
.gwa-tumu{text-align:center;margin:24px 0 0}
.gwa-ray>.kol-kart{scroll-snap-align:start}
@media (max-width:999.98px){.gwa-ray{grid-auto-columns:calc((100% - 40px)/3)}}
@media (max-width:767.98px){.gwa-ray{grid-auto-columns:72%;gap:12px}.gwa-bas-sag button{display:none}}
.gwa-kisa{text-align:center;max-width:760px;margin:0 auto}
.gwa-kisa h2{margin:0 0 14px}
.gwa-kisa p{margin:0;font-size:17px}
.gwa-iki{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.gwa-iki a{position:relative;display:block;aspect-ratio:4/3;overflow:hidden;color:#FEFBF4;text-decoration:none}
.gwa-iki img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .6s ease}
.gwa-iki a:hover img{transform:scale(1.03)}
.gwa-iki span{position:absolute;left:0;right:0;bottom:0;padding:22px;background:linear-gradient(0deg,rgba(0,0,0,.5),transparent);font-size:15px;letter-spacing:.08em;text-transform:uppercase;font-weight:600}
@media (max-width:767.98px){.gwa-iki{grid-template-columns:1fr}}
.gwa-yorum{position:relative;text-align:center;max-width:860px;margin:0 auto;padding:0 56px}
.gwa-yr{display:none}.gwa-yr.on{display:block;animation:gwaSol .5s ease}
.gwa-yildiz{color:#B0272A;letter-spacing:.15em;font-size:18px}
.gwa-yr blockquote{margin:14px 0 14px;font-family:Petrona,Georgia,serif;font-weight:700;font-size:26px;line-height:1.35}
.gwa-yr cite{font-style:normal;color:#5A6E5D}
.gwa-yorum .gwa-ok{background:none;box-shadow:none;border:1px solid #ACB8AA;border-radius:3px;width:40px;height:40px}
.gwa-yorum .gwa-ok.sol{left:0}.gwa-yorum .gwa-ok.sag{right:0}
.gwa-yorum-alt{margin-top:18px;font-size:15px}
.gwa-yorum-alt a{color:#3E5843;text-decoration:underline;text-underline-offset:3px}
.gwa-gm{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0;align-items:stretch;background:#FAF2E6}
.gwa-gm .resim{height:480px;overflow:hidden}.gwa-gm img{width:100%;height:100%;object-fit:cover;display:block}
.gwa-gm .metin{padding:56px;display:flex;flex-direction:column;justify-content:center}
.gwa-gm .metin h2{margin:0 0 14px}
.gwa-gm .metin p{margin:0 0 14px}
.gwa-gm .metin a{color:#3E5843;text-decoration:underline;text-underline-offset:3px}
.gwa-gm.ters .resim{order:2}
@media (max-width:767.98px){.gwa-gm{grid-template-columns:minmax(0,1fr)}.gwa-gm.ters .resim{order:0}.gwa-gm .metin{padding:28px 20px}.gwa-gm .resim{height:auto;aspect-ratio:4/3;width:100%;align-self:start}}
.gwa-video{position:relative;margin-top:72px;aspect-ratio:2.4/1;overflow:hidden;background:#2E4737}
.gwa-video video,.gwa-video img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
@media (max-width:767.98px){.gwa-video{aspect-ratio:4/3}}
.gwa-seo h1{font-size:30px;margin:0 0 14px}.gwa-seo{margin-bottom:56px}
.gwa-seo .ac{max-height:0;overflow:hidden;transition:max-height .4s ease}
.gwa-seo.acik .ac{max-height:2400px}
.gwa-seo button{font:inherit;background:none;border:0;padding:0;margin-top:10px;color:#3E5843;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
@media (max-width:767.98px){.gwa-yazi{background:rgba(0,0,0,.5)}.gwa-slayt .gwa-ok{top:auto;bottom:6px;transform:none;width:38px;height:38px}.gwa-cift{aspect-ratio:.8/1;grid-template-columns:1fr}.gwa-cift img+img{display:none}.gwa-vid video{object-position:50% 50%}.gwa-sl-vid .gwa-yazi{background:radial-gradient(ellipse 75% 40% at 50% 50%,rgba(0,0,0,.38),rgba(0,0,0,0) 100%)}body.uf .gwa-yazi h2{font-size:32px}.gwa-yorum{padding:0 0 56px}.gwa-yorum .gwa-ok{top:auto;bottom:0;transform:none}.gwa-yorum .gwa-ok.sol{left:calc(50% - 46px)}.gwa-yorum .gwa-ok.sag{right:calc(50% - 46px)}.gwa-yr blockquote{font-size:21px}}
@media (prefers-reduced-motion:reduce){.gwa-sl.on,.gwa-yr.on{animation:none}.gwa-vid video{display:none}.gwa-iki img{transition:none}.gwa-seo .ac{transition:none}}
</style>"""

JS = r"""<script id="gwa-js">(function(){
var azHareket=matchMedia('(prefers-reduced-motion:reduce)').matches,tasarruf=navigator.connection&&navigator.connection.saveData;
function vid(v,ac){if(azHareket||tasarruf)return;if(!ac){if(!v.paused)v.pause();return}
 if(!v.getAttribute('src')){v.src=matchMedia('(max-width:767.98px)').matches?v.dataset.srcTel:v.dataset.src;v.addEventListener('playing',function(){v.classList.add('oynuyor')},{once:true})}
 var r=v.play();if(r&&r.catch)r.catch(function(){})}
function kaydir(kok,parca,ok){var p=[].slice.call(kok.querySelectorAll(parca));if(p.length<2)return;var i=0,nok=[].slice.call(kok.querySelectorAll('.gwa-nok button'));
 function git(n){i=(n+p.length)%p.length;p.forEach(function(e,j){e.classList.toggle('on',j===i);e.setAttribute('aria-hidden',j===i?'false':'true');var v=e.querySelector('.gwa-vid video');if(v)vid(v,j===i)});nok.forEach(function(b,j){b.setAttribute('aria-current',j===i?'true':'false')})}
 kok.querySelectorAll(ok).forEach(function(b){b.addEventListener('click',function(){git(i+(b.classList.contains('sag')?1:-1))})});
 nok.forEach(function(b,j){b.addEventListener('click',function(){git(j)})});
 var x0=null;kok.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});
 kok.addEventListener('touchend',function(e){if(x0===null)return;var d=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(d)>40)git(i+(d<0?1:-1))});git(0)}
document.querySelectorAll('.gwa-slayt').forEach(function(k){kaydir(k,'.gwa-sl','.gwa-ok')});
document.querySelectorAll('.gwa-yorum').forEach(function(k){kaydir(k,'.gwa-yr','.gwa-ok')});
document.querySelectorAll('[data-ray]').forEach(function(b){b.addEventListener('click',function(){var r=document.getElementById(b.getAttribute('data-ray'));if(!r)return;var k=r.querySelector('.kol-kart');var w=k?k.getBoundingClientRect().width+20:r.clientWidth;r.scrollBy({left:(b.classList.contains('sag')?1:-1)*w,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})})});
var v=document.querySelector('.gwa-video video');
if(v&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&'IntersectionObserver' in window){new IntersectionObserver(function(es,o){es.forEach(function(e){if(e.isIntersecting){v.src=v.dataset.src;v.play().catch(function(){});o.disconnect()}})},{rootMargin:'200px'}).observe(v)}
var s=document.querySelector('.gwa-seo button');if(s)s.addEventListener('click',function(){var k=s.closest('.gwa-seo'),a=k.classList.toggle('acik');s.textContent=a?'Daha az göster':'Devamını göster';s.setAttribute('aria-expanded',a?'true':'false')});
})();</script>"""


def _hero():
    # Panel › Sayfa ayarları › En üstteki video (content/gorunum.json → hero) seçildiyse ilk slaytta o kullanılır
    try:
        with open(os.path.join(KOK, 'content', 'gorunum.json'), encoding='utf-8') as f:
            return json.load(f).get('hero') or {}
    except Exception:
        return {}


def _slayt(V):
    S = [x for x in (V.get('slaytlar') or []) if x.get('goster', True) is not False]
    H = _hero()
    out = ['<section class="gwa-slayt" aria-roledescription="slayt" aria-label="Öne çıkanlar">']
    for i, x in enumerate(S):
        yukle = 'fetchpriority="high"' if i == 0 else 'loading="lazy"'
        yazi = '<div class="gwa-yazi"><h2>%s</h2><p>%s</p>%s</div></div>' % (
            E(x.get('baslik', '')), E(x.get('metin', '')), ('<a class="btn" href="%s">%s</a>' % (E(x.get('adres') or '/'), E(x['dugme']))) if x.get('dugme') else '')
        if x.get('tur') == 'video' and H.get('kapak'):
            # panelden yüklenen video ya da fotoğraf (data-ipl: fotoğrafa tıklayınca video düzenleyicisi açılır)
            ipl = ' data-ipl="gorunum|[&quot;hero&quot;]"'
            if H.get('video'):
                out.append('<div class="gwa-sl gwa-sl-vid" role="group" aria-label="%d / %d"><div class="gwa-cift gwa-vid">'
                           '<picture><source media="(max-width:767.98px)" srcset="%s"><img src="%s" alt="%s" %s width="1280" height="720"%s></picture>'
                           '<video muted loop playsinline preload="none" aria-hidden="true" tabindex="-1" data-src="%s" data-src-tel="%s"></video></div>' % (
                               i + 1, len(S), E(_img(H.get('kapak_tel') or H['kapak'])), E(_img(H['kapak'])), E(H.get('alt', '')), yukle, ipl, E(_img(H['video'])), E(_img(H['video']))) + yazi)
            else:
                out.append('<div class="gwa-sl" role="group" aria-label="%d / %d"><div class="gwa-cift gwa-vid"><img src="%s" alt="%s" %s width="1280" height="720"%s style="position:absolute;inset:0;width:100%%;height:100%%;object-fit:cover"></div>' % (
                    i + 1, len(S), E(_img(H['kapak'])), E(H.get('alt', '')), yukle, ipl) + yazi)
            continue
        if x.get('tur') == 'video' and x.get('video'):
            # Masaüstü 16:9 video (2.4:1 kırpılır), telefonda dikey kesit. Kapak görseli hemen görünür;
            # video yalnız slayt açıkken oynar, hareket azaltma / veri tasarrufu açıksa hiç yüklenmez.
            kapak = x.get('gorsel') or x.get('kapak')  # video slaytında sol fotoğraf = videonun kapağı, sağ fotoğraf = telefondaki kapağı
            kt = x.get('gorsel2') or x.get('kapak_telefon') or kapak
            out.append('<div class="gwa-sl gwa-sl-vid" role="group" aria-label="%d / %d"><div class="gwa-cift gwa-vid">'
                       '<picture><source media="(max-width:767.98px)" srcset="%s" width="576" height="720">'
                       '<img src="%s" alt="%s" %s width="1280" height="720" data-ipl="gorunum|[&quot;hero&quot;]"></picture>'
                       '<video muted loop playsinline preload="none" aria-hidden="true" tabindex="-1" data-src="%s" data-src-tel="%s"></video></div>' % (
                           i + 1, len(S), E(_img(kt)), E(_img(kapak)), E(x.get('baslik', '')), yukle, E(_img(x['video'])), E(_img(x.get('video_telefon') or x['video']))) + yazi)
            continue
        g2 = x.get('gorsel2') or x.get('gorsel')
        out.append('<div class="gwa-sl" role="group" aria-label="%d / %d"><div class="gwa-cift"><img src="%s" alt="%s" %s width="1200" height="1000">'
                   '<img src="%s" alt="%s" loading="lazy" width="1200" height="1000"></div>' % (i + 1, len(S), E(_img(x.get('gorsel'))), E(x.get('baslik', '')), yukle, E(_img(g2)), E(x.get('baslik', ''))) + yazi)
    out.append('<button type="button" class="gwa-ok sol" aria-label="Önceki slayt">%s</button><button type="button" class="gwa-ok sag" aria-label="Sonraki slayt">%s</button>' % (OK_SOL, OK_SAG))
    out.append('<div class="gwa-nok">%s</div></section>' % ''.join('<button type="button" aria-label="Slayt %d"></button>' % (i + 1) for i in range(len(S))))
    return ''.join(out)


def _bolum_seo(h1, sss_bolumu, V):
    return ('<section class="wrap gwa-bolum gwa-seo"><h1>%s</h1><p>%s</p>'
            '<div class="ac" id="gwa-devam"><p>%s</p></div>'
            '<button type="button" aria-expanded="false" aria-controls="gwa-devam">Devamını göster</button></section>%s') % (
        E(h1), m2h(V.get('seo_metin', '')), m2h(V.get('seo_devam', '')), sss_bolumu)


def _gm(b, ters=False):
    if not b or b.get('goster') is False:
        return ''
    return ('<section class="wrap gwa-bolum"><div class="gwa-gm%s"><div class="resim"><img src="%s" alt="%s" loading="lazy" %s></div>'
            '<div class="metin"><h2>%s</h2><p>%s</p>%s</div></div></section>') % (
        ' ters' if ters else '', E(_img(b.get('gorsel'))), E(b.get('gorsel_aciklama', '')), _boyut(b.get('gorsel')), E(b.get('baslik', '')), m2h(b.get('metin', '')),
        ('<p>%s</p>' % m2h(b['metin2'])) if b.get('metin2') else '')


def uygula(dist):
    p = os.path.join(dist, 'index.html')
    s = open(p, encoding='utf-8').read()
    if 'id="gwa-css"' in s or '<body class="uf"' not in s:
        return False
    a = s.find('<main')
    a = s.find('>', a) + 1
    b = s.find('</main>', a)
    eski = s[a:b]
    h1 = re.search(r'<h1[^>]*>(.*?)</h1>', eski, re.S)
    h1 = re.sub(r'<[^>]+>', '', h1.group(1)).strip() if h1 else "İstanbul'da hızlı dijital baskı"
    sss = re.search(r'<section class="wrap" id="sss".*?</section>', eski, re.S)
    yilbasi = re.search(r'<section class="xmas" id="yilbasi-bant">.*?</section>', eski, re.S)
    yorumlar = re.search(r'<section id="google-yorumlar".*?</section>', eski, re.S)
    # Öne çıkan kartlar: baskı koleksiyonundaki kartların aynısı
    kol = open(os.path.join(dist, 'baski', 'index.html'), encoding='utf-8').read()
    kartlar = re.findall(r'<a class="kol-kart".*?</a>', kol, re.S)
    stil = re.search(r'<style id="kol-css">.*?</style>', kol, re.S)
    kjs = re.search(r'<script id="kol-js">.*?</script>', kol, re.S)
    # Gerçek Google yorumları (mevcut bölümden)
    yr = []
    puan = ''
    if yorumlar:
        for m in re.finditer(r'<div class="uk-k">.*?<p style="margin-top:6px"[^>]*>(.*?)</p>.*?<bdi>(.*?)</bdi>', yorumlar.group(0), re.S):
            yr.append((re.sub(r'<[^>]+>', '', m.group(1)).strip(), m.group(2)))
        pm = re.search(r'Google Haritalar’da ([^<]*)</p>', yorumlar.group(0))
        puan = pm.group(1) if pm else ''
        gl = re.search(r'href="(https://maps\.google\.com/\?cid=\d+)"', yorumlar.group(0))
    yorum_html = ''
    if yr:
        yorum_html = ('<section class="wrap gwa-bolum"><div class="gwa-yorum" aria-roledescription="slayt" aria-label="Müşteri yorumları">%s'
                      '<button type="button" class="gwa-ok sol" aria-label="Önceki yorum">%s</button><button type="button" class="gwa-ok sag" aria-label="Sonraki yorum">%s</button>'
                      '<p class="gwa-yorum-alt">Google Haritalar’da %s · <a href="%s" target="_blank" rel="noopener">Tüm yorumları Google’da görün</a></p></div></section>') % (
            ''.join('<div class="gwa-yr"><div class="gwa-yildiz" aria-label="5 üzerinden 5 yıldız">★★★★★</div><blockquote>%s</blockquote><cite>%s · Google</cite></div>' % (q, n) for q, n in yr),
            OK_SOL, OK_SAG, E(puan), gl.group(1) if gl else 'https://maps.google.com/')
    V = veri()
    # Hazır tabelalar: hazır ürünler koleksiyonundaki kartların aynısı (fotoğraf, fiyat, ölçü); sıra content/anasayfa.json → hazir_urunler
    hk = {}
    try:
        for k in re.findall(r'<a class="kol-kart".*?</a>', open(os.path.join(dist, 'hazir-urunler', 'index.html'), encoding='utf-8').read(), re.S):
            hk[re.search(r'href="/([^"/]+)/"', k).group(1)] = k.replace(' loading="eager" fetchpriority="high"', ' loading="lazy"')
    except OSError:
        pass
    hazir = ''.join(hk[x] for x in (V.get('hazir_urunler') or []) if x in hk)
    iki = [k for k in (V.get('iki_kart') or []) if k.get('goster', True) is not False]
    vid = V.get('atolye_video') or {}
    yeni = ''.join([
        CSS, (stil.group(0) if stil else ''),
        _slayt(V),
        '<section class="wrap gwa-bolum" id="hizmetler"><div class="gwa-bas"><h2>%s</h2><div class="gwa-bas-sag"><a href="/baski/">%s</a>'
        '<button type="button" class="sol" data-ray="gwa-ray1" aria-label="Önceki ürünler">%s</button><button type="button" class="sag" data-ray="gwa-ray1" aria-label="Sonraki ürünler">%s</button></div></div>'
        '<div class="gwa-ray" id="gwa-ray1">%s</div></section>' % (E(V.get('one_cikan_baslik', 'Öne çıkan baskılar')), E(V.get('tumunu_gor', 'Tümünü gör')), OK_SOL, OK_SAG, ''.join(kartlar)),
        ('<section class="wrap gwa-bolum" id="hazir-tabelalar"><div class="gwa-bas"><h2>%s</h2><div class="gwa-bas-sag">'
         '<button type="button" class="sol" data-ray="gwa-ray2" aria-label="Önceki ürünler">%s</button><button type="button" class="sag" data-ray="gwa-ray2" aria-label="Sonraki ürünler">%s</button></div></div>'
         '<div class="gwa-ray" id="gwa-ray2">%s</div><p class="gwa-tumu"><a class="btn" href="/hazir-urunler/">%s</a></p></section>' % (
             E(V.get('hazir_baslik', 'Hazır tabelalar')), OK_SOL, OK_SAG, hazir, E(V.get('tumunu_gor', 'Tümünü gör')))) if hazir and V.get('hazir_baslik') else '',
        ('<section class="wrap gwa-bolum"><div class="gwa-kisa"><h2>%s</h2><p>%s</p></div></section>' % (E(V['kisa_baslik']), m2h(V.get('kisa_metin', '')))) if V.get('kisa_baslik') else '',
        ('<section class="wrap gwa-bolum"><div class="gwa-iki">%s</div></section>' % ''.join(
            '<a href="%s"><img src="%s" alt="%s" loading="lazy" %s><span>%s</span></a>' % (E(k.get('adres') or '/'), E(_img(k.get('gorsel'))), E(k.get('yazi', '')), _boyut(k.get('gorsel'), (1200, 900)), E(k.get('yazi', ''))) for k in iki)) if iki else '',
        yorum_html,
        _gm(V.get('bolum1')),
        ('<div class="gwa-video"><img src="%s" alt="Kadıköy\'deki atölyemizde baskı" loading="lazy" width="1280" height="720"><video data-src="%s" muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video></div>' % (
            E(_img(vid.get('kapak'))), E(_img(vid.get('video'))))) if vid.get('video') and vid.get('goster', True) is not False else '',
        _gm(V.get('bolum2'), True),
        _bolum_seo(h1, sss.group(0) if sss else '', V),
        (kjs.group(0) if kjs else ''), JS,
    ])
    s = s[:a] + yeni + s[b:]
    s = s.replace('<a href="#hizli-siparis" class="main"', '<a href="/baski/" class="main"')  # eski hızlı sipariş bölümü kalktı
    open(p, 'w', encoding='utf-8').write(s)
    return True
