"""Koleksiyon sayfaları (George & Willy mantığı, Aralık 2026).

Kare kartlar; fare karta gelince ikinci fotoğraf görünür, sağ-sol oklarla
sayfadan çıkmadan ürünün diğer fotoğrafları gezilir. Kartta yalnız ad ve fiyat.
Fotoğraflar ilk ok tıklamasında yüklenir (sayfa hızlı açılsın).
"""
import os
import re
from html import escape as E

STIL = """<style id="kol-css">
.kol-bas{text-align:center;margin:8px auto 0;max-width:760px}
.kol-bas h1{margin:0 0 20px}
.kol-bas .lead{margin:0 auto;max-width:680px}
.kol-arac{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin-top:32px;padding:12px 0;border-top:1px solid #ACB8AA;border-bottom:1px solid #ACB8AA;font-size:15px}
.kol-fbtn{justify-self:start;display:inline-flex;align-items:center;gap:8px;font:inherit;color:var(--ink);background:none;border:0;padding:6px 0;cursor:pointer}
.kol-fbtn:hover{color:#B0272A}
.kol-say{justify-self:center;color:var(--mute,#5A6E5D)}
.kol-sag{justify-self:end;display:flex;align-items:center;gap:14px}
.kol-sirala{display:flex;align-items:center;gap:8px}
.kol-sirala select{font:inherit;font-size:16px;color:var(--ink);background:transparent;border:0;padding:6px 2px;cursor:pointer}
.kol-gor{display:flex;gap:2px}
.kol-gor button{width:34px;height:34px;display:grid;place-items:center;border:0;background:none;color:#ACB8AA;cursor:pointer;border-radius:3px}
.kol-gor button[aria-pressed=true]{color:var(--ink)}
.kol-gor button:hover{color:var(--ink)}
.kol-govde{display:grid;grid-template-columns:minmax(0,1fr);gap:0 40px;margin-top:28px}
.kol-govde.f-acik{grid-template-columns:240px minmax(0,1fr)}
.kol-filtre{display:none}
.kol-govde.f-acik .kol-filtre{display:block}
.kol-fgrup{border-bottom:1px solid #ACB8AA;padding:4px 0 14px;margin-bottom:10px}
.kol-fgrup summary{list-style:none;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-family:Petrona,Georgia,serif;font-weight:700;font-size:17px;padding:10px 0}
.kol-fgrup summary::-webkit-details-marker{display:none}
.kol-fgrup summary::after{content:"";width:9px;height:9px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg) translate(-2px,-2px);transition:transform .3s}
.kol-fgrup:not([open]) summary::after{transform:rotate(-45deg)}
.kol-fgrup label.sifir{opacity:.4;cursor:default}
.kol-fgrup label{display:flex;align-items:center;gap:10px;padding:5px 0;font-size:15px;cursor:pointer}
.kol-fgrup input{width:18px;height:18px;accent-color:#3E5843;margin:0}
.kol-fgrup .adet{margin-left:auto;color:var(--mute,#5A6E5D);font-size:13px}
.kol-fiyat-al{padding:6px 0 4px}
.kol-fiyat-deg{display:flex;justify-content:space-between;font-size:15px;margin-bottom:10px}
.kol-iki{position:relative;height:28px}
.kol-iki::before{content:"";position:absolute;left:0;right:0;top:13px;height:2px;background:#ACB8AA}
.kol-iki input[type=range]{position:absolute;left:0;top:0;width:100%;height:28px;margin:0;background:none;pointer-events:none;-webkit-appearance:none;appearance:none;accent-color:#3E5843}
.kol-iki input[type=range]::-webkit-slider-thumb{pointer-events:auto;-webkit-appearance:none;width:20px;height:20px;border-radius:50%;background:#3E5843;border:2px solid #FEFBF4;box-shadow:0 0 0 1px #3E5843;cursor:pointer}
.kol-iki input[type=range]::-moz-range-thumb{pointer-events:auto;width:18px;height:18px;border-radius:50%;background:#3E5843;border:2px solid #FEFBF4;cursor:pointer}
.kol-iki input[type=range]::-moz-range-track{background:none}
.kol-iki input[type=range]:focus-visible::-webkit-slider-thumb{outline:2px solid var(--ink);outline-offset:2px}
.kol-fiyat-not{font-size:13px;color:var(--mute,#5A6E5D);margin:8px 0 0}
.kol-ftemiz{font:inherit;font-size:15px;color:var(--ink);background:none;border:0;padding:6px 0;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.kol-fkapat,.kol-fbas{display:none}
.kol-bos{display:none;padding:40px 0;text-align:center}
.kol-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:28px 20px}
.kol-govde.f-acik .kol-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.kol-kart[hidden]{display:none}
@media (max-width:999.98px){.kol-grid,.kol-govde.f-acik .kol-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
 .kol-govde.f-acik{grid-template-columns:minmax(0,1fr)}
 .kol-filtre{display:block;position:fixed;top:0;left:0;bottom:0;z-index:95;width:88vw;max-width:380px;background:#FEFBF4;padding:16px 20px 28px;overflow-y:auto;transform:translateX(-100%);visibility:hidden;transition:transform .34s ease,visibility 0s linear .34s}
 .kol-govde.f-acik .kol-filtre{transform:none;visibility:visible;transition:transform .34s ease}
 .kol-fbas{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
 .kol-fbas b{font-family:Petrona,Georgia,serif;font-size:22px}
 .kol-fkapat{display:grid;place-items:center;width:40px;height:40px;border:0;background:none;color:var(--ink);cursor:pointer}
 .kol-fkarart{position:fixed;inset:0;z-index:94;background:rgba(0,0,0,.3)}
 .kol-filtre{padding-bottom:0}
 .kol-falt{position:sticky;bottom:0;background:#FEFBF4;padding:12px 0 20px;margin-top:8px;border-top:1px solid #ACB8AA}
 .kol-fsonuc{display:block;width:100%}}
@media (min-width:1000px){.kol-fsonuc,.kol-fkarart{display:none!important}}
@media (max-width:767.98px){.kol-grid,.kol-govde.f-acik .kol-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 12px}
 .kol-arac{grid-template-columns:auto minmax(0,1fr);font-size:14px}.kol-sag,.kol-sirala{min-width:0;max-width:100%}.kol-sirala select{min-width:0;max-width:100%;flex:0 1 auto;text-overflow:ellipsis}.kol-say{display:none}.kol-gor{display:none}}
.kol-grid.liste{grid-template-columns:minmax(0,1fr)!important;gap:20px}
.kol-grid.liste .kol-kart{display:grid;grid-template-columns:220px minmax(0,1fr);gap:0 24px;align-items:center;padding-bottom:20px;border-bottom:1px solid #ACB8AA}
.kol-grid.liste .kol-kart[hidden]{display:none}
.kol-grid.liste .kol-ph{grid-row:1/4}
.kol-grid.liste .kol-ad{margin-top:0;font-size:19px}
.kol-kart{display:block;color:var(--ink);text-decoration:none;min-width:0}
.kol-ph{position:relative;display:block;aspect-ratio:1/1;border-radius:0;overflow:hidden;background:var(--stone,#FAF2E6)}
.kol-ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .25s ease}
.kol-ph img.on{opacity:1}
.kol-ok{position:absolute;top:50%;transform:translateY(-50%);z-index:3;width:30px;height:30px;padding:3px;border:0;background:transparent;color:var(--ink);cursor:pointer;opacity:0;transition:opacity .1s;overflow:hidden}
.kol-ok::after{content:"";position:absolute;inset:0;background:#FEFBF4;opacity:.7}
.kol-ok:hover::after{opacity:.9}
.kol-ok svg{display:block;position:relative;z-index:1}
.kol-ok.sol{left:0;border-radius:0 3px 3px 0}.kol-ok.sag{right:0;border-radius:3px 0 0 3px}
.kol-kart:hover .kol-ok,.kol-kart:focus-within .kol-ok{opacity:1}
@media (hover:none){.kol-ok{opacity:1}}
.kol-ok:focus-visible{outline:2px solid var(--ink);outline-offset:-2px;opacity:1}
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
.kol-rehber a{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
.kol-sss{margin-top:56px;max-width:820px}
.kol-sss h2{font-size:28px;margin:0 0 8px}
@media (prefers-reduced-motion:reduce){.kol-ph img,.kol-ok{transition:none}}
</style>"""

JS = """<script id="kol-js">window.IPLKol=function(){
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
var g=document.querySelector('.kol-grid');if(!g)return;
var ks=[].slice.call(g.querySelectorAll('.kol-kart')),say=document.getElementById('kol-say'),bos=document.querySelector('.kol-bos'),gov=document.querySelector('.kol-govde');
function ad(k){return k.querySelector('.kol-ad').textContent}
function sirala(){var v=document.getElementById('kol-sirala').value;
 ks.slice().sort(function(a,b){if(v==='az')return ad(a).localeCompare(ad(b),'tr');if(v==='za')return ad(b).localeCompare(ad(a),'tr');var fA=+a.dataset.fiyat||0,fB=+b.dataset.fiyat||0;if((v==='fa'||v==='fz')&&(!fA||!fB)&&fA!==fB)return fA?-1:1;if(v==='fa')return fA-fB;if(v==='fz')return fB-fA;return a.dataset.sira-b.dataset.sira}).forEach(function(k){g.appendChild(k)})}
var fa=document.getElementById('kol-fmin'),fz=document.getElementById('kol-fmax');
function faktif(){return fa&&fz&&(+fa.value>+fa.min||+fz.value<+fz.max)}
function fok(k){if(!faktif())return true;var f=+k.dataset.fiyat;return f>0&&f>=+fa.value&&f<=+fz.value}
function uyar(k,gr,haric){return fok(k)&&Object.keys(gr).every(function(a){if(a===haric)return true;var d=(k.dataset[a]||'').split(' ');return gr[a].some(function(v){return d.indexOf(v)>=0})})}
function suz(){var gr={},sec=0;document.querySelectorAll('.kol-filtre input[type=checkbox]:checked').forEach(function(c){(gr[c.name]=gr[c.name]||[]).push(c.value);sec++});if(faktif())sec++;
 var n=0;ks.forEach(function(k){var ok=uyar(k,gr);k.hidden=!ok;if(ok)n++});
 document.querySelectorAll('.kol-filtre input[type=checkbox]').forEach(function(c){var m=0;ks.forEach(function(k){if(uyar(k,gr,c.name)&&(k.dataset[c.name]||'').split(' ').indexOf(c.value)>=0)m++});
  var l=c.closest('label');l.querySelector('.adet').textContent=m;var z=!m&&!c.checked;c.disabled=z;l.classList.toggle('sifir',z)});
 var fbs=document.querySelector('.kol-fbtn .kol-fsay');if(fbs)fbs.textContent=sec?' ('+sec+')':'';
 var bi=(gov&&gov.dataset.birim)||'ürün';if(say)say.textContent=n+' '+bi;var fs=document.querySelector('.kol-fsonuc');if(fs)fs.textContent=n+' '+(bi==='ürün'?'ürünü':'sonucu')+' göster';
 if(bos)bos.style.display=n?'none':'block';
 var t=document.querySelector('.kol-ftemiz');if(t)t.hidden=!sec}
function tlf(v){return (+v).toLocaleString('tr-TR')+' ₺'}
function fyaz(e){if(!fa)return;if(+fa.value>+fz.value){if(e&&e.target===fa)fa.value=fz.value;else fz.value=fa.value}document.getElementById('kol-fmin-y').textContent=tlf(fa.value);document.getElementById('kol-fmax-y').textContent=tlf(fz.value)}
if(fa){[fa,fz].forEach(function(r){r.addEventListener('input',function(e){fyaz(e);suz()})});fyaz()}
try{new URLSearchParams(location.search).forEach(function(v,k){var c=document.querySelector('.kol-filtre input[name="'+k+'"][value="'+v+'"]');if(c)c.checked=true})}catch(e){}
document.getElementById('kol-sirala').addEventListener('change',sirala);
document.querySelectorAll('.kol-filtre input[type=checkbox]').forEach(function(c){c.addEventListener('change',suz)});
var tm=document.querySelector('.kol-ftemiz');if(tm)tm.addEventListener('click',function(){document.querySelectorAll('.kol-filtre input:checked').forEach(function(c){c.checked=false});if(fa){fa.value=fa.min;fz.value=fz.max;fyaz()}suz()});
var fb=document.querySelector('.kol-fbtn'),kar=null;
function fac(a){gov.classList.toggle('f-acik',a);fb.setAttribute('aria-expanded',a?'true':'false');
 var mob=matchMedia('(max-width:999.98px)').matches;
 if(a&&mob){kar=document.createElement('div');kar.className='kol-fkarart';kar.addEventListener('click',function(){fac(false)});document.body.appendChild(kar);document.body.style.overflow='hidden';var x=document.querySelector('.kol-fkapat');if(x)x.focus()}
 else{if(kar){kar.remove();kar=null}document.body.style.overflow=''}}
if(fb){fb.addEventListener('click',function(){fac(!gov.classList.contains('f-acik'))});
 document.querySelectorAll('.kol-fkapat,.kol-fsonuc').forEach(function(b){b.addEventListener('click',function(){fac(false);fb.focus()})});
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&kar)fac(false)})}
document.querySelectorAll('.kol-gor button').forEach(function(b){b.addEventListener('click',function(){var l=b.dataset.gor==='liste';g.classList.toggle('liste',l);document.querySelectorAll('.kol-gor button').forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false')})})});
suz();
};if(!document.querySelector('.kol-grid[data-gec]'))IPLKol();</script>"""

SOL = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6l-6 6 6 6"/></svg>'
SAG = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6l6 6-6 6"/></svg>'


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
            if 'logo' not in m and os.path.splitext(m)[0] not in [os.path.splitext(x)[0] for x in out]:
                out.append(m)
    return out[:en_fazla]


def galeri_ipl(adres):
    """Ürün sayfasının fotoğraf listesi (content/sayfalar/<yol>.json → fotolar): {fotoğraf yolu: panel alanı}."""
    import json
    kok = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'content', 'sayfalar')
    yol = adres.strip('/')
    f = os.path.join(kok, yol + '.json')
    if not yol or not os.path.exists(f):
        return {}
    try:
        L = json.load(open(f, encoding='utf-8')).get('fotolar') or []
    except Exception:
        return {}
    out = {}
    for j, x in enumerate(L):
        g = x.get('gorsel') or ''
        if g:
            out.setdefault(g, 'content/sayfalar/%s.json|%s' % (yol, json.dumps(['fotolar', j, 'gorsel'])))
            m = re.match(r'^(/img/urun/hazir/.+)-1200\.webp$', g)
            if m:
                out.setdefault(m.group(1) + '-720.jpg', out[g])
    return out


def _dahil_sayi(x):
    # sıralama ve fiyat aralığı kaydırıcısı KDV dahil tutarla çalışır (sayfada fiyatlar KDV dahil, 17 Ara 2026)
    try:
        v = float(x)
    except (TypeError, ValueError):
        return x
    return int(round(v * 1.2)) if v > 0 else x


def kart(sira, ad, adres, gorseller, fiyat_html, fiyat_sayi, alt, not_='', etiket=None, ipl='', baslayan=True):
    harita = galeri_ipl(adres)  # kartın diğer fotoğrafları: ürün sayfasının panel fotoğraf alanına bağlı
    if not ipl and gorseller and gorseller[0] in harita:
        ipl = harita[gorseller[0]]
    # ipl: kapak fotoğrafının panel alanı (ör. anasayfa|["urun_dugmeleri", 3, "gorsel"]); panelde fotoğrafa tıklayınca bu alan açılır
    etiket = etiket or {}
    fiyat_html = re.sub(r"(&#x27;|')den( başlayan)?$", '', fiyat_html)
    if baslayan:
        fiyat_html = re.sub(r'^([\d.,]+ ₺)', r'\1&#x27;den başlayan', fiyat_html)
    imgs = []
    for j, g in enumerate(gorseller):
        if j == 0:
            # Kart fotoğrafı: hazır WebP kopyaları varsa küçük ekranda 360, büyükte 720 piksel WebP (JPG'nin ~%35'i); ilk satır hemen, gerisi kaydırınca
            m = re.match(r'^/img/urun/(.+)-720\.jpg$', g)
            kok = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site', 'img', 'urun')
            yukle = ('loading="eager" fetchpriority="high"' if sira < 2 else 'loading="eager"') if sira < 4 else 'loading="lazy"'
            if m and all(os.path.exists(os.path.join(kok, '%s-%s.webp' % (m.group(1), b))) for b in ('360', '540', '720')):
                imgs.append('<img class="on" src="/img/urun/%s-720.webp" srcset="/img/urun/%s-360.webp 360w, /img/urun/%s-540.webp 540w, /img/urun/%s-720.webp 720w" '
                            'sizes="(max-width:767.98px) 46vw, (max-width:1199.98px) 33vw, 300px" alt="%s" %s decoding="async" width="600" height="600"%s>'
                            % (m.group(1), m.group(1), m.group(1), m.group(1), E(alt), yukle, (' data-ipl="%s"' % E(ipl)) if ipl else ''))
            else:
                imgs.append('<img class="on" src="%s" alt="%s" %s decoding="async" width="600" height="600"%s>' % (E(g), E(alt), yukle, (' data-ipl="%s"' % E(ipl)) if ipl else ''))
        else:
            imgs.append('<img data-src="%s" alt="%s" decoding="async" width="600" height="600"%s>' % (E(g), E(alt or ad), (' data-ipl="%s"' % E(harita[g])) if g in harita else ''))
    oklar = ''
    if len(gorseller) > 1:
        oklar = ('<button type="button" class="kol-ok sol" aria-label="%s: önceki fotoğraf">%s</button>'
                 '<button type="button" class="kol-ok sag" aria-label="%s: sonraki fotoğraf">%s</button>'
                 '<span class="kol-nokta" aria-hidden="true">%s</span>') % (E(ad), SOL, E(ad), SAG, ''.join('<i%s></i>' % (' class="on"' if j == 0 else '') for j in range(len(gorseller))))
    veri = ''.join(' data-%s="%s"' % (k, E(' '.join(v) if isinstance(v, (list, tuple)) else v)) for k, v in etiket.items())
    return ('<a class="kol-kart" href="%s" data-sira="%d" data-fiyat="%s"%s><span class="kol-ph">%s%s</span>'
            '<span class="kol-ad">%s</span><span class="kol-fiyat">%s</span>%s</a>') % (
        E(adres), sira, _dahil_sayi(fiyat_sayi), veri, ''.join(imgs), oklar, E(ad), fiyat_html, ('<span class="kol-not">%s</span>' % E(not_)) if not_ else '')


FILTRE_IKON = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 6h18M6 12h12M10 18h4"/></svg>'
IZGARA_IKON = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="7" height="7"/><rect x="10" y="1" width="7" height="7"/><rect x="1" y="10" width="7" height="7"/><rect x="10" y="10" width="7" height="7"/></svg>'
LISTE_IKON = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="2" width="16" height="3"/><rect x="1" y="7.5" width="16" height="3"/><rect x="1" y="13" width="16" height="3"/></svg>'
KAPAT_IKON = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 4l12 12M16 4L4 16"/></svg>'


def filtre_paneli(gruplar, kartlar_etiket):
    """gruplar: [(alan, başlık, [(değer, etiket), ...])]; kartlar_etiket: her kartın etiket sözlüğü (sayım için)."""
    out = ['<aside class="kol-filtre" id="kol-filtre" aria-label="Filtreler"><div class="kol-fbas"><b>Filtre</b>'
           '<button type="button" class="kol-fkapat" aria-label="Filtreyi kapat">%s</button></div>' % KAPAT_IKON]
    for alan, bas, secenekler in gruplar:
        satir = []
        for deger, etiket in secenekler:
            n = sum(1 for e in kartlar_etiket if deger in (e.get(alan) or []))
            if n:
                satir.append('<label><input type="checkbox" name="%s" value="%s"> %s<span class="adet">%d</span></label>' % (E(alan), E(deger), E(etiket), n))
        if satir:
            out.append('<details class="kol-fgrup" open><summary>%s</summary>%s</details>' % (E(bas), ''.join(satir)))
    out.append('<button type="button" class="kol-ftemiz" hidden>Filtreleri temizle</button>'
               '<div class="kol-falt"><button type="button" class="btn kol-fsonuc"></button></div></aside>')
    return ''.join(out)


SIRALAMA_BASKI = [('onerilen', 'Öne çıkanlar'), ('fa', 'Fiyat, düşükten yükseğe'), ('fz', 'Fiyat, yüksekten düşüğe'), ('az', 'Ada göre, A–Z'), ('za', 'Ada göre, Z–A')]
SIRALAMA_HAZIR = SIRALAMA_BASKI


def fiyat_araligi(kartlar, filtre_html):
    """Filtre paneline iki uçlu fiyat aralığı kaydırıcısı ekler (kart fiyatları KDV dahil, 'den başlayan fiyat)."""
    if not filtre_html:
        return filtre_html
    f = sorted({int(x) for k in kartlar for x in re.findall(r'data-fiyat="(\d+)"', k) if int(x) > 0})
    if len(f) < 3:
        return filtre_html
    adim = 50
    lo, hi = (f[0] // adim) * adim, -(-f[-1] // adim) * adim
    tl = lambda v: ('{:,}'.format(v)).replace(',', '.') + ' ₺'
    grup = ('<details class="kol-fgrup" open><summary>Fiyat</summary><div class="kol-fiyat-al">'
            '<div class="kol-fiyat-deg"><span id="kol-fmin-y">%s</span><span id="kol-fmax-y">%s</span></div>'
            '<div class="kol-iki"><input type="range" id="kol-fmin" min="%d" max="%d" step="%d" value="%d" aria-label="En düşük fiyat">'
            '<input type="range" id="kol-fmax" min="%d" max="%d" step="%d" value="%d" aria-label="En yüksek fiyat"></div>'
            '<p class="kol-fiyat-not">Fiyatlarımıza KDV dahildir. Başlangıç fiyatı.</p></div></details>') % (tl(lo), tl(hi), lo, hi, adim, lo, lo, hi, adim, hi)
    return filtre_html.replace('<button type="button" class="kol-ftemiz"', grup + '<button type="button" class="kol-ftemiz"', 1)


def sayfa(baslik, giris, kartlar, rehber_html, sss, filtre_html='', siralama=None):
    siralama = siralama or SIRALAMA_BASKI
    filtre_html = fiyat_araligi(kartlar, filtre_html)
    sss_html = ''.join('<details><summary>%s</summary><p>%s</p></details>' % (E(s), E(c)) for s, c in sss)
    sec = ''.join('<option value="%s">%s</option>' % (v, E(t)) for v, t in siralama)
    fbtn = ('<button type="button" class="kol-fbtn" aria-expanded="false" aria-controls="kol-filtre">%s Filtre<span class="kol-fsay"></span></button>' % FILTRE_IKON) if filtre_html else '<span></span>'
    arac = ('<div class="kol-arac">%s<span class="kol-say" id="kol-say" aria-live="polite">%d ürün</span>'
            '<div class="kol-sag"><label class="kol-sirala"><span>Sırala</span> <select id="kol-sirala">%s</select></label>'
            '<div class="kol-gor" role="group" aria-label="Görünüm"><button type="button" data-gor="izgara" aria-pressed="true" aria-label="Izgara görünümü">%s</button>'
            '<button type="button" data-gor="liste" aria-pressed="false" aria-label="Liste görünümü">%s</button></div></div></div>') % (fbtn, len(kartlar), sec, IZGARA_IKON, LISTE_IKON)
    return ('%s\n<section class="wrap" style="padding-top:20px;padding-bottom:88px">\n'
            '<div class="kol-bas"><h1>%s</h1><p class="lead">%s</p></div>\n%s\n'
            '<div class="kol-govde">%s<div><div class="kol-grid">\n%s\n</div>'
            '<p class="kol-bos">Bu seçimlere uyan ürün yok. <button type="button" class="kol-ftemiz" style="display:inline">Filtreleri temizleyin</button>.</p></div></div>\n'
            '<div class="kol-rehber">%s</div>\n'
            '<div class="kol-sss faq"><h2>Sık sorulanlar</h2>%s</div>\n</section>\n%s') % (
        STIL, E(baslik), E(giris), arac, filtre_html, '\n'.join(kartlar), rehber_html, sss_html, JS)


BASKI_ETIKET = {
    'folyo-baski': dict(kul=['cam', 'duvar', 'arac'], mal=['folyo']),
    'branda-baski': dict(kul=['dis'], mal=['branda']),
    'sticker-etiket-baski': dict(kul=['urun'], mal=['folyo']),
    'one-way-vision-baski': dict(kul=['cam', 'arac'], mal=['folyo']),
    'folyo-yazi-kesim': dict(kul=['cam', 'duvar', 'arac'], mal=['folyo']),
    'foreks-baski': dict(kul=['duvar', 'dis'], mal=['levha']),
    'fotoblok-baski': dict(kul=['duvar'], mal=['levha']),
    'afis-baski': dict(kul=['duvar', 'dis'], mal=['kagit']),
    'mesh-baski': dict(kul=['dis'], mal=['branda']),
    'poster-baski': dict(kul=['duvar'], mal=['kagit']),
    'kartvizit-baski': dict(kul=['elden'], mal=['kagit']),
    'soguk-dtf-baski': dict(kul=['urun'], mal=['dtf']),
    'sicak-dtf-baski': dict(kul=['kumas'], mal=['dtf']),
    'duvar-kagidi-baski': dict(kul=['duvar'], mal=['duvarkagidi']),
    'davetiye-baski': dict(kul=['elden'], mal=['kagit']),
    'roll-up-baski': dict(kul=['duvar'], mal=['branda']),
}
BASKI_FILTRE = [
    ('kargo', 'Teslimat', [('var', 'Kargoyla gönderilir'), ('yok', 'Atölyeden teslim / özel nakliye')]),
    ('kul', 'Nerede kullanılacak?', [('cam', 'Cam ve vitrin'), ('arac', 'Araç'), ('duvar', 'Duvar ve iç mekân'), ('dis', 'Dış mekân'),
                                     ('urun', 'Ürün ve ambalaj'), ('kumas', 'Tişört ve kumaş'), ('elden', 'Kartvizit ve davetiye')]),
    ('mal', 'Malzeme ve baskı türü', [('folyo', 'Folyo'), ('branda', 'Branda'), ('kagit', 'Kağıt'), ('levha', 'Sert levha'),
                        ('dtf', 'DTF transfer'), ('duvarkagidi', 'Duvar kağıdı')]),
]


BASKI_REHBER = """<h2>Hangi baskı ne için?</h2>
<p>Ne yapacağınızı seçin, size uygun baskıyı bulun.</p>
<h3>Cama, duvara, araca yapışacaksa</h3>
<p><a href="/folyo-baski/"><b>Folyo baskı</b></a> vitrin, duvar ve araç için. İçeriden dışarıyı görmek istiyorsanız <a href="/one-way-vision/"><b>one way vision</b></a>; sadece yazı veya logo kesilecekse <a href="/folyo-yazi-kesim/"><b>folyo yazı kesim</b></a>.</p>
<h3>Ürüne, kutuya, şişeye yapışacaksa</h3>
<p><a href="/sticker-baski/"><b>Sticker ve etiket</b></a> kesimli tek tek çıkartmalar için. Bardak, kutu, kalem gibi sert yüzeylere <a href="/soguk-dtf-baski/"><b>UV DTF</b></a>; tişört ve kumaşa <a href="/sicak-dtf-baski/"><b>sıcak DTF</b></a>.</p>
<h3>Dışarıda asılacaksa</h3>
<p>Cephe, iskele ve bina önü için <a href="/branda-baski/"><b>branda</b></a>; rüzgârın çok olduğu yüksek yerlerde delikli <a href="/mesh-branda/"><b>mesh</b></a>. Kısa süreli duyurular için ekonomik <a href="/afis-baski/"><b>afiş</b></a>.</p>
<h3>İçeride duracaksa</h3>
<p>Duvar süsü için <a href="/poster-baski/"><b>poster</b></a>; sert, dik duran levha için <a href="/foreks-baski/"><b>foreks</b></a>; şekilli kesilmiş ayaklı figür için <a href="/fotoblok-baski/"><b>fotoblok</b></a>. Odanın tüm duvarı için <a href="/duvar-kagidi-baski/"><b>duvar kağıdı</b></a>.</p>
<h3>Elden ele verilecekse</h3>
<p><a href="/kartvizit-baski/"><b>Kartvizit</b></a> ve <a href="/davetiye-baski/"><b>davetiye</b></a>.</p>"""

BASKI_SSS = [
    ('Fiyat nasıl hesaplanıyor?', 'Ürüne dokunun, ölçünüzü ve adedinizi yazın; fiyat anında ekranda çıkar. Fiyatlarımıza KDV dahildir.'),
    ('Dosyam yoksa ne yapacağım?', 'WhatsApp\'tan yazın, tasarımı birlikte hazırlayalım. Dosyanız varsa sipariş sırasında yüklersiniz, biz baskıdan önce kontrol ederiz.'),
    ('Ne zaman elime geçer?', 'Standart baskı işleri dosya ve ödeme onayından sonra 1–2 iş gününde kargoya verilir. Bazı ürünleri Kadıköy\'deki atölyemizden de teslim alabilirsiniz.'),
    ('Yurt dışına gönderiyor musunuz?', 'Evet. Bütün baskıları sağlam paketle dünyanın her yerine gönderiyoruz.'),
]
