const IZLEME_SINIRI = 4;

/** İETT'den ne zaman, neyin çekileceğine karar verir. Kimse bakmıyorsa istek atmaz. */
export class Toplayici {
  constructor({ kaynak, butce, takip, tazelik, saat = Date.now, uyar = console.error }) {
    Object.assign(this, { kaynak, butce, takip, tazelik, saat, uyar });
    this.izlenen = new Map();
    this.suren = new Map();
    this.filoZamani = 0;
    this.sonDuzenli = 0;
    this.ariza = new Map();
    this.sonDeneme = new Map();
    this.ardArda = new Set();
    this.genelBekle = 0;
    this.adimSuruyor = false;
  }

  /** Geri çekilme hat başınadır; arada başarı olmadan üç farklı uç hata verirse servis kapalı sayılır. */
  bekliyor(anahtar) {
    return this.saat() < Math.max(this.genelBekle, this.ariza.get(anahtar)?.bitis ?? 0);
  }

  #cek(anahtar, duzenli, is, izin) {
    if (this.suren.has(anahtar)) return this.suren.get(anahtar);
    if (this.bekliyor(anahtar)) return Promise.resolve('servis');
    // Kişisel hak yalnız istek gerçekten gidecekse harcanır.
    if (!duzenli && this.#yenilemeGecikti()) return Promise.resolve('sinir');
    if (izin && this.butce.dolu(duzenli, this.saat())) return Promise.resolve('sinir');
    if (izin && !izin()) return Promise.resolve('kisisel');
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

  /** Haklar tükenirken boşalan yeri hep yeni hatlar kapmasın: yenileme geciktiyse sıra onundur. */
  #yenilemeGecikti() {
    const simdi = this.saat();
    return this.izlenen.size > 1 && this.butce.kullanilan(simdi) >= this.butce.saatlik - 2
      && simdi - this.sonDuzenli > 1.5 * this.butce.duzenliAralik(simdi);
  }

  hatCek(hat, duzenli = false, izin = null) {
    return this.#cek(`hat:${hat}`, duzenli, async () => {
      this.sonDeneme.set(hat, this.saat());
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

  /** Bu hat için İETT'den en son ne zaman konum geldi? Hiç gelmediyse null. */
  sonKonum(hat) {
    const z = this.takip.hatZamani.get(hat);
    return z ? Math.max(z, this.filoZamani) : null;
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
    const konumYasi = this.saat() - (this.sonKonum(hat) ?? 0);
    // İzlenen hattı düzenli yenileme taze tutar, yeni hatların hakkını harcamaz.
    if (izleniyordu && z) {
      this.#izleyenEkle(hat, kim);
      return this.bekliyor(`hat:${hat}`) && !this.hatYeni(hat) ? 'servis' : 'tamam';
    }
    if (this.hatYeni(hat) && konumYasi <= this.tazelik.filo) {
      this.#izleyenEkle(hat, kim);
      return 'tamam';
    }
    const sonuc = await this.hatCek(hat, false, izin);
    // Sınıra takılan hat sıraya girer: düzenli yenileme hiç verisi olmayanı en öne alır.
    if (sonuc !== 'kisisel' || izleniyordu) this.#izleyenEkle(hat, kim);
    return sonuc;
  }

  /** Düzenli yenilemede sıradaki iş; yoksa null. */
  siradaki() {
    const simdi = this.saat();
    this.#izleyenSupur();
    if (!this.izlenen.size || simdi - this.sonDuzenli < this.butce.duzenliAralik(simdi)) return null;
    // Son denemeye bakılır: hep hata veren hat her seferinde öne geçip sağlamları aç bırakmasın.
    const yas = (h) => simdi - Math.max(this.takip.hatZamani.get(h) ?? 0, this.sonDeneme.get(h) ?? 0);
    // Son yenilemeden beri aracı dönüşe geçen hat öne alınır: hepsi geçtiyse 10 dk daha eski sayılır.
    const oncelik = (h) => yas(h) + 10 * 60_000 * this.takip.donenOrani(h);
    const enAz = this.izlenen.size === 1 ? this.tazelik.tekHat : 3 * 60_000;
    const eski = [...this.izlenen.keys()].filter((h) => !this.bekliyor(`hat:${h}`) && yas(h) >= enAz)
      .map((h) => [oncelik(h), h]).sort((a, b) => b[0] - a[0])[0]?.[1];
    // Tek hat izleniyorsa hat ucu hem konumu hem eşlemeyi verir; filoya gerek yok.
    if (this.izlenen.size === 1) return eski ?? null;
    const filoAraligi = this.izlenen.size > 10 ? this.tazelik.filoKalabalik : this.tazelik.filo;
    if (simdi - this.filoZamani >= filoAraligi && !this.bekliyor('filo')) return 'filo';
    return eski ?? null;
  }

  async adim() {
    this.takip.supur(this.saat());
    if (this.adimSuruyor) return;
    const is = this.siradaki();
    if (!is) return;
    this.adimSuruyor = true;
    try {
      const bas = this.saat();
      const sonuc = await (is === 'filo' ? this.filoCek() : this.hatCek(is, true));
      if (sonuc !== 'sinir') this.sonDuzenli = bas;
    } finally { this.adimSuruyor = false; }
  }
}
