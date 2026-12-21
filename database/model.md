# Bidora • PostgreSQL değerlendirme notları

## Varlık ilişkileri

```mermaid
erDiagram
    USERS ||--|| WALLETS : sahiptir
    USERS ||--o{ MOVEMENTS : bakiye
    USERS ||--o{ PHOTOS : yukler
    PHOTOS |o--o{ USERS : avatar
    SUBMISSIONS ||--o{ SUBMISSION_PHOTOS : icerir
    PHOTOS ||--o{ SUBMISSION_PHOTOS : baglanir
    AUCTIONS |o--o{ NOTIFICATIONS : hatirlatma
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
- Bilinçli istisna olarak auctions.price başlangıçta açılış tutarını, sonrasında güncel fiyatı tutar. Yeni ilanlarda opening_price ilk fiyatı korur. Eski ilanlarda başvuru veya güvenilir fiyat kaydı bulunmuyorsa bu alan boş kalır. Teklif ekleme ve fiyat güncelleme aynı işlemde gerçekleşir.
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

Yönetici bidora kurulumu yapar. FastAPI bidora_app hesabıyla çalışır. Uygulama doğrudan teklif ve sipariş oluşturamaz. Siparişlerde yalnızca kargo alanlarını güncelleyebilir. Bakiye yükleme sp_top_up üzerinden gerçekleşir. Bu değişiklikler sabit arama yolu olan SECURITY DEFINER prosedürleriyle yapılır. bidora_report oturum açamayan raporlama rolüdür. SET LOCAL ROLE ile denenebilir. Ham kullanıcı tablosunu okuyamaz. Kullanıcı kimliği API'de sunucu oturumundan belirlenir. Parolalar farklı tuzlarla scrypt üzerinden işlenir. Oturum belirtecinin yalnızca özeti saklanır.

## İlan denetimi

Yeni ilanlar submissions tablosuna yazılır. sp_admin_action oturum ve yönetici yetkisini kontrol eder, başvuru satırını kilitler ve onay sırasında sp_create_auction çağırır. Ret durumunda başvuru gerekçesiyle birlikte saklanır. Uygulama rolünün doğrudan ilan yayınlama yetkisi yoktur. Üç tetikleyici kategori, başvuru ve engelleme işlemlerini audit_logs tablosuna aynı işlem içinde kaydeder. Panel son 100 kaydı gösterir.

review_delivered tetikleyicisi (database/review.sql) değerlendirmeyi yalnızca kargo durumu 'Teslim edildi' olan siparişe izin verir. Kural uygulamadan bağımsız olarak veritabanında da uygulanır.

database/member.sql kullanıcı işlemlerini oturum belirtecine bağlar. fn_session_user ham belirtecin özetini veritabanında hesaplayıp oturum sahibini bulur. Profil (sp_profile), parola (sp_password), mesaj (sp_message), çıkış (sp_logout) ve şikâyet kapatma (sp_resolve_complaint, yalnızca yönetici) bu kullanıcı adına yapılır; uygulama rolünün users, messages ve complaints üzerinde doğrudan yazma yetkisi yoktur. Uygulama rolü parola özetlerini, oturum özetlerini ve gizli otomatik limitleri okuyamaz: giriş fn_login ile tek bir e-posta için, kullanıcının kendi limitleri fn_my_limits ile okunur. shipping_step tetikleyicisi kargo durumunun yalnızca Hazırlanıyor → Kargoda → Teslim edildi sırasıyla ilerlemesine izin verir.

## Sanal cüzdan ve satış

Uygulama teklifleri sp_bid (database/bid.sql) ile verir. sp_bid ham oturum belirtecinin özetini veritabanında hesaplar, teklif vereni oturumdan bulur ve sp_offer'ı çağırır. Uygulama rolü sp_offer ve sp_place_bid'i doğrudan çalıştıramaz, bu yüzden başka kullanıcı adına teklif veremez. sp_offer önce ihaleyi, ardından katılımcıların cüzdanlarını kullanıcı sırasıyla kilitler. leaders her açık ihalede bir alıcı, bloke ve gizli limit tutar. Kullanılabilir tutar wallets.balance ile blokelerin farkıdır. sp_close_auction ödemeyi ve siparişi aynı işlemde sonuçlandırır. movements tablosu gerçekleşen bakiye değişikliklerini saklar. Ödeme tutarı, satıcı net geliri ve komisyon birlikte kontrol edilir.

vw_market planlı ilanları da kapsar, gizli rezerv tutarını dışarı vermez. submissions.details alanı isteğe bağlı ürün özelliklerini tutar. Fotoğraf sırası submission_photos tablosundaki (submission_id, position) anahtarıyla tanımlıdır. Aynı görsel tek ilana iki kez eklenemez. vw_listings arayüz için sıralı fotoğrafları birleştirir ve gizli rezervi çıkarır. Sipariş adresi sonradan profil adresi silinse bile korunması için paylaşım anında kopyalanır.

## PostgreSQL doğrulaması

database/evidence.sql salt okunur işlem içinde tabloları, anahtarları, indeksleri ve SQL nesnelerini listeler. Son sonuçta her koşul için passed alanı true olmalıdır. Sayılar public şeması içindir. Kısıt sayımına NOT NULL dahil edilmez. Tetikleyici fonksiyonlarından bağımsız üç iş fonksiyonu fn_mask_name, fn_highest_bid ve fn_commission olarak tanımlıdır.

## Performans

- bids(auction_id, amount) benzersiz birleşik indeksi belirli bir ilanın en yüksek tekliflerini bulmayı destekler. ix_open_deadline yalnızca kapanmamış kayıtları bitiş zamanı ve kimliğe göre sıralar.
- performance.sql geçici tabloda 50.000 satır oluşturur. En yakın 20 ilanı aynı sorguyla iki kez seçer. İlk ölçümde Seq Scan 4,714 ms, kısmi indeks eklendiğinde Index Only Scan 0,059 ms sürdü. Tek yerel ölçümdür. Süreler önbelleğe ve makineye göre değişir. ROLLBACK deneyi geri alır.
- Arayüz sayfada dokuz ilan gösterir. WebSocket bağlantıları aynı sunucu işleminde 600 ms boyunca katalog sonucunu paylaşır. Her bağlantı yalnızca değişen katalog sonucunu alır. Bu yapı küçük sınıf demosuna yöneliktir. Büyük katalogda sunucuda sayfalama ve değişen ilanların ayrı iletilmesi gerekir.
