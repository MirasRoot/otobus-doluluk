const DK = 60_000;
const SAAT = 60 * DK;
const GUN = 24 * SAAT;

export const ayar = {
  port: Number(process.env.PORT || 4173),
  // Yalnız yerel. Canlıya alma ayrı bir karar; index.js başka adrese bağlanmayı reddeder.
  adres: '127.0.0.1',
  veriKlasoru: process.env.VERI_KLASORU || 'veri',
  // Vekil sunucu arkasına geçilirse vekilin IP'si. Boşken X-Forwarded-For yok sayılır.
  guvenilenVekil: process.env.GUVENILEN_VEKIL || '',

  butce: {
    // İETT belgesi v1.5 madde 6.1: serviste saatte en çok 100 istek. 10'u pay olarak bırakılır.
    saatlik: 90,
    // Yeni açılan hatlar saatte en çok 35 hak alır. Düzenli yenileme kalanın hepsini kullanır,
    // ama yeni hatlara her an en az 15 hak bırakır; aralığı kalan hakka göre açılır.
    talep: 35,
    talepAyrilan: 15,
  },
  tazelik: {
    izleyici: 2 * DK,
    filo: 90_000,
    // 10'dan çok hat izlenirken konum seyrekleşir, kalan hak "bu araç hangi hatta" sorusuna gider.
    filoKalabalik: 150_000,
    tekHat: 60_000,
    konum: 5 * DK,
    // Eşleme (kapı no -> hat) bu süre güvenilir. Filo aracın hatta ilerlediğini gösterirse uzar.
    esleme: 15 * DK,
    eslemeIlerleyen: 40 * DK,
    seferKopma: 20 * DK,
    rotaUzakligi: 2000,
  },
  omur: {
    doluluk: 10 * DK,
    dolulukEski: 60 * DK,
    sefer: 3 * SAAT,
    hat: 30 * GUN,
  },
  // 5651 m.5/3: trafik bilgisi bir yıldan az, iki yıldan fazla olmamak üzere saklanır.
  // DOĞRULANMADI: yönetmelikteki kesin süre ve kaydın kapsamı (yalnız yazma mı, her istek mi).
  // Yayından önce avukata sorulacak.
  ipSaklama: 365 * GUN,
  yorumSaklama: 365 * GUN,
  // Denemenin başladığı yoğun hatlar; açılışta öne çıkar. Öbür hatlar aramayla açılır.
  denemeHatlari: ['500T', '34AS', '15F', '130Ş', '97'],
  bildirimEsigi: 3,
  yorumUzunlugu: 240,
};

export { DK, SAAT, GUN };
