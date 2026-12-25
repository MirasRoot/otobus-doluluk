import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { GUN } from './ayar.js';

/** Hat listesi ve durak sıraları: günde bir istek, diskte önbellek. */
export async function statikYukle(klasor, kaynak, simdi = Date.now()) {
  const dosya = join(klasor, 'statik.json');
  let eski = null;
  try { eski = JSON.parse(readFileSync(dosya, 'utf8')); } catch { /* ilk çalıştırma */ }
  if (eski && simdi - eski.zaman < GUN) return eski;
  try {
    const [hatlar, duraklar] = await Promise.all([kaynak.hatlar(), kaynak.duraklar()]);
    if (hatlar.length < 100 || Object.keys(duraklar).length < 100) throw new Error('statik veri eksik geldi');
    const yeni = { zaman: simdi, hatlar, duraklar };
    writeFileSync(dosya + '.yeni', JSON.stringify(yeni));
    renameSync(dosya + '.yeni', dosya);
    return yeni;
  } catch (hata) {
    if (eski) return eski;
    throw hata;
  }
}
