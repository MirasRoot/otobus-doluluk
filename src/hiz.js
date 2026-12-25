/** Bellekte kayan pencere. Anahtarlar diske yazılmaz. */
export class HizSiniri {
  constructor(adet, sure) {
    this.adet = adet;
    this.sure = sure;
    this.kayit = new Map();
  }

  /** Hak var mı? Harcamaz. */
  var(anahtar, simdi = Date.now()) {
    return (this.kayit.get(anahtar) ?? []).filter((z) => simdi - z < this.sure).length < this.adet;
  }

  al(anahtar, simdi = Date.now()) {
    const l = (this.kayit.get(anahtar) ?? []).filter((z) => simdi - z < this.sure);
    const izin = l.length < this.adet;
    if (izin) l.push(simdi);
    this.kayit.set(anahtar, l);
    if (this.kayit.size > 5000) this.supur(simdi);
    return izin;
  }

  supur(simdi = Date.now()) {
    for (const [k, l] of this.kayit) if (!l.length || simdi - l.at(-1) >= this.sure) this.kayit.delete(k);
  }
}
