// Kural katmanı. Sonuç: { karar: 'tamam' | 'ret' | 'supheli', neden }
const aksansiz = (s) =>
  s.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/ı/g, 'i').replace(/İ/g, 'I')
    .replace(/\p{Nd}/gu, (c) => rakam(c));
const kucuk = (s) => s.toLocaleLowerCase('tr');
export const sade = (s) => aksansiz(kucuk(s));

/** Unicode'da her rakam takımı 0'dan 9'a ardışıktır. */
function rakam(c) {
  if (c <= '9') return c;
  let k = c.codePointAt(0), n = 0;
  while (n < 9 && /\p{Nd}/u.test(String.fromCodePoint(k - 1))) { k--; n++; }
  return String(n);
}

export function duzelt(metin) {
  return String(metin).normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[\p{Cc}\s]+/gu, ' ').trim();
}

const ayrac = (s) => s.replace(/[^\p{L}\d]+/gu, ' ').trim();
/** "s i k", "a/m/k", "ş.o.f.ö.r" gibi tek tek yazılmış harfleri birleştirir. */
const bitistir = (s) => s.replace(/(?<![\p{L}\d])[\p{L}\d](?: [\p{L}\d](?![\p{L}\d])){2,}/gu, (m) => m.replaceAll(' ', ''));
const tekrarsiz = (s) => s.replace(/(\p{L})\1{2,}/gu, '$1');
const harfle = (s) => s.replace(/[@4]/g, 'a').replace(/[$5]/g, 's').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/3/g, 'e');

const kelime = (govde) => new RegExp(`(?<!\\p{L})(?:${govde})(?!\\p{L})`, 'u');
// "sık", "sıkışık", "götür", "ama", "tır" gibi masum sözcüklere değmemeli.
const KUFUR_SADE = kelime(
  'a+m+k+|a+q+|a+m+q+|am[iı]na|am[iı]ne koy\\p{L}*|amc[iı]k\\p{L}*|orospu\\p{L}*|orosbu\\p{L}*|siktir\\p{L}*|sikeyim|sikerim|sikerler|sikecem|sikecegim|siktigim\\p{L}*|siktim\\p{L}*|' +
  'yarrak\\p{L}*|yarak|tasak\\p{L}*|pezevenk\\p{L}*|kahpe\\p{L}*|ibne\\p{L}*|gavat\\p{L}*|pust(lar)?|serefsiz\\p{L}*|kaltak\\p{L}*|surtuk\\p{L}*|gotveren\\p{L}*|gotlek\\p{L}*|kodumun\\p{L}*');
const KUFUR_TR = kelime('piç(ler|i|in)?|göt(ü|üm|ün|üne|e|ler)?|döl(ü|ler)|oç|yavşak\\p{L}*|sik(im|ik|ti|tin)|sik tir\\p{L}*');

/** Aksansız ama ı/i ayrımı korunmuş: "sıktır" masum, "siktir" değil. Büyük I ikisi de olabilir. */
const kufurIcin = (s) => [kucuk(s), s.toLowerCase()].map((t) =>
  t.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/\p{Nd}/gu, (c) => rakam(c)));

const SAYI = { sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 1, yirmi: 2, otuz: 3, kirk: 4, elli: 5, altmis: 6, yetmis: 7, seksen: 8, doksan: 9, yuz: '' };
const SAAT_YAZIMI = /(?<!\d)([01]?\d|2[0-3])[:.][0-5]\d(\s*(-|–|ile|ve)\s*([01]?\d|2[0-3])[:.][0-5]\d)?(?!\s*[.:-]?\s*\d)/g;

/** Yan yana duran rakam gruplarını dizi dizi verir: "0532 123 45 67" -> [["0532","123","45","67"]] */
function rakamDizileri(metin) {
  const s = ayrac(sade(metin).replace(SAAT_YAZIMI, ' ; saat ; '))
    .replace(/\p{L}+/gu, (k) => (k in SAYI ? ` ${SAYI[k]} ` : k))
    .replace(/(?<!\p{L})o(?=\d)/gu, '0').replace(/(?<=\d)[xo](?=\d)/g, ' ').replace(/ +/g, ' ');
  return (s.match(/\d+(?: \d+)*/g) ?? []).map((d) => d.split(' '));
}

const CEP = /^(0{0,2}90)?0?5\d{9}$/;
const SABIT = /^(0{0,2}90)?0[2-4]\d{9}$/;

function numaraVar(grup) {
  if (grup.some((g) => g.length >= 9)) return true;
  if (grup.length >= 7 && grup.every((g) => g.length === 1)) return true;
  for (let i = 0; i < grup.length; i++) {
    let t = '';
    for (let j = i; j < grup.length && t.length < 15; j++) {
      t += grup[j];
      if (CEP.test(t) || SABIT.test(t)) return true;
    }
  }
  return false;
}

const PLAKA = /(?<![\p{L}\d])(0[1-9]|[1-7]\d|8[01]) ?([a-z](?: ?[a-z]){0,2}) ?(\d{2,5})(?![\p{L}\d])/giu;
// Harf sayısına göre rakam sayısı: 34 A 1234, 34 AB 123, 34 ABC 12
const PLAKA_HANE = { 1: [4, 5], 2: [3, 4], 3: [2, 3, 4] };
const PLAKA_DEGIL = new Set(['ve', 'dk', 'da', 'de', 'den', 'dan', 'ten', 'tan', 'sn', 'tl', 'km', 'm', 'no', 'la', 'le', 'ya', 'ta', 'te', 'ila', 'ile', 'mi', 'x']);

/** Çakışan eşleşmeleri de verir: "15 dk 34 ABC 12" içinde ilk aday plakayı yutmasın. */
function* plakaAdaylari(s) {
  PLAKA.lastIndex = 0;
  for (let m; (m = PLAKA.exec(s)); PLAKA.lastIndex = m.index + 1) yield m;
}

const BAG = /https?:|www\.|(?<![\p{L}\d])[\p{L}\d-]+(\.| \. ?)(com|net|org|tr|io|me|co|app|xyz|gg|ly|info|link)(?![\p{L}\d])|[\p{L}\d]@[\p{L}\d]|(^|\s)@[\p{L}\d_]{3,}/iu;

const SOFOR = /(?<!\p{L})(sof[oe]r\p{L}*|surucu\p{L}*|kaptan(a|i|in|im|imiz|imiza|dan|lar\p{L}*)?(?! (pasa|duragi|i derya)(?!\p{L}))|direksiyondaki\p{L}*)(?!\p{L})/u;

const kume = (s) => new Set(s.split(' '));
const AD = kume('ahmet mehmet mustafa huseyin hasan ibrahim ismail osman yusuf murat omer ramazan halil suleyman abdullah mahmut recep salih fatih kadir emre hakan adem kemal yasar bekir musa metin orhan burak serkan furkan mert selim onur kerem tolga volkan cengiz erdal kursat ugur gokhan ' +
  'fatma ayse emine hatice zeynep elif meryem serife zehra sultan hanife merve havva zeliha esra ozlem yasemin hulya sevim tugba busra kubra betul seda ebru gamze ali veli can cem kaan eren arda berk selin ece naz melek leyla gul');
const SOYAD = kume('yilmaz kaya demir sahin celik yildiz yildirim ozturk aydin ozdemir arslan dogan kilic aslan cetin koc kurt ozkan simsek polat korkmaz erdogan yavuz acar aktas unal tekin ates kaplan bulut turan guler avci keskin');
const YER = kume('koprusu caddesi sokak sokagi cadde duragi durak camii cami metro mahallesi parki hastanesi lisesi okulu meydani sitesi pasa hatun');
const HITAP = kume('bey hanim abi abla amca usta hoca teyze dayi reis');

/** Ad + hitap, ad + soyad ya da büyük harfli ad + büyük harfli sözcük. Durak adları ("Ali Sami Yen") hariç. */
function kisiAdi(metin, durakAdlari) {
  const k = metin.match(/\p{L}+/gu) ?? [];
  let yerde = false; // önceki sözcükle birlikte bir yer adının parçası
  for (let i = 0; i < k.length - 1; i++) {
    const ad = sade(k[i]), sonra = sade(k[i + 1]);
    const oncekiYerde = yerde;
    yerde = ad.length > 2 && durakAdlari.includes(`${ad} ${sonra}`);
    if (!AD.has(ad) || yerde || oncekiYerde || YER.has(sonra)) continue;
    if (HITAP.has(sonra) || SOYAD.has(sonra)) return true;
    if (/^\p{Lu}\p{Ll}/u.test(k[i]) && /^\p{Lu}\p{Ll}/u.test(k[i + 1])) return true;
  }
  return false;
}

/**
 * @param {string} metin duzelt() çıktısı
 * @param {{ durakAdlari?: string, hatKodlari?: { has(kod: string): boolean }, onceki?: string[] }} ek
 *   onceki: aynı bağlantıdan az önce gelen metinler (birkaç yoruma bölünmüş numara için)
 */
export function denetle(metin, { durakAdlari = '', hatKodlari = new Set(), onceki = [] } = {}) {
  const ret = (neden) => ({ karar: 'ret', neden });
  if (/(?=\p{L})(?!\p{Script=Latin})./u.test(metin)) return ret('Yalnız Latin harfleri kullanılabilir.');

  const s = sade(metin);
  const duz = ayrac(s);
  const bitisik = bitistir(duz);
  const kufurlu = kufurIcin(metin).flatMap((t) => {
    const b = bitistir(ayrac(t));
    return [ayrac(t), b, harfle(t), harfle(b)];
  });
  if (kufurlu.some((t) => KUFUR_SADE.test(t) || KUFUR_SADE.test(tekrarsiz(t)))
    || KUFUR_TR.test(ayrac(kucuk(metin))) || KUFUR_TR.test(tekrarsiz(bitistir(ayrac(kucuk(metin))))))
    return ret('Küfür içeren yorum yayımlanmaz.');

  if (BAG.test(metin)) return ret('Bağlantı, e-posta ya da kullanıcı adı yazılamaz.');

  const diziler = rakamDizileri(metin);
  const uzun = (d) => d.flat().filter((g) => g.length >= 2);
  const toplu = [...onceki.flatMap((m) => uzun(rakamDizileri(m))), ...uzun(diziler)];
  if (diziler.some(numaraVar) || (onceki.length && uzun(diziler).join('').length >= 3 && numaraVar(toplu)))
    return ret('Telefon ya da kimlik numarası yazılamaz.');

  for (const m of plakaAdaylari(ayrac(aksansiz(metin)))) {
    const harf = m[2].replaceAll(' ', '');
    if (!PLAKA_HANE[harf.length].includes(m[3].length)) continue;
    const ayri = m[0].startsWith(`${m[1]} `) && m[0].endsWith(` ${m[3]}`);
    // "12 boş 34 dolu", "07 den 09 a": ayrı yazılmış küçük harfli sözcük, iki haneli sayı.
    const gunluk = harf === harf.toLowerCase() && ayri && (PLAKA_DEGIL.has(harf) || (m[3].length === 2 && !m[2].includes(' ')));
    const hatKodu = m[0].startsWith(`${m[1]}${m[2]} `) && hatKodlari.has(m[1] + m[2].toUpperCase());
    if (!gunluk && !hatKodu) return ret('Plakaya benziyor. Araç zaten kapı numarasıyla seçili; hat kodunu bitişik yaz.');
  }
  const sofor = SOFOR.exec(duz);
  const soforYeri = sofor && durakAdlari.includes(duz.slice(sofor.index).split(' ', 2).join(' ')) && duz.slice(sofor.index).includes(' ');
  if ((sofor && !soforYeri) || SOFOR.test(bitisik.replace(sofor?.[0] ?? '', ''))) return ret('Şoför hakkında yorum alınmaz. Şikâyet için ALO 153 kullanılabilir.');
  if (kisiAdi(metin, durakAdlari)) return { karar: 'supheli', neden: 'Kişi adı gibi görünüyor. Adı çıkarıp yeniden yaz.' };
  return { karar: 'tamam' };
}
