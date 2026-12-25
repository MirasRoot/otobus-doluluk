// Aynı anda N farklı hat izlenirse ne olur? Sahte saat ve sahte araçlarla ölçer; İETT'ye istek atmaz.
// Durak sıraları veri/statik.json'dan gelir (sunucu en az bir kez açılmış olmalı).
// Kullanım: node scripts/benzetim.js [5,10,20,40]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ayar, DK, SAAT } from '../src/ayar.js';
import { uygulamaDb } from '../src/db.js';
import { Takip } from '../src/takip.js';
import { Butce } from '../src/butce.js';
import { Toplayici } from '../src/toplayici.js';

const statik = JSON.parse(readFileSync(join(ayar.veriKlasoru, 'statik.json'), 'utf8'));
// Gidiş ve dönüşü olan, orta ve uzun hatlar; araç her durakta 1,5 dk geçirir, uçta 5 dk bekler.
const hatlar = statik.hatlar.map((h) => h.kod).filter((h) => {
  const y = statik.duraklar[h];
  return y?.G && y?.D && y.G.duraklar.length >= 25 && y.D.duraklar.length >= 25;
});
const DURAK = 1.5 * DK, MOLA = 5 * DK, ARAC = 12, T0 = Date.UTC(2026, 0, 5, 5);

function yer(hat, no, simdi) {
  const { G, D } = statik.duraklar[hat];
  const g = (G.duraklar.length - 1) * DURAK, d = (D.duraklar.length - 1) * DURAK;
  const tur = g + d + 2 * MOLA;
  let t = (simdi - T0 + (no * tur) / ARAC) % tur;
  let yon = 'G';
  if (t >= g + MOLA) { t -= g + MOLA; yon = 'D'; }
  const l = statik.duraklar[hat][yon].duraklar;
  const x = Math.min(t / DURAK, l.length - 1), i = Math.min(Math.floor(x), l.length - 2), o = x - i;
  const yakin = Math.round(x);
  return {
    yon, durakKodu: l[yakin].kod, anaGuzergah: true, zaman: simdi - 5000,
    lat: l[i].lat + (l[i + 1].lat - l[i].lat) * o, lon: l[i].lon + (l[i + 1].lon - l[i].lon) * o,
  };
}
const satir = (hat, no, simdi) => ({ kapino: `${hat}/${no}`, ...yer(hat, no, simdi) });
const yuzdelik = (l, p) => (l.length ? l.toSorted((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))] : NaN);
const dk = (ms) => (ms / DK).toFixed(1);

async function dene(n, yeniAralik) {
  const izlenen = hatlar.filter((_, i) => i % Math.floor(hatlar.length / 200) === 0);
  const sabit = izlenen.slice(0, n), yeniler = izlenen.slice(n);
  let simdi = T0;
  const db = uygulamaDb(null);
  const takip = new Takip(db, statik.duraklar, ayar.tazelik);
  const tum = [...sabit, ...yeniler].flatMap((h) => Array.from({ length: ARAC }, (_, i) => [h, i]));
  const kaynak = {
    hat: async (h) => Array.from({ length: ARAC }, (_, i) => satir(h, i, simdi)),
    filo: async () => tum.map(([h, i]) => satir(h, i, simdi)),
  };
  const butce = new Butce(db, ayar.butce);
  const top = new Toplayici({ kaynak, butce, takip, tazelik: ayar.tazelik, saat: () => simdi });
  const o = { esleme: [], konum: [], gorunen: 0, toplam: 0, yanlisYon: 0, bosHat: 0, hatAni: 0, enCok: 0 };
  const bekleyen = new Map(), bekleme = [];
  let sira = 0;
  for (let s = 0; s < 4 * 3600; s += 5) {
    simdi = T0 + s * 1000;
    if (s % 20 === 0) for (const h of sabit) await top.izle(h, `k${h}`);
    // Yeni kullanıcı: hiç açılmamış bir hattı açar, ilk aracı görene kadar (en çok 15 dk) bakar.
    if (s >= 3600 && yeniAralik && s % yeniAralik === 0 && sira < yeniler.length) bekleyen.set(yeniler[sira++], simdi);
    if (s % 20 === 0) for (const [h, bas] of bekleyen) {
      await top.izle(h, `y${h}`);
      const geldi = takip.hatAraclari(h, simdi).araclar.length > 0;
      if (geldi || simdi - bas > 15 * DK) { bekleme.push(geldi ? simdi - bas : Infinity); bekleyen.delete(h); }
    }
    await top.adim();
    if (s >= 3600 && s % 60 === 0) {
      o.enCok = Math.max(o.enCok, butce.kullanilan(simdi));
      for (const h of sabit) {
        const { araclar } = takip.hatAraclari(h, simdi);
        o.esleme.push(simdi - (takip.hatZamani.get(h) ?? T0));
        o.hatAni++; o.toplam += ARAC; o.gorunen += araclar.length;
        if (!araclar.length) o.bosHat++;
        for (const a of araclar) {
          o.konum.push(simdi - a.zaman);
          if (yer(h, Number(a.kapino.split('/')[1]), simdi).yon !== a.yon) o.yanlisYon++;
        }
      }
    }
  }
  const y = (a, b) => `%${((100 * a) / b).toFixed(b > 5000 && a / b < 0.02 ? 2 : 0)}`;
  return {
    'hat': n, 'yeni hat/saat': yeniAralik ? 3600 / yeniAralik : 0,
    'eşleme yaşı ortanca/en çok (dk)': `${dk(yuzdelik(o.esleme, 0.5))} / ${dk(Math.max(...o.esleme.slice(0, 1e5)))}`,
    'konum yaşı ortanca/%95 (dk)': `${dk(yuzdelik(o.konum, 0.5))} / ${dk(yuzdelik(o.konum, 0.95))}`,
    'görünen araç': y(o.gorunen, o.toplam), 'araçsız hat anı': y(o.bosHat, o.hatAni), 'yanlış yön': y(o.yanlisYon, o.gorunen),
    'yeni hat: hemen açılan': bekleme.length ? y(bekleme.filter((b) => b < 20_000).length, bekleme.length) : '-',
    'yeni hat: %95 bekleme (dk)': !bekleme.length ? '-' : Number.isFinite(yuzdelik(bekleme, 0.95)) ? dk(yuzdelik(bekleme, 0.95)) : '15+',
    'saatte en çok istek': o.enCok,
  };
}

const sayilar = (process.argv[2] ?? '5,10,15,20,30,40').split(',').map(Number);
const sonuc = [];
for (const n of sayilar) for (const yeni of [0, 300, 120]) sonuc.push(await dene(n, yeni));
for (const s of sonuc) console.log(Object.entries(s).map(([k, v]) => `${k}: ${v}`).join(' | '));
