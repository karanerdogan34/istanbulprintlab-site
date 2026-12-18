# -*- coding: utf-8 -*-
"""Sayfa basliklarini ve meta aciklamalarini arama motoru sinirlarina kirpar.

Baslik 65, aciklama 165 karakteri gecmesin. Kesme daima cumle sonu,
cumle ici ayirici veya kelime siniri hizasinda yapilir; sonda kalan
baglac / edat / noktalama temizlenir. title, meta description,
og:title ve og:description birlikte guncellenir.
"""
import glob
import html
import os
import re

BASLIK_SINIR = 65
ACIKLAMA_SINIR = 165
MARKA = ' | IstanbulPrintLab'

# Sonda birakilmamasi gereken baglac ve edatlar (10 dil)
DURAK = set("""
and or for with from in on at to the a an of by
und oder fuer für mit aus im auf zu der die das den dem von und
et ou pour avec de du des en a à au aux le la les sur dans
y o para con del los las sobre el
e di il le su da nel della delle dei
и или для с из в на к по от без
و أو من في على مع إلى عن
یا از در با به برای
اور سے میں کے کو پر کی کا
""".split())

AYIRICI = re.compile(r'(?:,|;|:|،|؛|\s[–—-]\s|\s·\s|\s\|\s)')
CUMLE = re.compile(r'[.!?۔؟](?=\s)')
KUYRUK_TEMIZ = ' ,;:–—-·،؛&|\u200f\u200e'


def _durak_at(metin):
    while True:
        p = metin.split(' ')
        if len(p) > 1 and p[-1].lower().strip('&,;:.،؛') in DURAK:
            metin = ' '.join(p[:-1]).rstrip(KUYRUK_TEMIZ)
        else:
            return metin


def kirp2(metin, sinir):
    """Metni sinira kadar keser; (metin, nerede_kesildi) dondurur.

    nerede_kesildi: tam | cumle | ayirici | kelime
    """
    metin = metin.strip()
    if len(metin) <= sinir:
        return metin, 'tam'
    if sinir < 12:
        return metin, 'tam'
    # 1) cumle sonu
    en_iyi = None
    for m in CUMLE.finditer(metin):
        if m.end() <= sinir:
            en_iyi = m.end()
    if en_iyi and en_iyi >= sinir * 0.5:
        return _durak_at(metin[:en_iyi].strip().rstrip(KUYRUK_TEMIZ)), 'cumle'
    # 2) cumle ici ayirici
    en_iyi = None
    for m in AYIRICI.finditer(metin):
        if m.start() <= sinir:
            en_iyi = m.start()
    if en_iyi and en_iyi >= sinir * 0.55:
        return _durak_at(metin[:en_iyi].strip().rstrip(KUYRUK_TEMIZ)), 'ayirici'
    # 3) kelime siniri
    kes = metin[:sinir + 1]
    if ' ' in kes:
        kes = kes.rsplit(' ', 1)[0]
    return _durak_at(kes.strip().rstrip(KUYRUK_TEMIZ)), 'kelime'


def kirp(metin, sinir):
    return kirp2(metin, sinir)[0]


def kirp_baslik(baslik, sinir=BASLIK_SINIR):
    """Basligi sinira indirir. Soru/cumle bicimindeki basliklari yarida
    kesmektense marka ekini dusurur; isim tamlamasi bicimindekilerde
    marka eki korunur."""
    baslik = baslik.strip()
    if len(baslik) <= sinir:
        return baslik
    if baslik.endswith(MARKA):
        cekirdek, son = baslik[:-len(MARKA)], MARKA
    else:
        cekirdek, son = baslik, ''
    butce = sinir - len(son)
    if len(cekirdek) <= butce:
        return baslik
    cumle_bicimi = cekirdek.rstrip().endswith(('?', '؟', '!', '.', '۔'))

    # tam cumle marka eki dusurulerek siganiyorsa, kesmeden birak
    if cumle_bicimi and len(cekirdek) <= sinir:
        return cekirdek

    # "— Siparis" gibi kisa kuyruk eklerini koru, bastan kirp
    m = re.search(r'\s[—–]\s[^—–]{3,24}$', cekirdek)
    if m:
        kuyruk = cekirdek[m.start():]
        bas = cekirdek[:m.start()]
        if butce - len(kuyruk) >= 14:
            yeni, nerede = kirp2(bas, butce - len(kuyruk))
            aday = yeni + kuyruk
            if len(aday) <= butce and nerede != 'kelime':
                return aday + son

    yeni, nerede = kirp2(cekirdek, butce)
    if nerede != 'kelime' or not cumle_bicimi:
        return yeni + son
    # soru/cumle bicimi: marka eki olmadan daha fazlasi sigiyorsa onu kullan
    aday = kirp2(cekirdek, sinir)[0]
    if aday.rstrip().endswith(('?', '؟', '!', '.', '۱', '۔')):
        return aday
    # kendi noktalamasini geri koy (Fransizcada ' ?', Arapcada '؟' gibi)
    m2 = re.search(r'(\s?[?؟!.۔]+)\s*$', cekirdek)
    isaret = m2.group(1) if m2 else ''
    while aday and len(aday) + len(isaret) > sinir:
        if ' ' not in aday:
            break
        aday = _durak_at(aday.rsplit(' ', 1)[0].rstrip(KUYRUK_TEMIZ))
    aday = _durak_at(aday)
    return aday + isaret


def _degistir(s, kalip, yeni_deger, grup=1):
    m = re.search(kalip, s, re.S)
    if not m:
        return s, None
    eski = m.group(grup)
    if eski == yeni_deger:
        return s, None
    bas, bit = m.span(grup)
    return s[:bas] + yeni_deger + s[bit:], eski


def uygula(dist='dist'):
    baslik_sayac = aciklama_sayac = 0
    for f in sorted(glob.glob(os.path.join(dist, '**', 'index.html'), recursive=True)):
        if '/yonetim/' in f or '/admin/' in f:
            continue
        s = open(f, encoding='utf-8').read()
        ilk = s

        m = re.search(r'<title>(.*?)</title>', s, re.S)
        if m:
            ham = m.group(1)
            acik = html.unescape(ham).strip()
            if len(acik) > BASLIK_SINIR:
                yeni = kirp_baslik(acik)
                if yeni != acik:
                    kodlu = html.escape(yeni, quote=False)
                    s = s[:m.start(1)] + kodlu + s[m.end(1):]
                    s, _ = _degistir(
                        s, r'<meta property="og:title" content="([^"]*)"',
                        html.escape(yeni, quote=True))
                    baslik_sayac += 1

        m = re.search(r'<meta name="description" content="([^"]*)"', s)
        if m:
            acik = html.unescape(m.group(1)).strip()
            if len(acik) > ACIKLAMA_SINIR:
                yeni = kirp(acik, ACIKLAMA_SINIR)
                if yeni != acik:
                    kodlu = html.escape(yeni, quote=True)
                    s = s[:m.start(1)] + kodlu + s[m.end(1):]
                    s, _ = _degistir(
                        s, r'<meta property="og:description" content="([^"]*)"', kodlu)
                    aciklama_sayac += 1

        if s != ilk:
            open(f, 'w', encoding='utf-8').write(s)
    return baslik_sayac, aciklama_sayac
