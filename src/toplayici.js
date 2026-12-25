const IZLEME_SINIRI = 4;

/** İETT'den ne zaman, neyin çekileceğine karar verir. Kimse bakmıyorsa istek atmaz. */
export class Toplayici {
  constructor({ kaynak, butce, takip, tazelik, duzenliAralik, saat = Date.now, uyar = console.error }) {
    Object.assign(this, { kaynak, butce, takip, tazelik, duzenliAralik, saat, uyar });
    this.izlenen = new Map();
    this.suren = new Map();
    this.filoZamani = 0;
    this.sonDuzenli = 0;
    this.ariza = new Map();
    this.ardArda = new Set();
    this.genelBekle = 0;
  }

  /** Geri çekilme hat başınadır; arada başarı olmadan üç farklı uç hata verirse servis kapalı sayılır. */
  bekliyor(anahtar) {
    return this.saat() < Math.max(this.genelBekle, this.ariza.get(anahtar)?.bitis ?? 0);
  }

  #cek(anahtar, duzenli, is, izin) {
    if (this.suren.has(anahtar)) return this.suren.get(anahtar);
    if (this.bekliyor(anahtar)) return Promise.resolve('servis');
    // Kişisel hak yalnız istek gerçekten gidecekse harcanır.
    if (izin && (this.butce.dolu(duzenli, this.saat()) || !izin())) return Promise.resolve('sinir');
    if (!this.butce.al(anahtar, duzenli, this.saat())) return Promise.resolve('sinir');
    const soz = is().then(
      (sonuc) => { this.ariza.delete(anahtar); this.ardArda.clear(); return sonuc ?? 'tamam'; },
      (hata) => {
        const sayi = (this.ariza.get(anahtar)?.sayi ?? 0) + 1;
        this.ariza.set(anahtar, { sayi, bitis: this.saat() + Math.min(20, 2 ** (sayi - 1)) * 30_000 });
        if (this.ardArda.add(anahtar).size >= 3) this.genelBekle = this.saat() + Math.min(10, this.ardArda.size - 2) * 30_000;
        this.uyar(`${anahtar}: ${hata.message}`);
        return 'servis';
      },
    ).finally(() => this.suren.delete(anahtar));
    this.suren.set(anahtar, soz);
    return soz;
  }

  hatCek(hat, duzenli = false, izin = null) {
    return this.#cek(`hat:${hat}`, duzenli, async () => {
      const liste = await this.kaynak.hat(hat);
      // Şüpheli boş yanıt yalnız bu hattı ilgilendirir; öbür hatlar beklemeye alınmaz.
      return this.takip.hatGeldi(hat, liste, this.saat()) ? 'tamam' : 'servis';
    }, izin);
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

  #izleyenEkle(hat, kim) {
    const simdi = this.saat();
    if (!this.izlenen.has(hat)) this.izlenen.set(hat, new Map());
    this.izlenen.get(hat).set(kim, simdi);
    // Bir bağlantı en çok birkaç hattı canlı tutar; en eskisi düşer.
    const bakilan = [...this.izlenen].filter(([, k]) => k.has(kim)).sort((a, b) => b[1].get(kim) - a[1].get(kim));
    for (const [h, k] of bakilan.slice(IZLEME_SINIRI)) { k.delete(kim); if (!k.size) this.izlenen.delete(h); }
  }

  #izleyenSupur() {
    const simdi = this.saat();
    for (const [h, k] of this.izlenen) {
      for (const [kim, z] of k) if (simdi - z > this.tazelik.izleyici) k.delete(kim);
      if (!k.size) this.izlenen.delete(h);
    }
  }

  /** Bir kullanıcı hatta bakıyor. Veri yoksa ya da bayatsa hemen çeker; sonucu döndürür. */
  async izle(hat, kim = '', izin = null) {
    this.#izleyenSupur();
    const izleniyordu = this.izlenen.has(hat);
    const z = this.takip.hatZamani.get(hat) ?? 0;
    const konumYasi = this.saat() - Math.max(z, this.filoZamani);
    // İzlenen hattı düzenli yenileme taze tutar; yeni açılanda konumun yaşına da bakılır.
    if (this.hatYeni(hat) && (izleniyordu || konumYasi <= this.tazelik.filo)) {
      this.#izleyenEkle(hat, kim);
      return 'tamam';
    }
    const sonuc = await this.hatCek(hat, false, izin);
    if (sonuc !== 'sinir' || izleniyordu || this.hatYeni(hat) || this.butce.dolu(false, this.saat())) this.#izleyenEkle(hat, kim);
    return sonuc === 'sinir' && this.hatYeni(hat) ? 'tamam' : sonuc;
  }

  /** Düzenli yenilemede sıradaki iş; yoksa null. */
  siradaki() {
    const simdi = this.saat();
    this.#izleyenSupur();
    if (!this.izlenen.size || simdi - this.sonDuzenli < this.duzenliAralik) return null;
    const yas = (h) => simdi - (this.takip.hatZamani.get(h) ?? 0);
    const eski = [...this.izlenen.keys()].filter((h) => !this.bekliyor(`hat:${h}`)).sort((a, b) => yas(b) - yas(a))[0];
    // Tek hat izleniyorsa hat ucu hem konumu hem eşlemeyi verir; filoya gerek yok.
    if (this.izlenen.size === 1) return eski && yas(eski) >= this.tazelik.tekHat ? eski : null;
    if (simdi - this.filoZamani >= this.tazelik.filo && !this.bekliyor('filo')) return 'filo';
    return eski && yas(eski) >= 5 * 60_000 ? eski : null;
  }

  async adim() {
    this.takip.supur(this.saat());
    const is = this.siradaki();
    if (!is) return;
    this.sonDuzenli = this.saat();
    await (is === 'filo' ? this.filoCek() : this.hatCek(is, true));
  }
}
