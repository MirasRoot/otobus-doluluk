import { SAAT } from './ayar.js';

/** İETT konum servisine giden istek hakkı. Hak istekten önce ayrılır, hatada geri verilmez. */
export class Butce {
  constructor(db, { saatlik, duzenli }) {
    this.db = db;
    this.saatlik = saatlik;
    this.duzenli = duzenli;
    this.say = db.prepare('SELECT count(*) AS n FROM istek WHERE zaman > ?');
    this.ekle = db.prepare('INSERT INTO istek (zaman, uc) VALUES (?, ?)');
  }

  kullanilan(simdi = Date.now()) {
    return this.say.get(simdi - SAAT).n;
  }

  al(uc, { duzenli = false } = {}, simdi = Date.now()) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const izin = this.kullanilan(simdi) < (duzenli ? this.duzenli : this.saatlik);
      if (izin) this.ekle.run(simdi, uc);
      this.db.exec('COMMIT');
      return izin;
    } catch (hata) {
      this.db.exec('ROLLBACK');
      throw hata;
    }
  }
}
