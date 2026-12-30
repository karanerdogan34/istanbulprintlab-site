# -*- coding: utf-8 -*-
"""Müşterinin indirdiği boş baskı şablonları (site/sablon/*.pdf). Elle çalıştırılır: python3 arac/sablon_uret.py
Sayfa ölçüsü = gönderilecek dosya ölçüsü. Kılavuz çizgileri ayrı katmandadır, yazıları konturludur (yazı tipi istemez).
Ölçüler sitedeki hesaplayıcıların kabul ettiği dosya ölçüleridir (siparis/src/fiyatlar.json)."""
import io
import math
import os

import cairo
import fitz

MM = 72 / 25.4
YESIL, KIRMIZI, MAVI, GRI = (.243, .345, .263), (.78, .12, .08), (.1, .4, .75), (.45, .45, .45)
CIKIS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'site', 'sablon')
FT = {}


def yazi(c, x, y, s, boy, renk=GRI, kalin=False, orta=True):
    c.select_font_face('DejaVu Sans' if not FT else 'x', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD if kalin else cairo.FONT_WEIGHT_NORMAL)
    c.set_font_size(boy)
    e = c.text_extents(s)
    c.move_to(x - e.width / 2 - e.x_bearing if orta else x, y)
    c.text_path(s)
    c.set_source_rgb(*renk)
    c.fill()


def kilavuz(en, boy, tasma, guven, baslik, sekil, not_alt, alt_bos):
    """en, boy: kesilmiş ölçü (mm). Dönüş: tek sayfalık PDF (bayt)."""
    W, H = en + 2 * tasma, boy + 2 * tasma
    b = io.BytesIO()
    yz = cairo.PDFSurface(b, W * MM, H * MM)
    c = cairo.Context(yz)
    c.scale(MM, MM)
    k = max(.18, min(W, H) / 700)                      # çizgi kalınlığı büyük işlerde de görünsün

    def yol(d):
        if sekil == 'yuvarlak':
            c.new_path(); c.arc(W / 2, H / 2, en / 2 - d, 0, 2 * math.pi); c.close_path()
        else:
            c.rectangle(tasma + d, tasma + d, en - 2 * d, boy - 2 * d - (alt_bos if d > 0 else 0))
    c.set_line_width(k)
    if tasma:
        c.set_source_rgb(*KIRMIZI); c.set_dash([]); yol(0); c.stroke()
    c.set_source_rgb(*MAVI); c.set_dash([k * 8, k * 5]); yol(guven); c.stroke(); c.set_dash([])
    if alt_bos:
        c.rectangle(0, H - alt_bos, W, alt_bos); c.set_source_rgba(.78, .12, .08, .12); c.fill()
        c.set_source_rgb(*KIRMIZI); c.move_to(0, H - alt_bos); c.line_to(W, H - alt_bos); c.stroke()
        yazi(c, W / 2, H - alt_bos / 2 + 12, 'Bu bölüm mekanizmanın içinde kalır, yazı koymayın', 27, KIRMIZI)
    satir = [(baslik, True, YESIL)]
    satir += [(('Kırmızı çizgi: kesim yeri' if tasma else 'Sayfa kenarı: kesim yeri'), False, KIRMIZI if tasma else GRI),
              ('Mavi çizgi: yazı ve logolar bunun içinde kalsın', False, MAVI)]
    satir += [(x, False, GRI) for x in not_alt]
    satir.append(('Göndermeden önce bu kılavuz katmanını silin', True, KIRMIZI))
    ic = (en - 2 * guven) * (.7 if sekil == 'yuvarlak' else .9)
    f = 100.0
    c.select_font_face('DejaVu Sans', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD); c.set_font_size(100)
    f = min(100 * ic / max(c.text_extents(s).width for s, _, _ in satir), (boy - 2 * guven - alt_bos) * (.6 if sekil == 'yuvarlak' else .8) / (len(satir) * 1.6), 34)
    y0 = (H - alt_bos) / 2 - (len(satir) - 1) * f * 1.6 / 2 + f * .35
    for i, (s, kl, r) in enumerate(satir):
        yazi(c, W / 2, y0 + i * f * 1.6, s, f, r, kl)
    c.show_page(); yz.finish()
    return b.getvalue(), W, H


def uret(ad, en, boy, tasma=0, guven=5, baslik='', yuzler=('',), sekil='kare', notlar=(), alt_bos=0):
    d = fitz.open()
    kl = d.add_ocg('Kılavuz (göndermeden önce silin)', on=True)
    d.add_ocg('Tasarımınız', on=True)
    for yz in yuzler:
        g, W, H = kilavuz(en, boy, tasma, guven, baslik + ((' · ' + yz) if yz else ''), sekil, list(notlar), alt_bos)
        p = d.new_page(width=W * MM, height=H * MM)
        p.show_pdf_page(p.rect, fitz.open('pdf', g), 0, oc=kl)
        t = tasma * MM
        if tasma:
            p.set_trimbox(fitz.Rect(t, t, W * MM - t, H * MM - t))
    d.set_metadata({'title': 'IstanbulPrintLab boş baskı şablonu: ' + baslik, 'author': 'IstanbulPrintLab', 'subject': 'www.istanbulprintlab.com'})
    yol = os.path.join(CIKIS, 'istanbulprintlab-%s-sablonu.pdf' % ad)
    d.save(yol, garbage=4, deflate=True)
    print(os.path.basename(yol), os.path.getsize(yol) // 1024 or 1, 'KB', d.page_count, 'sayfa', '%g x %g mm' % (W, H))


if __name__ == '__main__':
    os.makedirs(CIKIS, exist_ok=True)
    iki = ('ön yüz', 'arka yüz')
    uret('kartvizit-85x55-yatay', 85, 55, 3, 3, 'Kartvizit 85 × 55 mm', iki, notlar=('Zemin rengi sayfanın kenarına kadar uzasın',))
    uret('davetiye-13x18-dikey', 130, 180, 3, 5, 'Davetiye 13 × 18 cm', iki, notlar=('Zemin rengi sayfanın kenarına kadar uzasın',))
    uret('roll-up-85x200', 850, 2000, 0, 30, 'Roll-up 85 × 200 cm', alt_bos=100)
    uret('afis-poster-50x70', 500, 700, 0, 10, 'Afiş, poster ve pano 50 × 70 cm')
    uret('afis-poster-70x100', 700, 1000, 0, 10, 'Afiş, poster ve pano 70 × 100 cm')
    uret('yuvarlak-etiket-5cm', 50, 50, 3, 3, 'Yuvarlak etiket 5 cm', sekil='yuvarlak')
    uret('yuvarlak-etiket-8cm', 80, 80, 3, 3, 'Yuvarlak etiket 8 cm', sekil='yuvarlak')
    uret('kavanoz-etiketi-10x5', 100, 50, 3, 3, 'Kavanoz etiketi 10 × 5 cm', notlar=('Zemin rengi sayfanın kenarına kadar uzasın',))
    uret('kare-etiket-5x5', 50, 50, 3, 3, 'Kare etiket 5 × 5 cm', notlar=('Zemin rengi sayfanın kenarına kadar uzasın',))
