# Gelen Otobüs (otobus-doluluk)

Durakta bekleyen kişi hattını seçer, yaklaşan otobüsleri kapı numarasıyla görür ve içindeki yolcuların o araç ya da sefer için yazdığı yorumu ve doluluğu okur. Hesap yok. **Yalnız yerelde çalışır**; canlıya alma ayrı bir karardır.

```
npm start            # http://localhost:4173 (ilk açılışta durak listesi iner)
npm test
npm run moderasyon   # bekleyen yorumlar: liste | onayla ID | kaldir ID
```

Node 24+, bağımlılık yok.

## Nasıl çalışır

- **İstek bütçesi:** İETT konum servisi saatte 100 istek veriyor (belge v1.5, 6.1). Sunucu 90'ı geçmez; hak SQLite'ta sayılır, yeniden başlatma sıfırlamaz. Hat ucu kapı no → hat ve yönü verir; birden çok hat izlenirken konumlar tek filo isteğinden gelir. Kimse bakmıyorsa istek atılmaz.
- **Kapasite:** her hat seçilebilir. Aynı anda çok sayıda farklı hat izlenirse eşlemeler gecikir; emin olunmayan araç gösterilmez ve ona yorum alınmaz.
- **Sefer:** yön ya da hat değişince, aynı yönde başa dönünce veya araç 20 dakika görünmeyince yeni sefer başlar.
- **Ömürler:** doluluk 10 dk taze, 60 dk'ya kadar "eski"; sefer yorumu sefer bitince (en çok 3 saat), araç yorumu gün sonunda ("hâlâ öyle" ile bir gün uzar), hat yorumu 30 günde düşer.
- **Moderasyon:** `src/moderasyon.js` kural katmanı. Üç ayrı bağlantı bildirirse yorum incelemeye alınır.
- **IP kaydı:** yalnız `veri/ipkayit/ipkayit.db`. Hiçbir uç döndürmez, yorum tablosunda yoktur, 365 gün sonra silinir. Klasör yedeği ayrı tutulmalı.

## Yayından önce açık

- 15 yaş kuralı (1 Kasım 2026) bu uygulamayı kapsıyor mu; IP kaydının kesin süresi ve kapsamı (yalnız yazma mı, her istek mi; vekil arkasında istemci portu). Avukata sorulacak, doğrulanmadı.
- Vekil arkasında `GUVENILEN_VEKIL` ayarlanmalı; `izinliHost`, `Origin` ve çerez `Secure` HTTPS'e göre güncellenmeli.

Veri: İETT, [İBB Açık Veri Lisansı](https://data.ibb.gov.tr/license). Resmî İETT ya da İBB uygulaması değildir.
