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
  assert.equal(bak('123 45 67', { onceki: '0532' }), 'ret');
  assert.equal(bak('5 kişi var', { onceki: '3 koltuk boş' }), 'tamam');
});

test('kişi adı şüpheli sayılır, durak adı sayılmaz', () => {
  assert.equal(bak('Ahmet Bey burada'), 'supheli');
  assert.equal(bak('Mehmet Yılmaz arkada oturuyor'), 'supheli');
  assert.equal(bak('Ali Sami Yen çok kalabalık', { durakAdlari: sade('ALİ SAMİ YEN') }), 'tamam');
});
