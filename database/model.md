# Bidora • PostgreSQL değerlendirme notları

## Varlık ilişkileri

```mermaid
erDiagram
    USERS ||--|| WALLETS : sahiptir
    USERS ||--o{ MOVEMENTS : bakiye
    USERS ||--o{ PHOTOS : yukler
    USERS ||--o{ ADDRESSES : kaydeder
    USERS ||--o{ NOTIFICATIONS : alir
    USERS ||--o{ MESSAGES : gonderir
    USERS ||--o{ MESSAGES : alir
    AUCTIONS ||--o{ MESSAGES : konu
    AUCTIONS ||--o{ COMPLAINTS : incelenir
    USERS ||--o{ COMPLAINTS : bildirir
    AUCTIONS ||--o| LEADERS : lider
    USERS ||--o{ LEADERS : bloke
    ORDERS ||--o| REVIEWS : degerlendirme
    SUBMISSIONS |o--o| AUCTIONS : onay
    USERS ||--o{ SUBMISSIONS : gonderir
    USERS |o--o{ SUBMISSIONS : inceler
    CATEGORIES ||--o{ SUBMISSIONS : siniflandirir
    USERS ||--o{ AUDIT_LOGS : islem_yapar
    USERS ||--o{ SESSIONS : acar
    USERS ||--o{ PRODUCTS : listeler
    CATEGORIES ||--o{ PRODUCTS : gruplar
    PRODUCTS ||--o{ AUCTIONS : sunulur
    USERS ||--o{ BIDS : verir
    AUCTIONS ||--o{ BIDS : alir
    USERS ||--o{ FAVORITES : ekler
    PRODUCTS ||--o{ FAVORITES : secilir
    BIDS ||--o| ORDERS : kazanir
```

## Normalizasyon ve bütünlük

- 1NF için başlık, tutar ve zaman gibi alanlar tek değer taşır. Her teklif ayrı bir satırdır.
- 2NF için kullanıcı ve ürün arasındaki çoktan çoğa ilişki favorites(user_id, product_id) birleşik anahtarıyla temsil edilir. Kullanıcı adı ya da ürün başlığı burada tekrarlanmaz.
- 3NF için kategori adı kategoride, satıcı ürün kaydında tutulur. Siparişte alıcı ve tutar kazanan tekliften türetilir. Satış toplamları görünümlerde hesaplanır.
- Bilinçli istisna olarak auctions.price başlangıçta açılış tutarını, sonrasında güncel fiyatı tutar. İlk tekliften sonra başlangıç tutarı ayrıca saklanmaz. Teklif ekleme ve fiyat güncelleme aynı işlemde gerçekleşir.
- PRIMARY KEY her satırı tanımlar. FOREIGN KEY geçersiz kullanıcı ve ürün ilişkilerini önler. UNIQUE e-posta ve aynı ihaledeki aynı tutar için tekrarı engeller. NOT NULL zorunlu alanları, CHECK pozitif fiyatı, minimum artışı ve tarih sırasını denetler.
- sp_place_bid ve sp_close_auction aynı açık artırma satırını FOR UPDATE ile kilitler. İlk işlem tamamlanınca bekleyen işlem güncel durumu okur. Kapanış tekrarında closed_at kontrolü ve benzersiz winning_bid_id sipariş tekrarını önler.

## SQL nesneleri

| Tür | Kullanım |
|---|---|
| sp_create_auction | Ürünü ve süreli ilanı tek işlemde oluşturur. |
| sp_place_bid | Süreyi, satıcıyı ve minimum artışı denetler. |
| sp_close_auction | Süresi biten ilanı kapatır ve kazanan varsa sipariş açar. FastAPI iki saniyede bir kontrol eder. |
| vw_catalog, vw_active_auctions | İlanları, son on teklifi ve aktif kayıtları sunar. |
| vw_bid_history, vw_auction_winners | Teklif sahiplerini ve kazananları maskeler. |
| vw_category_statistics, vw_seller_statistics | Kategori hacmini ve satıcının net gelirini hesaplar. |
| fn_highest_bid, fn_commission, fn_mask_name | En yüksek teklifi, varsayılan %5 komisyonu ve maskeli adı hesaplar. |

## Yetkiler

Yönetici bidora kurulumu yapar. FastAPI bidora_app hesabıyla çalışır. Uygulama teklif ve sipariş tablolarına doğrudan yazamaz. Bu değişiklikler sabit arama yolu olan SECURITY DEFINER prosedürleriyle yapılır. bidora_report oturum açamayan raporlama rolüdür. SET LOCAL ROLE ile denenebilir. Ham kullanıcı tablosunu okuyamaz. Kullanıcı kimliği API'de sunucu oturumundan belirlenir. Parolalar farklı tuzlarla scrypt üzerinden işlenir. Oturum belirtecinin yalnızca özeti saklanır.

## İlan denetimi

Yeni ilanlar submissions tablosuna yazılır. sp_admin_action oturum ve yönetici yetkisini kontrol eder, başvuru satırını kilitler ve onay sırasında sp_create_auction çağırır. Ret durumunda başvuru gerekçesiyle birlikte saklanır. Uygulama rolünün doğrudan ilan yayınlama yetkisi yoktur. Üç tetikleyici kategori, başvuru ve engelleme işlemlerini audit_logs tablosuna aynı işlem içinde kaydeder. Panel son 100 kaydı gösterir.

## Sanal cüzdan ve satış

sp_offer önce ihaleyi, ardından katılımcıların cüzdanlarını kullanıcı sırasıyla kilitler. leaders her açık ihalede bir alıcı, bloke ve gizli limit tutar. Kullanılabilir tutar wallets.balance ile blokelerin farkıdır. sp_close_auction ödemeyi ve siparişi aynı işlemde sonuçlandırır. movements tablosu gerçekleşen bakiye değişikliklerini saklar. Ödeme tutarı, satıcı net geliri ve komisyon birlikte kontrol edilir.

vw_market planlı ilanları da kapsar, gizli rezerv tutarını dışarı vermez. submissions.details JSONB alanında isteğe bağlı ilan özellikleri ile fotoğraf anahtarları bulunur. Sipariş adresi sonradan profil adresi silinse bile korunması için paylaşım anında kopyalanır.

## Performans

- bids(auction_id, amount) benzersiz birleşik indeksi belirli bir ilanın en yüksek tekliflerini bulmayı destekler. ix_open_deadline yalnızca kapanmamış kayıtları bitiş zamanı ve kimliğe göre sıralar.
- performance.sql geçici tabloda 50.000 satır oluşturur. En yakın 20 ilanı aynı sorguyla iki kez seçer. İlk ölçümde Seq Scan 4,714 ms, kısmi indeks eklendiğinde Index Only Scan 0,059 ms sürdü. Tek yerel ölçümdür. Süreler önbelleğe ve makineye göre değişir. ROLLBACK deneyi geri alır.
- Arayüz sayfada dokuz ilan gösterir. WebSocket her bağlantı için tüm kataloğu saniyede bir sorgular ve değiştiğinde iletir. Bu yapı küçük sınıf demosuna yöneliktir. Büyük katalogda sunucuda sayfalama ve değişen ilanların ayrı iletilmesi gerekir.


