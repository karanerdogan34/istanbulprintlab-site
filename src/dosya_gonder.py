"""Dosya gönderme sayfası /dosya-gonder/ (Karan Bey, 28 Ara 2026: önce ödeme, sonra dosya).

Adres: /dosya-gonder/#t=<talep no>.<anahtar> — bağlantı ödeme başarı ekranında görünür ve müşteriye mail gider.
Bilgi '#' sonrasındadır: sunucu günlüklerine ve ölçüm araçlarına gitmez, sayfa açılınca adres çubuğundan da silinir.
Dosya, sipariş formundaki denetimle (motor.js + dosya-kontrol.js) ürünün ölçüsüne göre kontrol edilir; uygunsa kendiliğinden yüklenir.
Dosya sipariş formundaki gibi doğrudan Google Drive'a, parça parça yüklenir (talep-dosya fonksiyonu).
"""
import json
import os
import re

_S = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'siparis', 'src')


def _oku(ad):
    return open(os.path.join(_S, ad), encoding='utf-8').read()


def _ortak_css():
    """Denetim kutularının stilleri sipariş formuyla aynı kaynaktan gelir."""
    L = [x.strip() for x in _oku('ortak.css').split('\n')]
    return '\n.dg .msg,.dg .filecard{border-radius:3px}\n' + '\n'.join(x for x in L if re.match(r'^(\.msg|\.filecard|\.ipl-|\.linkbtn|@keyframes ipl|\.btn\.ghost\{)', x) and '.btn' not in x[:4])


def _urunler():
    U = json.loads(_oku('fiyatlar.json'))['urunler']
    return {k: {a: u[a] for a in ('ad', 'tur', 'ppi', 'ppi_kucuk', 'en', 'boy', 'emniyet_cm') if a in u} for k, u in U.items()}


STIL = """<style id="dg-css">
.dg{--ok:#3E5843;--okbg:#EEF0E8;--warn:#8A5A00;--warnbg:#FAF2E6;--bad:#B61D0F;--badbg:#FBE9E7;max-width:640px;margin:0 auto;padding-top:28px;padding-bottom:80px}
.quickbar{display:none!important}
.dg-urun{display:flex;gap:16px;align-items:flex-start;padding:18px 0;border-top:1px solid #ACB8AA;border-bottom:1px solid #ACB8AA;margin:20px 0}
.dg-urun img{width:88px;height:88px;object-fit:cover;flex:0 0 88px}
.dg-urun b{font-size:17px}.dg-urun ul{list-style:none;margin:6px 0 0;padding:0;font-size:14px;color:var(--mute,#5A6E5D);line-height:1.5}
.dg-sec{display:block;border:1.5px dashed #ACB8AA;border-radius:3px;padding:28px 20px;text-align:center;cursor:pointer;background:#fff}
.dg-sec:focus-within,.dg-sec.on{border-color:var(--ink)}
.dg-sec input{position:absolute;opacity:0;width:1px;height:1px}
.dg-sec b{display:block;font-size:17px}.dg-sec span{display:block;margin-top:6px;font-size:14px;color:var(--mute,#5A6E5D)}
.dg-cubuk{height:8px;background:#E3E7DF;margin-top:16px;border-radius:99px;overflow:hidden}.dg-cubuk i{display:block;height:100%;width:0;background:var(--ink);transition:width .2s}
.dg-mesaj{margin:16px 0 0;font-size:16px;line-height:1.5}.dg-mesaj.kotu{color:#B61D0F}
</style>"""

JS = r"""<script id="dg-js">(function(){
var kok=document.getElementById('dg'),API='/.netlify/functions/talep-dosya',PARCA=8*1048576;
var m=/#t=(T\d{6}-[A-Z0-9]{4})\.([A-Za-z0-9_-]{20,64})/.exec(location.hash),t=null;
try{if(m){t={no:m[1],anahtar:m[2]};sessionStorage.setItem('ipl_dosya_gonder',JSON.stringify(t));history.replaceState(null,'',location.pathname)}else t=JSON.parse(sessionStorage.getItem('ipl_dosya_gonder')||'null')}catch(e){if(m)t={no:m[1],anahtar:m[2]}}
var WA='<a href="https://wa.me/905325237364" target="_blank" rel="noopener">WhatsApp\'tan yazın</a>';
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function post(b){b.no=t.no;b.anahtar=t.anahtar;return fetch(API,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){j.__d=r.status;return j})})}
function yaz(h){kok.innerHTML=h}
if(!t){yaz('<p>Bu sayfa, siparişinize ait bağlantıyla açılır. Bağlantı ödemeden sonra e-postanıza gelir. Bulamadıysanız '+WA+'.</p>');return}
var urun='',yukleniyor=false;
addEventListener('beforeunload',function(e){if(yukleniyor){e.preventDefault();e.returnValue=''}});
function bitti(){yukleniyor=false;yaz(urun+'<p class="lead" role="status">Dosyanız bize ulaştı, teşekkür ederiz.</p><p>Baskıdan önce dosyanızı kontrol ediyoruz. Baskıyı etkileyecek bir sorun görürsek başlamadan önce sizi ararız.</p><p><a class="btn" href="/">Ana sayfaya dön</a></p>')}
var WAD='<a class="btn ghost" id="dgYok" target="_blank" rel="noopener" href="https://wa.me/905325237364?text='+encodeURIComponent('Merhaba, '+(t?t.no:'')+' numaralı siparişim için baskı dosyası hazırlatmak istiyorum.')+'">Dosyam yok, birlikte hazırlayalım</a>';
var U=window.IPL_DG_URUN||{},kod='',girdi={},ctl=null;
function form(uyari){yaz(urun+'<label class="dg-sec" id="dgSec"><input type="file" id="dgDosya"><b>Dosyanızı seçin veya buraya sürükleyin</b><span>Elinizdeki dosyayı yükleyin: PDF, resim, telefon fotoğrafı, Illustrator, CorelDRAW, AutoCAD, Word ya da ZIP. Baskıya ya da kesime uygun olup olmadığını hemen kontrol ederiz. En fazla 300 MB.</span></label><div id="dgSonuc"></div><div class="dg-cubuk" hidden><i></i></div><p class="dg-mesaj'+(uyari?' kotu':'')+'" id="dgMesaj" role="status">'+(uyari?esc(uyari)+' Olmazsa '+WA+'.':'')+'</p><p id="dgDug" hidden><button type="button" class="btn" id="dgGonder">Dosyamı gönder</button></p><p style="margin-top:22px">'+WAD+'</p>');
 var i=document.getElementById('dgDosya'),C=U[kod]||{},x={input:i,drop:document.getElementById('dgSec'),sonuc:document.getElementById('dgSonuc'),C:C,urunAd:C.ad||'',ciz:ciz},n=function(v){return window.IPLMotor.sayi(v)},son=null;
 if(C.tur==='kartvizit'){x.ciftSayfa=true;x.sabitMm={w:91,h:61}}else if(C.tur==='davetiye'){x.ciftSayfa=true;x.sabitMm={w:136,h:186}}else if(C.tur==='sabit'&&C.en){x.sabitMm={w:C.en*10,h:C.boy*10}}
 else if(n(girdi.en)>0&&n(girdi.boy)>0&&!girdi.ekParcalar){x.olcu=function(){return{en:n(girdi.en),boy:n(girdi.boy)}};if(C.tur==='dtf')x.dtf=true;if(C.tur==='yazi')x.kesim=true;if(C.tur==='duvar')x.payCm=C.emniyet_cm}
 ctl=window.IPLDosya.kur(x);
 function ciz(){if(!ctl||yukleniyor)return;var d=ctl.durum();window.IPLDosya.yaz(x.sonuc,ctl.html(d));var ok=ctl.odenebilir(d),k=document.getElementById('dgDug');k.hidden=!ok;if(ok&&d.sonuc==='uygun'&&ctl.asil!==son){son=ctl.asil;yolla()}}
 function yolla(){if(!ctl.asil)return;var h=ctl.gonderilecek(),u=typeof window.IPLDosyaNot==='function'?window.IPLDosyaNot():'';document.getElementById('dgDug').hidden=true;(h||Promise.resolve({blob:ctl.asil,ad:ctl.asil.name,tur:ctl.asil.type})).then(function(z){gonder(z.blob,z.ad,z.tur,[u,z.not||''].filter(Boolean).join(' · '))})}
 document.getElementById('dgGonder').addEventListener('click',yolla)}
function durum(o,y){var c=kok.querySelector('.dg-cubuk');if(c){c.hidden=false;if(o!=null)c.firstChild.style.width=Math.round(o*100)+'%'}var x=document.getElementById('dgMesaj');if(x){x.className='dg-mesaj';x.textContent=y}}
function bekle(n){return new Promise(function(r){setTimeout(r,n)})}
function parca(a,f,b){return new Promise(function(c){var son=Math.min(b+PARCA,f.size),x=new XMLHttpRequest();x.open('PUT',a,true);x.timeout=180000;x.setRequestHeader('Content-Range','bytes '+b+'-'+(son-1)+'/'+f.size);
 x.upload.onprogress=function(e){if(e.lengthComputable){var o=(b+e.loaded)/f.size;durum(o,'Dosyanız yükleniyor… %'+Math.floor(o*100)+'. Lütfen bu sayfayı kapatmayın.')}};
 x.onload=function(){if(x.status===200||x.status===201){var j={};try{j=JSON.parse(x.responseText)}catch(e){}return c({id:j.id||null,sor:!j.id})}if(x.status===308){var r=null;try{r=x.getResponseHeader('Range')}catch(e){}var k=r&&/bytes=0-(\d+)/.exec(r);return c(k?{son:+k[1]+1}:{sor:true})}c({sor:true,hata:1})};
 x.onerror=x.ontimeout=function(){c({sor:true,hata:1})};x.send(f.slice(b,son))})}
function gonder(f,ad,tur,uyari){if(f.size>300*1048576){form('Dosyanız 300 MB’tan büyük.');return}
 document.getElementById('dgSec').hidden=true;document.getElementById('dgYok').hidden=true;durum(0,'Yükleme hazırlanıyor…');yukleniyor=true;var hata=0;
 post({yeniDosya:{ad:ad,boyut:f.size,tur:tur||''},uyari:uyari}).then(function(j){if(j.bitti)return bitti();if(!j.yukleme)throw new Error(j.message||'Dosyanız şu an alınamadı.');var a=j.yukleme;
  function sor(k){if(k&&++hata>8)throw new Error('Bağlantı koptu, dosya yüklenemedi.');return bekle(k?Math.min(15000,1000*Math.pow(2,hata)):0).then(function(){return post({durum:1})}).then(function(s){if(s.bitti)return bitti();if(s.yeni){a=s.yeni;return adim(0)}if(s.sonraki!=null)return adim(s.sonraki);if(s.__d===409)throw new Error('Dosya doğrulanamadı.');return sor(1)},function(){return sor(1)})}
  function adim(b){return parca(a,f,b).then(function(s){if(s.id)return post({id:s.id}).then(function(r){if(r.tamam)return bitti();if(r.__d>=500)return sor(1);throw new Error('Dosya doğrulanamadı.')});if(s.son!=null){if(s.son>b)hata=0;return adim(s.son)}return sor(s.hata)})}
  return adim(0)}).catch(function(e){yukleniyor=false;form(e&&e.message&&!/fetch|network/i.test(e.message)?e.message:'Bağlantı hatası, dosya yüklenemedi. Lütfen yeniden deneyin.')})}
post({bilgi:1}).then(function(j){if(!j.urunAd){yaz('<p>Bu bağlantı geçerli değil. Lütfen e-postanızdaki bağlantıyı açın ya da '+WA+'.</p>');return}
 kod=j.kod||'';girdi=j.girdi||{};
 urun='<div class="dg-urun">'+(j.gorsel?'<img src="'+esc(j.gorsel)+'" alt="" width="88" height="88">':'')+'<div><b>'+esc(j.urunAd)+'</b><ul>'+(j.secim||[]).filter(function(s){return !/^Baskı dosyası:/.test(s)}).map(function(s){return '<li>'+esc(s)+'</li>'}).join('')+'</ul></div></div>';
 if(j.durum==='tamam')bitti();else if(!j.dosyaSonra)yaz(urun+'<p>Bu sipariş için dosya beklemiyoruz. Sorunuz varsa '+WA+'.</p>');else form()},function(){yaz('<p>Sayfa açılamadı. İnternet bağlantınızı kontrol edip sayfayı yenileyin ya da '+WA+'.</p>')});
})();</script>"""


def ana_html():
    return ('%s<section class="wrap"><div class="dg"><h1>Lütfen baskı dosyanızı yükleyin</h1><div id="dg"><p>Siparişiniz açılıyor…</p>'
            '<noscript><p>Bu sayfa için tarayıcınızda JavaScript açık olmalı.</p></noscript></div></div></section>%s%s') % (STIL.replace('</style>', _ortak_css() + '</style>'),
            '<script>window.IPL_DOSYA_SAYFASI=true;window.IPL_DG_URUN=%s;</script><script>%s\n%s</script>' % (json.dumps(_urunler(), ensure_ascii=False), _oku('motor.js'), _oku('dosya-kontrol.js')), JS)
