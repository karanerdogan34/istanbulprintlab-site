# -*- coding: utf-8 -*-
"""IPL web-to-print sipariş sayfaları derlemesi (test ortamı).
Kaynak: src/fiyatlar.json + src/motor.js + src/sablon-*.html → dist/<urun>/index.html (tek dosya, her şey gömülü)."""
import json, os, shutil, sys
K = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(K, 'src'))
import icerik  # noqa: E402
oku = lambda p: open(os.path.join(K, p), encoding='utf-8').read()
F = json.loads(oku('src/fiyatlar.json'))
# Sabit fiyatlı ürünlerde (roll-up) birim fiyat sitenin genel fiyat dosyasından okunur (content/fiyatlar.json — telefondan değişir):
# ürün sayfasında ve hesaplayıcıda aynı fiyat görünür, iki yerde ayrı fiyat tutulmaz.
try:
    _GF = json.loads(open(os.path.join(K, '..', 'content', 'fiyatlar.json'), encoding='utf-8').read())
except Exception:
    _GF = {}
for _u in F['urunler'].values():
    if _u.get('fiyat_anahtar'):
        _u['birim'] = _GF.get(_u['fiyat_anahtar'], _u.get('birim'))
    for _o in _u.get('olculer') or []:  # takvim: telefondaki KDV dahil fiyat (content/fiyatlar.json → takvim, takvim_cerceveli)
        if _o.get('fiyat_dahil') in _GF:
            _o['birim'] = round(_GF[_o['fiyat_dahil']] / (1 + F['genel']['kdv_orani']), 2)
    if _u.get('olculer') and _u['olculer'][0].get('fiyat_dahil'):
        _u['birim'] = min(_o['birim'] for _o in _u['olculer'])


# Metinlerde fiyat yazmak için: {{metre_fiyat}}, {{tabaka.fiyat}} (ürünün kendi değeri) ya da {{genel.asgari_baski}}.
# Böylece telefondan fiyat değişince açıklama metinleri de kendiliğinden güncellenir.
def _deger(kok, yol):
    for p in yol.split('.'):
        kok = kok[int(p)] if isinstance(kok, list) else kok[p]
    if not isinstance(kok, (int, float)) or isinstance(kok, bool):
        raise ValueError('fiyat işareti sayı değil: ' + yol)
    return format(kok, ',').replace(',', '.')


def _isle(o, urun):
    if isinstance(o, dict):
        return {k: _isle(v, urun) for k, v in o.items()}
    if isinstance(o, list):
        return [_isle(v, urun) for v in o]
    if isinstance(o, str) and '{{' in o:
        return re.sub(r'\{\{([a-z0-9_.]+)\}\}', lambda m: _deger(F['genel'], m.group(1)[6:]) if m.group(1).startswith('genel.') else _deger(urun, m.group(1)), o)
    return o


import re
F['urunler'] = {k: _isle(u, u) for k, u in F['urunler'].items()}


# Telefon uygulamasından gelen fiyatlar için sunucu tarafı denetim: sıfır, eksi ya da sayı olmayan fiyat derlemeyi durdurur (canlı site eski haliyle kalır).
def _denetle():
    hata = []
    def bak(v, ad, lo=1, hi=200000):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi:
            hata.append('%s = %r' % (ad, v))
    bak(F['genel']['asgari_baski'], 'genel.asgari_baski', 0, 20000)
    bak(F['genel']['kargo_ucretsiz_esik'], 'genel.kargo_ucretsiz_esik', 0, 200000)
    bak(F['genel']['kargo_ucreti'], 'genel.kargo_ucreti', 0, 5000)
    for kod, u in F['urunler'].items():
        for i, m in enumerate(u.get('malzemeler', [])):
            if 'm2' in m: bak(m['m2'], '%s.malzemeler.%d.m2' % (kod, i), 0 if u['tur'] == 'duvar' else 1)
        for i, m in enumerate(u.get('kademeler', [])): bak(m['m2'], '%s.kademeler.%d.m2' % (kod, i))
        for i, m in enumerate(u.get('paketler', [])):
            for y in ('tek', 'cift'):
                if y in m: bak(m[y], '%s.paketler.%d.%s' % (kod, i, y))
        if 'metre_fiyat' in u: bak(u['metre_fiyat'], kod + '.metre_fiyat')
        if u['tur'] == 'sabit': bak(u.get('birim'), kod + '.birim', 500, 50000)
        if u['tur'] == 'hazir':
            bak(u.get('birim'), kod + '.birim', 500, 200000)
            for i, o in enumerate(u.get('olculer') or []):
                bak(o.get('birim'), '%s.olculer.%d.birim' % (kod, i), 500, 200000)
            if len({o.get('kod') for o in u.get('olculer') or []}) != len(u.get('olculer') or []):
                hata.append('%s: aynı kodlu iki ölçü' % kod)
        if 'tabaka' in u: bak(u['tabaka']['fiyat'], kod + '.tabaka.fiyat')
        if 'kusgozu' in u: bak(u['kusgozu']['fiyat'], kod + '.kusgozu.fiyat')
        if 'laminasyon' in u: bak(u['laminasyon']['carpan'], kod + '.laminasyon.carpan', 1, 4)
        for o in (u.get('cerceve') or {}).get('olculer', []):
            for r, v in o.get('fiyat', {}).items(): bak(v, '%s.cerceve.%s.%s' % (kod, o['kod'], r))
    if hata:
        raise SystemExit('Geçersiz sipariş fiyatı: ' + ', '.join(hata))


_denetle()
def temizle(s, css=False):
    """Kaynak koddaki iç notlar yayınlanan sayfaya çıkmaz: tam satır yorumlar ve not içeren satır sonu yorumları silinir."""
    NOT = r'(?:Karan Bey|G&W|Duet|Düet|George)'
    s = re.sub(r'/\*(?:(?!\*/).)*?%s(?:(?!\*/).)*?\*/' % NOT, '', s, flags=re.S)
    if css:
        return s
    s = re.sub(r'(?m)^[ \t]*//.*\n', '', s)
    return re.sub(r'(?m)[ \t]+// (?=[^\n]*%s)[^\n\'"`]*(?:\'[^\n]*)?$' % NOT, '', s)


motor = oku('src/motor.js')
dosya_js = oku('src/dosya-kontrol.js')  # dosya kontrolü yalnız sayfalara gömülür (sunucu motoruna değil)
css = oku('src/ortak.css')
kpdf = oku('src/kartvizit-pdf.js')
qr = oku('src/qrcode.min.js')
wa = oku('src/siparis-wa.js')
tasarim = oku('src/tasarim-motor.js') + '\n' + oku('src/tasarim-ui.js')
import re
YAYIN = bool(os.environ.get('YAYIN'))
CIKTI = os.environ.get('CIKTI') or os.path.join(K, 'dist')  # site derlemesi dist/siparis klasörüne yazdırır
# YAYIN=1 python3 build.py → test bandı kaldırılır
for kod, u in F['urunler'].items():
    s = oku('src/sablon-%s.html' % u['tur'])
    if '__ICERIKLER__' in s:  # hazır üründe baskı adımı ürüne göre (src/icerik.py)
        for a, b in zip(('__ICERIK_BASLIK__', '__ICERIKLER__', '__ICERIK_NOT__'), icerik.adim(u)):
            s = s.replace(a, b)
    esik = F['genel']['kargo_ucretsiz_esik']
    kargo = u.get('kargo_metni') or ('Türkiye içinde kargo ücretsizdir. Dilerseniz Kadıköy\'deki atölyemizden teslim alabilirsiniz.' if u['tur'] == 'hazir' else None) or ('KDV dahil %s ₺ altındaki siparişlerde kargo ücreti %s ₺, %s ₺ ve üzeri siparişlerde kargo ücretsizdir.%s Dilerseniz Kadıköy\'deki atölyemizden teslim alabilirsiniz.' % (format(esik, ',').replace(',', '.'), format(F['genel']['kargo_ucreti'], ',').replace(',', '.'), format(esik, ',').replace(',', '.'), '' if u['tur'] in ('kartvizit', 'davetiye') else ' %s m²\'nin üzerindeki siparişlerde kargo ücreti ayrıca bildirilir.' % F['genel']['kargo_max_m2']))
    # Atölyeden teslim ürün ayarı (Karan Bey, 28 Ara 2026): "atolye_teslim": true/false. Yazılmadıysa kargoyla gitmeyen üründe açık, diğerlerinde kapalı.
    ATOLYE = " Dilerseniz Kadıköy'deki atölyemizden teslim alabilirsiniz."
    if not u.get('atolye_teslim', bool(u.get('kargo_yok'))):
        kargo = kargo.replace(ATOLYE, '')
    elif 'kurye' not in kargo:
        kargo = (kargo if 'atölyemizden teslim al' in kargo else kargo + ATOLYE) + ' Dilerseniz kendi kuryenizi gönderip aldırabilirsiniz.'
    # sayfaya yalnızca kendi ürününün fiyatları gömülür (daha hafif sayfa, daha hızlı açılış)
    for a, b in [('__CSS__', css), ('__MOTOR__', motor + '\n' + dosya_js), ('__FIYATLAR__', json.dumps({k: v for k, v in dict(F, urunler={kod: u}).items() if not k.startswith('_')}, ensure_ascii=False)), ('__URUN__', kod),
                 ('__BASLIK__', u['ad']), ('__ACIKLAMA__', u.get('aciklama', '')), ('__KARGO_METNI__', kargo), ('__KPDF__', kpdf), ('__QR__', qr), ('__WA__', wa), ('__TASARIM__', ('window.IPL_URUN_KODU=%s;\n' % json.dumps(kod)) + ('' if '__KPDF__' in s else kpdf + '\n') + tasarim)]:
        s = s.replace(a, b)
    if '__FOTOLAR__' in s:  # panelde/içerikte fotoğrafa yazılan "renk" ve "olcu" bilgisi: seçim → fotoğraf dosyaları
        eslesme, yol = {}, os.path.join(K, '..', 'content', 'sayfalar', kod + '.json')
        fotolar = (json.load(open(yol, encoding='utf-8')).get('fotolar') or []) if os.path.exists(yol) else []
        if fotolar and fotolar[0].get('renk') in (u.get('renkler') or []):
            eslesme['ilk'] = u['renkler'].index(fotolar[0]['renk'])  # sıra no: yabancı dilde renk adları çevrilir, sıra değişmez
        for x in fotolar:
            for alan in ('renk', 'olcu'):
                if x.get(alan) and x.get('gorsel') and (alan != 'renk' or x[alan] in (u.get('renkler') or [])):
                    eslesme.setdefault(alan, {}).setdefault(u['renkler'].index(x[alan]) if alan == 'renk' else x[alan], []).append(x['gorsel'].split('?')[0].split('/')[-1])
        s = s.replace('__FOTOLAR__', json.dumps(eslesme, ensure_ascii=False))
    if YAYIN:
        s = re.sub(r'<div class="testbar">.*?</div>\n?', '', s)
        s = re.sub(r'(<style>)(.*?)(</style>)', lambda m: m.group(1) + temizle(m.group(2), True) + m.group(3), s, flags=re.S)
        s = re.sub(r'(<script>)(.*?)(</script>)', lambda m: m.group(1) + temizle(m.group(2)) + m.group(3), s, flags=re.S)
    os.makedirs(os.path.join(CIKTI, kod), exist_ok=True)
    open(os.path.join(CIKTI, kod, 'index.html'), 'w', encoding='utf-8').write(s)
    print('derlendi:', kod)

# Baskı PDF'i ve tasarım önizlemesi için fontlar ve yazı motoru: tüm ürünler ve tüm diller tek klasörü kullanır (/siparis/fontlar/)
shutil.copytree(os.path.join(K, 'src', 'fontlar'), os.path.join(CIKTI, 'fontlar'), dirs_exist_ok=True)
# Dosya kontrolü kütüphaneleri (arka plan silme modeli, lisanslar): /siparis/kutuphane/
shutil.copytree(os.path.join(K, 'src', 'kutuphane'), os.path.join(CIKTI, 'kutuphane'), dirs_exist_ok=True)

# Sunucu (Netlify Function) için aynı motor ve aynı işlenmiş fiyatlar: doğrudan ödemede tutar sunucuda yeniden hesaplanır,
# tarayıcının gönderdiği tutara hiç güvenilmez. Dosya derlemede üretilir (git'e girmez), fonksiyonlar bundan sonra paketlenir.
_SUNUCU = os.path.join(K, '..', 'netlify', 'lib', 'uretilen')
os.makedirs(_SUNUCU, exist_ok=True)
open(os.path.join(_SUNUCU, 'siparis-motor.mjs'), 'w', encoding='utf-8').write(
    '// Otomatik üretilir (siparis/build.py) — elle düzenlemeyin.\n'
    'const module = { exports: {} };\n' + motor + '\n'
    'export const motor = module.exports;\n'
    'export const fiyatlar = ' + json.dumps(F, ensure_ascii=False) + ';\n')
print('sunucu motoru yazıldı')
