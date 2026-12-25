import { GUN, DK } from './ayar.js';

// Türkiye yıl boyu UTC+3.
const FARK = 3 * 60 * DK;

export function gunBasi(ms) {
  return Math.floor((ms + FARK) / GUN) * GUN - FARK;
}

export const gunSonu = (ms) => gunBasi(ms) + GUN;

/** Hat ucu: "2026-12-25 15:25:56" */
export function tamZaman(metin) {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(metin || '');
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - FARK : null;
}

/** Filo ucu yalnız saat verir. Gelecekte görünen saat dünden kalmadır. */
export function saatZamani(metin, simdi) {
  const m = /^(\d\d):(\d\d):(\d\d)$/.exec(metin || '');
  if (!m) return null;
  const z = gunBasi(simdi) + (+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1000;
  return z > simdi + 2 * DK ? z - GUN : z;
}
