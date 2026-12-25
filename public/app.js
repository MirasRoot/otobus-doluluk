const $ = (id) => document.getElementById(id);
const SEVIYE = ['', 'Boş yer var', 'Ayakta rahat', 'Sıkışık', 'Binilmiyor'];
const NEDEN = { kufur: 'Küfür, hakaret', kisisel: 'Kişisel bilgi', yanlis: 'Yanlış bilgi', diger: 'Diğer' };
const SVG_NS = 'http://www.w3.org/2000/svg';

let hatlar = [];
let deneme = [];
let alindi = 0;      // son başarılı yanıtın bu cihazdaki zamanı
let kopuk = false;   // son yenileme başarısız
let hat = null;      // sunucudan gelen son hat görünümü
let acik = null;     // açık aracın kapı numarası
let aracVeri = null;
let zamanlayici = null;
let sira = 0;        // geç gelen eski yanıtı elemek için
const taslak = new Map(); // yenilemede yazılan metin kaybolmasın

// Kullanıcı metni yalnız textContent ile basılır.
function el(ad, ozellik = {}, ...cocuk) {
  const e = document.createElement(ad);
  for (const [k, v] of Object.entries(ozellik)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...cocuk.filter((c) => c !== null && c !== undefined));
  return e;
}

function svgEl(ad, ozellik = {}, ...cocuk) {
  const e = document.createElementNS(SVG_NS, ad);
  for (const [k, v] of Object.entries(ozellik)) e.setAttribute(k, String(v));
  e.append(...cocuk);
  return e;
}

function otobusSemasi(seviye, eski) {
  const sinif = eski ? 'eski' : `d${seviye}`;
  return svgEl('svg', {
    class: `otobusSema ${sinif}`,
    viewBox: '0 0 94 36',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  svgEl('path', {
    class: 'govde',
    d: 'M3 5 C3 3.9 3.9 3 5 3 H80 C81.2 3 82.3 3.6 83 4.5 L89.5 13.5 C90.2 14.5 90.5 15.6 90.5 16.8 V25.5 C90.5 26.6 89.6 27.5 88.5 27.5 H79 A6 6 0 0 0 67 27.5 H27 A6 6 0 0 0 15 27.5 H5 C3.9 27.5 3 26.6 3 25.5 Z',
  }),
  svgEl('rect', { x: 6, y: 6, width: 17, height: 13, class: seviye >= 1 ? 'bolme bolmeDolu' : 'bolme' }),
  svgEl('rect', { x: 25, y: 6, width: 17, height: 13, class: seviye >= 2 ? 'bolme bolmeDolu' : 'bolme' }),
  svgEl('rect', { x: 44, y: 6, width: 17, height: 13, class: seviye >= 3 ? 'bolme bolmeDolu' : 'bolme' }),
  svgEl('path', { d: 'M63 6 H80 L86 14 V19 H63 Z', class: seviye >= 4 ? 'bolme bolmeDolu' : 'bolme' }),
  svgEl('circle', { cx: 21, cy: 28, r: 4.5, class: 'teker' }),
  svgEl('circle', { cx: 73, cy: 28, r: 4.5, class: 'teker' }));
}

async function api(yol, govde) {
  let y;
  try {
    y = await fetch(yol, govde ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) } : {});
  } catch { throw new Error('Bağlantı kurulamadı.'); }
  const v = await y.json().catch(() => ({}));
  if (!y.ok) throw Object.assign(new Error(v.hata || 'Bir sorun oldu.'), { kod: y.status });
  return v;
}

let bildirimSure;
function bildir(metin) {
  $('bildirim').textContent = metin;
  $('bildirim').hidden = false;
  clearTimeout(bildirimSure);
  bildirimSure = setTimeout(() => { $('bildirim').hidden = true; }, 5000);
}

function once(zaman, simdi) {
  const dk = Math.max(0, Math.round((simdi - zaman) / 60000));
  if (dk < 1) return 'az önce';
  if (dk < 60) return `${dk} dk önce`;
  if (dk < 1440) return `${Math.round(dk / 60)} saat önce`;
  return `${Math.round(dk / 1440)} gün önce`;
}

const sade = (s) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{Mn}/gu, '').replace(/ı/g, 'i');

function hatListesi() {
  const q = sade($('ara').value.trim());
  const son = JSON.parse(localStorage.getItem('sonHatlar') || '[]');
  const liste = (l) => el('ul', { className: 'hatlar' }, ...l.map((h) =>
    el('li', {}, el('button', { type: 'button', onclick: () => { location.hash = encodeURIComponent(h.kod); } },
      el('span', { className: 'kod', textContent: h.kod }), el('span', { className: 'hatAd', textContent: h.ad })))));
  const bul = (kodlar) => kodlar.map((k) => hatlar.find((h) => h.kod === k)).filter(Boolean);
  if (q) {
    const l = hatlar.filter((h) => sade(h.kod).startsWith(q)).concat(hatlar.filter((h) => !sade(h.kod).startsWith(q) && sade(h.ad).includes(q)));
    $('hatListe').replaceChildren(l.length ? liste(l.slice(0, 40)) : el('p', { className: 'durum', textContent: 'Bu aramaya uyan hat yok.' }));
    return;
  }
  const diger = bul(son.filter((k) => !deneme.includes(k)));
  $('hatListe').replaceChildren(
    el('h2', { textContent: 'Deneme hatları' }), liste(bul(deneme)),
    ...(diger.length ? [el('h2', { textContent: 'Son baktıkların' }), liste(diger)] : []),
    el('p', { className: 'durum', textContent: `Toplam ${hatlar.length} hat var. Öbürlerini yukarıdan ara.` }));
}

function dolulukYazisi(d, simdi) {
  if (!d) return el('span', { className: 'dolulukSatir soluk', textContent: 'Doluluk bildirilmedi' });
  const ek = d.adet > 1 ? `, ${d.adet} bildirim` : '';
  return el('span', { className: 'dolulukSatir' },
    el('span', { className: 'dolulukAna' },
      otobusSemasi(d.seviye, d.eski),
      el('span', { className: d.eski ? 'dolulukAd eski' : `dolulukAd d${d.seviye}`, textContent: SEVIYE[d.seviye] })),
    el('span', { className: 'dolulukMeta soluk', textContent: `${d.eski ? 'eski bilgi, ' : ''}${once(d.zaman, simdi)}${ek}` }));
}

function yorumSatiri(y, simdi, yenile) {
  const alt = el('div', { className: 'alt' }, el('span', { textContent: [once(y.zaman, simdi), y.durak].filter(Boolean).join(', ') }));
  const onay = el('button', {
    type: 'button', className: 'onayDugme', 'data-odak': `onay:${y.id}`, textContent: y.onay ? `Hâlâ öyle (${y.onay})` : 'Hâlâ öyle',
    onclick: async () => {
      onay.disabled = true;
      try { const r = await api(`/api/yorum/${y.id}/onay`, {}); onay.textContent = r.onay ? `Hâlâ öyle (${r.onay})` : 'Hâlâ öyle'; if (!r.sayildi) bildir('Bu bağlantıdan zaten sayılmış.'); } catch (h) { bildir(h.message); }
    },
  });
  const sikayet = el('button', {
    type: 'button', className: 'bildirDugme', 'data-odak': `bildir:${y.id}`, textContent: 'Bildir',
    onclick: () => {
      const s = el('select', {
        'aria-label': 'Bildirme nedeni',
        onchange: async () => {
          try { await api(`/api/yorum/${y.id}/bildir`, { neden: s.value }); s.replaceWith('Bildirildi'); yenile(); } catch (h) { bildir(h.message); }
        },
      }, el('option', { value: '', textContent: 'Neden?', disabled: true, selected: true }),
      ...Object.entries(NEDEN).map(([value, textContent]) => el('option', { value, textContent })));
      sikayet.replaceWith(s);
      s.focus();
    },
  });
  alt.append(el('span', { className: 'altDugmeler' }, onay, sikayet));
  return el('div', { className: 'yorum' }, el('p', { textContent: y.metin }), alt);
}

// Telefonda klavye açılınca yazı kutusuyla birlikte gönder düğmesi de görünsün.
function yaziyiGoster() {
  const a = document.activeElement;
  if (a?.tagName !== 'TEXTAREA') return;
  const g = window.visualViewport;
  if (!g) return;
  const tasan = a.form.getBoundingClientRect().bottom + 12 - (g.offsetTop + g.height);
  const bosluk = a.getBoundingClientRect().top - 12 - g.offsetTop; // kutunun üstü ekrandan çıkmasın
  if (tasan > 0 && bosluk > 0) window.scrollBy(0, Math.min(tasan, bosluk));
}

function yorumFormu(anahtar, { turler, yerTutucu, ek, bitti }) {
  const t = taslak.get(anahtar) ?? { metin: '', tur: turler[0][0] };
  taslak.set(anahtar, t);
  const sayac = el('span', { className: 'soluk sayac' });
  const hata = el('p', { className: 'hata', role: 'alert', hidden: true });
  let secim = null;
  if (turler.length > 1) {
    const aciklama = el('p', { className: 'turAciklama soluk', id: `aciklama-${anahtar}`, textContent: turler.find(([d]) => d === t.tur)?.[2] || '' });
    secim = el('fieldset', { className: 'turSecim', 'aria-label': 'Yorum türü', hidden: !t.metin.length },
      el('div', { className: 'turSecenekler' }, ...turler.map(([deger, ad, bilgi]) =>
        el('label', {},
          el('input', {
            type: 'radio', name: `tur-${anahtar}`, value: deger, checked: t.tur === deger,
            'data-odak': `tur:${anahtar}:${deger}`, 'aria-describedby': `aciklama-${anahtar}`,
            onchange: () => { t.tur = deger; aciklama.textContent = bilgi || ''; },
          }),
          el('span', { textContent: ad })))),
      aciklama);
  }
  const alan = el('textarea', {
    maxLength: 240, placeholder: yerTutucu, 'aria-label': 'Yorumun', value: t.metin,
    oninput: () => {
      sonTus = Date.now();
      t.metin = alan.value;
      sayac.textContent = `${alan.value.length}/240`;
      hata.hidden = true;
      if (secim) {
        const gizliydi = secim.hidden;
        secim.hidden = !alan.value.length;
        if (gizliydi && !secim.hidden) yaziyiGoster();
      }
    },
  });
  alan.dataset.taslak = anahtar;
  sayac.textContent = `${t.metin.length}/240`;
  const dugme = el('button', { className: 'gonder', type: 'submit', 'data-odak': `gonder:${anahtar}`, textContent: 'Yorumu gönder' });
  return el('form', {
    onsubmit: async (o) => {
      o.preventDefault();
      dugme.disabled = true;
      try {
        const r = await api('/api/yorum', { hat: hat.kod, tur: t.tur, metin: alan.value, ...ek });
        taslak.delete(anahtar);
        bildir(r.durum === 'yayinda' ? 'Yorumun yayında.' : 'Yorumun incelendikten sonra yayımlanacak.');
        bitti();
      } catch (h) { hata.textContent = h.message; hata.hidden = false; dugme.disabled = false; }
    },
  }, alan, secim, el('div', { className: 'formAlt' }, dugme, sayac), hata);
}

function aracIci(v) {
  const simdi = v.simdi;
  const yenile = () => aracAc(v.kapino, true);
  const grup = (baslik, l) => (l.length ? [el('h3', { textContent: baslik }), ...l.map((y) => yorumSatiri(y, simdi, yenile))] : []);
  const kutu = el('div', { className: 'ic' });
  kutu.append(
    ...grup('Bu seferde', v.yorumlar.sefer), ...grup('Bu araçta bugün', v.yorumlar.arac),
    ...(v.onceki ? grup(`Önündeki araçta (${v.onceki.kapino})`, v.onceki.yorumlar) : []));
  if (!v.yorumlar.sefer.length && !v.yorumlar.arac.length && !v.onceki)
    kutu.append(el('p', { className: 'soluk bosYorum', textContent: 'Bu araç için henüz yorum yok. İçindeysen ilk yazan sen ol.' }));
  kutu.append(
    el('h3', { textContent: 'Bu otobüsteysen: ne kadar dolu?' }),
    el('div', { className: 'dolu' }, ...[1, 2, 3, 4].map((s) => el('button', {
      type: 'button', className: 'doluDugme', 'data-odak': `dolu:${v.kapino}:${s}`,
      onclick: async () => {
        try {
          await api('/api/doluluk', { hat: hat.kod, kapino: v.kapino, sefer: v.sefer, seviye: s });
          bildir('Teşekkürler, bekleyenler görecek.');
          await hatYenile();
        } catch (h) { bildir(h.message); }
      },
    }, otobusSemasi(s, false), el('span', { textContent: SEVIYE[s] })))),
    yorumFormu(`arac:${v.kapino}`, {
      turler: [
        ['sefer', 'Bu sefer', 'Sefer bitince silinir.'],
        ['arac', 'Araç arızası', 'Gün sonuna kadar kalır, onaylanırsa uzar.'],
      ],
      yerTutucu: 'Klima çalışmıyor, arka taraf boş...', ek: { kapino: v.kapino, sefer: v.sefer }, bitti: hatYenile,
    }));
  return kutu;
}

const ESKI_KONUM = 2 * 60_000;
const GIZLE_KONUM = 5 * 60_000;

/** Sunucu saati. Yanıt gelmese de ilerler; yoksa eski konum "az önce" görünürdü. */
const simdiki = () => hat.simdi + (Date.now() - alindi);

function kalanYazisi(kalan, yaklasik) {
  if (kalan === 0) return el('span', { className: 'kalan yakin', textContent: 'Durağında ya da çok yakın' });
  return el('span', { className: 'kalan' },
    yaklasik ? el('span', { className: 'kalanOn', textContent: 'Yaklaşık' }) : null,
    yaklasik ? ' ' : null,
    el('span', { className: 'kalanSayi', textContent: String(kalan) }),
    ' ',
    el('span', { className: 'kalanMetin', textContent: 'durak kaldı' }));
}

function aracKarti(a, hedef, simdi, son) {
  const eski = simdi - a.konumZamani > ESKI_KONUM;
  const kalan = hedef - a.sira;
  const kalkmadi = a.sira === 0 ? 'ilk durakta, kalkmamış olabilir' : a.durak;
  const acikMi = acik === a.kapino;
  const sinif = ['arac', acikMi ? 'acik' : '', son ? 'son' : ''].filter(Boolean).join(' ');
  const li = el('li', { className: sinif }, el('button', {
    type: 'button', className: 'aracBas', 'data-odak': `arac:${a.kapino}`, 'aria-expanded': String(acikMi), onclick: () => aracAc(a.kapino),
  },
  kalanYazisi(kalan, a.yaklasik || eski),
  dolulukYazisi(a.doluluk, simdi),
  a.yorumSayisi ? el('span', { className: 'yorumVar', textContent: `${a.yorumSayisi} yorum` }) : null,
  el('span', { className: 'konumSatir soluk' },
    el('span', { className: 'durakBilgi' },
      `${kalkmadi}, `,
      el('span', { className: eski ? 'eskiKonum' : '', textContent: `${eski ? 'eski konum, ' : 'konum '}${once(a.konumZamani, simdi)}` })),
    el('span', { className: 'kapi', textContent: a.kapino }))));
  if (acikMi && aracVeri?.kapino === a.kapino) li.append(aracIci(aracVeri));
  return li;
}

function durumYazisi(yaklasan, toplam) {
  if (!toplam && uyariYazisi()) return '';
  const b = hat.belirsiz ? ` ${hat.belirsiz} aracın yönü doğrulanıyor, kesinleşince görünecek.` : '';
  if (!toplam) return `Bu yönde şu an görünen araç yok.${b}`;
  if (!yaklasan) return `Durağına yaklaşan araç yok; ${toplam} araç durağını geçmiş.${b}`;
  return `Durağına yaklaşan ${yaklasan} araç.${b}`;
}

// Yazarken ya da liste kutusu açıkken yenileme bekler; alan yalnızca odaktaysa beklemez.
let sonTus = 0;
function mesgul() {
  const a = document.activeElement;
  return (a?.tagName === 'SELECT' && !['yon', 'durak'].includes(a.id)) || Date.now() - sonTus < 10_000;
}

/** Veri neden eksik ya da eski? Sorun yoksa boş. */
function uyariYazisi() {
  if (kopuk) return `Bağlantı kurulamıyor. Bilgiler ${once(alindi, Date.now())} alındı; araçlar o zamandan beri ilerlemiş olabilir.`;
  if (hat.durum === 'kisisel') return 'Kısa sürede çok hat açtın. Birkaç dakika sonra yeniden dene; bu hattın yorumlarını şimdi de okuyabilirsin.';
  if (hat.durum === 'servis') return 'İETT konum servisi şu an yanıt vermiyor. Sayfa açık kalsın, gelince kendiliğinden görünür.';
  const gorunen = hat.araclar.some((a) => simdiki() - a.konumZamani <= GIZLE_KONUM);
  if (hat.durum === 'sinir' && !gorunen) return 'İETT saatte sınırlı sayıda sorguya izin veriyor ve bu saatin hakkı doldu. Hattın sıraya alındı; sayfa açık kalsın, araçlar gelince kendiliğinden görünür.';
  const eslemeEski = simdiki() - (hat.esleme ?? 0) > 15 * 60_000;
  if (!gorunen && (simdiki() - (hat.sonKonum ?? 0) > GIZLE_KONUM || (eslemeEski && !hat.belirsiz))) return 'Bu hat için bir süredir yeni konum gelmedi. Araç olmadığı anlamına gelmez; sayfa açık kalsın, gelince kendiliğinden görünür.';
  if (!gorunen && hat.belirsiz && eslemeEski) return 'Şu an çok hat izlendiği için bu hattın bilgisi gecikiyor. Yerinden emin olmadığımız araçları göstermiyoruz; sayfa açık kalsın.';
  return '';
}

function odagiKoru(ciz) {
  const a = document.activeElement;
  const { taslak: anahtar, odak } = a?.dataset ?? {};
  const secim = anahtar && [a.selectionStart, a.selectionEnd];
  ciz();
  if (!anahtar && !odak) return;
  const yeni = [...document.querySelectorAll(anahtar ? '[data-taslak]' : '[data-odak]')].find((x) => (anahtar ? x.dataset.taslak === anahtar : x.dataset.odak === odak));
  yeni?.focus({ preventScroll: true });
  if (anahtar) yeni?.setSelectionRange(...secim);
}

// Dikey hat çizgisindeki araçları ve aradaki boş durakları oluşturur.
function hatCizgisi(yaklasan, duraklar, hedef, simdi) {
  const ogeler = [];
  const kesinDegil = (a) => a.yaklasik || simdi - a.konumZamani > ESKI_KONUM;
  let oncekiSira = hedef;
  yaklasan.forEach((a, i) => {
    const aradaki = oncekiSira - a.sira - 1;
    const yaklasik = kesinDegil(a) || (i > 0 && kesinDegil(yaklasan[i - 1]));
    if (aradaki > 0 && aradaki <= 3 && !yaklasik) {
      for (let s = oncekiSira - 1; s > a.sira; s--) {
        ogeler.push(el('li', { className: 'araDurak' }, el('span', { className: 'araAd', textContent: duraklar[s].ad })));
      }
    } else if (aradaki > 0) {
      const bos = el('li', { className: 'bosAralik' },
        el('span', { className: 'bosSayi', textContent: `arada ${yaklasik ? 'yaklaşık ' : ''}${aradaki} durak` }));
      bos.style.setProperty('--bos', String(Math.min(aradaki, 12)));
      ogeler.push(bos);
    }
    const son = i === yaklasan.length - 1;
    ogeler.push(aracKarti(a, hedef, simdi, son));
    oncekiSira = a.sira;
  });
  return ogeler;
}

function ciz() {
  const yon = $('yon').value;
  const hedef = Number($('durak').value);
  const simdi = simdiki();
  const duraklar = hat.yonler[yon]?.duraklar ?? [];
  const hepsi = hat.araclar.filter((a) => a.yon === yon && simdi - a.konumZamani <= GIZLE_KONUM);
  const yaklasan = hepsi.filter((a) => a.sira <= hedef).sort((a, b) => b.sira - a.sira || a.kapino.localeCompare(b.kapino));
  $('durum').textContent = durumYazisi(yaklasan.length, hepsi.length);
  $('uyari').textContent = uyariYazisi();
  $('uyari').hidden = !$('uyari').textContent;
  $('araclar').replaceChildren(...hatCizgisi(yaklasan, duraklar, hedef, simdi));
  const y = hat.yorumlar.map((x) => yorumSatiri(x, hat.simdi, hatYenile));
  if (!y.length) y.push(el('p', { className: 'soluk bosYorum', textContent: 'Bu hat için henüz yorum yok.' }));
  y.push(yorumFormu(`hat:${hat.kod}`, { turler: [['hat', 'Hat']], yerTutucu: 'Sabah 8\'de ilk duraktan sonra oturmak zor...', ek: {}, bitti: hatYenile }));
  $('hatYorum').replaceChildren(...y);
}

function secimleriDoldur() {
  const kayitli = JSON.parse(localStorage.getItem(`secim:${hat.kod}`) || '{}');
  const yonler = Object.entries(hat.yonler);
  $('yon').replaceChildren(...yonler.map(([y, v]) => el('option', { value: y, textContent: v.ad || y })));
  if (hat.yonler[kayitli.yon]) $('yon').value = kayitli.yon;
  durakDoldur(kayitli.durak, kayitli.no);
}

function durakDoldur(secili, no) {
  const d = hat.yonler[$('yon').value]?.duraklar ?? [];
  $('durak').replaceChildren(...d.map((x, i) => el('option', { value: i, textContent: x.ad })));
  // Halka hatlarda aynı durak iki kez geçer; kayıtlı sıra hâlâ o duraksa o seçilir.
  const i = d[no]?.kod === secili ? no : d.findIndex((x) => x.kod === secili);
  $('durak').value = String(i >= 0 ? i : Math.max(0, d.length - 1));
}

function secimKaydet() {
  const d = hat.yonler[$('yon').value]?.duraklar[Number($('durak').value)];
  localStorage.setItem(`secim:${hat.kod}`, JSON.stringify({ yon: $('yon').value, durak: d?.kod, no: Number($('durak').value) }));
}

async function hatGetir(kod, ilk) {
  const benim = ++sira;
  const v = await api(`/api/hat/${encodeURIComponent(kod)}`);
  if (benim !== sira) return false;
  // Sunucu yeni durak listesiyle açılmış olabilir; eski seçim o listeye uymaz.
  const yeniListe = ilk || JSON.stringify(v.yonler) !== JSON.stringify(hat?.yonler);
  hat = v;
  alindi = Date.now();
  kopuk = false;
  if (yeniListe) secimleriDoldur();
  if (acik) {
    const kapi = acik;
    const a = await api(`/api/hat/${encodeURIComponent(kod)}/arac/${encodeURIComponent(kapi)}`).catch((h) => (h.kod === 404 ? null : aracVeri));
    if (benim !== sira) return false;
    if (acik === kapi) aracVeri = a;
  }
  return true;
}

async function hatYenile() {
  if (!hat) return;
  try { if (await hatGetir(hat.kod, false)) odagiKoru(ciz); }
  catch { kopuk = true; if (hat) odagiKoru(ciz); }
}

async function aracAc(kapino, zorla = false) {
  if (acik === kapino && !zorla) { acik = null; aracVeri = null; odagiKoru(ciz); return; }
  acik = kapino;
  try {
    const v = await api(`/api/hat/${encodeURIComponent(hat.kod)}/arac/${encodeURIComponent(kapino)}`);
    if (acik !== kapino) return;
    aracVeri = v;
    odagiKoru(ciz);
  } catch (h) {
    if (acik !== kapino) return;
    acik = null; aracVeri = null; bildir(h.message); hatYenile();
  }
}

async function yolla() {
  clearInterval(zamanlayici);
  let kod = '';
  try { kod = decodeURIComponent(location.hash.slice(1)); } catch { /* bozuk adres */ }
  const h = hatlar.find((x) => x.kod === kod);
  sira++;
  hat = null; acik = null; aracVeri = null; kopuk = false;
  $('uyari').hidden = true;
  $('hatSec').hidden = Boolean(h);
  $('hatEkrani').hidden = !h;
  $('geri').hidden = !h;
  $('baslik').textContent = h ? h.kod : 'Gelen Otobüs';
  $('altbaslik').textContent = h ? h.ad : 'Binmeden önce, içindekilerden öğren.';
  document.title = h ? `${h.kod} - Gelen Otobüs` : 'Gelen Otobüs';
  if (!h) { hatListesi(); return; }
  const son = JSON.parse(localStorage.getItem('sonHatlar') || '[]').filter((k) => k !== kod);
  localStorage.setItem('sonHatlar', JSON.stringify([kod, ...son].slice(0, 6)));
  for (const id of ['araclar', 'hatYorum', 'yon', 'durak']) $(id).replaceChildren();
  $('durum').textContent = 'Araçlar getiriliyor...';
  try { if (await hatGetir(kod, true)) ciz(); } catch (e) { $('durum').textContent = e.message; }
  // Yazı yazılırken ya da sekme gizliyken yenilenmez.
  zamanlayici = setInterval(() => { if (!document.hidden && !mesgul()) hat ? hatYenile() : yolla(); }, 20_000);
}

$('ara').addEventListener('input', hatListesi);
$('geri').addEventListener('click', () => { location.hash = ''; });
$('yon').addEventListener('change', () => { durakDoldur(); secimKaydet(); ciz(); });
$('durak').addEventListener('change', () => { secimKaydet(); ciz(); });
window.addEventListener('hashchange', yolla);
window.visualViewport?.addEventListener('resize', yaziyiGoster);
// Telefon cebe konup açılınca eski liste durmasın.
document.addEventListener('visibilitychange', () => { if (!document.hidden && hat) { odagiKoru(ciz); hatYenile(); } });

try {
  ({ hatlar, deneme } = await api('/api/hatlar'));
  yolla();
} catch (h) { $('hatListe').replaceChildren(el('p', { className: 'durum', textContent: h.message })); }
