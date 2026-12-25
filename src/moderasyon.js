// Kural katmanı. Sonuç: { karar: 'tamam' | 'ret' | 'supheli', neden }
const kucuk = (s) => s.toLocaleLowerCase('tr');
export const sade = (s) =>
  kucuk(s).replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c]);

export function duzelt(metin) {
  return String(metin).normalize('NFKC').replace(/[\p{Cf}\p{Mn}]/gu, '').replace(/[\p{Cc}\s]+/gu, ' ').trim();
}

const S = '(?<![\\p{L}\\d])';
const E = '(?![\\p{L}\\d])';
const kelime = (govde, bayrak = 'u') => new RegExp(`${S}(?:${govde})${E}`, bayrak);

// "sık", "sıkışık", "götür", "ama" gibi masum sözcüklere değmemeli.
const KUFUR_SADE = kelime(
  'a+m+k+|a+q+|a+m+q+|amin[ae]( koy\\p{L}*)?|amcik\\p{L}*|orospu\\p{L}*|orosbu\\p{L}*|oc|siktir\\p{L}*|sikeyim|sikerim|sikerler|sikecem|sikecegim|siktigim\\p{L}*|siktim\\p{L}*|' +
  'yarrak\\p{L}*|yarak|tasak\\p{L}*|pezevenk\\p{L}*|kahpe\\p{L}*|ibne\\p{L}*|gavat\\p{L}*|pust(lar)?|serefsiz\\p{L}*|kaltak\\p{L}*|surtuk\\p{L}*|gotveren\\p{L}*|gotlek\\p{L}*|kodumun\\p{L}*');
const KUFUR_TR = kelime('piç(ler|i|in)?|göt(ü|üm|ün|üne|e|ler)?|döl(ü|ler)|yavşak\\p{L}*|sik(im|ik|ti|tin)');
const harfle = (s) => s.replace(/[@4]/g, 'a').replace(/[$5]/g, 's').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/3/g, 'e');

const SAYI = { sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 1, yirmi: 2, otuz: 3, kirk: 4, elli: 5, altmis: 6, yetmis: 7, seksen: 8, doksan: 9, yuz: '' };
const rakamlastir = (s) => s.replace(/\p{L}+/gu, (k) => (k in SAYI ? SAYI[k] : k));

const SAAT_ARALIGI = /(?<!\d)([01]?\d|2[0-3])[:.][0-5]\d(\s*(-|–|ile|ve)\s*([01]?\d|2[0-3])[:.][0-5]\d)?(?!\s*[.:-]?\s*\d)/g;

function rakamDizileri(s) {
  return (rakamlastir(sade(s).replace(SAAT_ARALIGI, ' x ')).match(/\d(?:[\s.\-()/+_*,:]*\d)*/g) ?? []).map((d) => d.replace(/\D/g, ''));
}
const numaraMi = (d) => d.length >= 10 || /^0?5\d{8,}/.test(d);

const PLAKA = /(?<![\p{L}\d])(0[1-9]|[1-7]\d|8[01])[\s.-]*([a-z]{1,3})[\s.-]*(\d{2,5})(?![\p{L}\d])/gu;
const PLAKA_DEGIL = new Set(['ve', 'dk', 'da', 'de', 'sn', 'tl', 'km', 'no', 'la', 'le', 'ya', 'ta', 'te', 'ila', 'ile', 'mi', 'icin', 'x']);

const BAG = /https?:|www\.|(?<![\p{L}\d])[\p{L}\d-]+\s?\.\s?(com|net|org|tr|io|me|co|app|xyz|gg|ly|info|link)(?![\p{L}\d])|[\p{L}\d]@[\p{L}\d]|(^|\s)@[\p{L}\d_]{3,}/iu;

const SOFOR = /(?<![\p{L}\d])(sof[oe]r\p{L}*|surucu\p{L}*|kaptan(a|i|in|im|imiz|imiza|dan|lar\p{L}*)?|direksiyondaki\p{L}*)(?![\p{L}\d])/u;

const AD = new Set(('ahmet mehmet mustafa huseyin hasan ibrahim ismail osman yusuf murat omer ramazan halil suleyman abdullah mahmut recep salih fatih kadir emre hakan adem kemal yasar bekir musa metin orhan burak serkan furkan mert selim onur kerem tolga volkan cengiz erdal ' +
  'fatma ayse emine hatice zeynep elif meryem serife zehra sultan hanife merve havva zeliha esra ozlem yasemin hulya sevim tugba busra kubra betul seda ebru gamze ali veli can cem kaan eren arda berk selin ece naz melek leyla gul').split(' '));
const HITAP = new Set(['bey', 'hanim', 'abi', 'abla', 'amca', 'usta', 'hoca', 'teyze', 'dayi', 'reis']);

/** Ad + hitap ya da ad + büyük harfle başlayan sözcük. Durak adları ("Ali Sami Yen") hariç. */
function kisiAdi(metin, durakAdlari) {
  const k = metin.match(/\p{L}+/gu) ?? [];
  for (let i = 0; i < k.length - 1; i++) {
    if (!AD.has(sade(k[i]))) continue;
    const ikili = `${sade(k[i])} ${sade(k[i + 1])}`;
    if (HITAP.has(sade(k[i + 1]))) return true;
    if (/^\p{Lu}/u.test(k[i]) && /^\p{Lu}/u.test(k[i + 1]) && !durakAdlari.includes(ikili)) return true;
  }
  return false;
}

/**
 * @param {string} metin duzelt() çıktısı
 * @param {{ durakAdlari?: string, onceki?: string }} ek onceki: aynı kişinin az önceki yorumu (bölünmüş numara için)
 */
export function denetle(metin, { durakAdlari = '', onceki = '' } = {}) {
  const ret = (neden) => ({ karar: 'ret', neden });
  if (/(?=\p{L})(?!\p{Script=Latin})./u.test(metin)) return ret('Yalnız Latin harfleri kullanılabilir.');

  const s = sade(metin);
  const bitisik = s.replace(/(?<![\p{L}\d])(\p{L})(?:[\s.*_-]+(\p{L})(?![\p{L}\d]))+/gu, (m) => m.replace(/[^\p{L}]/gu, ''));
  const tekrar = (t) => t.replace(/(.)\1{2,}/gu, '$1');
  if ([s, bitisik, harfle(s), tekrar(s)].some((t) => KUFUR_SADE.test(t)) || KUFUR_TR.test(kucuk(metin)) || KUFUR_TR.test(tekrar(kucuk(metin))))
    return ret('Küfür içeren yorum yayımlanmaz.');

  if (BAG.test(metin)) return ret('Bağlantı, e-posta ya da kullanıcı adı yazılamaz.');
  const d = rakamDizileri(metin);
  const o = rakamDizileri(onceki);
  if (d.some(numaraMi) || (o.length && d.length && o.at(-1).length >= 3 && d[0].length >= 3 && /^0?5\d{8,}/.test(o.at(-1) + d[0])))
    return ret('Telefon ya da kimlik numarası yazılamaz.');
  for (const m of s.matchAll(PLAKA)) if (!PLAKA_DEGIL.has(m[2])) return ret('Plaka yazılamaz. Araç zaten kapı numarasıyla seçili.');
  if (SOFOR.test(s)) return ret('Şoför hakkında yorum alınmaz. Şikâyet için ALO 153 kullanılabilir.');
  if (kisiAdi(metin, durakAdlari)) return { karar: 'supheli', neden: 'Kişi adı gibi görünüyor. Adı çıkarıp yeniden yaz.' };
  return { karar: 'tamam' };
}
