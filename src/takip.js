const M_ENLEM = 110_540;
const mBoylam = (lat) => 111_320 * Math.cos((lat * Math.PI) / 180);

export function uzaklik(a, b) {
  return Math.hypot((a.lon - b.lon) * mBoylam(a.lat), (a.lat - b.lat) * M_ENLEM);
}

function parcayaUzaklik(p, a, b) {
  const kx = mBoylam(p.lat);
  const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * M_ENLEM;
  const dx = (b.lon - p.lon) * kx - ax, dy = (b.lat - p.lat) * M_ENLEM - ay;
  const boy = dx * dx + dy * dy;
  const t = boy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / boy)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

export function rotaUzakligi(p, duraklar) {
  let en = Infinity;
  for (let i = 0; i < duraklar.length; i++)
    en = Math.min(en, parcayaUzaklik(p, duraklar[i], duraklar[Math.min(i + 1, duraklar.length - 1)]));
  return en;
}

/**
 * Aracın durak sırasındaki yeri. Aynı durak bir yönde iki kez geçebilir (halka hatlar),
 * bu yüzden önceki yerin az ilerisi yeğlenir; oradaki durak belirgin uzaksa bütün hatta bakılır.
 */
export function siraBul(p, duraklar, onceki = null) {
  let en = 0, enM = Infinity, yakin = -1, yakinM = Infinity;
  duraklar.forEach((d, i) => {
    const m = uzaklik(p, d);
    if (m < enM - 1) { en = i; enM = m; }
    if (onceki !== null && i >= onceki - 1 && i <= onceki + 12 && m < yakinM - 1) { yakin = i; yakinM = m; }
  });
  return yakin >= 0 && yakinM <= enM * 1.5 + 150 ? yakin : en;
}

/** Araçların hangi hatta, yönde ve seferde olduğu. Yön yalnız hat ucundan gelir, filodan tahmin edilmez. */
export class Takip {
  constructor(db, duraklar, tazelik) {
    this.duraklar = duraklar;
    this.t = tazelik;
    this.araclar = new Map();
    this.hatZamani = new Map();
    this.bosYanit = new Map();
    this.sorgu = {
      ac: db.prepare('INSERT INTO sefer (kapino, hat, yon, basladi, goruldu, sira) VALUES (?, ?, ?, ?, ?, ?)'),
      gor: db.prepare('UPDATE sefer SET goruldu = ?, sira = ? WHERE id = ?'),
      bitir: db.prepare('UPDATE sefer SET bitti = ? WHERE id = ? AND bitti IS NULL'),
      yetim: db.prepare('UPDATE sefer SET bitti = goruldu WHERE bitti IS NULL AND goruldu < ?'),
      acik: db.prepare('SELECT * FROM sefer WHERE bitti IS NULL'),
    };
  }

  /** Yeniden başlatmada açık seferler sürer; eşleme ise hat ucundan yeniden doğrulanana kadar gösterilmez. */
  yukle(simdi) {
    this.sorgu.yetim.run(simdi - this.t.seferKopma);
    for (const s of this.sorgu.acik.all())
      this.araclar.set(s.kapino, {
        kapino: s.kapino, hat: s.hat, yon: s.yon, sefer: s.id, sira: s.sira, zaman: s.goruldu,
        esleme: 0, filo: 0, kayip: 0, uzak: false, anaGuzergah: true, lat: null, lon: null,
      });
  }

  durakListesi(hat, yon) {
    return this.duraklar[hat]?.[yon]?.duraklar ?? [];
  }

  basaDondu(eski, yeni, adet) {
    return adet >= 5 && eski >= adet * 0.7 && yeni <= adet * 0.2;
  }

  #seferAc(a, simdi) {
    if (a.sefer) this.sorgu.bitir.run(simdi, a.sefer);
    a.sefer = Number(this.sorgu.ac.run(a.kapino, a.hat, a.yon, simdi, a.zaman, a.sira).lastInsertRowid);
  }

  #birak(a, simdi) {
    this.sorgu.bitir.run(simdi, a.sefer);
    this.araclar.delete(a.kapino);
  }

  hatGeldi(hat, liste, simdi) {
    const onceden = [...this.araclar.values()].filter((a) => a.hat === hat);
    // Kalabalık bir hattın birden boş dönmesi büyük olasılıkla servis hatası: ilkinde inanma.
    if (!liste.length && onceden.length >= 3 && !this.bosYanit.get(hat)) {
      this.bosYanit.set(hat, true);
      return false;
    }
    this.bosYanit.delete(hat);
    const gelen = new Set();
    for (const r of liste) {
      const duraklar = this.durakListesi(hat, r.yon);
      if (!duraklar.length || simdi - r.zaman > this.t.seferKopma) continue;
      gelen.add(r.kapino);
      const a = this.araclar.get(r.kapino);
      const ayni = a && a.hat === hat && a.yon === r.yon && r.zaman - a.zaman <= this.t.seferKopma;
      const sira = siraBul(r, duraklar, ayni ? a.sira : null);
      const y = {
        ...a, kapino: r.kapino, hat, yon: r.yon, sira, esleme: simdi, filo: 0, kayip: 0, uzak: false,
        anaGuzergah: r.anaGuzergah, lat: r.lat, lon: r.lon, zaman: Math.max(r.zaman, ayni ? a.zaman : 0),
      };
      this.araclar.set(r.kapino, y);
      if (!ayni || this.basaDondu(a.sira, sira, duraklar.length)) this.#seferAc(y, simdi);
      else this.sorgu.gor.run(y.zaman, sira, y.sefer);
    }
    // Tek yanıtta görünmeyen araç hemen silinmez (gerçek veride kısa düşmeler var).
    for (const a of onceden) if (!gelen.has(a.kapino) && ++a.kayip >= 2) this.#birak(a, simdi);
    this.hatZamani.set(hat, simdi);
    return true;
  }

  filoGeldi(liste, simdi) {
    for (const r of liste) {
      const a = this.araclar.get(r.kapino);
      if (!a || !a.esleme || r.zaman <= a.zaman) continue;
      if (r.zaman - a.zaman > this.t.seferKopma) { this.#birak(a, simdi); continue; }
      const duraklar = this.durakListesi(a.hat, a.yon);
      const sira = siraBul(r, duraklar, a.sira);
      const dondu = this.basaDondu(a.sira, sira, duraklar.length);
      if (sira > a.sira) a.filo = simdi;
      a.uzak = rotaUzakligi(r, duraklar) > this.t.rotaUzakligi;
      Object.assign(a, { lat: r.lat, lon: r.lon, zaman: r.zaman, sira });
      if (dondu) this.#seferAc(a, simdi);
      else this.sorgu.gor.run(a.zaman, sira, a.sefer);
    }
  }

  supur(simdi) {
    for (const a of this.araclar.values()) if (simdi - a.zaman > this.t.seferKopma) this.#birak(a, simdi);
  }

  /** Bu kapı no gerçekten bu hatta ve seferde mi? Emin değilsek araç gösterilmez, yorum da alınmaz. */
  guvenilir(a, simdi) {
    if (!a.esleme || a.kayip || a.uzak || simdi - a.zaman > this.t.konum) return false;
    const yas = simdi - a.esleme;
    if (yas <= this.t.esleme) return true;
    const son = this.durakListesi(a.hat, a.yon).length - 1;
    return yas <= this.t.eslemeIlerleyen && a.filo > 0 && simdi - a.filo <= this.t.esleme && a.sira < son - 1;
  }

  arac(hat, kapino, simdi) {
    const a = this.araclar.get(kapino);
    return a && a.hat === hat && this.guvenilir(a, simdi) ? a : null;
  }

  hatAraclari(hat, simdi) {
    const hepsi = [...this.araclar.values()].filter((a) => a.hat === hat && a.esleme);
    const araclar = hepsi.filter((a) => this.guvenilir(a, simdi));
    return { araclar, belirsiz: hepsi.length - araclar.length };
  }
}
