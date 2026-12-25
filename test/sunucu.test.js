import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { kur, sunucuAc, kayitSatiri, T0 } from './yardimci.js';
import { istemciIp, ipOnek } from '../src/sunucu.js';
import { temizle } from '../src/db.js';
import { ayar, DK, GUN } from '../src/ayar.js';

async function hazir(t, ayarEk) {
  const o = kur();
  o.veri.hat.T1 = [kayitSatiri('A1', 'G', 3, T0), kayitSatiri('A2', 'G', 8, T0), kayitSatiri('B1', 'D', 4, T0)];
  const s = await sunucuAc(o, ayarEk);
  t.after(() => s.kapat());
  const hat = (await s.iste('/api/hat/T1')).v;
  const a = (k) => hat.araclar.find((x) => x.kapino === k);
  const yaz = (k, metin, tur = 'sefer', b = {}) => s.iste('/api/yorum', { hat: 'T1', tur, metin, kapino: k, sefer: a(k).sefer }, b);
  return { o, s, hat, a, yaz };
}
const tara = (o) => o.kayit.prepare('SELECT * FROM trafik').all();

test('hat seç, araç gör, yorum yaz, başka kullanıcı görsün', async (t) => {
  const { s, hat, a, yaz } = await hazir(t);
  assert.equal(hat.araclar.length, 3);
  assert.equal(a('A1').durak, 'DURAK g3');
  assert.equal((await yaz('A1', 'Klima çalışmıyor')).kod, 200);
  const b = (await s.iste('/api/hat/T1/arac/A1')).v;
  assert.equal(b.yorumlar.sefer[0].metin, 'Klima çalışmıyor');
  assert.equal(b.yorumlar.sefer[0].durak, 'DURAK g3');
  assert.equal((await s.iste('/api/hat/T1')).v.araclar.find((x) => x.kapino === 'A1').yorumSayisi, 1);
});

test('yorumsuz araçta öndeki aracın sefer yorumu gösterilir', async (t) => {
  const { s, yaz } = await hazir(t);
  await yaz('A2', 'Çok kalabalık geldi');
  const v = (await s.iste('/api/hat/T1/arac/A1')).v;
  assert.equal(v.onceki.kapino, 'A2');
  assert.equal((await s.iste('/api/hat/T1/arac/B1')).v.onceki, null);
});

test('ömürler: sefer yorumu seferle, araç yorumu gün sonunda, hat yorumu 30 günde düşer', async (t) => {
  const { o, s, yaz } = await hazir(t);
  await yaz('A1', 'Bu sefer sıcak');
  await yaz('A1', 'Arka kapı bozuk', 'arac');
  await s.iste('/api/yorum', { hat: 'T1', tur: 'hat', metin: 'Sabahları hep dolu' });
  const ileri = async (ms, sira, yon) => {
    o.saat.simdi = T0 + ms;
    o.takip.hatGeldi('T1', [kayitSatiri('A1', yon, sira, o.saat.simdi)], o.saat.simdi);
    return (await s.iste('/api/hat/T1/arac/A1')).v.yorumlar;
  };
  let y = await ileri(10 * DK, 1, 'D');
  assert.deepEqual([y.sefer.length, y.arac.length], [0, 1]);
  y = await ileri(9 * 60 * DK + DK, 1, 'D');
  assert.equal(y.arac.length, 0, 'gece yarısı');
  assert.equal(o.yorumlar.hatYorumlari('T1', T0 + 29 * GUN).length, 1);
  assert.equal(o.yorumlar.hatYorumlari('T1', T0 + 31 * GUN).length, 0);
});

test('"hâlâ öyle" araç yorumunu uzatır ve kişi başına bir kez sayılır', async (t) => {
  const { o, s, yaz } = await hazir(t, { guvenilenVekil: '127.0.0.1' });
  const X = (ip) => ({ 'X-Forwarded-For': ip });
  const { id } = (await yaz('A1', 'Arka kapı bozuk', 'arac')).v;
  const ilk = await s.iste(`/api/yorum/${id}/onay`, {}, X('1.1.1.1'));
  assert.equal(ilk.v.onay, 1);
  assert.equal((await s.iste(`/api/yorum/${id}/onay`, {}, { ...X('2.2.2.2'), Cookie: ilk.cerez })).v.onay, 1);
  assert.equal((await s.iste(`/api/yorum/${id}/onay`, {}, X('1.1.1.1'))).v.onay, 1, 'çerezsiz aynı bağlantı');
  assert.equal((await s.iste(`/api/yorum/${id}/onay`, {})).v.onay, 1, 'yazan kendini onaylayamaz');
  assert.ok(o.yorumlar.al(id, T0 + 20 * 60 * DK), 'ertesi gün de görünür');
});

test('doluluk 10 dakikada eskir, 60 dakikada kaybolur; yeni seferde görünmez', async (t) => {
  const { o, s, a } = await hazir(t);
  const g = { hat: 'T1', kapino: 'A1', sefer: a('A1').sefer, seviye: 3 };
  const r = await s.iste('/api/doluluk', g);
  assert.equal(r.v.doluluk.seviye, 3);
  assert.equal((await s.iste('/api/doluluk', g, { Cookie: r.cerez })).kod, 429);
  for (const seviye of [0, 5, 2.5, '2']) assert.equal((await s.iste('/api/doluluk', { ...g, seviye })).kod, 400);
  assert.equal(o.yorumlar.doluluk(g.sefer, T0 + 9 * DK).eski, false);
  assert.equal(o.yorumlar.doluluk(g.sefer, T0 + 11 * DK).eski, true);
  assert.equal(o.yorumlar.doluluk(g.sefer, T0 + 61 * DK), null);
  o.saat.simdi += 3 * DK;
  const d = (await s.iste('/api/doluluk', { ...g, seviye: 1 }, { Cookie: r.cerez })).v.doluluk;
  assert.deepEqual([d.seviye, d.adet], [1, 1], 'aynı kişinin yeni bildirimi eskisinin yerine geçer');
});

test('biten sefere ya da başka hattaki araca yazılamaz', async (t) => {
  const { s, a } = await hazir(t);
  const g = { hat: 'T1', tur: 'sefer', metin: 'Klima bozuk', kapino: 'A1', sefer: a('A1').sefer };
  assert.equal((await s.iste('/api/yorum', { ...g, sefer: g.sefer + 99 })).kod, 409);
  assert.equal((await s.iste('/api/yorum', { ...g, kapino: 'YOK' })).kod, 409);
  assert.equal((await s.iste('/api/yorum', { ...g, hat: 'YOK' })).kod, 404);
  assert.equal((await s.iste('/api/yorum', { ...g, tur: 'baska' })).kod, 400);
  assert.equal((await s.iste('/api/yorum', { ...g, metin: 'a'.repeat(241) })).kod, 422);
});

test('kişi adı: sefer yorumunda düzeltme istenir, hat yorumunda bekletilir', async (t) => {
  const { s, yaz } = await hazir(t);
  assert.equal((await yaz('A1', 'Ahmet Bey burada')).kod, 422);
  const r = await s.iste('/api/yorum', { hat: 'T1', tur: 'hat', metin: 'Ahmet Bey burada' });
  assert.equal(r.v.durum, 'beklemede');
  assert.equal((await s.iste('/api/hat/T1')).v.yorumlar.length, 0);
});

test('bildirim eşiği: üç ayrı bağlantı gerekir; onaylı yorum gizlenmez', async (t) => {
  const { o, s } = await hazir(t, { guvenilenVekil: '127.0.0.1' });
  const ekle = async (metin) => (await s.iste('/api/yorum', { hat: 'T1', tur: 'hat', metin })).v.id;
  const bildir = (id, ip) => s.iste(`/api/yorum/${id}/bildir`, { neden: 'yanlis' }, { 'X-Forwarded-For': ip });
  const gorunen = async () => (await s.iste('/api/hat/T1')).v.yorumlar.map((y) => y.id);
  const id = await ekle('Sabahları boş');
  for (let i = 0; i < 4; i++) await bildir(id, '1.1.1.1');
  assert.deepEqual(await gorunen(), [id], 'tek bağlantı yetmez');
  await bildir(id, '2.2.2.2');
  assert.deepEqual(await gorunen(), [id], 'iki bağlantı yetmez');
  await bildir(id, '4.4.4.4');
  assert.deepEqual(await gorunen(), []);
  o.db.prepare("UPDATE yorum SET durum = 'onayli' WHERE id = ?").run(id);
  await bildir(id, '3.3.3.3');
  assert.deepEqual(await gorunen(), [id]);
  assert.equal((await s.iste(`/api/yorum/${id}/bildir`, { neden: 'x' })).kod, 400);
});

test('IP yalnız kayıt dosyasında; hiçbir yanıtta ve uygulama tablosunda yok', async (t) => {
  const { o, s, yaz } = await hazir(t, { guvenilenVekil: '127.0.0.1' });
  const X = { 'X-Forwarded-For': '9.9.9.9, 203.0.113.77' };
  const { v } = await yaz('A1', 'Klima çalışmıyor', 'sefer', X);
  await s.iste(`/api/yorum/${v.id}/onay`, {}, X);
  await yaz('A1', 'amk', 'sefer', X);
  const kayitlar = tara(o);
  assert.equal(kayitlar.length, 3);
  assert.ok(kayitlar.every((k) => k.ip === '203.0.113.77' && k.zaman === T0));
  assert.deepEqual(kayitlar.map((k) => k.sonuc), [200, 200, 422]);
  for (const yol of ['/api/hatlar', '/api/hat/T1', '/api/hat/T1/arac/A1', '/'])
    assert.ok(!(await s.iste(yol)).metin.includes('203.0.113'), yol);
  for (const { name } of o.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all())
    assert.ok(!JSON.stringify(o.db.prepare(`SELECT * FROM "${name}"`).all()).includes('203.0.113'), name);
});

test('X-Forwarded-For ayar yoksa yok sayılır; IPv6 /64 olarak gruplanır', () => {
  const i = { socket: { remoteAddress: '::ffff:10.0.0.5', remotePort: 5 }, headers: { 'x-forwarded-for': '1.2.3.4' } };
  assert.deepEqual(istemciIp(i, ''), { ip: '10.0.0.5', port: 5 });
  assert.equal(istemciIp(i, '10.0.0.5').ip, '1.2.3.4');
  assert.equal(ipOnek('2001:db8:1:2:3:4:5:6'), ipOnek('2001:db8:1:2::9'));
  assert.notEqual(ipOnek('2001:db8:1:2::1'), ipOnek('2001:db8:1:3::1'));
});

test('IP kaydı süresi dolunca silinir', async (t) => {
  const { o, yaz } = await hazir(t);
  await yaz('A1', 'Klima çalışmıyor');
  temizle(o.db, o.kayit, ayar, T0 + ayar.ipSaklama - 1);
  assert.equal(tara(o).length, 1);
  temizle(o.db, o.kayit, ayar, T0 + ayar.ipSaklama + 1);
  assert.equal(tara(o).length, 0);
  assert.equal(o.db.prepare('SELECT count(*) n FROM yorum').get().n, 0);
});

test('hız sınırı: kişi başına 10 dakikada 5 yorum, çerezsiz de bağlantı sınırı', async (t) => {
  const { o, s, yaz } = await hazir(t);
  const { cerez } = await yaz('A1', 'yorum sıfır');
  const kodlar = [];
  for (const k of ['bir', 'iki', 'üç', 'dört', 'beş']) kodlar.push((await yaz('A1', `yorum ${k}`, 'sefer', { Cookie: cerez })).kod);
  assert.deepEqual(kodlar, [200, 200, 200, 200, 429]);
  let son;
  for (let i = 0; i < 30; i++) son = await s.iste('/api/yorum/999/onay', {});
  assert.equal(son.kod, 429);
  const n = tara(o).length;
  for (let i = 0; i < 20; i++) await s.iste('/api/yorum', {});
  assert.equal(tara(o).length, n, 'engellenen istek kaydı büyütmez');
});

test('başka siteden yazma, yanlış host, JSON dışı ve büyük gövde reddedilir', async (t) => {
  const { s } = await hazir(t);
  const g = { hat: 'T1', tur: 'hat', metin: 'Deneme yorumu' };
  assert.equal((await s.iste('/api/yorum', g, { Origin: 'https://kotu.example' })).kod, 403);
  assert.equal((await s.iste('/api/yorum', g, { 'Sec-Fetch-Site': 'cross-site' })).kod, 403);
  assert.equal((await s.iste('/api/hat/T2', undefined, { 'Sec-Fetch-Site': 'cross-site' })).kod, 403);
  assert.equal((await s.iste('/api/yorum', g, { 'Content-Type': 'text/plain' })).kod, 415);
  assert.equal((await s.iste('/api/yorum', '[1]')).kod, 400);
  assert.equal((await s.iste('/api/yorum', '{')).kod, 400);
  assert.equal((await s.iste('/api/yorum', { metin: 'x'.repeat(5000) })).kod, 413);
  assert.equal((await s.iste('/api/hat/%E0%A4%A')).kod, 400);
  assert.equal((await s.iste('/constructor')).kod, 404);
  assert.equal((await s.iste('/../src/ayar.js')).kod, 404);
  const kod = await new Promise((r) => request({ port: s.port, host: '127.0.0.1', path: '/api/hatlar', headers: { Host: 'kotu.example' } }, (y) => { y.resume(); r(y.statusCode); }).end());
  assert.equal(kod, 421);
});

test('yorum metni olduğu gibi JSON döner, sayfada CSP var', async (t) => {
  const { s, yaz } = await hazir(t);
  await yaz('A1', '<img src=x onerror=alert(1)> sıcak');
  assert.equal((await s.iste('/api/hat/T1/arac/A1')).v.yorumlar.sefer[0].metin, '<img src=x onerror=alert(1)> sıcak');
  assert.match((await s.iste('/')).basliklar.get('content-security-policy'), /default-src 'none'/);
});

test('reddedilen numara aynı bağlantıdaki sonraki yorumu engellemez; bölünmüş numara yine yakalanır', async (t) => {
  const { yaz } = await hazir(t);
  assert.equal((await yaz('A1', '0532 123 45 67')).kod, 422);
  assert.equal((await yaz('A1', '500 numara gelmedi')).kod, 200);
  assert.equal((await yaz('A1', 'ara 0532')).kod, 200);
  assert.equal((await yaz('A1', 'devamı 123 45 67')).kod, 422);
});

test('eski hat yeniden açılınca son konum zamanı ve sınır bilgisi ekrana gider', async (t) => {
  const { o, s } = await hazir(t);
  assert.equal((await s.iste('/api/hat/T1')).v.sonKonum, T0);
  o.saat.simdi += 60 * DK;
  for (let i = 0; i < 90; i++) o.db.prepare('INSERT INTO istek VALUES (?, ?, 1)').run(o.saat.simdi, 'x');
  let v = (await s.iste('/api/hat/T1')).v;
  assert.deepEqual([v.durum, v.araclar.length, v.sonKonum], ['sinir', 0, T0]);
  v = (await s.iste('/api/hat/T1')).v;
  assert.equal(v.simdi - v.sonKonum, 60 * DK, 'ikinci yenilemede de eskiliği belli');
  assert.equal((await s.iste('/api/hat/T2')).v.sonKonum, null);
});
