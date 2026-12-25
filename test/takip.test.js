import test from 'node:test';
import assert from 'node:assert/strict';
import { kur, T0, kayitSatiri, yerde } from './yardimci.js';
import { saatZamani, tamZaman, gunSonu } from '../src/zaman.js';
import { hatAyikla, filoAyikla, durakAyikla, jsonSonuc } from '../src/iett.js';
import { siraBul, koddanSira } from '../src/takip.js';

const DK = 60_000;
const sefer = (o, k = 'A1') => o.takip.araclar.get(k)?.sefer;

test('filo saati: gelecekteki saat dünden sayılır, gece yarısı doğru', () => {
  assert.equal(saatZamani('14:59:30', T0), T0 - 30_000);
  assert.equal(saatZamani('23:03:50', T0), Date.UTC(2026, 11, 24, 20, 3, 50));
  const gece = Date.UTC(2026, 11, 25, 21, 0, 20);
  assert.equal(saatZamani('23:59:50', gece), gece - 30_000);
  assert.equal(saatZamani('00:00:10', gece), gece - 10_000);
  assert.equal(tamZaman('2026-12-25 15:00:00'), T0);
  assert.equal(gunSonu(T0), Date.UTC(2026, 11, 25, 21));
  assert.equal(saatZamani('', T0), null);
});

test('İETT yanıtı ayıklanır; plaka alınmaz; hata yanıtı liste sayılmaz', () => {
  const h = hatAyikla([{ kapino: 'C-1', boylam: '29.0', enlem: '41.0', guzergahkodu: 'THSS_7_G_D90', son_konum_zamani: '2026-12-25 15:00:00', yakinDurakKodu: '5' }, { kapino: 'C-2', boylam: '0', enlem: '0' }]);
  assert.deepEqual(h, [{ kapino: 'C-1', lat: 41, lon: 29, zaman: T0, yon: 'G', anaGuzergah: false, durakKodu: '5' }]);
  const f = filoAyikla([{ KapiNo: 'C-1', Enlem: '41', Boylam: '29', Saat: '15:00:00', Plaka: '34 X 1' }], T0);
  assert.deepEqual(Object.keys(f[0]).sort(), ['kapino', 'lat', 'lon', 'zaman']);
  assert.throws(() => jsonSonuc('<soap:Fault/>', 'GetX'));
  assert.deepEqual(jsonSonuc('<GetXResult>[{"a":"&lt;&#350;"}]</GetXResult>', 'GetX'), [{ a: '<Ş' }]);
  const t = (n, k) => `<Table><HATKODU>1</HATKODU><YON>G</YON><SIRANO>${n}</SIRANO><DURAKKODU>${k}</DURAKKODU><DURAKADI>x</DURAKADI><XKOORDINATI>29</XKOORDINATI><YKOORDINATI>41</YKOORDINATI></Table>`;
  assert.deepEqual(durakAyikla(t(2, 'b') + t(1, 'a') + t(2, 'c'))['1'].G.duraklar.map((d) => d.kod), ['a', 'b', 'c']);
});

test('filo konumu ilerletir, sefer aynı kalır', () => {
  const o = kur();
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 3, T0)], T0);
  const s = sefer(o);
  o.takip.filoGeldi([{ kapino: 'A1', ...yerde('G', 6), zaman: T0 + 5 * DK }], T0 + 5 * DK);
  assert.equal(o.takip.arac('T1', 'A1', T0 + 5 * DK).sira, 6);
  assert.equal(sefer(o), s);
});

test('yeni sefer: yön değişimi, hat değişimi, aynı yönde başa dönüş, uzun kopma', () => {
  for (const [ad, satir, z, hat] of [
    ['yön', kayitSatiri('A1', 'D', 1, T0 + 9 * DK), 9, 'T1'],
    ['hat', kayitSatiri('A1', 'G', 18, T0 + 9 * DK), 9, 'T2'],
    ['başa dönüş', kayitSatiri('A1', 'G', 1, T0 + 9 * DK), 9, 'T1'],
    ['kopma', kayitSatiri('A1', 'G', 18, T0 + 30 * DK), 30, 'T1'],
  ]) {
    const o = kur();
    o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 17, T0)], T0);
    const s = sefer(o);
    o.takip.hatGeldi(hat, [satir], T0 + z * DK);
    assert.notEqual(sefer(o), s, ad);
    assert.ok(o.db.prepare('SELECT bitti FROM sefer WHERE id = ?').get(s).bitti, ad);
  }
});

test('GPS sapması yeni sefer açmaz', () => {
  const o = kur();
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 10, T0)], T0);
  const s = sefer(o);
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 9, T0 + DK)], T0 + DK);
  assert.equal(sefer(o), s);
});

test('eski eşleme, rotadan uzaklaşma ve bayat konum aracı gizler', () => {
  const o = kur();
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 3, T0)], T0);
  assert.ok(o.takip.arac('T1', 'A1', T0 + 4 * DK));
  assert.equal(o.takip.arac('T1', 'A1', T0 + 6 * DK), null, 'konum 5 dk’dan eski');
  o.takip.filoGeldi([{ kapino: 'A1', ...yerde('G', 5), zaman: T0 + 18 * DK }], T0 + 18 * DK);
  assert.ok(o.takip.arac('T1', 'A1', T0 + 18 * DK), 'filo ilerleme gösterdi, eşleme uzar');
  o.takip.filoGeldi([{ kapino: 'A1', ...yerde('G', 19), zaman: T0 + 20 * DK }], T0 + 20 * DK);
  assert.equal(o.takip.arac('T1', 'A1', T0 + 20 * DK), null, 'son durakta gizlenir');
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'D', 2, T0 + 21 * DK)], T0 + 21 * DK);
  o.takip.filoGeldi([{ kapino: 'A1', lat: 41.05, lon: 29, zaman: T0 + 22 * DK }], T0 + 22 * DK);
  assert.equal(o.takip.arac('T1', 'A1', T0 + 22 * DK), null, 'rotadan uzak');
});

test('bir yanıtta düşen araç gizlenir ama seferi sürer; ikinci yokluk bırakır', () => {
  const o = kur();
  const iki = (z, l) => o.takip.hatGeldi('T1', l.map((k) => kayitSatiri(k, 'G', 5, z)), z);
  iki(T0, ['A1', 'A2']);
  const s = sefer(o);
  iki(T0 + DK, ['A2']);
  assert.equal(o.takip.arac('T1', 'A1', T0 + DK), null);
  iki(T0 + 2 * DK, ['A1', 'A2']);
  assert.equal(sefer(o), s);
  iki(T0 + 3 * DK, ['A2']);
  iki(T0 + 4 * DK, ['A2']);
  assert.equal(sefer(o), undefined);
});

test('dolu hattın ilk boş yanıtına inanılmaz', () => {
  const o = kur();
  o.takip.hatGeldi('T1', ['A1', 'A2', 'A3'].map((k) => kayitSatiri(k, 'G', 5, T0)), T0);
  assert.equal(o.takip.hatGeldi('T1', [], T0 + DK), false);
  assert.ok(o.takip.arac('T1', 'A1', T0 + DK));
  assert.equal(o.takip.hatGeldi('T1', [], T0 + 2 * DK), true);
});

test('halka hatta yinelenen durakta önceki yere yakın olan seçilir', () => {
  const l = [0, 1, 2, 3, 4, 5, 6, 0].map((i) => ({ lat: 41, lon: 29 + i * 0.01 }));
  assert.equal(siraBul(l[0], l, null), 0);
  assert.equal(siraBul(l[0], l, 6), 7);
});

test('yeniden başlatmada açık sefer sürer', () => {
  const o = kur();
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 5, T0)], T0);
  const s = sefer(o);
  const y = new o.takip.constructor(o.db, o.takip.duraklar, o.takip.t);
  y.yukle(T0 + 2 * DK);
  assert.equal(y.arac('T1', 'A1', T0 + 2 * DK), null, 'doğrulanana kadar gizli');
  y.hatGeldi('T1', [kayitSatiri('A1', 'G', 6, T0 + 3 * DK)], T0 + 3 * DK);
  assert.equal(y.araclar.get('A1').sefer, s);
});

test('dönüşe geçen araç eski yönde gösterilmez; hat ucu doğrulayınca yeni sefer açılır', () => {
  const o = kur();
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 17, T0)], T0);
  const s = sefer(o);
  const filo = (i, dk) => o.takip.filoGeldi([{ kapino: 'A1', ...yerde('G', i), zaman: T0 + dk * DK }], T0 + dk * DK);
  filo(18, 1);
  assert.ok(o.takip.arac('T1', 'A1', T0 + DK));
  filo(16, 3); filo(14, 4);
  assert.equal(o.takip.arac('T1', 'A1', T0 + 4 * DK), null);
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'D', 6, T0 + 5 * DK)], T0 + 5 * DK);
  assert.ok(o.takip.arac('T1', 'A1', T0 + 5 * DK));
  assert.notEqual(sefer(o), s);
});

test('hat ucundan gelen rotadan uzak araç da gizlenir', () => {
  const o = kur();
  o.takip.hatGeldi('T1', [{ ...kayitSatiri('A1', 'G', 5, T0), lat: 41.05 }], T0);
  assert.equal(o.takip.arac('T1', 'A1', T0), null);
});

test('durak kodu halka hatta doğru bacağı seçer; belirsizse araç gizlenir', () => {
  const l = [['a', 0], ['b', 1], ['c', 2], ['c2', 2], ['b2', 1], ['b', 1], ['a', 0]].map(([kod, x]) => ({ kod, lat: 41, lon: 29 + x * 0.01 }));
  assert.equal(koddanSira({ ...l[4], durakKodu: 'b2' }, l, null), 4);
  assert.equal(koddanSira({ ...l[1], durakKodu: 'b' }, l, null), null);
  assert.equal(koddanSira({ ...l[1], durakKodu: 'b' }, l, 4), 5);
  assert.equal(koddanSira({ ...l[0], durakKodu: 'a' }, l, null), 0);
});

test('aynı yönde yarım tur geri gidiş ve kısa hat dönüşü yeni seferdir', () => {
  const t = kur().takip;
  assert.ok(t.basaDondu(17, 5, 20));
  assert.ok(t.basaDondu(2, 0, 3));
  assert.ok(!t.basaDondu(10, 8, 20));
  assert.ok(!t.basaDondu(1, 0, 3));
});

test('belirsiz bacak kesinleşene kadar gizli kalır, sefer korunur', () => {
  const o = kur();
  const l = [['a', 0], ['b', 1], ['c', 2], ['d', 2], ['e', 1], ['b', 1], ['f', 0]].map(([kod, x]) => ({ kod, ad: kod, lat: 41, lon: 29 + x * 0.01 }));
  o.takip.duraklar = { L: { G: { ad: '', duraklar: l } } };
  const gel = (i, dk) => o.takip.hatGeldi('L', [{ kapino: 'A1', lat: l[i].lat, lon: l[i].lon, zaman: T0 + dk * DK, yon: 'G', anaGuzergah: true, durakKodu: l[i].kod }], T0 + dk * DK);
  gel(5, 0); gel(5, 1);
  assert.equal(o.takip.arac('L', 'A1', T0 + DK), null);
  const s = sefer(o);
  gel(6, 2);
  assert.equal(o.takip.arac('L', 'A1', T0 + 2 * DK).sira, 6);
  assert.equal(sefer(o), s);
});

test('filodan eski hat yanıtı dönen aracı geri getirmez', () => {
  const o = kur();
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 17, T0)], T0);
  o.takip.filoGeldi([{ kapino: 'A1', ...yerde('G', 14), zaman: T0 + 3 * DK }], T0 + 3 * DK);
  o.takip.hatGeldi('T1', [kayitSatiri('A1', 'G', 18, T0 + 2 * DK)], T0 + 3 * DK);
  assert.equal(o.takip.arac('T1', 'A1', T0 + 3 * DK), null);
});
