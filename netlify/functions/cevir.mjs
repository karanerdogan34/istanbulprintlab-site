// Yönetim paneli için otomatik çeviri (Claude API). Anahtar yalnızca sunucuda: Netlify ortam değişkeni ANTHROPIC_API_KEY.
// - Yalnızca giriş yapmış site sahibi kullanabilir (yönetim oturum çerezi + aynı site + özel başlık).
// - Bir istekte tek dil ve en fazla 30 yazı; her çeviri denetlenir: sayılar, ₺, bağlantılar, **kalın** ve HTML etiketleri
//   Türkçesindekiyle aynı kalmalı. Denetimden geçmeyen yazı bir kez daha denenir; yine olmazsa hata döner (panel yayını durdurur).
import { OTURUM, cerezOku, coz, json } from '../lib/ortak.mjs';

const MODEL = 'claude-sonnet-5-5';
const DILLER = { en: 'English (UK)', ru: 'Russian', ar: 'Arabic (Modern Standard)', de: 'German', fr: 'French', es: 'Spanish (Spain)', it: 'Italian', ur: 'Urdu', fa: 'Persian (Farsi)' };
const SOZLUK = `Printing terms (Turkish -> meaning; use the standard trade term in the target language):
folyo = self-adhesive vinyl; folyo baskı = printed vinyl; folyo kesim / folyo yazı kesim = cut vinyl lettering; kumlama folyo = frosted (etched-glass) window film;
cam filmi = window film; one way vision = one way vision (perforated window film); sticker = sticker; etiket = label; rulo etiket = roll labels;
branda = PVC banner; mesh / mesh branda = mesh banner; kuşgözü = grommets (eyelets); foreks = foam PVC board (Forex); fotoblok = foam board (photo block);
dekupe = die-cut / contour-cut; ayaklı = freestanding; roll-up = roll-up banner; afiş = poster (paper poster for walls/streets); poster = poster (decor);
selefon / laminasyon = lamination; mat = matte; parlak = gloss; şeffaf = clear (transparent); kartvizit = business cards; davetiye = invitations;
duvar kağıdı = wallpaper; tabela = sign / signage; pirinç tabela = brass sign; yönlendirme tabelası = wayfinding sign; vitrin giydirme = shop window graphics;
şantiye paravanı = construction hoarding; fuar = trade fair / exhibition; DTF / UV DTF / sıcak DTF = keep "DTF", "UV DTF", "DTF heat transfer"; KDV = Turkish VAT; atölye = workshop;
Ready-made sign products: askı = holder / hanger fixed to a wall, NEVER a clothes hanger (kâğıt rulo askısı = wall paper roll holder; poster askısı = poster hanger); levha = sign plate;
yönlendirme levhası = directional sign; bayrak tabela = blade sign (projecting sign fixed to the facade, not a flag); ışıklı tabela = illuminated sign; asma tabela = hanging sign;
kaldırım tabelası = sidewalk sign; afiş standı = poster stand; pano = board (menu board, letter board); masaüstü = tabletop; masaüstü bilgi tenti = table talker tent; kart tutucu = card holder;
ürün etiketi (mıknatıslı) = magnetic counter sign; fiyat etiketi = pricing sign; set = set; toz boyalı = powder-coated.`;
const KURALLAR = `You translate short website texts of IstanbulPrintLab, a print shop in Kadıköy, Istanbul, from Turkish into {DIL}.
Rules:
- Natural, simple, polite business language a customer understands at once. Same meaning, no additions, no omissions, no marketing exaggeration.
- Keep EXACTLY as in the source: all digits and numbers, ₺, %, ×, units (cm, m, m², mm, gr), dates, phone numbers, e-mail and web addresses. Always write digits as 0-9, also in Arabic, Persian and Urdu; never spell a number out in words.
- Keep markup exactly: **bold** markers, [link text](address) — translate only the link text, never the address — and any HTML tags with their attributes.
- Keep bold parts, links and tags in the SAME ORDER as in the source, with text before/between/after them exactly where the source has text, so the translation splits into the same pieces as the source (rephrase the sentence if needed).
- Never translate brand and product names: IstanbulPrintLab, Oracal, 3M, Mimaki, GREENGUARD, WhatsApp, Google, Trendyol, Etsy, Instagram. Write place names (Kadıköy, İstanbul) as is customary in {DIL}.
- Keep {{...}} placeholders untouched.
${SOZLUK}
Answer ONLY with a JSON array of strings: the translations in the same order and the same count as the input array.`;

const SAYI = /\d+(?:[.,]\d+)*/g;
const ETIKET = /<\/?[a-z][^>]*>/gi;
const BAG = /\]\(([^)\s]+)\)/g;
// Farsça/Arapça/Urduca çeviride rakamlar yerel yazılırsa (۱۲, ١٢) 0-9'a çevrilir: sitedeki yazım budur ve sayı denetimi doğru çalışır.
const rakam = (t) => (typeof t === 'string' ? t.replace(/[\u06F0-\u06F9]/g, (c) => c.charCodeAt(0) - 0x06F0).replace(/[\u0660-\u0669]/g, (c) => c.charCodeAt(0) - 0x0660).replace(/(\d)\u066B(?=\d)/g, '$1,').replace(/(\d)\u066C(?=\d)/g, '$1.') : t);
const imza = (t) => ({
  s: (String(t).match(SAYI) || []).map((x) => x.replace(/[.,]/g, '')).sort().join('|'),
  e: (String(t).match(ETIKET) || []).map((x) => x.replace(/>.*$/, '').toLowerCase()).join('|'),
  b: [...String(t).matchAll(BAG)].map((m) => m[1]).sort().join('|'),
  k: (String(t).match(/\*\*/g) || []).length,
  y: (String(t).match(/\{\{[^}]*\}\}/g) || []).sort().join('|'),
});
// Derlemedeki gibi parçalara bölünür (yazı / kalın / bağlantı / etiket arası); parça sayısı aynı olmalı.
const parcaSayisi = (t) => String(t).split(/\*\*|\]\([^)\s]*\)|\[|<[^>]+>|\n/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
const uygun = (kaynak, ceviri) => {
  if (typeof ceviri !== 'string' || !ceviri.trim()) return false;
  if (parcaSayisi(kaynak) !== parcaSayisi(ceviri)) return false;
  const a = imza(kaynak), b = imza(ceviri);
  return a.s === b.s && a.e === b.e && a.b === b.b && a.k === b.k && a.y === b.y && !ceviri.includes('₺') === !String(kaynak).includes('₺');
};

// Sonnet 5.5 temperature/top_p kabul etmez (400 döner). between_tools: ön düşünme kapalı; kısa çeviri hızlı biter (27 Ara 2026).
async function claude(anahtar, dil, metinler) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': anahtar, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 8000, thinking: { type: 'between_tools' }, system: KURALLAR.replaceAll('{DIL}', DILLER[dil]), messages: [{ role: 'user', content: JSON.stringify(metinler) }] }),
  });
  if (!r.ok) { const t = await r.text(); let n = ''; try { n = JSON.parse(t).error.message || ''; } catch (_) {} throw Object.assign(new Error('Claude API ' + r.status + (/credit balance/i.test(n) ? ': API hesabında kredi kalmamış (console.anthropic.com → Billing).' : n ? ': ' + n.slice(0, 200) : '')), { durum: r.status }); }
  const j = await r.json();
  const metin = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim();
  const m = metin.match(/\[[\s\S]*\]/);
  const L = m ? JSON.parse(m[0]) : null;
  if (!Array.isArray(L) || L.length !== metinler.length) throw new Error('Çeviri biçimi beklenen gibi değil');
  return L.map(rakam);
}

export default async (req) => {
  const kaynak = req.headers.get('origin');
  if (req.method === 'GET') {   // panel: otomatik çeviri hazır mı? (anahtarın kendisi asla gönderilmez)
    const c = cerezOku(req, OTURUM);
    if (!c || !coz(c)) return json({ message: 'Giriş gerekli' }, 401);
    return json({ hazir: !!process.env.ANTHROPIC_API_KEY, model: MODEL }, 200, { 'Cache-Control': 'no-store' });
  }
  if (req.method !== 'POST' || !kaynak || kaynak !== new URL(req.url).origin || req.headers.get('x-yonetim') !== '1') return json({ message: 'İzin yok' }, 403);
  const cerez = cerezOku(req, OTURUM);
  if (!cerez || !coz(cerez)) return json({ message: 'Giriş gerekli' }, 401);
  const anahtar = process.env.ANTHROPIC_API_KEY;
  if (!anahtar) return json({ kod: 'anahtar_yok', message: 'Otomatik çeviri henüz bağlı değil.' }, 503);
  let g; try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  const dil = String(g.dil || ''); const M = g.metinler;
  if (!DILLER[dil] || !Array.isArray(M) || !M.length || M.length > 30 || M.some((x) => typeof x !== 'string' || !x.trim() || x.length > 4000) || M.join('').length > 24000) return json({ message: 'Geçersiz istek' }, 400);
  try {
    let L = await claude(anahtar, dil, M);
    const kotu = M.map((x, i) => (uygun(x, L[i]) ? -1 : i)).filter((i) => i >= 0);
    if (kotu.length) {                       // denetimden geçmeyenler bir kez daha
      const L2 = await claude(anahtar, dil, kotu.map((i) => M[i]));
      kotu.forEach((i, n) => { if (uygun(M[i], L2[n])) L[i] = L2[n]; });
    }
    const kalan = M.map((x, i) => (uygun(x, L[i]) ? -1 : i)).filter((i) => i >= 0);
    if (kalan.length) return json({ kod: 'denetim', message: 'Bazı çeviriler denetimden geçmedi (sayı, bağlantı ya da biçim farkı).', yazilar: kalan.map((i) => M[i]) }, 422);
    return json({ ceviriler: L }, 200, { 'Cache-Control': 'no-store' });
  } catch (e) {
    return json({ kod: 'hata', message: 'Çeviri yapılamadı: ' + e.message }, 502);
  }
};
