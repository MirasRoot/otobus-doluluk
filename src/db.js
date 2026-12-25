import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';

function ac(yol, sema) {
  if (yol !== ':memory:') mkdirSync(dirname(yol), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(yol);
  db.exec('PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON;' + sema);
  // Windows'ta etkisizdir; orada koruma klasörün kullanıcıya özel izinleridir.
  if (yol !== ':memory:') chmodSync(yol, 0o600);
  return db;
}

export function uygulamaDb(klasor) {
  return ac(klasor ? join(klasor, 'uygulama', 'uygulama.db') : ':memory:', `
    CREATE TABLE IF NOT EXISTS istek (zaman INTEGER NOT NULL, uc TEXT NOT NULL, duzenli INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sefer (
      id INTEGER PRIMARY KEY, kapino TEXT NOT NULL, hat TEXT NOT NULL, yon TEXT NOT NULL,
      basladi INTEGER NOT NULL, goruldu INTEGER NOT NULL, bitti INTEGER, sira INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sefer_acik ON sefer (bitti, goruldu);
    CREATE TABLE IF NOT EXISTS yorum (
      id INTEGER PRIMARY KEY, tur TEXT NOT NULL, hat TEXT NOT NULL, yon TEXT, kapino TEXT, sefer INTEGER,
      durak TEXT, metin TEXT NOT NULL, zaman INTEGER NOT NULL, biter INTEGER NOT NULL,
      durum TEXT NOT NULL DEFAULT 'yayinda', onay INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS yorum_hat ON yorum (hat, tur, biter);
    CREATE INDEX IF NOT EXISTS yorum_arac ON yorum (kapino, tur, biter);
    CREATE TABLE IF NOT EXISTS doluluk (
      id INTEGER PRIMARY KEY, sefer INTEGER NOT NULL, seviye INTEGER NOT NULL, durak TEXT, zaman INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS doluluk_sefer ON doluluk (sefer, zaman);`);
}

/**
 * IP adreslerinin durduğu tek yer. Ayrı klasör ve ayrı dosya; hiçbir HTTP ucu bu tabloları döndürmez.
 * WAL kapalı: silinen satır yan dosyada kalmasın.
 */
export function kayitDb(klasor) {
  return ac(klasor ? join(klasor, 'ipkayit', 'ipkayit.db') : ':memory:', `
    PRAGMA journal_mode=DELETE;
    CREATE TABLE IF NOT EXISTS trafik (
      zaman INTEGER NOT NULL, ip TEXT NOT NULL, port INTEGER, islem TEXT NOT NULL, sonuc INTEGER NOT NULL, yorum INTEGER);
    CREATE INDEX IF NOT EXISTS trafik_zaman ON trafik (zaman);
    CREATE TABLE IF NOT EXISTS oy (
      yorum INTEGER NOT NULL, tur TEXT NOT NULL, kim TEXT NOT NULL, ip TEXT NOT NULL, neden TEXT, zaman INTEGER NOT NULL,
      PRIMARY KEY (yorum, tur, kim));`);
}

export function temizle(db, kayit, ayar, simdi = Date.now()) {
  kayit.prepare('DELETE FROM trafik WHERE zaman < ?').run(simdi - ayar.ipSaklama);
  kayit.prepare('DELETE FROM oy WHERE zaman < ?').run(simdi - ayar.omur.hat);
  db.prepare('DELETE FROM yorum WHERE biter < ? AND zaman < ?').run(simdi, simdi - ayar.yorumSaklama);
  db.prepare('DELETE FROM doluluk WHERE zaman < ?').run(simdi - ayar.omur.hat);
  db.prepare('DELETE FROM sefer WHERE goruldu < ?').run(simdi - ayar.yorumSaklama);
  db.prepare('DELETE FROM istek WHERE zaman < ?').run(simdi - 2 * 3600_000);
}
