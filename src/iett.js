import { tamZaman, saatZamani } from './zaman.js';

const KOK = 'https://api.ibb.gov.tr/iett/';
const FILO = 'FiloDurum/SeferGerceklesme.asmx';

const kac = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const coz = (s) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|quot|apos|amp));/gi, (_, d, h, ad) =>
    d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16))
      : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[ad.toLowerCase()]);

async function soap(yol, metot, govde, sure) {
  const yanit = await fetch(KOK + yol, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"http://tempuri.org/${metot}"` },
    body: `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${metot} xmlns="http://tempuri.org/">${govde}</${metot}></soap:Body></soap:Envelope>`,
    signal: AbortSignal.timeout(sure),
  });
  const metin = await yanit.text();
  if (!yanit.ok) throw new Error(`IETT ${metot}: HTTP ${yanit.status}`);
  return metin;
}

export function jsonSonuc(xml, metot) {
  const bas = xml.indexOf(`<${metot}Result>`);
  const son = xml.indexOf(`</${metot}Result>`);
  if (bas < 0 || son < 0) throw new Error(`IETT ${metot}: sonuç alanı yok`);
  const veri = JSON.parse(coz(xml.slice(bas + metot.length + 8, son)));
  if (!Array.isArray(veri)) throw new Error(`IETT ${metot}: liste bekleniyordu`);
  return veri;
}

function konum(enlem, boylam) {
  const lat = Number(enlem);
  const lon = Number(boylam);
  return lat > 40 && lat < 42 && lon > 27 && lon < 30.5 ? { lat, lon } : null;
}

/** Plaka ve operatör bilerek alınmaz. */
export function filoAyikla(liste, simdi) {
  return liste.flatMap((x) => {
    const k = konum(x.Enlem, x.Boylam);
    const zaman = saatZamani(x.Saat, simdi);
    return k && zaman && x.KapiNo ? [{ kapino: x.KapiNo, ...k, zaman }] : [];
  });
}

export function hatAyikla(liste) {
  return liste.flatMap((x) => {
    const k = konum(x.enlem, x.boylam);
    const zaman = tamZaman(x.son_konum_zamani);
    const g = /_([GD])_(\w+)$/.exec(x.guzergahkodu || '');
    return k && zaman && g && x.kapino
      ? [{ kapino: x.kapino, ...k, zaman, yon: g[1], anaGuzergah: g[2] === 'D0', durakKodu: x.yakinDurakKodu || null }]
      : [];
  });
}

export function durakAyikla(xml) {
  const hatlar = {};
  for (const [, t] of xml.matchAll(/<Table>(.*?)<\/Table>/gs)) {
    const al = (ad) => {
      const m = new RegExp(`<${ad}>(.*?)</${ad}>`, 's').exec(t);
      return m ? coz(m[1]).trim() : '';
    };
    const yon = al('YON');
    const k = konum(al('YKOORDINATI'), al('XKOORDINATI'));
    if (!k || (yon !== 'G' && yon !== 'D')) continue;
    const h = (hatlar[al('HATKODU')] ??= {});
    (h[yon] ??= { ad: al('YON_ADI'), duraklar: [] }).duraklar.push({
      no: Number(al('SIRANO')), kod: al('DURAKKODU'), ad: al('DURAKADI'), ...k,
    });
  }
  // SIRANO bazı hatlarda yineleniyor; kararlı sıralayıp kendi sıramızı (dizi konumu) kullanırız.
  for (const h of Object.values(hatlar))
    for (const y of Object.values(h)) {
      y.duraklar.sort((a, b) => a.no - b.no);
      for (const d of y.duraklar) delete d.no;
    }
  return hatlar;
}

export const iett = {
  async filo(simdi = Date.now()) {
    const m = 'GetFiloAracKonum_json';
    return filoAyikla(jsonSonuc(await soap(FILO, m, '', 20_000), m), simdi);
  },
  async hat(kod) {
    const m = 'GetHatOtoKonum_json';
    return hatAyikla(jsonSonuc(await soap(FILO, m, `<HatKodu>${kac(kod)}</HatKodu>`, 10_000), m));
  },
  async hatlar() {
    const m = 'GetHat_json';
    const l = jsonSonuc(await soap('UlasimAnaVeri/HatDurakGuzergah.asmx', m, '<HatKodu></HatKodu>', 30_000), m);
    return l.map((x) => ({ kod: x.SHATKODU, ad: x.SHATADI }));
  },
  async duraklar() {
    return durakAyikla(await soap('ibb/ibb.asmx', 'DurakDetay_GYY_wYonAdi', '<hat_kodu></hat_kodu>', 90_000));
  },
};
