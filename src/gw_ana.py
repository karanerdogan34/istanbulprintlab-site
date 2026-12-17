"""Ana sayfa, George & Willy düzeni (Duet dökümü 4.2; Aralık 2026). Yalnız Türkçe ana sayfa (dist/index.html).

Sıra (G&W'ye göre, IPL'de karşılığı olmayanlar atlanır ya da gerçek içerikle değiştirilir):
  1. Bölünmüş slayt (iki görsel yan yana, masaüstü 2.4 / telefon 0.8, otomatik geçiş yok, oklar)
  2. Öne çıkan baskılar: yatay kayan ürün kartları (G&W "Çok satanlar"; satış verisi olmadığı için "Öne çıkan")
  3. Kısa metin (ortalı başlık + 1 paragraf)
  4. İki büyük görsel kart (Baskılara git / Hazır ürünlere git)
  5. Yılbaşı kampanyası (mevcut bölüm, görsel + metin)
  6. Müşteri yorumları slaytı (yalnız gerçek Google yorumları)
  7. Görsel + metin: GREENGUARD Gold (G&W'deki basın alıntısının yerine, gerçek belge)
  8. Tam genişlik atölye videosu (yalnız hareket azaltma kapalıysa kendiliğinden oynar)
  9. Görsel + metin: atölyemiz
 10. SEO metni: H1 + paragraf + "Devamını göster"; ardından mevcut SSS
Basın logoları yok (gerçek basın alıntısı yok, uydurulmaz).
"""
import os
import re
from html import escape as E

SLAYTLAR = [
    # İlk slayt: yayındaki sitenin ana sayfa videosu (eller baskının üzerinde; Karan Bey isteği 17 Ara 2026)
    ('VIDEO', None, 'Baskıda hız ve kalite',
     "Kadıköy'deki atölyemizde basılır, standart işler 1–2 iş gününde kargoda.", 'Baskıları gör', '/baski/'),
    ('yon-boyden.webp', 'pirinc-yonlendirme.webp', 'Hazır yönlendirme levhaları',
     'Ofis, otel, klinik ve mağazalar için hazır ölçülerde.', 'Hazır ürünler', '/yonlendirme-tabelalari/'),
    ('fuar-milka-stand.webp', 'gercek-cam-magaza.webp', 'Mağaza ve fuar uygulamaları',
     'Ölçü alıp üretiyor, yerinde uyguluyoruz.', 'Projeleri gör', '/galeri/'),
]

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
.gwa-nok{position:absolute;bottom:14px;left:0;right:0;display:flex;justify-content:center;gap:8px;z-index:2}
.gwa-nok button{width:9px;height:9px;padding:0;border-radius:50%;border:1px solid #FEFBF4;background:transparent;cursor:pointer}
.gwa-nok button[aria-current=true]{background:#FEFBF4}
.gwa-bolum{padding-top:72px;padding-bottom:0}
.gwa-bas{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:24px}
.gwa-bas h2{margin:0}
.gwa-bas-sag{display:flex;align-items:center;gap:8px}
.gwa-bas-sag a{color:#3E5843;text-decoration:underline;text-underline-offset:3px;margin-right:8px}
.gwa-bas-sag button{width:40px;height:40px;display:grid;place-items:center;border:1px solid #ACB8AA;border-radius:3px;background:none;color:#3E5843;cursor:pointer}
.gwa-bas-sag button:hover{border-color:#3E5843}
.gwa-ray{display:grid;grid-auto-flow:column;grid-auto-columns:calc((100% - 60px)/4);gap:20px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding-bottom:4px}
.gwa-ray::-webkit-scrollbar{display:none}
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
.gwa-seo h1{font-size:30px;margin:0 0 14px}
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


def _slayt():
    out = ['<section class="gwa-slayt" aria-roledescription="slayt" aria-label="Öne çıkanlar">']
    for i, (a, b, bas, alt, dug, adres) in enumerate(SLAYTLAR):
        yukle = 'fetchpriority="high"' if i == 0 else 'loading="lazy"'
        if a == 'VIDEO':
            # Masaüstü 16:9 video (2.4:1 kırpılır), telefonda ellerin göründüğü dikey kesit (576x720). Kapak görseli hemen görünür;
            # video yalnız slayt açıkken oynar, hareket azaltma / veri tasarrufu açıksa hiç yüklenmez.
            out.append('<div class="gwa-sl gwa-sl-vid" role="group" aria-label="%d / %d"><div class="gwa-cift gwa-vid">'
                       '<picture><source media="(max-width:767.98px)" srcset="/img/hero/poster-acma-dikey-kapak.webp" width="576" height="720">'
                       '<img src="/img/hero/poster-acma-kapak.webp" alt="" %s width="1280" height="720"></picture>'
                       '<video muted loop playsinline preload="none" aria-hidden="true" tabindex="-1" data-src="/img/hero/poster-acma-web.mp4" data-src-tel="/img/hero/poster-acma-dikey.mp4"></video></div>'
                       '<div class="gwa-yazi"><h2>%s</h2><p>%s</p><a class="btn" href="%s">%s</a></div></div>' % (i + 1, len(SLAYTLAR), yukle, E(bas), E(alt), adres, E(dug)))
            continue
        out.append('<div class="gwa-sl" role="group" aria-label="%d / %d"><div class="gwa-cift"><img src="/img/%s" alt="" %s width="1200" height="1000">'
                   '<img src="/img/%s" alt="" loading="lazy" width="1200" height="1000"></div><div class="gwa-yazi"><h2>%s</h2><p>%s</p>'
                   '<a class="btn" href="%s">%s</a></div></div>' % (i + 1, len(SLAYTLAR), a, yukle, b, E(bas), E(alt), adres, E(dug)))
    out.append('<button type="button" class="gwa-ok sol" aria-label="Önceki slayt">%s</button><button type="button" class="gwa-ok sag" aria-label="Sonraki slayt">%s</button>' % (OK_SOL, OK_SAG))
    out.append('<div class="gwa-nok">%s</div></section>' % ''.join('<button type="button" aria-label="Slayt %d"></button>' % (i + 1) for i in range(len(SLAYTLAR))))
    return ''.join(out)


def _bolum_seo(h1, sss_bolumu):
    return ('<section class="wrap gwa-bolum gwa-seo"><h1>%s</h1>'
            '<p>IstanbulPrintLab, Kadıköy\'deki atölyesinde folyo, sticker, branda, afiş, poster, foreks, roll-up, kartvizit, davetiye, DTF ve duvar kağıdı basar. '
            'Sitede ölçünüzü yazıp fiyatı anında görür, dosyanızı yükleyip sepete ekler ve tek seferde ödersiniz.</p>'
            '<div class="ac" id="gwa-devam"><p>Baskılarımızda Japonya\'dan orijinal Mimaki mürekkebi kullanıyoruz; mürekkebimiz GREENGUARD Gold sertifikalıdır, bu yüzden ofis, okul ve çocuk odası gibi iç mekânlarda da güvenle kullanılır. '
            'Her dosya baskıdan önce kontrol edilir. Standart işler 1–2 iş gününde kargoya verilir; kargoyla gönderilen siparişlerde KDV dahil 3.000 ₺ ve üzerinde kargo ücretsizdir. '
            'Türkiye\'nin her yerine ve yurt dışına gönderiyoruz. Ölçü alma ve uygulama gerektiren mağaza, fuar ve cephe işleri için teklif alabilirsiniz.</p></div>'
            '<button type="button" aria-expanded="false" aria-controls="gwa-devam">Devamını göster</button></section>%s') % (E(h1), sss_bolumu)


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
    yeni = ''.join([
        CSS, (stil.group(0) if stil else ''),
        _slayt(),
        '<section class="wrap gwa-bolum" id="hizmetler"><div class="gwa-bas"><h2>Öne çıkan baskılar</h2><div class="gwa-bas-sag"><a href="/baski/">Tümünü gör</a>'
        '<button type="button" class="sol" data-ray="gwa-ray1" aria-label="Önceki ürünler">%s</button><button type="button" class="sag" data-ray="gwa-ray1" aria-label="Sonraki ürünler">%s</button></div></div>'
        '<div class="gwa-ray" id="gwa-ray1">%s</div></section>' % (OK_SOL, OK_SAG, ''.join(kartlar)),
        '<section class="wrap gwa-bolum"><div class="gwa-kisa"><h2>Kadıköy\'deki atölyemizde basıyoruz</h2><p>2012\'den beri reklam ve baskı işleri yapıyoruz. '
        'Ölçünüzü yazın, fiyatı hemen görün, dosyanızı yükleyin; gerisini biz hallederiz. Standart işler 1–2 iş gününde kargoda.</p></div></section>',
        '<section class="wrap gwa-bolum"><div class="gwa-iki"><a href="/baski/"><img src="/img/gercek-branda-birgen.webp" alt="" loading="lazy" width="1200" height="900"><span>Baskılara git</span></a>'
        '<a href="/yonlendirme-tabelalari/"><img src="/img/yon-wc-harfler.webp" alt="" loading="lazy" width="1000" height="750"><span>Hazır ürünlere git</span></a></div></section>',
        # Yılbaşı bölümü Karan Bey'in kararıyla kaldırıldı (16 Ara 2026)
        yorum_html,
        '<section class="wrap gwa-bolum"><div class="gwa-gm"><div class="resim"><img src="/img/baski-yakin.webp" alt="Mimaki makinede baskı yakın çekim" loading="lazy" width="1400" height="729"></div>'
        '<div class="metin"><h2>GREENGUARD Gold sertifikalı mürekkep</h2><p>Japonya\'dan orijinal Mimaki mürekkebi kullanıyoruz. GREENGUARD Gold sertifikası, düşük kimyasal salınımı belgeler; '
        'baskılarımız ofis, okul ve çocuk odası gibi iç mekânlarda güvenle kullanılır.</p><p><a href="/hakkimizda/">Atölyemizi tanıyın</a></p></div></div></section>',
        '<div class="gwa-video"><img src="/img/atolye-video-poster.webp" alt="" loading="lazy" width="1280" height="720"><video data-src="/img/atolye.mp4" muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video></div>',
        '<section class="wrap gwa-bolum"><div class="gwa-gm ters"><div class="resim"><img src="/img/pirinc-uretim-2.webp" alt="Kadıköy atölyemizde üretilen pirinç tabela parçaları" loading="lazy" width="1000" height="1000"></div>'
        '<div class="metin"><h2>Atölyemizden</h2><p>Baskı, kesim ve paketleme aynı çatı altında, Kadıköy\'de yapılır. Dosyanızı baskıdan önce kontrol eder, bir sorun görürsek size haber veririz.</p>'
        '<p>Sorunuz olursa <a href="https://wa.me/905325237364">WhatsApp\'tan yazın</a> ya da +90 532 523 73 64\'ü arayın.</p></div></div></section>',
        _bolum_seo(h1, sss.group(0) if sss else ''),
        (kjs.group(0) if kjs else ''), JS,
    ])
    s = s[:a] + yeni + s[b:]
    s = s.replace('<a href="#hizli-siparis" class="main"', '<a href="/baski/" class="main"')  # eski hızlı sipariş bölümü kalktı
    open(p, 'w', encoding='utf-8').write(s)
    return True
