import { mkdirSync } from 'node:fs';
import { ayar, SAAT } from './ayar.js';
import { uygulamaDb, kayitDb, temizle } from './db.js';
import { Butce } from './butce.js';
import { Takip } from './takip.js';
import { Toplayici } from './toplayici.js';
import { Yorumlar } from './yorumlar.js';
import { iett } from './iett.js';
import { statikYukle } from './statik.js';
import { sunucuKur } from './sunucu.js';

if (ayar.adres !== '127.0.0.1') throw new Error('Bu sürüm yalnız yerelde çalışır; canlıya alma ayrı bir karardır.');

mkdirSync(ayar.veriKlasoru, { recursive: true, mode: 0o700 });
const db = uygulamaDb(ayar.veriKlasoru);
const kayit = kayitDb(ayar.veriKlasoru);
temizle(db, kayit, ayar);

console.log('Hat ve durak listesi hazırlanıyor (ilk seferde yarım dakika sürebilir)...');
const statik = await statikYukle(ayar.veriKlasoru, iett);
const takip = new Takip(db, statik.duraklar, ayar.tazelik);
takip.yukle(Date.now());
const toplayici = new Toplayici({
  kaynak: iett, butce: new Butce(db, ayar.butce), takip, tazelik: ayar.tazelik,
});
const sunucu = sunucuKur({ ayar, statik, kayit, takip, toplayici, yorumlar: new Yorumlar(db, ayar.omur) });

const saatler = [
  setInterval(() => toplayici.adim().catch((h) => console.error(`yenileme: ${h.message}`)), 5000),
  setInterval(() => temizle(db, kayit, ayar), 6 * SAAT),
];
sunucu.on('error', (h) => {
  console.error(h.code === 'EADDRINUSE' ? `${ayar.port} numaralı kapı başka bir program tarafından kullanılıyor.` : h.message);
  process.exit(1);
});
sunucu.listen(ayar.port, ayar.adres, () => console.log(`Hazır: http://127.0.0.1:${ayar.port} (${statik.hatlar.length} hat)`));

for (const s of ['SIGINT', 'SIGTERM'])
  process.on(s, () => {
    saatler.forEach(clearInterval);
    sunucu.close(() => { db.close(); kayit.close(); process.exit(0); });
    sunucu.closeAllConnections();
  });
