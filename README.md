# Gelen Otobüs (otobus-doluluk)

Durakta bekleyen kişi hattını seçer, yaklaşan otobüsleri kapı numarasıyla görür ve içindeki yolcuların o araç ya da sefer için yazdığı yorumu ve doluluğu okur. Hesap yok. **Yalnız yerelde çalışır**; canlıya alma ayrı bir karardır.

**Açmak için `Baslat.cmd` dosyasına çift tıkla.** Sunucuyu başlatır, tarayıcıda açar; pencere açık kaldıkça çalışır. Zaten açıksa yalnız tarayıcıyı açar.

**Deneme yorumlarıyla görmek için `Deneme.cmd`.** Veriyi `.calisma/deneme-veri` altında tutar, asıl `veri/` klasörüne dokunmaz. İkisi aynı kapıyı kullanır; birini açmadan öbürünü kapat.

```
npm start            # yalnız sunucu: http://127.0.0.1:4173 (ilk açılışta durak listesi iner)
npm test
npm run moderasyon   # bekleyen yorumlar: liste | onayla ID | kaldir ID
node scripts/benzetim.js 5,10,20,40   # aynı anda izlenen hat sayısının etkisi (İETT'ye istek atmaz)
```

Node 24+, bağımlılık yok.

## Nasıl çalışır

- **İstek bütçesi:** İETT konum servisi saatte 100 istek veriyor (belge v1.5, 6.1). Sunucu 90'ı geçmez; hak SQLite'ta sayılır, yeniden başlatma sıfırlamaz. Hat ucu kapı no → hat ve yönü verir; birden çok hat izlenirken konumlar tek filo isteğinden gelir. Kimse bakmıyorsa istek atılmaz.
- **Kapasite:** sınırı kişi sayısı değil, aynı anda bakılan farklı hat sayısı belirler. 20 hatta kadar rahat, 25'te araçların bir kısmı geç görünür, 30'dan sonra bazı hatlar zaman zaman boş kalır. Ayrıntı aşağıda. Açılışta 5 deneme hattı öne çıkar (`src/ayar.js`, `denemeHatlari`), öbürleri aramayla açılır.
- **Sefer:** yön ya da hat değişince, aynı yönde başa dönünce veya araç 20 dakika görünmeyince yeni sefer başlar.
- **Ömürler:** doluluk 10 dk taze, 60 dk'ya kadar "eski"; sefer yorumu sefer bitince (en çok 3 saat), araç yorumu gün sonunda ("hâlâ öyle" ile bir gün uzar), hat yorumu 30 günde düşer.
- **Moderasyon:** `src/moderasyon.js` kural katmanı. Üç ayrı bağlantı bildirirse yorum incelemeye alınır.
- **IP kaydı:** yalnız `veri/ipkayit/ipkayit.db`. Hiçbir uç döndürmez, yorum tablosunda yoktur, 365 gün sonra silinir. Klasör yedeği ayrı tutulmalı.

## Hat sınırı (benzetim)

12 araçlı hatlar, gerçek durak sıraları, durak başına 1,5 dk; 1 saat ısınma, 3 saat ölçüm. Varsayımlar iyimser: trafik ve servis arızası yok, araç konumu hep 5 sn taze, İETT dönüş yönünü anında bildiriyor. Gerçekte sonuç daha kötü olabilir.

| Aynı anda izlenen hat | Eşleme yaşı ortanca / en çok | Konum yaşı ortanca / %95 | Görünen araç | Hiç araç görünmeyen an |
|---|---|---|---|---|
| 5 | 4 / 8 dk | 0,8 / 1,4 dk | %87 | yok |
| 10 | 9 / 18 dk | 0,8 / 1,4 dk | %81 | yok |
| 15 | 9 / 21 dk | 1,1 / 2,1 dk | %79 | yok |
| 20 | 13 / 28 dk | 1,4 / 2,4 dk | %75 | yok |
| 25 | 16 / 38 dk | 1,1 / 2,1 dk | %70 | yok |
| 30 | 19 / 46 dk | 1,1 / 2,1 dk | %64 | %1 |
| 40 | 26 / 68 dk | 1,1 / 2,1 dk | %49 | %23 |

Görünmeyen araçların çoğu son durağa varmış, yönü henüz doğrulanmamış olanlar. Yanlış yönde gösterilen araç her durumda %0,3'ün altında.

**Yeni hat açan:** saatte 12 yeni hatta hepsi hemen açılıyor; saatte 30'da yaklaşık onda dokuzu hemen, %95'i 1 dakika içinde. Saatte 35'ten çok yeni hat açılırsa fazlası sıraya girer. Yeni hatlar da izlenenlere eklendiği için 20+ hatta saatte 30 yeni hat görünürlüğü düşürür (20 hatta %70, 30 hatta %54).

## Yayından önce açık

- 15 yaş kuralı (1 Kasım 2026) bu uygulamayı kapsıyor mu; IP kaydının kesin süresi ve kapsamı (yalnız yazma mı, her istek mi; vekil arkasında istemci portu). Avukata sorulacak, doğrulanmadı.
- Vekil arkasında `GUVENILEN_VEKIL` ayarlanmalı; `izinliHost`, `Origin` ve çerez `Secure` HTTPS'e göre güncellenmeli.

Veri: İETT, [İBB Açık Veri Lisansı](https://data.ibb.gov.tr/license). Resmî İETT ya da İBB uygulaması değildir.
