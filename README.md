# Bidora

React, FastAPI ve PostgreSQL 17 ile yerel açık artırma uygulaması. Hazır kurulumda PowerShell ile proje kökünden `.\start.ps1` çalıştırın. http://127.0.0.1:8000 adresini açın. Sunucuyu başlattığınız terminalde Ctrl+C ile durdurun.

## İlk kurulum

Python 3.12, Node 24 ve PostgreSQL 17 gereklidir. Betik PostgreSQL araçlarını Windows Program Files altında arar.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r backend/requirements.txt
npm.cmd ci --prefix frontend
npm.cmd run build --prefix frontend
.\start.ps1
```

Her React değişikliğinden sonra build komutunu tekrarlayın. Başlangıçta backend.migrate eksik şema adımlarını (demo.sql, upgrade.sql, admin.sql) uygular ve collection.sql ile örnek ilanları tamamlar. Bu dosyaları pgAdmin üzerinden tekrar çalıştırmayın.

pgAdmin bağlantısı 127.0.0.1, port 55439, veritabanı postgres, yönetici bidora. .pgdemo klasörü, .demo-password, .app-password ve dump dosyaları yereldir. Bunları GitHub'a veya sunuma eklemeyin. Uygulama yalnızca yerel ders demosu içindir.

## Yönetim

/admin adresinde mevcut yönetici hesabınızla oturum açın. Yeni kurulumda yönetici otomatik atanmaz. Önce hesap açın. Veritabanı sahibi pgAdmin üzerinden yalnızca doğruladığı hesaba yetki verebilir. Aşağıdaki örnek adresi kendi kayıtlı adresinizle değiştirin ve tek satırın güncellendiğini doğrulayın.

```sql
update users set is_admin=true where email='yonetici@example.org' and not blocked;
```

Panel 15 saniyede bir yenilenir. Engelleme oturumları kapatır, önceki teklifleri ve ilanları korur. Yönetici ve örnek hesaplar panelden engellenemez. Finans ekranı sanal açık artırma sonuçlarını gösterir.

## Sunum akışı

1. Normal pencerede kayıt olun ve bir dakikalık ilan gönderin. Ayrı bir tarayıcı profilinde /admin üzerinden İlan onayları bölümünde ilanı onaylayın. Süre onayla başlar.
2. Gizli pencerede ikinci bir hesap açın. İlanı favorilere ekleyip minimum teklifin üzerinde teklif verin. İlk pencerede maskeli geçmişi gösterin.
3. Süre dolduktan birkaç saniye sonra Kazandıklarım ve İlanlarım sekmelerini karşılaştırın. Raporlar sekmesi kategori satışlarını ve son 20 satışı gösterir. Teklif almayan ilan sipariş üretmez. Gerçek ödeme yapılmaz.
4. pgAdmin'de public şemasını yenileyin. Query Tool içinde [kontrol sorgularını](database/check.sql) ve ayrı bir sekmede [performans deneyini](database/performance.sql) çalıştırın.
5. [ER modeli ve değerlendirme kriterleri](database/model.md) üzerinden veritabanı kararlarını anlatın.

Sunucu açıkken ikinci bir PowerShell penceresinde testler için aşağıdaki komutları çalıştırın. Test kendi geçici veritabanını oluşturup kaldırır.

```powershell
. .\demo-db.ps1
.venv\Scripts\python -m backend.test_demo
```

Teslim öncesinde hocanın şablonuna herkese açık GitHub ve Trello bağlantılarını ekleyin.


## Alışveriş ve profil özellikleri

- Ürün başlığı veya görseli detay penceresini açar. Yeni ilanlarda beş fotoğraf, açıklama, marka, model, durum, isteğe bağlı başlangıç zamanı, rezerv ve hemen al fiyatı desteklenir. Onay zamanı planlanan başlangıçtan sonraysa ilan onaylandığında başlar. Görseller tarayıcıda küçültülür, sunucuda doğrulanıp yeniden JPEG olarak kodlanır. İlan görsellerine kişisel belge yüklemeyin.
- İlan kartından manuel teklif, detay penceresinden otomatik teklif veya hemen satın alma yapılır. Kullanıcı ilk teklifini minimum artışla verir. Rakip geldiğinde tam artış adımlarıyla karşılık verilir. Birden fazla otomatik adım hesaplanırken yalnızca son rekabet tutarları kaydedilir. Yeni bir manuel teklif önceki otomatik limitin yerini alır. Son 30 saniyede teklif gelirse bitiş 60 saniye uzar. Hemen al işlemi bunun dışında kalır.
- Her yeni hesap 10.000 TL sanal bakiye alır. Üst menüdeki tutar kullanılabilir bakiyedir. Aktif en yüksek teklif bloke edilir, otomatik limitin geri kalanı bloke edilmez. Kazanılan tutar düşülür, satıcıya %5 komisyon sonrası net gelir yazılır. Rezerv karşılanmadığında satış yapılmaz. Ödemeler simülasyondur.
- Profil altında adres, parola, fotoğraf, teklifler, satın almalar, satışlar, mesajlar ve bildirimler bulunur. Bildirim ve mesajlar yaklaşık 2,5 saniyede bir yenilenir. Anasayfa ilanları WebSocket ile güncellenir. Son 100 bildirim ve son 200 mesaj gösterilir.
- İki kayıtlı hesapla deneyin. Örnek satıcı hesaplarının oturumu yoktur. Alıcı siparişe bir adres seçip satıcıyla paylaşır. Satıcı Satışlar bölümünden firma ve takip numarası girer. Alıcı teslimi onayladıktan sonra tek değerlendirme bırakabilir. Kargo durumları kullanıcı beyanına dayanır.
- Yönetim panelinde Şikâyetler bölümü ve Finans altında PDF ile Excel indirme bağlantıları vardır. Rapor, tamamlanmış satışları içerir. PDF için Windows Arial veya Linux DejaVu Sans gerekir.
- Güncelleme sonrasında bağımlılıkları backend/requirements.txt üzerinden kurun. backend.migrate market.sql dosyasını bir kez uygular. Mevcut aktif en yüksek teklifler bloke edilir. Eski kullanıcıların sanal başlangıç bakiyesi varsa toplam blokelerini karşılayacak kadar artırılır.
