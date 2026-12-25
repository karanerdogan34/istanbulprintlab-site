# -*- coding: utf-8 -*-
"""Hazır ürünlerde baskı adımı: her ürünün kendi sorusu ve seçenekleri (Karan Bey, 25 Ara 2026: "hepsine aynısını kullanamazsın").

fiyatlar.json → urun.icerik_tip buradaki bir kümeyi seçer; "icerik": false ise adım hiç gösterilmez (harf takımlı pano, afiş standı, askı...).
Seçenek: (kod, ad, alt yazı, {yazi: (etiket, örnek), dosya: True, ok: True})
  yazi → müşteri yazı girer · dosya → dosya yükler · ok → okun yönünü seçer. Sipariş ancak bunlar dolunca hazır olur."""
import html

WC_K = ('wc-kadin', 'WC kadın', 'Kadın sembolü', {})
WC_E = ('wc-erkek', 'WC erkek', 'Erkek sembolü', {})
WC_O = ('wc-ortak', 'WC kadın ve erkek', 'İki sembol yan yana', {})
ENGELLI = ('engelli-wc', 'Engelli WC', 'Engelli sembolü', {})
WC_OK = ('wc-ok', 'WC ve ok', 'WC yazısı ve yön oku', {'ok': True})
CIKIS = ('cikis', 'Çıkış ve ok', 'ÇIKIŞ yazısı ve yön oku', {'ok': True})
GIRIS = ('giris', 'Giriş ve ok', 'GİRİŞ yazısı ve yön oku', {'ok': True})
NUMARA = ('numara', 'Oda / kat numarası', 'Numarayı aşağıya yazın', {'yazi': ('Oda / kat numarası', 'ör. 204 ya da 3. Kat')})
BOLUM_OK = ('bolum-ok', 'Bölüm adı ve ok', 'Bölüm adını aşağıya yazın', {'yazi': ('Bölüm adı', 'ör. Resepsiyon'), 'ok': True})
LOGO = ('logo', 'Logonuz', 'Dosyanızı yükleyin', {'dosya': True})
LOGO_YAZI = ('logo-yazi', 'Logo ve yazı', 'Logonuzu yükleyin, yazıyı aşağıya yazın', {'dosya': True, 'yazi': ('Logonun yanındaki yazı', 'ör. Kahve ve tatlı')})
AD = ('ad', 'İşletme adınız', 'Adı aşağıya yazın', {'yazi': ('İşletme adınız', 'ör. Moda Kahve')})
TASARIM = ('tasarim', 'Hazır tasarımınız', 'Baskıya hazır dosyanızı yükleyin', {'dosya': True})


def yazi(ornek, ad='Kendi yazınız', alt='Yazınızı aşağıya yazın'):
    return ('yazi', ad, alt, {'yazi': ('Yazınız', ornek)})


TIP = {
    # yönlendirme levhaları: şekle göre
    'yon-kare': ('Levhada ne yazsın?', [WC_K, WC_E, WC_O, ENGELLI, CIKIS, GIRIS, NUMARA, yazi('ör. Toplantı Odası'), LOGO]),
    'yon-yatay': ('Levhada ne yazsın?', [CIKIS, GIRIS, WC_OK, BOLUM_OK, yazi('ör. Toplantı Odası'), LOGO]),
    'yon-dikey': ('Levhada ne yazsın?', [CIKIS, GIRIS, WC_OK, BOLUM_OK, yazi('ör. KASA', 'Dikey yazı', 'Harfler alt alta dizilir'), LOGO]),
    'yon-sembol': ('Levhada ne yazsın?', [WC_K, WC_E, WC_O, ENGELLI, NUMARA, yazi('ör. Toplantı Odası'), LOGO]),
    # mağaza tabelaları: işletmenin kendisi
    'magaza': ('Tabelada ne olsun?', [LOGO, LOGO_YAZI, AD, TASARIM]),
    'magaza-kucuk': ('Tabelada ne olsun?', [LOGO, AD, TASARIM]),
    'magaza-dikey': ('Tabelada ne olsun?', [LOGO, yazi('ör. ECZANE', 'Dikey yazı', 'Harfler alt alta dizilir'), TASARIM]),
    # kaldırım tabelaları: iki yüzü baskılı
    'kaldirim': ('İki yüzünde ne olsun?', [TASARIM, LOGO_YAZI, LOGO, yazi('ör. Bugün açığız', 'Yalnız yazı')]),
    # harf dizilen tabelalar: yalnız üst bant basılır
    'ust-bant': ('Üst bantta ne yazsın?', [AD, LOGO, ('bos', 'Boş gelsin', 'Üst banda baskı yapılmaz', {})]),
    'surgu': ('Levhada ne yazsın?', [('acik-kapali', 'AÇIK / KAPALI', 'Türkçe', {}), ('open-closed', 'OPEN / CLOSED', 'İngilizce', {}),
                                     ('iki-yazi', 'Kendi iki yazınız', 'Yazınızı aşağıya yazın', {'yazi': ('Sürgünün göstereceği iki yazı', 'ör. Müsait / Meşgul')})]),
}
NOT = {'ust-bant': 'Alttaki yazıyı harf takımıyla siz dizersiniz.'}


def adim(u):
    """(başlık, seçeneklerin HTML'i, alt not) — urun.icerik_tip yoksa genel yönlendirme kümesi"""
    tip = u.get('icerik_tip') or 'yon-kare'
    if tip not in TIP:
        raise SystemExit('Bilinmeyen icerik_tip: %r (%s)' % (tip, u.get('ad')))
    baslik, L = TIP[tip]
    E = lambda x: html.escape(x, quote=True)
    out = []
    for kod, ad, alt, o in L:
        oz = ''.join(' data-%s="1"' % k for k in ('yazi', 'dosya', 'ok') if o.get(k))
        gizli = ('<span class="yz-et" hidden>%s</span><span class="yz-or" hidden>%s</span>' % tuple(E(x) for x in o['yazi'])) if o.get('yazi') else ''
        out.append('     <label class="opt"><input type="radio" name="icerik" value="%s"%s><b>%s</b><small>%s</small>%s</label>' % (kod, oz, E(ad), E(alt), gizli))
    return E(baslik), '\n'.join(out), ('<p class="hint">%s</p>' % E(NOT[tip])) if tip in NOT else ''
