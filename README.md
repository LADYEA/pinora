# Pinora — Oyun E-pin Satış Platformu

Valorant Points, PUBG Mobile UC, Roblox Robux, Hay Day elmas, Steam cüzdan kodu ve PUBG Mobile hesap ilanları satan, **Node.js + Express + SQLite/libSQL** tabanlı dinamik web uygulaması. Ödeme onaylandığı anda kodlar otomatik teslim edilir.

**Canlı site:** <https://pinora-9d3z.onrender.com> · **Kaynak kod:** <https://github.com/LADYEA/pinora>

> Canlı site Render'ın ücretsiz planında çalışır: 15 dakika kullanılmazsa uyur, ilk açılış 30-50 saniye sürebilir. Veriler Turso'da tutulduğu için uyku/yeniden başlatmada kaybolmaz. Yönetim paneli `/yonetim` adresindedir; yönetici şifresi bu depoda yer almaz.

> Demo ödeme: Gerçek ödeme sağlayıcısı bağlı değildir; ödeme adımı simüle edilir ve kart bilgisi **istenmez**. Ödeme sağlayıcısı (iyzico/PayTR vb.) `src/services/shop.js` içindeki `payOrder` çağrısının yerine bağlanabilir.

## Özellikler

**Müşteri tarafı**
- Ürün kataloğu: arama (anlık öneri), kategori / fiyat aralığı / stok filtresi, sıralama, sayfalama
- Türkçe karakter ve takma ad duyarlı arama (ör. “heyday” → Hay Day)
- Sepet, kupon kodu, misafir veya üye olarak ödeme
- Stok rezervasyonu: sipariş oluşunca kodlar 30 dk senin için ayrılır, ödenmezse otomatik serbest kalır
- Ödeme sonrası anında kod teslimi (sipariş sayfası + e-posta), tek tıkla kopyalama
- Sipariş takibi (sipariş no + e-posta), üyelik, hesabım (siparişler, profil, şifre)
- İletişim / destek formu, SSS, KVKK ve mesafeli satış metinleri
- Responsive tasarım (mobil → masaüstü), **açık / koyu tema** (tercih hatırlanır), erişilebilirlik (klavye odağı, etiketler, `prefers-reduced-motion`)
- SEO: sayfa başlığı/açıklaması, canonical, Open Graph, `sitemap.xml`, `robots.txt`, ürün sayfalarında yapılandırılmış veri (JSON-LD)

**Yönetim paneli** (`/yonetim`, yalnızca yönetici)
- Panel özeti: ciro, bugünkü ciro, bekleyen sipariş, son 14 gün grafiği, stoğu azalan ürünler
- **Ürün CRUD** (ekle / listele / düzenle / sil), arama ve kategori filtresi
- **Stok kodu yönetimi**: toplu kod ekleme (tekrarlar atlanır), durum sekmeleri, silme
- **Kategori CRUD** (logo adresi, kutu rengi, anahtar kelime, “nasıl kullanılır” metni, canlı önizleme)
- **Kupon CRUD** (yüzde, minimum sepet, kullanım limiti, son tarih)
- Siparişler: durum filtresi, arama, detay, manuel onay / iptal / iade işaretleme
- Destek mesajları, kullanıcı listesi, **otomatik e-posta kayıtları**

## Teknoloji

| Katman | Seçim |
| --- | --- |
| Sunucu | Node.js 20+ · Express 5 |
| Görünüm | EJS (sunucu taraflı), tek CSS dosyası, ~120 satır vanilla JS |
| Veritabanı | SQLite (yerel dosya) / **Turso libSQL** (canlı) — aynı kod, `@libsql/client` |
| Güvenlik | bcryptjs, imzalı çerez oturumu, CSRF belirteci, Helmet (CSP), hız sınırlama, parametreli SQL, EJS otomatik kaçış |
| E-posta | Nodemailer (SMTP tanımlıysa gönderir; yoksa panele kaydeder) |
| Test | `node:test` ile uçtan uca HTTP testleri |

Görseller: site logosu **Pinora** (öğrencinin kendi logosu, `public/img/pinora-logo.png`). Ürün kutularında oyunların logoları kullanılır (`public/img/brands/`, kaynaklar `KAYNAK.txt` içinde); logonun arkası kategoriye göre düz renktir. Bir ürüne kendi fotoğrafını koymak için yönetim panelinde “Özel görsel adresi” alanına `/img/...` ya da `https://...` adresi yazılır. Logo ve marka hakları ilgili şirketlere aittir (altbilgide belirtilir).

## Yerelde çalıştırma

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm start                 # http://localhost:3000
```

> **Windows PowerShell'de “running scripts is disabled” hatası alırsan:** `npm` komutu engellenmiştir. Şunlardan biriyle çalıştır: `node server.js` (kurulum sonrası en kolayı), `npm.cmd start` veya bir kez `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. Kurulum için de `npm.cmd install` kullanılabilir.

İlk açılışta veritabanı (`data/pinora.db`) oluşturulur ve demo verisi yüklenir.
Yönetici hesabı `ADMIN_EMAIL` adresiyle açılır (`.env.example`). `ADMIN_PASSWORD` boşsa rastgele bir şifre üretilir ve **yalnızca ilk açılışta** konsola yazılır; kodda ya da depoda sabit şifre yoktur. Kendi şifrenizi `.env` dosyasına yazabilirsiniz.

```bash
npm test                  # uçtan uca akış testleri (geçici veritabanı kullanır)
npm run seed:reset        # veritabanını sıfırlayıp demo verisini yeniden yükler
npm run dev               # dosya değişince yeniden başlatır
```

## Canlıya alma (Render + Turso, ücretsiz)

Render'ın ücretsiz planı dosya sistemini kalıcı tutmadığı için canlıda veritabanı olarak ücretsiz **Turso** kullanılır.

1. **Turso veritabanı**: [turso.tech](https://turso.tech) hesabı aç, CLI ile:
   ```bash
   turso db create pinora
   turso db show pinora --url          # → DATABASE_URL (libsql://...)
   turso db tokens create pinora       # → DATABASE_AUTH_TOKEN
   ```
2. **GitHub**: projeyi bir repoya gönder (aşağıya bak).
3. **Render**: [render.com](https://render.com) → *New → Blueprint* → repoyu seç. `render.yaml` servisi kurar.
   Sorulan ortam değişkenleri: `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `ADMIN_PASSWORD` (güçlü bir şifre), `SITE_URL` (Render'ın verdiği adres).
4. Deploy bitince `https://<servis-adın>.onrender.com` canlı adresindir. İlk istekte şema ve demo verisi otomatik oluşur.
5. Gerçek mağazada `SEED_DEMO=false` yapın. Otomatik e-posta için `SMTP_*` değişkenlerini ekleyin.

> Ücretsiz Render servisi 15 dk hareketsizlikte uyur; ilk istek ~30 sn sürebilir. Sunum öncesi siteyi bir kez açıp ısıtın. Sağlık kontrolü: `/saglik`.

### GitHub'a gönderme

```bash
git init
git add .
git commit -m "Pinora e-pin satış sitesi"
git branch -M main
git remote add origin https://github.com/<kullanici>/<repo>.git
git push -u origin main
```

## Proje yapısı

```
server.js                  giriş noktası
src/
  app.js                   Express kurulumu (Helmet, oturum, CSRF, rotalar)
  config.js · db.js        ortam değişkenleri · libSQL bağlantısı ve şema
  seed.js                  demo veri + yönetici hesabı
  middleware.js            oturum/kullanıcı, CSRF, ortak şablon yardımcıları, ikonlar
  routes/                  shop.js (vitrin, sepet, ödeme) · auth.js · admin.js
  services/shop.js         ürün sorguları, sepet, kupon, sipariş (işlem + rezervasyon)
  lib/                     validate.js · format.js · mailer.js
views/                     EJS şablonları (partials/, admin/)
public/                    css/style.css · js/app.js · js/theme.js · img/ (logo, brands/)
test/flow.test.js          uçtan uca testler
docs/                      BRIEF.md · SUNUM_NOTLARI.md
```

## Veri modeli

`categories` 1—N `products` 1—N `codes` (stok: her kod bir satır; `available → reserved → sold`)
`orders` 1—N `order_items` ← `codes.order_item_id` · `users` 1—N `orders` · `coupons` · `messages` · `emails`

Stok sayısı ayrı bir sayaç değil, `codes` tablosundaki `available` kayıtlardır; böylece aynı kod iki kişiye satılamaz. Sipariş oluşturma tek bir veritabanı işlemi (transaction) içinde rezervasyonla birlikte yapılır.

## Bilinen sınırlar

- Ödeme simüle edilir (gerçek sağlayıcı yok).
- Hesap ilanları oyun yayıncılarının kullanım koşullarına aykırı olabilir; sitede alıcıya açıkça belirtilir. Gerçek müşteri için hukuki değerlendirme gerekir.
- Otomatik testler yerel SQLite dosyasıyla çalışır. Canlıdaki Turso bağlantısı ayrıca elle denendi (2026-12-04): katalog, sepet, sipariş oluşturma, stok rezervasyonu, demo ödeme ve kod teslimi çalıştı.
- Marka adları ve logoları (Valorant, PUBG Mobile, Roblox, Hay Day, Steam) ilgili sahiplerine aittir; site resmî bir iş ortağı değildir (altbilgide belirtilir). Logolar Wikimedia Commons’tan alınmıştır; gerçek müşteriye teslimden önce kullanım uygunluğu kontrol edilmelidir.
- Resmî oyun fotoğrafları (key art) kullanılmadı; telif nedeniyle yalnızca logolar var. İstenirse ürün bazında kendi görselini ekleyebilirsin.

## Yapay zekâ kullanımı

Bu proje Claude (Anthropic) ile birlikte geliştirilmiştir: mimari kararlar, kod, test ve tasarım öğrenci ile tartışılarak üretilmiş, çalıştırılarak doğrulanmıştır. Ayrıntı için `docs/SUNUM_NOTLARI.md`.
