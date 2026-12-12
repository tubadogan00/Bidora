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

Her React değişikliğinden sonra build komutunu tekrarlayın. İlk açılışta demo.sql ve upgrade.sql uygulanır. Önceden oluşturulmuş demo tabloları varsa yalnızca upgrade.sql uygulanır. Bu dosyaları pgAdmin üzerinden tekrar çalıştırmayın.

pgAdmin bağlantısı 127.0.0.1, port 55439, veritabanı postgres, yönetici bidora. .pgdemo klasörü, .demo-password, .app-password ve dump dosyaları yereldir. Bunları GitHub'a veya sunuma eklemeyin. Uygulama yalnızca yerel ders demosu içindir.

## Sunum akışı

1. Normal pencerede kayıt olun ve bir dakikalık ilan açın. Örnek hesaplarda parola yoktur.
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
