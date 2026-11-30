// Netlify "deploy-succeeded" olayı: her başarılı yayından sonra değişen sayfalar IndexNow ile Bing, Yandex ve diğer
// arama motorlarına bildirilir (derleme, değişen adresleri /indexnow/degisen.json dosyasına yazar).
const ANAHTAR = '1eb965d08360cfe762355a4a83f26749';
const SITE = 'https://www.istanbulprintlab.com';

export default async (req) => {
  try {
    const olay = await req.json().catch(() => ({}));
    const yayin = olay && olay.payload;
    if (yayin && yayin.context && yayin.context !== 'production') return new Response('önizleme, bildirilmedi');
    const r = await fetch(SITE + '/indexnow/degisen.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return new Response('liste yok');
    const L = (await r.json()).filter((u) => typeof u === 'string' && u.startsWith(SITE + '/')).slice(0, 10000);
    if (!L.length) return new Response('değişen sayfa yok');
    const c = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: 'www.istanbulprintlab.com', key: ANAHTAR, keyLocation: SITE + '/' + ANAHTAR + '.txt', urlList: L }),
    });
    return new Response('IndexNow: ' + L.length + ' adres, yanıt ' + c.status);
  } catch (e) { return new Response('IndexNow hatası: ' + e.message, { status: 500 }); }
};
