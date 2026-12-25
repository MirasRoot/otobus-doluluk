/** İETT'den ne zaman, neyin çekileceğine karar verir. Kimse bakmıyorsa istek atmaz. */
export class Toplayici {
  constructor({ kaynak, butce, takip, tazelik, duzenliAralik, saat = Date.now, uyar = console.error }) {
    Object.assign(this, { kaynak, butce, takip, tazelik, duzenliAralik, saat, uyar });
    this.izlenen = new Map();
    this.suren = new Map();
    this.filoZamani = 0;
    this.sonDuzenli = 0;
    this.hataSayisi = 0;
    this.bekleBitis = 0;
  }

  #cek(anahtar, duzenli, is) {
    if (this.suren.has(anahtar)) return this.suren.get(anahtar);
    if (this.saat() < this.bekleBitis) return Promise.resolve('servis');
    if (!this.butce.al(anahtar, { duzenli }, this.saat())) return Promise.resolve('sinir');
    const soz = is().then(
      () => { this.hataSayisi = 0; return 'tamam'; },
      (hata) => {
        this.hataSayisi++;
        this.bekleBitis = this.saat() + Math.min(10, 2 ** (this.hataSayisi - 1)) * 30_000;
        this.uyar(`${anahtar}: ${hata.message}`);
        return 'servis';
      },
    ).finally(() => this.suren.delete(anahtar));
    this.suren.set(anahtar, soz);
    return soz;
  }

  hatCek(hat, duzenli = false) {
    return this.#cek(`hat:${hat}`, duzenli, async () => {
      const liste = await this.kaynak.hat(hat);
      if (!this.takip.hatGeldi(hat, liste, this.saat())) throw new Error('beklenmedik boş yanıt');
    });
  }

  filoCek() {
    return this.#cek('filo', true, async () => {
      const liste = await this.kaynak.filo(this.saat());
      if (liste.length < 100) throw new Error('filo eksik geldi');
      this.takip.filoGeldi(liste, this.saat());
      this.filoZamani = this.saat();
    });
  }

  hatYeni(hat) {
    return this.saat() - (this.takip.hatZamani.get(hat) ?? 0) <= this.tazelik.esleme;
  }

  /** Bir kullanıcı hatta bakıyor. Eşleme yoksa hemen çeker; sonucu döndürür. */
  async izle(hat, cekebilir = true) {
    this.izlenen.set(hat, this.saat());
    if (this.hatYeni(hat)) return 'tamam';
    return cekebilir ? this.hatCek(hat) : 'sinir';
  }

  /** Düzenli yenilemede sıradaki iş; yoksa null. */
  siradaki() {
    const simdi = this.saat();
    for (const [h, z] of this.izlenen) if (simdi - z > this.tazelik.izleyici) this.izlenen.delete(h);
    if (!this.izlenen.size || simdi - this.sonDuzenli < this.duzenliAralik) return null;
    const yas = (h) => simdi - (this.takip.hatZamani.get(h) ?? 0);
    const eski = [...this.izlenen.keys()].sort((a, b) => yas(b) - yas(a))[0];
    // Tek hat izleniyorsa hat ucu hem konumu hem eşlemeyi verir; filoya gerek yok.
    if (this.izlenen.size === 1) return yas(eski) >= this.tazelik.tekHat ? eski : null;
    if (simdi - this.filoZamani >= this.tazelik.filo) return 'filo';
    return yas(eski) >= 5 * 60_000 ? eski : null;
  }

  async adim() {
    this.takip.supur(this.saat());
    const is = this.siradaki();
    if (!is) return;
    this.sonDuzenli = this.saat();
    await (is === 'filo' ? this.filoCek() : this.hatCek(is, true));
  }
}
