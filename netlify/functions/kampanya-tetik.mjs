// Kampanya başlangıç ve bitiş günlerinde siteyi yeniden derler (Türkiye saatiyle her gün 00:05).
// Fiyat hesaplayıcısı ve kartla ödeme tarihe göre zaten kendiliğinden doğru çalışır; sayfadaki küçük betik de görünümü
// o güne göre değiştirir. Bu tetik yalnızca Google'ın gördüğü sayfa ve yapısal verinin de aynı gün güncellenmesi içindir.
// Netlify'da KAMPANYA_BUILD_HOOK (derleme kancası adresi) tanımlı değilse hiçbir şey yapmaz.
import { REPO } from '../lib/ortak.mjs';

export const config = { schedule: '5 21 * * *' };

const gun = (fark = 0) => new Date(Date.now() + 3 * 3600 * 1000 + fark * 86400000).toISOString().slice(0, 10);

export default async () => {
  const kanca = process.env.KAMPANYA_BUILD_HOOK;
  if (!kanca) return new Response('kanca yok');
  let F;
  try { const r = await fetch(`https://raw.githubusercontent.com/${REPO}/main/siparis/src/fiyatlar.json`, { cache: 'no-store' }); F = await r.json(); }
  catch (_) { return new Response('fiyatlar okunamadı', { status: 502 }); }
  const bugun = gun(), dun = gun(-1);
  const gerek = Object.values(F.urunler || {}).some((u) => u && u.kampanya && (u.kampanya.baslangic === bugun || u.kampanya.bitis === dun));
  if (!gerek) return new Response('gerek yok');
  const r = await fetch(kanca, { method: 'POST' });
  return new Response('derleme istendi: ' + r.status);
};
