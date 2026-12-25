import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { DK, SAAT } from './ayar.js';
import { TURLER } from './yorumlar.js';
import { denetle, duzelt, sade } from './moderasyon.js';
import { HizSiniri } from './hiz.js';

const PUBLIC = new URL('../public/', import.meta.url);
const SAYFALAR = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/stil.css': ['stil.css', 'text/css; charset=utf-8'],
  '/simge.svg': ['simge.svg', 'image/svg+xml'],
  '/uygulama.webmanifest': ['uygulama.webmanifest', 'application/manifest+json'],
};
const NEDENLER = new Set(['kufur', 'kisisel', 'yanlis', 'diger']);

class Hata extends Error {
  constructor(kod, mesaj) {
    super(mesaj);
    this.kod = kod;
  }
}

export function istemciIp(istek, guvenilenVekil) {
  let ip = (istek.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  if (guvenilenVekil && ip === guvenilenVekil) {
    // En sağdaki değeri vekil ekler; soldakileri istemci uydurabilir.
    const son = String(istek.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim();
    if (son) return { ip: son.replace(/^::ffff:/, ''), port: null };
  }
  return { ip, port: istek.socket.remotePort ?? null };
}

/** IPv6'da bir abone bütün /64 bloğunu kullanabilir. */
export function ipOnek(ip) {
  if (!ip.includes(':')) return ip;
  const [bas, son = ''] = ip.split('::');
  const b = bas ? bas.split(':') : [];
  const s = son ? son.split(':') : [];
  const tam = ip.includes('::') ? [...b, ...Array(Math.max(0, 8 - b.length - s.length)).fill('0'), ...s] : b;
  return tam.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

async function govdeOku(istek) {
  if (!/^application\/json\b/.test(istek.headers['content-type'] ?? '')) throw new Hata(415, 'JSON bekleniyor.');
  let boy = 0;
  const parca = [];
  for await (const p of istek) {
    boy += p.length;
    if (boy > 4096) throw new Hata(413, 'İstek çok büyük.');
    parca.push(p);
  }
  let veri;
  try { veri = JSON.parse(Buffer.concat(parca).toString('utf8')); } catch { throw new Hata(400, 'Geçersiz istek.'); }
  if (!veri || typeof veri !== 'object' || Array.isArray(veri)) throw new Hata(400, 'Geçersiz istek.');
  return veri;
}

export function sunucuKur({ ayar, statik, kayit, takip, toplayici, yorumlar, saat = Date.now, uyar = console.error }) {
  const dosyalar = Object.fromEntries(
    Object.entries(SAYFALAR).map(([yol, [ad, tur]]) => [yol, { icerik: readFileSync(new URL(ad, PUBLIC)), tur }]));
  const hatlar = statik.hatlar
    .map((h) => ({ kod: h.kod, ad: h.ad }))
    .sort((a, b) => a.kod.localeCompare(b.kod, 'tr', { numeric: true }));
  const deneme = ayar.denemeHatlari.filter((k) => hatlar.some((h) => h.kod === k));
  const hatAdi = new Map(hatlar.map((h) => [h.kod, h.ad]));
  const izinliHost = new Set([`localhost:${ayar.port}`, `127.0.0.1:${ayar.port}`]);

  // Mobil operatörlerde çok kişi tek IP'yi paylaşır: IP sınırı gevşek, kişi (çerez) sınırı sıkı.
  const hiz = {
    // Saatlik İETT bütçesi 90: tek bağlantı bunun küçük bir payını harcayabilir.
    hatAc: new HizSiniri(6, 10 * DK),
    hatAcSaat: new HizSiniri(15, SAAT),
    okuma: new HizSiniri(600, 5 * DK),
    yazIp: new HizSiniri(30, 10 * DK),
    yorumIp: new HizSiniri(12, 10 * DK),
    yeniKisi: new HizSiniri(6, 10 * DK),
    yazKisi: new HizSiniri(5, 10 * DK),
    oyKisi: new HizSiniri(20, 10 * DK),
    dolulukKisi: new HizSiniri(1, 2 * DK),
    dolulukIp: new HizSiniri(3, 10 * DK),
  };
  const sonYorum = new Map();
  const sonDoluluk = new Map(); // kişi+sefer -> kayıt: fikir değiştiren kişi iki kez sayılmasın

  const k = {
    trafik: kayit.prepare('INSERT INTO trafik (zaman, ip, port, islem, sonuc, yorum) VALUES (?, ?, ?, ?, ?, ?)'),
    onayli: kayit.prepare("SELECT 1 FROM oy WHERE yorum = ? AND tur IN ('onay', 'yazan') AND ip = ?"),
    oy: kayit.prepare('INSERT OR IGNORE INTO oy (yorum, tur, kim, ip, neden, zaman) VALUES (?, ?, ?, ?, ?, ?)'),
    bildirim: kayit.prepare("SELECT count(DISTINCT kim) AS kisi, count(DISTINCT ip) AS ip FROM oy WHERE yorum = ? AND tur = 'bildir'"),
  };

  function hatBul(kod) {
    if (typeof kod !== 'string' || !hatAdi.has(kod)) throw new Hata(404, 'Böyle bir hat yok.');
    return kod;
  }

  /** Kişi adı denetiminde "Ali Sami Yen" gibi durak ve hat adları kişi sayılmasın. */
  const yerAdlari = sade([...new Set([
    ...hatAdi.values(), 'Sultan Ahmet',
    ...Object.values(statik.duraklar).flatMap((h) => Object.values(h).flatMap((y) => y.duraklar.map((d) => d.ad))),
  ])].join(' | '));

  const durakAdi = (a) => takip.durakListesi(a.hat, a.yon)[a.sira]?.ad ?? null;

  function aracOzeti(a, simdi) {
    const { sefer, arac } = yorumlar.aracYorumlari(a, simdi);
    return {
      kapino: a.kapino, yon: a.yon, sira: a.sira, durak: durakAdi(a), konumZamani: a.zaman, sefer: a.sefer,
      yaklasik: !a.anaGuzergah, doluluk: yorumlar.doluluk(a.sefer, simdi), yorumSayisi: sefer.length + arac.length,
    };
  }

  async function hatGetir(kod, ip) {
    const hat = hatBul(kod);
    const onek = ipOnek(ip);
    // Kişisel hat açma sınırı kendi bilgisayarında deneyen kişiye uygulanmaz; toplam bütçe yine geçerlidir.
    const yerel = ip === '127.0.0.1' || ip === '::1';
    const durum = await toplayici.izle(hat, onek, () => yerel ||
      hiz.hatAcSaat.var(onek, saat()) && hiz.hatAc.al(onek, saat()) && hiz.hatAcSaat.al(onek, saat()));
    const simdi = saat();
    const { araclar, belirsiz } = takip.hatAraclari(hat, simdi);
    return {
      kod: hat, ad: hatAdi.get(hat), simdi, durum, belirsiz,
      esleme: takip.hatZamani.get(hat) ?? null, sonKonum: toplayici.sonKonum(hat),
      yonler: Object.fromEntries(Object.entries(statik.duraklar[hat] ?? {}).map(([y, v]) => [
        y, { ad: v.ad, duraklar: v.duraklar.map((d) => ({ kod: d.kod, ad: d.ad })) }])),
      araclar: araclar.map((a) => aracOzeti(a, simdi)),
      yorumlar: yorumlar.hatYorumlari(hat, simdi),
    };
  }

  function aracGetir(kod, kapino) {
    const hat = hatBul(kod);
    const simdi = saat();
    const a = takip.arac(hat, kapino, simdi);
    if (!a) throw new Hata(404, 'Bu araç şu an bu hatta görünmüyor.');
    const y = yorumlar.aracYorumlari(a, simdi);
    let onceki = null;
    if (!y.sefer.length && !y.arac.length) {
      const ondekiler = takip.hatAraclari(hat, simdi).araclar
        .filter((b) => b.yon === a.yon && b.sira > a.sira).sort((b, c) => b.sira - c.sira);
      for (const b of ondekiler) {
        const l = yorumlar.aracYorumlari(b, simdi).sefer;
        if (l.length) { onceki = { kapino: b.kapino, yorumlar: l }; break; }
      }
    }
    return { simdi, ...aracOzeti(a, simdi), yorumlar: y, onceki };
  }

  function seciliArac(g, hat, simdi) {
    const a = typeof g.kapino === 'string' ? takip.arac(hat, g.kapino, simdi) : null;
    if (!a) throw new Hata(409, 'Bu araç şu an bu hatta görünmüyor.');
    if (g.sefer !== a.sefer) throw new Hata(409, 'Araç yeni bir sefere başladı. Listeyi yenile.');
    return a;
  }

  function yorumYaz(g, kisi, simdi) {
    const hat = hatBul(g.hat);
    if (!TURLER.has(g.tur) || typeof g.metin !== 'string') throw new Hata(400, 'Geçersiz istek.');
    const metin = duzelt(g.metin);
    const boy = [...metin].length;
    if (boy < 3 || !/\p{L}{2}/u.test(metin)) throw new Hata(422, 'Yorum çok kısa.');
    if (boy > ayar.yorumUzunlugu) throw new Hata(422, `Yorum en çok ${ayar.yorumUzunlugu} karakter olabilir.`);
    const arac = g.tur === 'hat' ? null : seciliArac(g, hat, simdi);
    const once = (sonYorum.get(kisi.onek) ?? []).filter((y) => simdi - y.zaman < 10 * DK).slice(-3);
    const { karar, neden } = denetle(metin, {
      durakAdlari: yerAdlari, hatKodlari: hatAdi, onceki: once.map((y) => y.metin),
    });
    // Sefer yorumu incelenene kadar sefer biter; bekletmek yerine hemen düzeltme istenir.
    if (karar === 'ret' || (karar === 'supheli' && g.tur === 'sefer')) throw new Hata(422, neden);
    if (!hiz.yazKisi.al(kisi.kim, simdi) || !hiz.yorumIp.al(kisi.onek, simdi)) throw new Hata(429, 'Çok sık yazdın. Birkaç dakika sonra dene.');
    const durum = karar === 'supheli' ? 'beklemede' : 'yayinda';
    const id = yorumlar.ekle({ tur: g.tur, hat, arac, durak: arac && durakAdi(arac), metin, durum }, simdi);
    if (!id) throw new Hata(409, 'Aynı yorum zaten var.');
    // Yalnız kabul edilen yorum anımsanır; reddedilen numara aynı bağlantıdaki başkasını engellemesin.
    if (sonYorum.size > 5000) sonYorum.clear();
    sonYorum.set(kisi.onek, [...once, { metin, zaman: simdi }]);
    k.oy.run(id, 'yazan', kisi.kim, kisi.onek, null, simdi);
    return { id, durum };
  }

  function dolulukYaz(g, kisi, simdi) {
    const hat = hatBul(g.hat);
    if (!Number.isInteger(g.seviye) || g.seviye < 1 || g.seviye > 4) throw new Hata(400, 'Geçersiz istek.');
    const a = seciliArac(g, hat, simdi);
    const anahtar = `${kisi.kim}:${a.sefer}`;
    const eski = sonDoluluk.get(anahtar);
    if (!hiz.dolulukKisi.al(anahtar, simdi) || (!eski && !hiz.dolulukIp.al(`${kisi.onek}:${a.sefer}`, simdi)))
      throw new Hata(429, 'Az önce bildirildi. İki dakika sonra güncelleyebilirsin.');
    if (sonDoluluk.size > 5000) sonDoluluk.clear();
    if (eski) yorumlar.dolulukDegis(eski, g.seviye, durakAdi(a), simdi);
    else sonDoluluk.set(anahtar, yorumlar.dolulukEkle(a.sefer, g.seviye, durakAdi(a), simdi));
    return { doluluk: yorumlar.doluluk(a.sefer, simdi) };
  }

  function oyVer(id, tur, g, kisi, simdi) {
    const y = yorumlar.al(id, simdi);
    if (!y) throw new Hata(404, 'Yorum artık yayında değil.');
    if (tur === 'bildir' && !NEDENLER.has(g.neden)) throw new Hata(400, 'Geçersiz istek.');
    if (!hiz.oyKisi.al(kisi.kim, simdi)) throw new Hata(429, 'Çok sık denedin. Birkaç dakika sonra dene.');
    // Çerezi silmek yeni oy hakkı vermesin, yazan da kendini onaylamasın: bağlantı da tekil sayılır.
    const verilmis = tur === 'onay' && k.onayli.get(id, kisi.onek);
    const yeni = !verilmis && k.oy.run(id, tur, kisi.kim, kisi.onek, tur === 'bildir' ? g.neden : null, simdi).changes > 0;
    if (tur === 'onay') {
      if (yeni) yorumlar.onayla(y, simdi);
      return { onay: y.onay + (yeni ? 1 : 0), sayildi: Boolean(yeni) };
    }
    const n = k.bildirim.get(id);
    if (n.kisi >= ayar.bildirimEsigi && n.ip >= ayar.bildirimEsigi) yorumlar.gizle(id);
    return { alindi: true };
  }

  function kisiBul(istek, yanit, ip) {
    let c = /(?:^|;\s*)kim=([\da-f]{32})(?:;|$)/.exec(istek.headers.cookie ?? '')?.[1];
    const onek = ipOnek(ip);
    if (!c) {
      if (!hiz.yeniKisi.al(onek, saat())) throw new Hata(429, 'Bu bağlantıdan çok istek geldi. Birkaç dakika sonra dene.');
      c = randomBytes(16).toString('hex');
      yanit.setHeader('Set-Cookie', `kim=${c}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`);
    }
    return { kim: createHash('sha256').update(c).digest('hex'), onek };
  }

  async function yaz(istek, yanit, yol, ip, port) {
    const simdi = saat();
    let sonuc = 500, yorum = null;
    try {
      const kaynak = istek.headers.origin;
      const site = istek.headers['sec-fetch-site'];
      if ((kaynak && kaynak !== `http://${istek.headers.host}`) || (site && site !== 'same-origin')) throw new Hata(403, 'İzin yok.');
      if (!hiz.yazIp.al(ipOnek(ip), simdi)) throw new Hata(429, 'Bu bağlantıdan çok istek geldi. Birkaç dakika sonra dene.');
      const g = await govdeOku(istek);
      const kisi = kisiBul(istek, yanit, ip);
      const oy = /^\/api\/yorum\/(\d{1,12})\/(onay|bildir)$/.exec(yol);
      let cevap;
      if (yol === '/api/yorum') { cevap = yorumYaz(g, kisi, simdi); yorum = cevap.id; }
      else if (yol === '/api/doluluk') cevap = dolulukYaz(g, kisi, simdi);
      else if (oy) { yorum = Number(oy[1]); cevap = oyVer(yorum, oy[2], g, kisi, simdi); }
      else throw new Hata(404, 'Bulunamadı.');
      sonuc = 200;
      return cevap;
    } catch (hata) {
      if (hata instanceof Hata) sonuc = hata.kod;
      throw hata;
    } finally {
      // Bilinmeyen yol olduğu gibi yazılmaz: kayda kullanıcı metni girmesin.
      // Reddedilen sel (403, 429) da yazılmaz: kayıt dosyası şişirilemesin.
      if (sonuc !== 403 && sonuc !== 429) {
        const islem = /^\/api\/(yorum(\/\d{1,12}\/(onay|bildir))?|doluluk)$/.test(yol) ? yol : 'diger';
        k.trafik.run(simdi, ip, port, `POST ${islem}`, sonuc, yorum);
      }
    }
  }

  async function isle(istek, yanit) {
    if (!izinliHost.has(istek.headers.host)) throw new Hata(421, 'Geçersiz adres.');
    const yol = new URL(istek.url, 'http://x').pathname;
    const { ip, port } = istemciIp(istek, ayar.guvenilenVekil);
    if (istek.method === 'POST') return yaz(istek, yanit, yol, ip, port);
    if (istek.method !== 'GET') throw new Hata(405, 'Yöntem desteklenmiyor.');
    if (!yol.startsWith('/api/')) {
      if (!Object.hasOwn(dosyalar, yol)) throw new Hata(404, 'Bulunamadı.');
      return dosyalar[yol];
    }
    if (['cross-site', 'same-site'].includes(istek.headers['sec-fetch-site'])) throw new Hata(403, 'İzin yok.');
    if (!hiz.okuma.al(ipOnek(ip), saat())) throw new Hata(429, 'Çok sık yenilendi. Biraz bekle.');
    if (yol === '/api/hatlar') return { hatlar, deneme };
    let p;
    try { p = yol.split('/').slice(2).map(decodeURIComponent); } catch { throw new Hata(400, 'Geçersiz adres.'); }
    if (p[0] === 'hat' && p.length === 2) return hatGetir(p[1], ip);
    if (p[0] === 'hat' && p.length === 4 && p[2] === 'arac') return aracGetir(p[1], p[3]);
    throw new Hata(404, 'Bulunamadı.');
  }

  const sunucu = createServer(async (istek, yanit) => {
    yanit.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    yanit.setHeader('X-Content-Type-Options', 'nosniff');
    yanit.setHeader('Referrer-Policy', 'no-referrer');
    yanit.setHeader('Cache-Control', 'no-store');
    try {
      const c = await isle(istek, yanit);
      if (Buffer.isBuffer(c.icerik)) yanit.writeHead(200, { 'Content-Type': c.tur }).end(c.icerik);
      else yanit.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(c));
    } catch (hata) {
      const bilinen = hata instanceof Hata;
      if (!bilinen) uyar(`istek hatası: ${hata.message}`);
      if (hata.kod === 413) yanit.setHeader('Connection', 'close');
      yanit.writeHead(bilinen ? hata.kod : 500, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify({ hata: bilinen ? hata.message : 'Sunucuda bir sorun oldu.' }));
    }
  });
  sunucu.requestTimeout = 15_000;
  sunucu.headersTimeout = 10_000;
  return sunucu;
}
