"""Sepet sayfası /sepet/ (George & Willy düzeni, Duet dökümü 4.6; Aralık 2026).

Sepet tarayıcıda tutulur (localStorage 'ipl_sepet'): her kalem ürün sayfasında kaydedilmiş, dosyası yüklenmiş bir taleptir.
Tutarlar ve kargo sunucudan gelir (sepet-odeme, önizleme); tarayıcıdaki tutar yalnız ilk açılışta, yanıt gelene kadar görünür.
Karar (Karan Bey, 16 Ara 2026): Yeni gibi çekmece yok, "Sepete ekle" doğrudan bu sayfaya getirir.
Ödeme formu aynı sayfadadır (Karan Bey, 28 Ara 2026: ödeme en fazla 3 tık): sözleşme kutusu → Onayla ve öde → kart ekranında Öde.
Adet ve ölçü ürün sayfasında seçilir (fiyat dosyaya ve ölçüye bağlı); sepette yalnız ürün çıkarılabilir.
"""
from html import escape as E

SSS = [
    ('Ürünler', [
        ('Sepetteki ürünü nasıl değiştiririm?', 'Adedi sepette artırıp azaltabilirsiniz. Ölçü, renk ya da dosya değişecekse ürünü sepetten çıkarın, ürün sayfasında yeniden seçip tekrar sepete ekleyin.'),
        ('Dosyam baskıdan önce kontrol ediliyor mu?', 'Evet. Her dosya üretimden önce teknik kontrolden geçer. Dosyanızı ürün sayfasında yükleyebilir ya da ödemeden sonra gönderebilirsiniz. Baskıya engel bir durum olursa sizinle iletişime geçeriz; sipariş üretilemezse ödediğiniz bedelin tamamı iade edilir.'),
    ]),
    ('Ödeme ve Siparişler', [
        ('Nasıl ödeyebilirim?', 'Kredi kartı ya da banka kartıyla, bu sayfadaki güvenli PayTR ekranında ödersiniz. Kredi kartına taksit seçenekleri kart ekranında görünür.'),
        ('Fiyatlara KDV dahil mi?', 'Evet. Sitedeki tüm fiyatlar, sepetteki tutarlar ve ödediğiniz tutar KDV dahildir.'),
        ('Üretim ne zaman başlar?', 'Ödemeniz alındıktan ve dosyanız kontrol edildikten sonra. Standart baskı işleri 1–2 iş gününde kargoya verilir.'),
    ]),
    ('Kargo', [
        ('En az sipariş tutarı var mı?', 'Evet, KDV dahil 999 ₺. Ürün ürün değil, sepetinizin toplamına uygulanır ve laminasyon dahildir. Toplam 999 ₺’nin altındaysa 999 ₺’ye tamamlanır; üzerindeyse ek tutar yoktur. Kargo ayrıca eklenir.'),
        ('Kargo ücreti ne kadar?', 'Sepetinizdeki kargoyla gönderilen ürünlerin toplamı KDV dahil 3.000 ₺ ve üzerindeyse kargo ücretsizdir; altındaysa tek bir kargo ücreti (200 ₺) alınır.'),
        ('Hangi ürünler kargoyla gönderilmez?', 'Foreks, fotoblok, teşhir vitrinleri ve mobilyalar kargoda zarar görebileceği için kargoyla gönderilmez. Kadıköy\'deki atölyemizden teslim alabilir ya da nakliyeyle isteyebilirsiniz; nakliye bedeli önceden bildirilir.'),
    ]),
    ('İade ve Değişim', [
        ('İade edebilir miyim?', 'Ürünlerimiz ölçünüze ve tasarımınıza göre üretildiği için cayma hakkı kapsamı dışındadır. Üretim ya da teslimat kaynaklı her hatayı ücretsiz düzeltiriz.'),
        ('Sorun olursa ne yapmalıyım?', 'Sipariş numaranızı, sorunu ve fotoğrafını WhatsApp\'tan +90 532 523 73 64 numarasına ya da info@istanbulprintlab.com adresine gönderin. En geç 2 iş günü içinde dönüş yaparız.'),
    ]),
]

STIL = """<style id="sepet-css">
.sp-sayfa{padding-top:28px;padding-bottom:80px}
.quickbar{display:none!important}
.sp-sayfa h1{text-align:center;margin:0 0 32px}
.sp-tablo{width:100%;border-collapse:collapse}
.sp-tablo th{font-weight:400;font-size:14px;color:var(--mute,#5A6E5D);text-align:left;padding:0 0 12px;border-bottom:1px solid #ACB8AA}
.sp-tablo th.sag,.sp-tablo td.sag{text-align:right}
.sp-tablo td{padding:24px 0;border-bottom:1px solid #ACB8AA;vertical-align:top}
.sp-urun{display:flex;gap:20px;align-items:flex-start}
.sp-urun img{width:100px;height:100px;object-fit:cover;flex:0 0 100px;background:#FAF2E6}
.sp-urun .ad{font-weight:700;font-size:17px;color:inherit;text-decoration:none}
.sp-urun .ad:hover{text-decoration:underline;text-underline-offset:3px}
.sp-urun ul{list-style:none;margin:6px 0 0;padding:0;font-size:14px;color:var(--mute,#5A6E5D);line-height:1.5}
.sp-adet-m{display:none}
.sp-urun .no{font-size:13px;color:var(--mute,#5A6E5D);margin-top:6px}
.sp-kaldir{font:inherit;font-size:14px;background:none;border:0;padding:0;margin-top:10px;color:var(--ink);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.sp-hata{font-size:14px;color:#B61D0F;margin-top:8px}.sp-hata a{color:inherit;text-decoration:underline;text-underline-offset:3px}
.sp-tutar{font-size:16px;white-space:nowrap}
.sp-alt{display:flex;flex-direction:column;align-items:flex-end;gap:10px;margin-top:28px;text-align:right}
.sp-satir{font-size:15px}
.sp-toplam{font-family:Petrona,Georgia,serif;font-weight:700;font-size:27px;margin:4px 0}
.sp-not{font-size:14px;color:var(--mute,#5A6E5D);max-width:520px}
.sp-ode{min-width:280px}
.sp-ode[disabled]{opacity:.55;cursor:default}
.sp-devam{color:var(--ink);text-decoration:underline;text-underline-offset:3px;font-size:15px}
.sp-mesaj{font-size:15px;color:#B61D0F;max-width:520px}
.sp-bos{text-align:center;padding:20px 0 40px}
.sp-bos p{margin:0 0 22px}
.sp-sss{margin-top:80px;display:grid;grid-template-columns:240px minmax(0,1fr);gap:40px}
.sp-sss nav{display:flex;flex-direction:column;gap:12px;font-family:Petrona,Georgia,serif;font-weight:700;font-size:17px}
.sp-sss nav a{color:var(--ink);text-decoration:none}
.sp-sss nav a:hover{color:#B0272A}
.sp-sss h2{font-size:22px;margin:28px 0 8px}
.sp-sss h2:first-child{margin-top:0}
.sp-sss-ara{width:100%;font:inherit;font-size:16px;padding:12px 14px;border:1px solid #ACB8AA;border-radius:3px;background:#fff;color:var(--ink);margin-bottom:18px}
.sp-sss details{border-bottom:1px solid #ACB8AA}
.sp-sss summary{cursor:pointer;padding:14px 0;font-size:16px}
.sp-sss details p{margin:0 0 14px;font-size:15px;line-height:1.6}
@media (max-width:767.98px){
 .sp-tablo thead{display:none}
 .sp-tablo tr{display:grid;grid-template-columns:minmax(0,1fr) auto;border-bottom:1px solid #ACB8AA;padding:18px 0}
 .sp-tablo td{border:0;padding:0}
 .sp-tablo td.adet{display:none}
 .sp-adet-m{display:list-item}
 .sp-urun img{width:80px;height:80px;flex-basis:80px}
 .sp-alt{align-items:stretch;text-align:left}
 .sp-ode{min-width:0;width:100%}
 .sp-sss{grid-template-columns:minmax(0,1fr);gap:20px}
 .sp-sss nav{flex-direction:row;flex-wrap:wrap;gap:10px 18px;font-size:15px}}
.sp-adk{display:inline-flex;align-items:center;border:1px solid #ACB8AA;border-radius:3px;background:#fff;vertical-align:middle}
.sp-adk button{width:44px;height:44px;border:0;background:none;color:var(--ink);font:inherit;font-size:20px;line-height:1;cursor:pointer}
.sp-adk button:disabled{opacity:.35;cursor:default}
.sp-adk input{width:52px;height:44px;border:0;border-left:1px solid #ACB8AA;border-right:1px solid #ACB8AA;border-radius:0;text-align:center;font:inherit;font-size:16px;background:none;color:var(--ink);-moz-appearance:textfield;appearance:textfield}
.sp-adk input::-webkit-outer-spin-button,.sp-adk input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.sp-adk button:focus-visible,.sp-adk input:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}
.sp-adk[aria-busy=true]{opacity:.5}
#spOdeme{max-width:760px;margin:44px auto 0;background:var(--stone,#FAF2E6);padding:32px;border-radius:3px}
#spOdeme h2{margin:0 0 20px;font-size:24px}
#spForm{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
#spForm .tam{grid-column:1/-1}
#spForm label.f{display:flex;flex-direction:column;gap:6px;font-size:15px}
#spForm .inp{width:100%;font:inherit;font-size:16px;min-height:48px;padding:11px 13px;border:1px solid #ACB8AA;border-radius:3px;background:#fff;color:var(--ink)}
#spForm details summary{cursor:pointer;font-size:15px;text-decoration:underline;text-underline-offset:3px}
#spForm .ek{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:14px}
#spForm .onay{display:flex;gap:12px;align-items:flex-start;font-size:15px;line-height:1.5;cursor:pointer}
#spForm .onay input{width:24px;height:24px;flex:none;margin:0}
#spForm .kucuk{font-size:14px;line-height:1.5;margin:0;color:var(--mute,#5A6E5D)}
#spForm button.sp-ode{width:100%;min-height:56px}
#spCerceve iframe{width:100%;min-height:620px;border:0}
@media (max-width:767.98px){#spOdeme{margin-left:-20px;margin-right:-20px;padding:26px 20px}}
@media (max-width:479.98px){#spForm,#spForm .ek{grid-template-columns:minmax(0,1fr)}#spForm .iki{display:grid;grid-template-columns:1fr 1fr;gap:12px;grid-column:1/-1}}
@media (min-width:480px){#spForm .iki{display:contents}}
</style>"""

FORM = """<section id="spOdeme" hidden aria-labelledby="spOdBas"><h2 id="spOdBas">Teslimat ve ödeme</h2>
<form id="spForm" autocomplete="on">
<label class="f tam">Ad soyad / Firma adı<input class="inp" name="ad" required minlength="3" autocomplete="name"></label>
<label class="f">Telefon<input class="inp" type="tel" name="telefon" required autocomplete="tel" inputmode="tel" placeholder="05xx xxx xx xx"></label>
<label class="f">E-posta<input class="inp" type="email" name="eposta" required autocomplete="email" inputmode="email"></label>
<div class="iki"><label class="f">İl<input class="inp" name="il" required minlength="2" autocomplete="address-level1"></label>
<label class="f">İlçe<input class="inp" name="ilce" required minlength="2" autocomplete="address-level2"></label></div>
<label class="f tam">Açık adres (mahalle, sokak, bina ve daire no)<textarea class="inp" name="adres" rows="2" required minlength="10" autocomplete="street-address"></textarea></label>
<details class="tam" id="spEk"><summary>Şirket faturası istiyorum ya da not eklemek istiyorum</summary><div class="ek">
<label class="f tam">Firma unvanı (şirket faturası için)<input class="inp" name="unvan" autocomplete="organization"></label>
<label class="f">Vergi dairesi<input class="inp" name="vergiDairesi"></label>
<label class="f">Vergi no<input class="inp" name="vkn" inputmode="numeric" maxlength="11" autocomplete="off"></label>
<label class="f tam">T.C. kimlik no (bireysel fatura, isteğe bağlı)<input class="inp" name="tckn" inputmode="numeric" maxlength="11" autocomplete="off"></label>
<label class="f tam">Sipariş notu<textarea class="inp" name="not" rows="2" maxlength="400"></textarea></label></div></details>
<p class="kucuk tam">Bilgileriniz yalnızca siparişiniz, faturanız ve teslimatınız için kullanılır (<a href="/kvkk/" target="_blank" rel="noopener">KVKK Aydınlatma Metni</a>). Size özel basılan ürünlerde cayma (iade) hakkı yoktur; ayıplı ürünlerde yasal haklarınız saklıdır (<a href="/iade-ve-degisim/" target="_blank" rel="noopener">iade ve değişim koşulları</a>).</p>
<label class="onay tam"><input type="checkbox" name="sozlesme" required><span><a href="/on-bilgilendirme-formu/" target="_blank" rel="noopener">Ön bilgilendirme formunu</a> ve <a href="/mesafeli-satis-sozlesmesi/" target="_blank" rel="noopener">mesafeli satış sözleşmesini</a> okudum, onaylıyorum.</span></label>
<p class="sp-mesaj tam" id="spFMesaj" role="alert" style="margin:0"></p>
<button type="submit" class="btn sp-ode tam" id="spOde">Onayla ve öde</button>
<p class="kucuk tam">Kart bilgilerinizi biz görmeyiz: ödemeyi PayTR'ın güvenli ekranında, telefonunuza gelen şifreyle (3D Secure) yaparsınız. Visa, Mastercard ve TROY; kredi kartına 12 aya kadar taksit. Havale/EFT için <a href="https://wa.me/905325237364" target="_blank" rel="noopener">WhatsApp'tan yazın</a>.</p>
</form><div id="spCerceve" hidden></div></section>"""

JS = r"""<script id="sepet-js">(function(){
var SURE=/*SURE*/{}/**/;
var K='ipl_sepet',kok=document.getElementById('sepet'),API='/.netlify/functions/sepet-odeme',son=null;
function oku(){try{var v=JSON.parse(localStorage.getItem(K)||'[]'),s=Date.now()-7*864e5;return Array.isArray(v)?v.filter(function(x){return x&&x.no&&x.anahtar&&(!x.zaman||x.zaman>s)}):[]}catch(e){return[]}}
function yaz(v){try{localStorage.setItem(K,JSON.stringify(v))}catch(e){}try{window.dispatchEvent(new Event('ipl-sepet'))}catch(e){}}
function tl(k){return (k/100).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₺'}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function adet(x){var a=(x.secim||[]).filter(function(s){return /^(Adet\b|Set sayısı)/i.test(s)})[0];return a?a.slice(a.lastIndexOf(':')+1).trim():'1'}
function adk(x,o){if(!o||!o.adetOlur)return esc(adet(x));var a=String(o.adet);
 return '<span class="sp-adk"><button type="button" data-d="-1" aria-label="Adedi azalt"'+(+a<2?' disabled':'')+'>−</button><input type="number" min="1" step="1" inputmode="numeric" aria-label="Adet" value="'+esc(a)+'" data-eski="'+esc(a)+'"><button type="button" data-d="1" aria-label="Adedi artır">+</button></span>'}
var mesgul=false;
function adetYaz(no,yeni){if(mesgul)return;var x=oku().filter(function(k){return k.no===no})[0];if(!x)return;yeni=parseInt(yeni,10);if(!(yeni>=1)){ciz();return}
 mesgul=true;kok.querySelectorAll('.sp-adk').forEach(function(e){e.setAttribute('aria-busy','true');e.querySelectorAll('button,input').forEach(function(i){i.disabled=true})});var od=document.getElementById('spOde');if(od)od.disabled=true;
 var bitir=function(m){mesgul=false;hesapla(m)};
 post({adet:{no:x.no,anahtar:x.anahtar,adet:yeni}}).then(function(j){if(!j.adet){bitir(j.message||'Adet değiştirilemedi. Lütfen tekrar deneyin.');return}
  yaz(oku().map(function(k){if(k.no!==no)return k;var v=false;k.secim=(k.secim||[]).map(function(s){if(/^(Adet\b|Set sayısı)/i.test(s)&&s.indexOf(':')>0){v=true;return s.slice(0,s.lastIndexOf(':')+1)+' '+j.adet}return s});if(!v)k.secim.push('Adet: '+j.adet);k.toplam='…';return k}));bitir()},
  function(){bitir('Bağlantı hatası, adet değişmedi. Lütfen tekrar deneyin.')})}
function post(b){return fetch(API,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){j.__d=r.status;return j})})}
var kisiOk=false;function formGoster(v){var k=document.getElementById('spOdeme'),b=document.getElementById('spOde');if(!k)return;k.hidden=!v;if(v&&son){b.disabled=false;b.textContent='Onayla ve öde · '+tl(son.toplamKurus);if(!kisiOk){kisiOk=true;try{var z=JSON.parse(localStorage.getItem('ipl_talep_kisi')||'{}')||{},f=document.getElementById('spForm').elements;if(z.ad&&!f.ad.value)f.ad.value=z.ad;if(z.tel&&!f.telefon.value)f.telefon.value=z.tel}catch(e){}}}}
function bos(){formGoster(false);kok.innerHTML='<div class="sp-bos"><p>Sepetiniz boş.</p><a class="btn" href="/baski/">Alışverişe başla</a></div>'}
function ciz(){var s=oku();if(!s.length){bos();return}
 var d={};if(son)son.kalemler.forEach(function(k){d[k.no]=k});
 var satir=s.map(function(x){var o=d[x.no],tut=o&&o.kurus!=null?tl(o.kurus):esc(String(x.toplam||'…').replace(/\s*\+ KDV$/,''));
  return '<tr data-no="'+esc(x.no)+'"><td><div class="sp-urun">'+(x.gorsel?'<img src="'+esc(x.gorsel)+'" alt="" width="100" height="100" loading="lazy">':'')
  +'<div><a class="ad" href="'+esc(x.sayfa||'/baski/')+'">'+esc(x.ad||'Ürün')+'</a><ul>'+(x.secim||[]).filter(function(t){return !/^(Adet\b|Set sayısı)/i.test(t)}).map(function(t){return '<li>'+esc(t)+'</li>'}).join('')+'<li class="sp-adet-m">Adet: '+adk(x,o)+'</li></ul>'
  +(o&&o.dosyaSonra?'<div class="no">Dosyanızı ödemeden sonra göndereceksiniz.</div>':'')+(SURE[(x.sayfa||'').split(/[?#]/)[0]]?'<div class="no">'+esc(SURE[x.sayfa.split(/[?#]/)[0]])+'</div>':'')+(o&&o.hata?'<div class="sp-hata">'+esc(o.hata)+(o.odendi?'':' <a href="'+esc(x.sayfa||'/baski/')+'">Ürün sayfasına git</a>')+'</div>':'')
  +'<button type="button" class="sp-kaldir">Kaldır</button></div></div></td><td class="adet">'+adk(x,o)+'</td><td class="sag sp-tutar">'+tut+'</td></tr>'}).join('');
 var notlar=[];if(son){if(son.kargoKurus&&son.ucretsizKargoyaKalanKurus>0)notlar.push('Ücretsiz kargoya '+tl(son.ucretsizKargoyaKalanKurus)+' kaldı (kargoyla gönderilen ürünlerde KDV dahil 3.000 ₺ ve üzeri).');if(son.nakliye)notlar.push('Foreks, fotoblok ve çerçeveli takvim kargoyla gönderilmez: Kadıköy atölyemizden teslim alabilir ya da nakliye isteyebilirsiniz (bedeli önceden bildirilir).');
  if(son.asgariFarkKurus>0)notlar.unshift('Ürünleriniz '+tl(son.urunlerKurus)+' tutuyor, en az sipariş '+tl(son.urunlerKurus+son.asgariFarkKurus)+'. '+tl(son.asgariFarkKurus)+' tutarında ürün daha eklerseniz ek tutar ödemezsiniz.');
  if(son.kargoAyrica)notlar.push('Büyük ölçülü ürünün kargo ücreti ayrıca bildirilir.');if(son.yurtdisi)notlar.push('Yurt dışı kargo ücreti ayrıca bildirilir.')}
 var hata=son&&son.kalemler.some(function(k){return k.hata});
 kok.innerHTML='<table class="sp-tablo"><thead><tr><th>Ürün</th><th class="adet">Adet</th><th class="sag">Tutar</th></tr></thead><tbody>'+satir+'</tbody></table>'
  +'<div class="sp-alt">'+(son&&son.asgariFarkKurus>0?'<div class="sp-satir">Ürünler: '+tl(son.urunlerKurus)+'</div><div class="sp-satir">En az sipariş farkı ('+tl(son.urunlerKurus+son.asgariFarkKurus).replace(',00','')+'): '+tl(son.asgariFarkKurus)+'</div>':'')+(son?'<div class="sp-satir">Kargo: '+(son.kargoKurus?tl(son.kargoKurus):(son.kalemler.filter(function(k){return !k.hata}).every(function(k){return k.nakliye})?'Atölyeden teslim veya nakliye':'Ücretsiz'))+'</div>'+'<div class="sp-toplam">Toplam: '+tl(son.toplamKurus)+'</div><div class="sp-satir">KDV dahil</div>':'<div class="sp-satir">Tutarlar hesaplanıyor…</div>')
  +notlar.map(function(n){return '<p class="sp-not">'+esc(n)+'</p>'}).join('')  +'<p class="sp-mesaj" id="spMesaj" role="alert"></p><a class="sp-devam" href="/baski/">Alışverişe devam et</a></div>';
 formGoster(!!son&&!hata&&son.toplamKurus>0);
 kok.querySelectorAll('.sp-kaldir').forEach(function(b){b.addEventListener('click',function(){var no=b.closest('tr').dataset.no;yaz(oku().filter(function(x){return x.no!==no}));son=null;ciz();hesapla()})});
 kok.querySelectorAll('.sp-adk').forEach(function(e){var no=e.closest('tr').dataset.no,i=e.querySelector('input');e.querySelectorAll('button').forEach(function(b){b.addEventListener('click',function(){adetYaz(no,(+i.dataset.eski||1)+(+b.dataset.d))})});
  i.addEventListener('change',function(){if(i.value!==i.dataset.eski)adetYaz(no,i.value)})});
 if(hata)document.getElementById('spMesaj').textContent='İşaretli ürünleri sepetten çıkarın, sonra ödemeye geçin.'}
function hesapla(uyari){var s=oku();if(!s.length){ciz();return}
 post({onizleme:true,kalemler:s.map(function(x){return{no:x.no,anahtar:x.anahtar}})}).then(function(j){
  if(j.kalemler){son=j;var od=j.kalemler.filter(function(k){return k.odendi}).map(function(k){return k.no});if(od.length){yaz(oku().filter(function(x){return od.indexOf(x.no)<0}));son.kalemler=son.kalemler.filter(function(k){return !k.odendi})}ciz();var um=document.getElementById('spMesaj');if(uyari&&um){um.textContent=uyari;um.scrollIntoView({block:'center'})}}
  else{ciz();document.getElementById('spMesaj').textContent=j.message||'Tutarlar şu an hesaplanamadı. Sayfayı yenileyin ya da WhatsApp\'tan yazın.'}
 },function(){ciz();var m=document.getElementById('spMesaj');if(m)m.textContent='Bağlantı hatası. Sayfayı yenileyin.'})}
function ode(e){e.preventDefault();var F=document.getElementById('spForm'),b=document.getElementById('spOde'),m=document.getElementById('spFMesaj'),yazi=b.textContent;if(b.disabled)return;
 var f=new FormData(F),g=function(k){return String(f.get(k)||'').trim()},sirket=!!(g('unvan')||g('vkn')||g('vergiDairesi'));m.textContent='';
 if(g('telefon').replace(/\D/g,'').length<10){m.textContent='Telefon numaranızı alan koduyla yazın.';F.elements.telefon.focus();return}
 if(sirket&&!(g('unvan')&&g('vkn')&&g('vergiDairesi'))){document.getElementById('spEk').open=true;m.textContent='Şirket faturası için firma unvanı, vergi dairesi ve vergi numarasını yazın.';return}
 b.disabled=true;b.textContent='Kart ekranı açılıyor…';var dur=function(t){m.textContent=t;b.disabled=false;b.textContent=yazi;m.scrollIntoView({block:'center'})};
 try{localStorage.setItem('ipl_talep_kisi',JSON.stringify({ad:g('ad'),tel:g('telefon')}))}catch(x){}
 try{if(window.__phOlay)window.__phOlay('sepet_odeme',{adet:oku().length})}catch(x){}
 try{if(son&&typeof gtag==='function')gtag('event','begin_checkout',{currency:'TRY',value:Math.round((son.toplamKurus-son.kargoKurus)/1.2)/100,items:oku().map(function(x){var k=son.kalemler.filter(function(z){return z.no===x.no})[0]||{};return{item_id:x.kod||x.no,item_name:x.ad,quantity:+k.adet||1,price:Math.round((k.kurus||0)/1.2/(+k.adet||1))/100}})})}catch(x){}
 var beklenen=son&&son.toplamKurus;
 post({kalemler:oku().map(function(x){return{no:x.no,anahtar:x.anahtar}})}).then(function(j){
  if(!j.link){if(j.kalemler){son=j;ciz()}dur(j.message||'Ödeme şu an açılamadı. Lütfen yeniden deneyin.');return}
  if(j.kurus!==beklenen){hesapla();dur('Sepetinizin tutarı değişti. Yeni tutarı kontrol edip yeniden basın.');return}
  try{sessionStorage.setItem('ipl_odeme_link',location.origin+'/sepet/')}catch(x){}
  return fetch('/.netlify/functions/odeme-baslat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({l:new URL(j.link).searchParams.get('l'),para:'TL',dil:'tr',ad:g('ad'),eposta:g('eposta'),telefon:g('telefon'),adres:g('adres'),il:g('il'),ilce:g('ilce'),not:g('not')||undefined,faturaTuru:sirket?'kurumsal':'bireysel',tckn:sirket?'':g('tckn'),unvan:g('unvan'),vergiDairesi:g('vergiDairesi'),vkn:g('vkn'),sozlesme:!!f.get('sozlesme')})})
   .then(function(r){return r.json()}).then(function(s){if(!s.token){dur(s.message||'Kart ekranı açılamadı. Lütfen yeniden deneyin.');return}
    try{sessionStorage.setItem('ipl_odeme_oid',s.oid)}catch(x){}
    F.hidden=true;document.getElementById('spOdBas').textContent='Kart bilgileriniz';document.body.classList.add('sp-odeniyor');
    kok.querySelectorAll('button,input').forEach(function(i){i.disabled=true});
    var c=document.getElementById('spCerceve'),fr=document.createElement('iframe');c.hidden=false;fr.id='paytriframe';fr.title='PayTR güvenli ödeme';fr.setAttribute('scrolling','no');fr.src='https://www.paytr.com/odeme/guvenli/'+encodeURIComponent(s.token);c.appendChild(fr);
    var sc=document.createElement('script');sc.src='https://www.paytr.com/js/iframeResizer.min.js';sc.onload=function(){try{window.iFrameResize({},'#paytriframe')}catch(x){}};document.body.appendChild(sc);
    document.getElementById('spOdeme').scrollIntoView({behavior:'smooth',block:'start'})})
 }).catch(function(){dur('Bağlantı hatası, lütfen yeniden deneyin.')})}
document.getElementById('spForm').addEventListener('submit',ode);
ciz();hesapla();
var sa=document.querySelector('.sp-sss-ara');if(sa)sa.addEventListener('input',function(){var q=sa.value.toLocaleLowerCase('tr-TR').trim(),n=0;
 document.querySelectorAll('.sp-sss details').forEach(function(d){var ok=!q||d.textContent.toLocaleLowerCase('tr-TR').indexOf(q)>=0;d.hidden=!ok;if(ok)n++;if(q&&ok)d.open=true});
 document.querySelectorAll('.sp-sss h2').forEach(function(h){var e=h.nextElementSibling,var_=false;while(e&&e.tagName==='DETAILS'){if(!e.hidden)var_=true;e=e.nextElementSibling}h.hidden=!var_});
 document.querySelector('.sp-sss-yok').hidden=!!n})
})();</script>"""


def sure_yaz(dist):
    """Sepette her ürünün altında ne zaman kargoya verileceği yazar; metin ürün sayfasındaki "Teslim" satırından alınır."""
    import glob, json, os, re, html
    d = {}
    for f in glob.glob(dist + '/*/index.html'):
        m = re.search(r'<th[^>]*>Teslim</th>\s*<td[^>]*>(.*?)</td>', open(f, encoding='utf-8').read(), re.S)
        if m:
            t = html.unescape(re.sub(r'<[^>]+>', '', m.group(1))).split(';')[0].split('. ')[0].strip()
            if 0 < len(t) < 110:
                d['/%s/' % os.path.basename(os.path.dirname(f))] = t
    y = dist + '/sepet/index.html'
    s = open(y, encoding='utf-8').read()
    s = s.replace('/*SURE*/{}/**/', json.dumps(d, ensure_ascii=False).replace('<', '\\u003c'))
    open(y, 'w', encoding='utf-8').write(s)
    return len(d)


def ana_html():
    sss_nav = ''.join('<a href="#sss-%d">%s</a>' % (i, E(b)) for i, (b, _) in enumerate(SSS))
    sss_ic = ''.join('<h2 id="sss-%d">%s</h2>%s' % (i, E(b), ''.join('<details><summary>%s</summary><p>%s</p></details>' % (E(s), E(c)) for s, c in q))
                     for i, (b, q) in enumerate(SSS))
    return ('%s<section class="wrap sp-sayfa"><h1>Sepetiniz</h1><div id="sepet"><noscript><p>Sepet için tarayıcınızda JavaScript açık olmalı.</p></noscript></div>%s'
            '<div class="sp-sss"><nav aria-label="Sık sorulan konular">%s</nav><div><input type="search" class="sp-sss-ara" placeholder="Sorularda ara" aria-label="Sık sorulanlarda ara">%s<p class="sp-sss-yok" hidden>Bu kelimeyle soru bulunamadı. <a href="https://wa.me/905325237364">WhatsApp\'tan sorun</a>.</p></div></div></section>%s') % (STIL, FORM, sss_nav, sss_ic, JS)
