// Yönetim: siparişin aşamasını işaretler (yalnız işletmenin kendi takibi içindir; müşteriye hiçbir mesaj gitmez).
//   POST { no, asama: '' | 'hazirlaniyor' | 'kargoda' | 'teslim', kargo?: 'firma ve takip no' }
import { OTURUM, cerezOku, coz, json } from '../lib/ortak.mjs';
import { talepGuncelle, NO_DESENI } from '../lib/talep.mjs';

const ASAMALAR = ['', 'hazirlaniyor', 'kargoda', 'teslim'];

export default async (req) => {
  const kaynak = req.headers.get('origin');
  if (req.method !== 'POST' || !kaynak || kaynak !== new URL(req.url).origin || req.headers.get('x-yonetim') !== '1') return json({ message: 'İzin yok' }, 403);
  const cerez = cerezOku(req, OTURUM);
  if (!cerez || !coz(cerez)) return json({ message: 'Önce yönetim uygulamasına giriş yapın.' }, 401);
  let g;
  try { g = await req.json(); } catch (_) { return json({ message: 'Geçersiz istek' }, 400); }
  const no = String((g && g.no) || ''), asama = String((g && g.asama) || '');
  if (!NO_DESENI.test(no) || !ASAMALAR.includes(asama)) return json({ message: 'Geçersiz istek' }, 400);
  const kargo = String((g && g.kargo) || '').replace(/[<>\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  try {
    // Kargo bilgisi verilmediyse eskisi korunur; işaret kaldırılınca bilgi de silinir.
    const k = await talepGuncelle(no, (e) => ({ ...e, asama: asama ? { ad: asama, zaman: new Date().toISOString(), kargo: g.kargo === undefined ? (e.asama && e.asama.kargo) || '' : kargo } : null }));
    if (!k) return json({ message: 'Sipariş bulunamadı.' }, 404);
    return json({ tamam: true, asama: k.asama });
  } catch (e) {
    console.error('Aşama yazılamadı:', no, e && e.message);
    return json({ message: 'Kaydedilemedi, biraz sonra tekrar deneyin.' }, 503);
  }
};
