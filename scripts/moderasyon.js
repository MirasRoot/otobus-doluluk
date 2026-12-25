// Yerel inceleme: node scripts/moderasyon.js [liste | onayla ID | kaldir ID]
import { ayar } from '../src/ayar.js';
import { uygulamaDb } from '../src/db.js';

const db = uygulamaDb(ayar.veriKlasoru);
const [komut = 'liste', no] = process.argv.slice(2);
const DURUM = { onayla: 'onayli', kaldir: 'kaldirildi' };

if (komut === 'liste') {
  const l = db.prepare("SELECT id, tur, hat, kapino, metin, datetime(zaman / 1000, 'unixepoch', '+3 hours') AS saat FROM yorum WHERE durum = 'beklemede' ORDER BY zaman").all();
  if (l.length) console.table(l);
  else console.log('Bekleyen yorum yok.');
} else if (DURUM[komut] && /^\d+$/.test(no ?? '')) {
  const n = db.prepare('UPDATE yorum SET durum = ? WHERE id = ?').run(DURUM[komut], Number(no)).changes;
  console.log(n ? `${no}: ${DURUM[komut]}` : 'Yorum bulunamadı.');
} else {
  console.error('Kullanım: node scripts/moderasyon.js [liste | onayla ID | kaldir ID]');
  process.exitCode = 1;
}
db.close();
