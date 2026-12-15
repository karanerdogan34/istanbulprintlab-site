"""Koleksiyon sayfaları (George & Willy mantığı, Aralık 2026).

Kare kartlar; fare karta gelince ikinci fotoğraf görünür, sağ-sol oklarla
sayfadan çıkmadan ürünün diğer fotoğrafları gezilir. Kartta yalnız ad ve fiyat.
Fotoğraflar ilk ok tıklamasında yüklenir (sayfa hızlı açılsın).
"""
import os
import re
from html import escape as E

STIL = """<style id="kol-css">
.kol-bas{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:8px}
.kol-bas h1{margin:0}
.kol-sirala{display:flex;align-items:center;gap:8px;font-size:15px}
.kol-sirala select{font:inherit;color:var(--ink);background:var(--paper,#FEFBF4);border:1px solid var(--line,#CED2C8);border-radius:8px;padding:8px 10px}
.kol-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:28px 20px;margin-top:28px}
@media (max-width:980px){.kol-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:700px){.kol-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 12px}}
.kol-kart{display:block;color:var(--ink);text-decoration:none;min-width:0}
.kol-ph{position:relative;display:block;aspect-ratio:1/1;border-radius:10px;overflow:hidden;background:var(--stone,#FAF2E6)}
.kol-ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .25s ease}
.kol-ph img.on{opacity:1}
.kol-ok{position:absolute;top:50%;transform:translateY(-50%);width:34px;height:34px;border-radius:6px;border:0;background:rgba(254,251,244,.92);color:var(--ink);display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:0;transition:opacity .15s ease;padding:0}
.kol-ok.sol{left:8px}.kol-ok.sag{right:8px}
.kol-kart:hover .kol-ok,.kol-kart:focus-within .kol-ok{opacity:1}
@media (hover:none){.kol-ok{opacity:1;width:30px;height:30px}}
.kol-ok:focus-visible{outline:2px solid var(--ink);outline-offset:2px;opacity:1}
.kol-nokta{position:absolute;left:10px;bottom:10px;display:flex;gap:5px}
.kol-nokta i{width:6px;height:6px;border-radius:50%;background:rgba(254,251,244,.6)}
.kol-nokta i.on{background:#FEFBF4}
.kol-ad{display:block;margin-top:12px;font-size:16px;font-weight:500;line-height:1.3}
.kol-fiyat{display:block;margin-top:4px;font-size:15px;color:var(--mute,#5A6E5D)}
.kol-not{display:block;margin-top:2px;font-size:13px;color:var(--mute,#5A6E5D)}
.kol-rehber{margin-top:80px;max-width:820px}
.kol-rehber h2{font-size:28px;margin:0 0 12px}
.kol-rehber h3{font-size:19px;margin:28px 0 6px}
.kol-rehber p{margin:0 0 10px;line-height:1.6}
.kol-sss{margin-top:56px;max-width:820px}
.kol-sss h2{font-size:28px;margin:0 0 8px}
@media (prefers-reduced-motion:reduce){.kol-ph img,.kol-ok{transition:none}}
</style>"""

JS = """<script id="kol-js">(function(){
document.querySelectorAll('.kol-kart').forEach(function(k){
 var ph=k.querySelector('.kol-ph'),imgs=[].slice.call(ph.querySelectorAll('img')),dots=[].slice.call(ph.querySelectorAll('.kol-nokta i')),i=0,elle=false;
 if(imgs.length<2)return;
 function yukle(){imgs.forEach(function(m){if(m.dataset.src){m.src=m.dataset.src;m.removeAttribute('data-src')}})}
 function goster(n){i=(n+imgs.length)%imgs.length;imgs.forEach(function(m,j){m.classList.toggle('on',j===i)});dots.forEach(function(d,j){d.classList.toggle('on',j===i)})}
 k.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse'&&!elle){if(imgs[1].dataset.src){imgs[1].src=imgs[1].dataset.src;imgs[1].removeAttribute('data-src')}goster(1)}});
 k.addEventListener('pointerleave',function(e){if(e.pointerType==='mouse'&&!elle)goster(0)});
 k.querySelectorAll('.kol-ok').forEach(function(b){b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();elle=true;yukle();goster(i+(b.classList.contains('sag')?1:-1))})});
 var x0=null;ph.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});
 ph.addEventListener('touchend',function(e){if(x0===null)return;var d=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(d)>40){elle=true;yukle();goster(i+(d<0?1:-1))}});
});
var s=document.getElementById('kol-sirala');if(s)s.addEventListener('change',function(){
 var g=document.querySelector('.kol-grid'),ks=[].slice.call(g.children);
 ks.sort(function(a,b){if(s.value==='artan')return a.dataset.fiyat-b.dataset.fiyat;if(s.value==='azalan')return b.dataset.fiyat-a.dataset.fiyat;return a.dataset.sira-b.dataset.sira});
 ks.forEach(function(k){g.appendChild(k)});
});
})();</script>"""

SOL = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2.5L4.5 7 9 11.5"/></svg>'
SAG = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2.5L9.5 7 5 11.5"/></svg>'


def sayfa_gorselleri(site, yol, ilk, en_fazla=6):
    """Ürün sayfasındaki galeri fotoğrafları (logo hariç), ilk fotoğraf en başta."""
    out = [ilk] if ilk else []
    p = os.path.join(site, yol.strip('/'), 'index.html')
    if os.path.exists(p):
        s = open(p, encoding='utf-8').read()
        a = s.find('<img class="gal-main')
        b = s.find('</div>', s.find('class="thumbs"', a)) if a >= 0 else -1
        bolum = s[a:b if b > a else a + 6000] if a >= 0 else ''
        for m in re.findall(r'src="(/img/[^"]+\.(?:webp|jpg|jpeg|png))"', bolum):
            if 'logo' not in m and m not in out:
                out.append(m)
    return out[:en_fazla]


def kart(sira, ad, adres, gorseller, fiyat_html, fiyat_sayi, alt, not_=''):
    imgs = []
    for j, g in enumerate(gorseller):
        if j == 0:
            imgs.append('<img class="on" src="%s" alt="%s" loading="%s" decoding="async" width="600" height="600">' % (E(g), E(alt), 'eager' if sira < 4 else 'lazy'))
        else:
            imgs.append('<img data-src="%s" alt="" decoding="async" width="600" height="600">' % E(g))
    oklar = ''
    if len(gorseller) > 1:
        oklar = ('<button type="button" class="kol-ok sol" aria-label="%s: önceki fotoğraf">%s</button>'
                 '<button type="button" class="kol-ok sag" aria-label="%s: sonraki fotoğraf">%s</button>'
                 '<span class="kol-nokta" aria-hidden="true">%s</span>') % (E(ad), SOL, E(ad), SAG, ''.join('<i%s></i>' % (' class="on"' if j == 0 else '') for j in range(len(gorseller))))
    return ('<a class="kol-kart" href="%s" data-sira="%d" data-fiyat="%s"><span class="kol-ph">%s%s</span>'
            '<span class="kol-ad">%s</span><span class="kol-fiyat">%s</span>%s</a>') % (
        E(adres), sira, fiyat_sayi, ''.join(imgs), oklar, E(ad), fiyat_html, ('<span class="kol-not">%s</span>' % E(not_)) if not_ else '')


def sayfa(baslik, giris, kartlar, rehber_html, sss):
    sss_html = ''.join('<details><summary>%s</summary><p>%s</p></details>' % (E(s), E(c)) for s, c in sss)
    return ('%s\n<section class="wrap" style="padding-top:20px;padding-bottom:88px">\n'
            '<div class="kol-bas"><div><h1>%s</h1><p class="lead" style="margin-top:8px;max-width:680px">%s</p></div>'
            '<label class="kol-sirala">Sırala <select id="kol-sirala"><option value="onerilen">Önerilen</option><option value="artan">Fiyat: düşükten yükseğe</option><option value="azalan">Fiyat: yüksekten düşüğe</option></select></label></div>\n'
            '<div class="kol-grid">\n%s\n</div>\n<div class="kol-rehber">%s</div>\n'
            '<div class="kol-sss faq"><h2>Sık sorulanlar</h2>%s</div>\n</section>\n%s') % (
        STIL, E(baslik), E(giris), '\n'.join(kartlar), rehber_html, sss_html, JS)


BASKI_REHBER = """<h2>Hangi baskı ne için?</h2>
<p>Ne yapacağınızı seçin, size uygun baskıyı bulun.</p>
<h3>Cama, duvara, araca yapışacaksa</h3>
<p><b>Folyo baskı</b> vitrin, duvar ve araç için. İçeriden dışarıyı görmek istiyorsanız <b>one way vision</b>; sadece yazı veya logo kesilecekse <b>folyo yazı kesim</b>.</p>
<h3>Ürüne, kutuya, şişeye yapışacaksa</h3>
<p><b>Sticker ve etiket</b> kesimli tek tek çıkartmalar için. Bardak, kutu, kalem gibi sert yüzeylere <b>UV DTF</b>; tişört ve kumaşa <b>sıcak DTF</b>.</p>
<h3>Dışarıda asılacaksa</h3>
<p>Cephe, iskele ve bina önü için <b>branda</b>; rüzgârın çok olduğu yüksek yerlerde delikli <b>mesh</b>. Kısa süreli duyurular için ucuz <b>afiş</b>.</p>
<h3>İçeride duracaksa</h3>
<p>Duvar süsü için <b>poster</b>; sert, dik duran levha için <b>foreks</b>; şekilli kesilmiş ayaklı figür için <b>fotoblok</b>. Odanın tüm duvarı için <b>duvar kağıdı</b>.</p>
<h3>Elden ele verilecekse</h3>
<p><b>Kartvizit</b> ve <b>davetiye</b>.</p>"""

BASKI_SSS = [
    ('Fiyat nasıl hesaplanıyor?', 'Ürüne dokunun, ölçünüzü ve adedinizi yazın; fiyat anında ekranda çıkar. Gördüğünüz fiyatlar KDV hariçtir.'),
    ('Dosyam yoksa ne yapacağım?', 'WhatsApp\'tan yazın, tasarımı birlikte hazırlayalım. Dosyanız varsa sipariş sırasında yüklersiniz, biz baskıdan önce kontrol ederiz.'),
    ('Ne zaman elime geçer?', 'Standart baskı işleri dosya ve ödeme onayından sonra 1–2 iş gününde kargoya verilir. Kadıköy\'deki atölyemizden de teslim alabilirsiniz.'),
    ('Yurt dışına gönderiyor musunuz?', 'Evet. Bütün baskıları sağlam paketle dünyanın her yerine gönderiyoruz.'),
]
