import test from 'node:test';
import assert from 'node:assert/strict';
import { denetle, duzelt, sade } from '../src/moderasyon.js';

const bak = (m, ek) => denetle(duzelt(m), ek).karar;

test('masum yorumlar geçer', () => {
  for (const m of [
    'Klima çalışmıyor, çok sıcak', 'Çok sıkışık, sık sık duruyor', 'cok sikisik, sik sik duruyor', 'Arkadaki araç boş, bunu bırak', 'Beni eve götürün artık, ama yavaş',
    '08.00-09.00 arası binilmiyor', '07:30 ile 09:00 arası dolu, 17:00-19:00 da öyle', '34AS yerine 500T daha hızlı', '15 dk 20 dakika bekledik',
    '10 kişi ayakta, 3 koltuk boş', 'M4631 kapısı bozuk', '34 ve 500 numaralı hatlar', 'Bir iki koltuk var', 'Ali Baba durağında indim', 'Deniz tarafı boş',
    'Amcam bile oturdu', 'pikniğe gidenler var', 'Akıllı durak 5 dakika diyor',
  ]) assert.equal(bak(m, { durakAdlari: sade('ALİ BABA | KADIKÖY') }), 'tamam', m);
});

test('küfür ve atlatma denemeleri reddedilir', () => {
  for (const m of ['amk otobüsü', 'a m k', 'a.m.k', 'siktir git', 's i k t i r', '$iktir', 'orospuuu', 'OROSPU', 'şerefsizler', 'piç', 'am\u200bk', 'göt gibi', 'ａｍｋ'])
    assert.equal(bak(m), 'ret', m);
});

test('telefon, kimlik, plaka, bağlantı ve şoför reddedilir', () => {
  for (const m of [
    '0532 123 45 67 ara', '0 5 3 2 1 2 3 4 5 6 7', '+90 (532) 123-45-67', 'beş üç iki bir iki üç dört beş altı yedi', '5321234567', 'TC 12345678901',
    '34 ABC 123 plakalı', '34abc123', '06.AB.1234', 'www.ornek.com', 'ornek.com', 'a@b.com', '@hesabim takip', 'http://x', 't.me/abc',
    'Şoför çok kaba', 'soför telefonla konuşuyor', 'kaptan durmadı', 'sürücü hızlı', 'Аmk',
  ]) assert.equal(bak(m), 'ret', m);
});

test('iki yoruma bölünmüş numara yakalanır', () => {
  assert.equal(bak('123 45 67', { onceki: ['0532'] }), 'ret');
  assert.equal(bak('5 kişi var', { onceki: ['3 koltuk boş', '15 dk oldu', '20 kişi'] }), 'tamam');
});

test('kişi adı şüpheli sayılır, durak adı sayılmaz', () => {
  assert.equal(bak('Ahmet Bey burada'), 'supheli');
  assert.equal(bak('Mehmet Yılmaz arkada oturuyor'), 'supheli');
  assert.equal(bak('Ali Sami Yen çok kalabalık', { durakAdlari: sade('ALİ SAMİ YEN') }), 'tamam');
});

test('inceleme turunda bulunan atlatmalar kapalı', () => {
  for (const m of [
    '0532–123–45–67', '0532 | 123 | 45 | 67', '0532x123x45x67', '٠٥٣٢ ١٢٣ ٤٥ ٦٧', '34_ABC_123', '34–ABC–123', '34 A B C 123', '34 DE 123', '34 AS 500',
    'a/m/k', 'a,m,k', 'amk1', 'àmk', 'sik tir git', 's.1.k.t.1.r', 'SIKTIR', 'ş.o.f.ö.r kaba',
  ]) assert.equal(bak(m), 'ret', m);
  for (const m of ['mehmet yılmaz arkada', 'Kürşat Yılmaz arkada']) assert.equal(bak(m), 'supheli', m);
  assert.equal(bak('45 67', { onceki: ['0532', '123'] }), 'ret');
});

test('inceleme turunda bulunan haksız retler geçer', () => {
  const ek = { hatKodlari: new Set(['15F', '34AS']), durakAdlari: sade('SÜRÜCÜ KURSU | FATİH SULTAN MEHMET HASTANESİ | KAPTAN PAŞA') };
  for (const m of [
    '15F 20 dakikadır gelmedi', '34AS 25 dakika bekletti', '07 den 09 a kadar dolu', '12 boş 34 dolu', '15 20 25 30 35 40 dakika bekledik', 'seferler sıktır', 'düğmeye uzun sıktım',
    'Amine Hatun Camii önü', 'Klima yok. Net söylüyorum', 'Sürücü Kursu durağı dolu', 'Kaptan durağı kalabalık', 'Kaptan Paşa boş', 'Fatih Sultan Mehmet Köprüsü tıkalı', 'CAN SIKICI kalabalık', 'sık tır geçiyor',
  ]) assert.equal(bak(m, ek), 'tamam', m);
});

test('ikinci tur: bitişik numara ve kaptan kaçağı kapalı, masumlar açık', () => {
  for (const m of ['05321234567den ara', 'tel05321234567', 'O532 123 45 67', 'Kaptan durakta durmadı', 'kaptan durağa girmedi', '34 abc 12x 34 ABC 12', '15 dk 34 ABC 12']) assert.equal(bak(m), 'ret', m);
  for (const m of ['15 DK 20 KİŞİ bindi', 'Kaptan-ı Derya durağı dolu', '500 numara gelmedi', '34AS 500T 15F hepsi dolu']) assert.equal(bak(m), 'tamam', m);
});
