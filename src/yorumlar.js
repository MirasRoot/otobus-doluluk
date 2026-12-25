import { gunSonu } from './zaman.js';
import { SAAT, GUN } from './ayar.js';

export const TURLER = new Set(['sefer', 'arac', 'hat']);
const ALAN = 'id, tur, metin, durak, zaman, onay';

/** Yorum ve doluluk kayıtları. IP bu sınıfa hiç girmez. */
export class Yorumlar {
  constructor(db, omur) {
    this.db = db;
    this.omur = omur;
    const gorunur = "durum IN ('yayinda', 'onayli') AND biter > ?";
    this.s = {
      ekle: db.prepare('INSERT INTO yorum (tur, hat, yon, kapino, sefer, durak, metin, zaman, biter, durum) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
      al: db.prepare(`SELECT * FROM yorum WHERE id = ? AND ${gorunur}`),
      sefer: db.prepare(`SELECT ${ALAN} FROM yorum WHERE tur = 'sefer' AND sefer = ? AND ${gorunur} ORDER BY zaman DESC LIMIT 30`),
      arac: db.prepare(`SELECT ${ALAN} FROM yorum WHERE tur = 'arac' AND kapino = ? AND ${gorunur} ORDER BY zaman DESC LIMIT 30`),
      hat: db.prepare(`SELECT ${ALAN} FROM yorum WHERE tur = 'hat' AND hat = ? AND ${gorunur} ORDER BY onay DESC, zaman DESC LIMIT 50`),
      aynisi: db.prepare(`SELECT 1 FROM yorum WHERE tur = ? AND hat = ? AND kapino IS ? AND sefer IS ? AND metin = ? AND biter > ?`),
      onayla: db.prepare('UPDATE yorum SET onay = onay + 1, biter = max(biter, ?) WHERE id = ?'),
      gizle: db.prepare("UPDATE yorum SET durum = 'beklemede' WHERE id = ? AND durum = 'yayinda'"),
      dolulukDegis: db.prepare('UPDATE doluluk SET seviye = ?, durak = ?, zaman = ? WHERE id = ?'),
      dolulukEkle: db.prepare('INSERT INTO doluluk (sefer, seviye, durak, zaman) VALUES (?, ?, ?, ?)'),
      doluluk: db.prepare('SELECT seviye, durak, zaman FROM doluluk WHERE sefer = ? AND zaman > ? ORDER BY zaman DESC, id DESC LIMIT 20'),
    };
  }

  bitis(tur, simdi) {
    if (tur === 'sefer') return simdi + this.omur.sefer;
    // Gece yarısına doğru yazılan araç yorumu birkaç dakikada sönmesin.
    if (tur === 'arac') return gunSonu(simdi + 3 * SAAT);
    return simdi + this.omur.hat;
  }

  ekle({ tur, hat, arac, durak, metin, durum }, simdi) {
    const kapino = tur === 'hat' ? null : arac.kapino;
    const sefer = tur === 'sefer' ? arac.sefer : null;
    if (this.s.aynisi.get(tur, hat, kapino, sefer, metin, simdi)) return null;
    return Number(this.s.ekle.run(tur, hat, arac?.yon ?? null, kapino, sefer, durak, metin, simdi, this.bitis(tur, simdi), durum).lastInsertRowid);
  }

  al(id, simdi) {
    return this.s.al.get(id, simdi) ?? null;
  }

  onayla(y, simdi) {
    const uzat = y.tur === 'arac' ? gunSonu(simdi + GUN) : y.tur === 'hat' ? simdi + this.omur.hat : y.biter;
    this.s.onayla.run(uzat, y.id);
  }

  gizle(id) {
    return this.s.gizle.run(id).changes > 0;
  }

  dolulukEkle(sefer, seviye, durak, simdi) {
    return Number(this.s.dolulukEkle.run(sefer, seviye, durak, simdi).lastInsertRowid);
  }

  dolulukDegis(id, seviye, durak, simdi) {
    this.s.dolulukDegis.run(seviye, durak, simdi, id);
  }

  doluluk(sefer, simdi) {
    const l = this.s.doluluk.all(sefer, simdi - this.omur.dolulukEski);
    if (!l.length) return null;
    const taze = l.filter((d) => simdi - d.zaman <= this.omur.doluluk);
    const temel = taze.length ? taze : [l[0]];
    return {
      // Ortanca: birkaç uç bildirim sonucu sürüklemesin.
      seviye: temel.map((d) => d.seviye).sort()[Math.floor((temel.length - 1) / 2)],
      zaman: l[0].zaman, durak: l[0].durak, adet: temel.length, eski: !taze.length,
    };
  }

  aracYorumlari(a, simdi) {
    return { sefer: this.s.sefer.all(a.sefer, simdi), arac: this.s.arac.all(a.kapino, simdi) };
  }

  hatYorumlari(hat, simdi) {
    return this.s.hat.all(hat, simdi);
  }
}
