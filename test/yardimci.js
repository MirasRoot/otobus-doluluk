import { uygulamaDb, kayitDb } from '../src/db.js';
import { ayar } from '../src/ayar.js';
import { Takip } from '../src/takip.js';
import { Butce } from '../src/butce.js';
import { Toplayici } from '../src/toplayici.js';
import { Yorumlar } from '../src/yorumlar.js';
import { sunucuKur } from '../src/sunucu.js';

export const T0 = Date.UTC(2026, 11, 25, 12, 0, 0); // İstanbul 15:00
const dizi = (on, n, ters) => Array.from({ length: n }, (_, i) => ({
  kod: `${on}${i}`, ad: `DURAK ${on}${i}`, lat: 41, lon: 29 + 0.005 * (ters ? n - 1 - i : i),
}));
export const duraklar = {
  T1: { G: { ad: 'DOĞU', duraklar: dizi('g', 20) }, D: { ad: 'BATI', duraklar: dizi('d', 20, true) } },
  T2: { G: { ad: 'DOĞU', duraklar: dizi('g', 20) } },
};
export const yerde = (yon, sira, hat = 'T1') => {
  const { lat, lon } = duraklar[hat][yon].duraklar[sira];
  return { lat, lon };
};
export const kayitSatiri = (kapino, yon, sira, zaman, ek = {}) => ({ kapino, ...yerde(yon, sira), zaman, yon, anaGuzergah: true, durakKodu: null, ...ek });

export function kur(ek = {}) {
  const saat = { simdi: T0 };
  const db = uygulamaDb(null);
  const kayit = kayitDb(null);
  const takip = new Takip(db, duraklar, ayar.tazelik);
  const veri = { hat: {}, filo: [], cagri: [] };
  const kaynak = {
    hat: async (h) => { veri.cagri.push(h); if (veri.hata) throw new Error('kapalı'); return veri.hat[h] ?? []; },
    filo: async () => { veri.cagri.push('filo'); return veri.filo; },
  };
  const butce = new Butce(db, ek.butce ?? ayar.butce);
  const toplayici = new Toplayici({ kaynak, butce, takip, tazelik: ayar.tazelik, duzenliAralik: ayar.butce.duzenliAralik, saat: () => saat.simdi, uyar: () => {} });
  const yorumlar = new Yorumlar(db, ayar.omur);
  return { saat, db, kayit, takip, veri, butce, toplayici, yorumlar };
}

export async function sunucuAc(o, ayarEk = {}) {
  const statik = { hatlar: [{ kod: 'T1', ad: 'BATI - DOĞU' }, { kod: 'T2', ad: 'HALKA' }], duraklar };
  const a = { ...ayar, ...ayarEk };
  const s = sunucuKur({ ...o, ayar: a, statik, saat: () => o.saat.simdi, uyar: (m) => { throw new Error(m); } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  a.port = s.address().port;
  await new Promise((r) => s.close(r));
  const s2 = sunucuKur({ ...o, ayar: a, statik, saat: () => o.saat.simdi, uyar: (m) => { throw new Error(m); } });
  await new Promise((r) => s2.listen(a.port, '127.0.0.1', r));
  const kok = `http://127.0.0.1:${a.port}`;
  const iste = async (yol, govde, basliklar = {}) => {
    const y = await fetch(kok + yol, govde === undefined ? { headers: basliklar } : {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...basliklar }, body: typeof govde === 'string' ? govde : JSON.stringify(govde),
    });
    const metin = await y.text();
    let v = null;
    try { v = JSON.parse(metin); } catch { /* sayfa */ }
    return { kod: y.status, v, metin, basliklar: y.headers, cerez: (y.headers.get('set-cookie') ?? '').split(';')[0] };
  };
  return { iste, kok, port: a.port, kapat: () => new Promise((r) => { s2.close(r); s2.closeAllConnections(); }) };
}
