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

/** Rotaya uzaklık (m). Duraklar arası uzunsa yol düz çizgiden doğal olarak sapar; aralığın dörtte biri düşülür. */
export function rotaUzakligi(p, duraklar) {
  let en = Infinity;
  for (let i = 0; i < duraklar.length; i++) {
    const a = duraklar[i], b = duraklar[Math.min(i + 1, duraklar.length - 1)];
    en = Math.min(en, parcayaUzaklik(p, a, b) - uzaklik(a, b) / 4);
  }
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

/**
 * Hat ucu en yakın durağın kodunu verir; gidiş ve dönüşü yan yana olan halka hatlarda bacağı bu ayırır.
 * Kod hatta birden çok geçiyorsa ve önceki yer bilinmiyorsa yer belirsizdir (null).
 */
export function koddanSira(r, duraklar, onceki) {
  const adaylar = duraklar.flatMap((d, i) => (r.durakKodu && d.kod === r.durakKodu ? [i] : []));
  if (adaylar.length === 1) return adaylar[0];
  if (!adaylar.length) return siraBul(r, duraklar, onceki);
  if (onceki !== null) return adaylar.find((i) => i >= onceki - 1) ?? adaylar[0];
  return adaylar[0] === 0 && adaylar.at(-1) === duraklar.length - 1 && adaylar.length === 2 ? 0 : null;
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
        esleme: 0, filo: 0, kayip: 0, suphe: false, yerBelirsiz: false, uzak: false, anaGuzergah: true, lat: null, lon: null,
      });
  }

  durakListesi(hat, yon) {
    return this.duraklar[hat]?.[yon]?.duraklar ?? [];
  }

  /** Aynı yönde belirgin geri gidiş: araç yeni bir tura başlamıştır. Bir iki duraklık GPS oynaması sayılmaz. */
  basaDondu(eski, yeni, adet) {
    return adet > 1 && eski - yeni >= Math.min(adet - 1, Math.max(4, adet * 0.3));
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
      const bulunan = koddanSira(r, duraklar, ayni && !a.yerBelirsiz ? a.sira : null);
      const sira = bulunan ?? 0;
      const y = {
        ...a, kapino: r.kapino, hat, yon: r.yon, sira, esleme: simdi, filo: 0, kayip: 0, donen: false,
        // Filodan eski kalan hat yanıtı, filonun gördüğü dönüşü geçersiz kılamaz.
        suphe: bulunan === null || Boolean(ayni && a.suphe && !a.yerBelirsiz && r.zaman < a.zaman),
        yerBelirsiz: bulunan === null, uzak: rotaUzakligi(r, duraklar) > this.t.rotaUzakligi,
        anaGuzergah: r.anaGuzergah, lat: r.lat, lon: r.lon, zaman: Math.max(r.zaman, ayni ? a.zaman : 0),
      };
      this.araclar.set(r.kapino, y);
      if (!ayni || (!a.yerBelirsiz && !y.suphe && this.basaDondu(a.sira, sira, duraklar.length))) this.#seferAc(y, simdi);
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
      a.uzak = rotaUzakligi(r, duraklar) > this.t.rotaUzakligi;
      Object.assign(a, { lat: r.lat, lon: r.lon, zaman: r.zaman });
      // Son durağa vardı ya da geri gidiyor: dönüşe geçmiş olabilir. Filo yönü bilmez;
      // hat ucu doğrulayana kadar gizlenir ve son bilinen yeri korunur (yeni sefer oradan anlaşılır).
      if (sira >= duraklar.length - 1 || sira <= a.sira - 2) { a.donen ||= !a.suphe; a.suphe = true; }
      if (!a.suphe) {
        if (sira > a.sira) a.filo = simdi;
        a.sira = Math.max(a.sira, sira);
      }
      this.sorgu.gor.run(a.zaman, a.sira, a.sefer);
    }
  }

  supur(simdi) {
    for (const a of this.araclar.values()) if (simdi - a.zaman > this.t.seferKopma) this.#birak(a, simdi);
  }

  /** Bu kapı no gerçekten bu hatta ve seferde mi? Emin değilsek araç gösterilmez, yorum da alınmaz. */
  guvenilir(a, simdi) {
    if (!a.esleme || a.kayip || a.suphe || a.uzak || simdi - a.zaman > this.t.konum) return false;
    const yas = simdi - a.esleme;
    if (yas <= this.t.esleme) return true;
    const son = this.durakListesi(a.hat, a.yon).length - 1;
    return yas <= this.t.eslemeIlerleyen && a.filo > 0 && simdi - a.filo <= this.t.esleme && a.sira < son - 1;
  }

  arac(hat, kapino, simdi) {
    const a = this.araclar.get(kapino);
    return a && a.hat === hat && this.guvenilir(a, simdi) ? a : null;
  }

  /** Son hat yanıtından beri filoda dönüşe geçtiği görülen araçların oranı. */
  donenOrani(hat) {
    const l = [...this.araclar.values()].filter((a) => a.hat === hat && a.esleme);
    return l.length ? l.filter((a) => a.donen).length / l.length : 0;
  }

  hatAraclari(hat, simdi) {
    const hepsi = [...this.araclar.values()].filter((a) => a.hat === hat && a.esleme);
    const araclar = hepsi.filter((a) => this.guvenilir(a, simdi));
    return { araclar, belirsiz: hepsi.length - araclar.length };
  }
}
