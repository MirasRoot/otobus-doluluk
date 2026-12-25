// Çift tıkla başlatma: sunucu açık değilse açar, sonra tarayıcıda gösterir.
import { spawn } from 'node:child_process';
import { ayar } from '../src/ayar.js';

// localhost başka bir programa (::1) gidebilir; sunucu yalnız 127.0.0.1'i dinler.
const adres = `http://127.0.0.1:${ayar.port}`;

async function acikMi() {
  try {
    const y = await fetch(`http://127.0.0.1:${ayar.port}/api/hatlar`, { signal: AbortSignal.timeout(2000) });
    return Array.isArray((await y.json()).hatlar);
  } catch { return false; }
}

function tarayici() {
  if (process.env.TARAYICI_ACMA) return;
  const [komut, ...arg] = process.platform === 'win32' ? ['explorer.exe', adres] : [process.platform === 'darwin' ? 'open' : 'xdg-open', adres];
  spawn(komut, arg, { detached: true, stdio: 'ignore' }).on('error', () => console.log(`Tarayıcı açılamadı; adres: ${adres}`)).unref();
}

if (await acikMi()) {
  console.log('Uygulama zaten açık, tarayıcıda gösteriliyor.');
  tarayici();
} else {
  await import('../src/index.js');
  for (let i = 0; i < 40 && !(await acikMi()); i++) await new Promise((r) => setTimeout(r, 250));
  tarayici();
  console.log('\nUygulama bu pencere açık kaldıkça çalışır. Kapatmak için pencereyi kapat.');
}
