import test from 'node:test';
import assert from 'node:assert/strict';
import { kur, kayitSatiri, T0 } from './yardimci.js';
import { SAAT } from '../src/ayar.js';

test('bir saatlik benzetim: çok hat izlenirken hiçbir kayan saatte 90 aşılmaz', async () => {
  const o = kur();
  const zamanlar = [];
  const esk = o.butce.al.bind(o.butce);
  o.butce.al = (...a) => { const i = esk(...a); if (i) zamanlar.push(o.saat.simdi); return i; };
  // Statikte iki hat var ama toplayıcı hat adından bağımsız çalışır.
  for (let s = 0; s < 3 * 3600; s += 5) {
    o.saat.simdi = T0 + s * 1000;
    if (s % 20 === 0) for (let h = 0; h < 40; h++) await o.toplayici.izle(`H${h}`, `k${h}`);
    await o.toplayici.adim();
  }
  let en = 0;
  for (const z of zamanlar) en = Math.max(en, zamanlar.filter((y) => y > z - SAAT && y <= z).length);
  assert.ok(en <= 90, `en yüksek ${en}`);
  assert.ok(o.veri.cagri.includes('filo'));
});

test('kimse bakmıyorsa istek atılmaz; tek hatta filo çekilmez', async () => {
  const o = kur();
  for (let i = 0; i < 50; i++) { o.saat.simdi += 60_000; await o.toplayici.adim(); }
  assert.equal(o.veri.cagri.length, 0);
  for (let i = 0; i < 60; i++) { o.saat.simdi += 60_000; await o.toplayici.izle('T1'); await o.toplayici.adim(); }
  assert.ok(!o.veri.cagri.includes('filo'));
  assert.ok(o.veri.cagri.length >= 45 && o.veri.cagri.length <= 62, String(o.veri.cagri.length));
});

test('aynı hattın eşzamanlı istekleri birleşir; sınır dolunca "sinir" döner', async () => {
  const o = kur({ butce: { saatlik: 2, talep: 2, talepAyrilan: 1 } });
  o.veri.hat.T1 = [kayitSatiri('A1', 'G', 3, T0)];
  await Promise.all(Array.from({ length: 20 }, () => o.toplayici.izle('T1')));
  assert.equal(o.veri.cagri.length, 1);
  assert.equal(await o.toplayici.izle('T2'), 'tamam');
  assert.equal(await o.toplayici.izle('T3'), 'sinir');
  assert.equal(o.veri.cagri.length, 2);
});

test('hata sonrası beklenir ve hak geri verilmez', async () => {
  const o = kur();
  o.veri.hata = true;
  assert.equal(await o.toplayici.izle('T1'), 'servis');
  assert.equal(await o.toplayici.izle('T1'), 'servis');
  assert.equal(o.veri.cagri.length, 1);
  assert.equal(o.butce.kullanilan(o.saat.simdi), 1);
});

test('ilk açılış seli düzenli yenilemeyi aç bırakmaz', async () => {
  const o = kur();
  for (let i = 0; i < 80; i++) await o.toplayici.izle(`H${i}`, `k${i}`);
  assert.equal(o.veri.cagri.length, 35);
  o.saat.simdi += 70_000;
  await o.toplayici.adim();
  assert.equal(o.veri.cagri.at(-1), 'filo');
});

test('bir hattın arızası öbür hatları ve filoyu durdurmaz; üç ardışık hata durdurur', async () => {
  const o = kur();
  const esk = o.toplayici.kaynak.hat;
  o.toplayici.kaynak.hat = async (h) => { if (h.startsWith('BOZUK')) { o.veri.cagri.push(h); throw new Error('x'); } return esk(h); };
  assert.equal(await o.toplayici.izle('BOZUK1', 'a'), 'servis');
  assert.equal(await o.toplayici.izle('T1', 'b'), 'tamam');
  for (const h of ['BOZUK2', 'BOZUK3', 'BOZUK4']) await o.toplayici.izle(h, h);
  assert.equal(await o.toplayici.izle('T2', 'c'), 'servis');
  o.saat.simdi += 31_000;
  assert.equal(await o.toplayici.izle('T2', 'c'), 'tamam');
});

test('bir bağlantı en çok 4 hattı canlı tutar; kişisel hak yalnız gerçek istekte harcanır', async () => {
  const o = kur();
  for (let i = 0; i < 10; i++) await o.toplayici.izle(`H${i}`, 'ayni');
  assert.equal(o.toplayici.izlenen.size, 4);
  let hak = 0;
  o.veri.hata = true;
  for (let i = 0; i < 10; i++) await o.toplayici.izle('Z', 'z', () => { hak++; return true; });
  assert.equal(hak, 1);
  o.veri.hata = false;
  assert.equal(await o.toplayici.izle('Y', 'y', () => false), 'kisisel');
  assert.ok(!o.toplayici.izlenen.has('Y'));
});

test('8 dakika önce bakılmış hat yeniden açılınca hemen tazelenir', async () => {
  const o = kur();
  o.veri.hat.T1 = [kayitSatiri('A1', 'G', 3, T0)];
  await o.toplayici.izle('T1', 'a');
  o.saat.simdi += 8 * 60_000;
  o.veri.hat.T1 = [kayitSatiri('A1', 'G', 6, o.saat.simdi)];
  await o.toplayici.izle('T1', 'a');
  assert.equal(o.takip.hatAraclari('T1', o.saat.simdi).araclar.length, 1);
});

test('yoğun yükte düzenli yenileme uzun süre durmaz; tek bozuk hat servisi kapatmaz', async () => {
  const o = kur();
  o.veri.filo = Array.from({ length: 150 }, (_, i) => ({ kapino: `X${i}`, lat: 41, lon: 29, zaman: T0 }));
  const esk = o.toplayici.kaynak.hat;
  o.toplayici.kaynak.hat = async (h) => { if (h === 'BOZUK') throw new Error('x'); return esk(h); };
  let son = T0, enUzun = 0, onceki = 0;
  for (let s = 0; s < 3 * 3600; s += 5) {
    o.saat.simdi = T0 + s * 1000;
    if (s % 20 === 0) { await o.toplayici.izle('BOZUK', 'b'); await o.toplayici.izle(`N${Math.floor(s / 60)}`, `n${s}`); }
    await o.toplayici.adim();
    if (o.toplayici.filoZamani !== onceki) { onceki = o.toplayici.filoZamani; son = o.saat.simdi; }
    enUzun = Math.max(enUzun, o.saat.simdi - son);
    assert.ok(o.toplayici.genelBekle <= o.saat.simdi, 'genel bekleme açılmamalı');
  }
  assert.ok(enUzun <= 4 * 60_000, `filo ${enUzun / 1000} sn durdu`);
});

test('sınıra takılan yeni hat sıraya girer ve düzenli yenilemeyle kendiliğinden gelir', async () => {
  const o = kur();
  for (let i = 0; i < 35; i++) await o.toplayici.izle(`H${i}`, `k${i}`);
  o.veri.hat.T1 = [kayitSatiri('A1', 'G', 3, T0)];
  assert.equal(await o.toplayici.izle('T1', 'yeni', () => true), 'sinir');
  o.veri.filo = Array.from({ length: 150 }, (_, i) => ({ kapino: `X${i}`, lat: 41, lon: 29, zaman: T0 }));
  for (let s = 0; s < 240 && !o.takip.hatZamani.has('T1'); s += 5) {
    o.saat.simdi += 5000;
    if (s % 20 === 0) await o.toplayici.izle('T1', 'yeni', () => true);
    await o.toplayici.adim();
  }
  assert.ok(o.takip.hatZamani.has('T1'), '4 dakikada gelmeli');
});

test('izlenen hattın bayat eşlemesi yeni hatların hakkını harcamaz', async () => {
  const o = kur();
  await o.toplayici.izle('T1', 'a');
  for (let s = 0; s < 90 * 60; s += 20) { o.saat.simdi += 20_000; await o.toplayici.izle('T1', 'a'); }
  assert.equal(o.veri.cagri.length, 1);
});

test('arızalı ya da sürekli belirsiz hatlar sağlam hatları aç bırakmaz', async () => {
  const o = kur();
  o.veri.filo = Array.from({ length: 150 }, (_, i) => ({ kapino: `X${i}`, lat: 41, lon: 29, zaman: T0 }));
  o.toplayici.kaynak.hat = async (h) => { if (h.startsWith('BOZUK')) throw new Error('x'); return []; };
  const hepsi = ['A', 'B', 'C', 'D', ...Array.from({ length: 6 }, (_, i) => `BOZUK${i}`)];
  let enEski = 0;
  for (let s = 0; s < 3 * 3600; s += 5) {
    o.saat.simdi = T0 + s * 1000;
    if (s % 20 === 0) for (const h of hepsi) await o.toplayici.izle(h, h);
    await o.toplayici.adim();
    if (s > 1800) for (const h of ['A', 'B', 'C', 'D']) enEski = Math.max(enEski, o.saat.simdi - (o.takip.hatZamani.get(h) ?? T0));
  }
  assert.ok(enEski <= 30 * 60_000, `sağlam hat ${Math.round(enEski / 60000)} dk eskidi`);
});
