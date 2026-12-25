import { SAAT } from './ayar.js';

/**
 * İETT konum servisine giden istek hakkı. Hak istekten önce ayrılır, hatada geri verilmez.
 * İki kullanım vardır: düzenli yenileme (izlenen hatlar ve filo) ve talep (yeni açılan hat).
 */
export class Butce {
  constructor(db, { saatlik, talep, talepAyrilan }) {
    this.db = db;
    this.saatlik = saatlik;
    this.talep = talep;
    this.talepAyrilan = talepAyrilan;
    this.say = db.prepare('SELECT count(*) AS n, coalesce(sum(duzenli), 0) AS d FROM istek WHERE zaman > ?');
    this.ekle = db.prepare('INSERT INTO istek (zaman, uc, duzenli) VALUES (?, ?, ?)');
  }

  kullanilan(simdi = Date.now()) {
    return this.say.get(simdi - SAAT).n;
  }

  dolu(duzenli = false, simdi = Date.now()) {
    const { n, d } = this.say.get(simdi - SAAT);
    return n >= this.saatlik || (duzenli ? d >= this.duzenliPay(n - d) : n - d >= this.talep);
  }

  duzenliPay(talepKullanilan) {
    return this.saatlik - Math.max(this.talepAyrilan, talepKullanilan);
  }

  /** Düzenli yenilemenin hakkını saate eşit yayan aralık (ms). */
  duzenliAralik(simdi = Date.now()) {
    const { n, d } = this.say.get(simdi - SAAT);
    return SAAT / this.duzenliPay(n - d);
  }

  al(uc, duzenli = false, simdi = Date.now()) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const izin = !this.dolu(duzenli, simdi);
      if (izin) this.ekle.run(simdi, uc, duzenli ? 1 : 0);
      this.db.exec('COMMIT');
      return izin;
    } catch (hata) {
      this.db.exec('ROLLBACK');
      throw hata;
    }
  }
}
