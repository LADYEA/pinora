# Sunum Notları — Teknik Kararlar, Demo Akışı, Yapay Zekâ Kullanımı

## Sunum akışı (5–7 dk, yönergedeki 7 adım)

| # | Adım | Ne söylenecek / gösterilecek |
| --- | --- | --- |
| 1 | **Müşteri** | OyunAta: kendi sitesinde e-pin satan bir işletme; yalnızca e-pin satışına özel ayrı bir platform (Pinora) istiyor. |
| 2 | **Brief** | `docs/BRIEF.md` + `docs/kanit/` (3 e-posta): sarı-siyah ağırlıklı sade/premium görünüm, açık+koyu tema, arama/popüler/fırsat bölümleri, kolay yönetim paneli, SEO, mobil uyum. |
| 3 | **Çözüm** | Brief tablosundaki her istek → Pinora'daki karşılığı (BRIEF bölüm 4). Müşteri geri bildirimi: tasarımı ve kullanım kolaylığını beğendi (bölüm 7). |
| 4 | **Canlı demo** | https://pinora-9d3z.onrender.com — aşağıdaki demo akışı. Sunumdan önce siteyi bir kez açıp ısıt (ücretsiz plan uyur). |
| 5 | **Teknik yapı** | Express + EJS, SQLite/libSQL (canlıda Turso), CRUD, form doğrulama, transaction ile stok rezervasyonu (aşağıdaki tablo). |
| 6 | **AI kullanımı** | Aşağıdaki "Yapay zekâ kullanımı" bölümü. |
| 7 | **Değer katma** | Müşterinin mevcut siteden ayrı, yalnızca e-pin odaklı yeni platform: anında otomatik teslim, mükerrer kod imkânsız, kolay yönetim paneli, SEO ve mobil uyum. |

## Demo akışı (3 dk, 4. adımın içeriği)

1. **Ana sayfa** (mobilde de göster): kategori kartları, çok satanlar, güven bandı.
2. **Arama**: “heyday” yaz → öneri listesi Hay Day ürünlerini getirir. Katalogda fiyat aralığı + stok + sıralama filtresi.
3. **Satın alma**: Valorant 2050 VP → *Hemen al* → kupon `HOSGELDIN10` → boş formu gönder (**doğrulama hataları**) → doldur → *Ödemeyi tamamla (test)* → **kod ekranda ve e-postada**.
4. **Aynı ürüne bak**: stok bir azaldı. Yeni sekmede (başka oturum) sipariş sayfası **404** verir (yetkisiz erişim yok); sipariş no + e-posta ile *Sipariş takibi* çalışır.
5. **Yönetim paneli**: ciro grafiği → *Ürünler* → yeni ürün ekle (validasyon) → düzenle → stok kodu toplu ekle → sil. Kupon ve kategori CRUD. *Siparişler* → detay. *E-posta kayıtları* → otomatik teslim e-postası.

## Teknik kararlar ve gerekçeleri

| Konu | Karar | Neden |
| --- | --- | --- |
| Çatı | Express 5 + EJS (sunucu taraflı render) | Ödev “dinamik backend” ister; SEO ve hız için HTML sunucuda üretilir, istemci JS'i minimum |
| Veritabanı | SQLite / libSQL (`@libsql/client`) | Yerelde kurulumsuz dosya, canlıda ücretsiz Turso — **aynı kod**; ilişkisel veri ve transaction ihtiyacı için uygun |
| Stok modeli | Her kod bir satır, `available → reserved → sold` | Sayaç yerine gerçek kayıt: mükerr satış imkânsız; rezervasyon süresi dolunca otomatik iade |
| Sipariş oluşturma | Tek transaction (fiyat doğrula → kupon → kayıt → kod rezerve) | Yarım sipariş / stok tutarsızlığı olmaz |
| Parasal değerler | Tam sayı kuruş | Kayan nokta hatası yok |
| Kimlik doğrulama | bcryptjs + imzalı çerez oturumu (sunucu belleği yok) | Sunucu uyku/yeniden başlatmada oturum kaybolmaz; şifre geri döndürülemez saklanır |
| Güvenlik | CSRF belirteci, Helmet CSP, hız sınırlama, parametreli SQL, EJS kaçışı, giriş sonrası oturum yenileme, zamanlama farkı azaltma | Temel OWASP önlemleri |
| Doğrulama | Sunucu tarafı (kaynak doğruluk) + HTML5 öznitelikleri; hatalar alanın altında, girilenler korunur | Kullanılabilirlik + güvenlik |
| Görseller | Öğrencinin kendi **Pinora** logosu + oyun logoları (Wikimedia Commons, kaynak `public/img/brands/KAYNAK.txt`); ürün kutusu düz renk + logo + miktar | Gerçek marka logosu tanınırlık sağlar; telif/marka sorumluluğu öğrenciye ait, altbilgide feragat metni var |
| Tema | CSS değişkenleri ile açık/koyu tema, tercih `localStorage`’da, ilk boyamadan önce uygulanır | Yanıp sönme olmadan gündüz/gece modu; tek CSS dosyası |
| Ödeme | Simülasyon, kart verisi alınmaz | Kişisel/finansal veri riskinden kaçınma; sağlayıcı entegrasyonu tek fonksiyonluk iş |
| E-posta | Nodemailer; SMTP yoksa DB'ye kayıt | Canlıda anında çalışır, SMTP eklenince gerçek gönderim |
| Yönetici hesabı | `ADMIN_EMAIL` / `ADMIN_PASSWORD` ortam değişkenleri; kodda ve depoda sabit şifre yok, verilmezse rastgele üretilir | Yönerge: parola/gizli bilgi depoda açık durmamalı. Bu e-postaya ait yönetici yoksa açılışta oluşturulur; aynı e-postayla kayıtlı sıradan kullanıcı otomatik yükseltilmez |
| SEO | Başlık + açıklama, canonical, Open Graph, `sitemap.xml`, `robots.txt`, ürün sayfasında JSON-LD (`Product`) | Müşteri SEO uyumu istedi; yönetim/ödeme sayfaları robots ile dışarıda |
| Test | `node:test` uçtan uca HTTP testi (10 senaryo) | Sepet → ödeme → teslim, yetki, CRUD, panelde sipariş/mesaj/kategori işlemleri, yönetici hesabı mantığı, SEO çıktıları ve doğrulamalar otomatik doğrulanır |

## Puanlama kriterleriyle eşleşme

- **Tasarım (30):** görsel hiyerarşi (hero → kategori → çok satan → adımlar → CTA), tutarlı tasarım sistemi (renk/aralık/bileşen), 375 px–1280 px responsive, açık/koyu tema, marka logosu ve oyun logolarıyla tanınır ürün kutuları.
- **Backend/DB/form/akış (30):** CRUD (ürün, kategori, kupon, stok kodu), 6 formda doğrulama, uçtan uca sipariş akışı, `/saglik` ile canlı kontrol, otomatik testler.
- **İyileştirme/özgünlük (25):** stok rezervasyonu, kupon, anlık arama + takma ad eşleme, sipariş takibi, otomatik e-posta, panel grafiği, düşük stok uyarısı, açık/koyu tema, panelden kategori logosu/renk yönetimi ve canlı önizleme.
- **Anlatım (15):** bu belge + `BRIEF.md` + `README.md`.

## Yapay zekâ kullanımı (dürüst açıklama)

- **Araç ve amaç:** Yalnızca **Claude (Anthropic, Claude Code)** kullanıldı: mimari seçeneklerin tartışılması, kod ve test yazımı, tasarım düzeltmeleri, belge taslakları (README, brief, bu notlar) ve Render/Turso yayın adımlarına yardım. Hazır tema/şablon kullanılmadı; CSS ve şablonlar bu projeye özel yazıldı. Kod ve testler tarayıcıda/terminalde çalıştırılarak denendi; bulunan hatalar (ör. üst menü stilinin yönetim grafiğiyle çakışması, görsellerin uzaması, altbilgi etiketleri) düzeltildi. İlk sürümün neon mor/pembe gradyanlı, kodla çizilmiş görselli tasarımı “yapay zekâ işi” göründüğü için geri bildirimle **sadeleştirildi**: düz yüzeyler, tek vurgu rengi, gerçek oyun logoları, açık/koyu tema; site adı ve logo öğrencinin kendi markası (Pinora).
- **Öğrenci sorumluluğu:** brief ve müşteri kanıtı, canlı yayın hesapları, ödeme sağlayıcı sözleşmesi, hukuki metinlerin müşteriye uyarlanması ve içerik/telif sorumluluğu öğrenciye aittir.
- **Sunumda anlatılabilecek bir kod parçası:** `src/services/shop.js → createOrder` (transaction + rezervasyon) ve `src/lib/validate.js`.

## Olası sorular için hazır cevaplar

- *“Aynı kod iki kişiye satılabilir mi?”* — Hayır; sipariş anında `UPDATE ... WHERE id IN (SELECT ... LIMIT n)` ile kodlar tek transaction içinde rezerve edilir.
- *“Sunucu yeniden başlarsa veri kaybolur mu?”* — Canlıda veri Turso'dadır; oturumlar imzalı çerezdedir.
- *“Gerçek ödeme nasıl eklenir?”* — Sağlayıcının dönüş (callback) adresi `payOrder(orderNo)` çağırır; sipariş zaten `pending` durumunda ve stok rezerve.
- *“Hesap satışı yasal mı?”* — Oyun yayıncılarının koşullarına aykırı olabilir; sitede alıcıya açıkça yazıldı. Gerçek müşteri için hukuki görüş şart.
