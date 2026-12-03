# Proje Briefi — Pinora (e-pin satış sitesi)

> Bu brief, gerçek müşteriyle yapılan **e-posta yazışmasına** dayanır. Müşterinin yazdıkları ile öğrencinin kararları ayrı işaretlenmiştir. Yazışma ekran görüntüleri teslim paketinde `docs/kanit/` klasöründedir; müşterinin iletişim bilgisi içerdiği için herkese açık GitHub deposuna konmamıştır.

## 1. Müşteri

| Alan | Bilgi |
| --- | --- |
| Müşteri / işletme | **OyunAta** — kendi web sitesinde zaten e-pin satışı yapan işletme |
| İletişim | E-posta yazışması (adres kanıt görüntülerinde). Proje tamamlanınca müşteri Discord üzerinden iletişime geçilmesini istedi |
| Görüşme yöntemi / tarihi | E-posta, 04.12.2026. Ekran görüntülerinde görünen saatler: 01:53 (ihtiyaçlar) ve 02:28 (yazılı brief); teşekkür e-postasının saati görüntüde yok |
| Mevcut durum | Müşteri e-pin satışını mevcut sitesinde yapıyor; **yalnızca e-pin satışına özel, ayrı bir platform** istiyor |
| Kanıt dosyaları | `docs/kanit/01-musteri-eposta-01-53.png` · `02-musteri-tesekkur-eposta.png` · `03-musteri-brief-eposta-02-28.png` |

## 2. Problem ve hedef

**Müşterinin isteği:** Mevcut sitesinden bağımsız, yalnızca e-pin ve dijital oyun ürünleri satan modern bir e-ticaret platformu (Pinora).

**Müşterinin hedefi (kendi ifadesinden özet):** Pinora; profesyonel, güven veren, modern ve kullanımı kolay bir dijital ürün satış platformu olmalı. Hem müşteriler hem yönetici için pratik ve sorunsuz bir alışveriş deneyimi sunmalı.

## 3. Hedef kitle

Müşteri hedef kitleyi ayrıca tanımlamadı; yalnızca kullanıcıların ürünü kolay bulup siteyi rahatça anlayıp kullanabilmesini istedi. Aşağıdakiler **öğrencinin sektör varsayımlarıdır**, müşterinin sözü değildir:

- Oyuncular; ağırlıkla mobil cihazdan ve hızlı alışveriş bekleyerek gelir.
- Üyelik zorunluluğundan kaçınan kullanıcılar için misafir ödeme ve sipariş numarasıyla takip.

## 4. Müşterinin istekleri → Pinora'daki karşılığı

| Müşterinin isteği (e-posta) | Pinora'da karşılığı |
| --- | --- |
| Yalnızca e-pin ve dijital oyun ürünü satışı | Ürün kodu satan, stok kodu tabanlı mağaza; ödeme sonrası kod otomatik teslim |
| Kategoriler: Valorant Points, PUBG Mobile UC, Roblox, Steam Cüzdan Kodu | Dördü de var. **Ek olarak** Hay Day Elmas ve PUBG Mobile Hesap kategorileri de demo verisinde bulunuyor (müşteri listesinde yok); panelde kategori düzenleme sayfasındaki "Sitede göster" kutusuyla kapatılabilir |
| Sarı ve siyah tonların ağırlıklı olduğu; sade, şık, premium, modern, lüks görünüm | Pinora logosundaki amber/sarı tek vurgu rengi; düz yüzeyler; **koyu temada siyah zemin + sarı vurgu** |
| Hem açık hem koyu tema | Tek tıkla açık/koyu tema, tercih hatırlanır |
| Geniş arama alanı, oyun kategorileri, popüler ürünler, indirimli fırsatlar, düzenli ürün kartları | Başlıkta ve ana sayfada arama (anlık öneri), kategori menüsü, "Çok satanlar" ve "Fırsatlar" bölümleri, tutarlı ürün kartları, katalogda filtre ve sıralama |
| Ürün detay sayfası, sepet, üyelik ve ödeme adımları kullanıcı dostu | Ürün detay, sepet + kupon, misafir ya da üye olarak ödeme, doğrulama mesajları alanın altında |
| Satın aldıkları ürünleri ve sipariş geçmişini hesaptan takip | Üyelik + "Hesabım" (sipariş geçmişi, profil, şifre değiştirme); ayrıca sipariş numarasıyla takip |
| Panelden ürün ekleme, fiyat ve stok güncelleme, kategori düzenleme, sipariş yönetimi, indirim tanımlama | Yönetim paneli: ürün / stok kodu / kategori / kupon CRUD, sipariş yönetimi, panel özeti |
| Panel kolay anlaşılır, kullanışlı ve pratik | Sade panel, tablolar mobilde kart görünümüne döner, her formda doğrulama ve anlaşılır hata mesajı |
| Hızlı, güvenli, SEO uyumlu, mobil ve masaüstünde sorunsuz | Responsive tasarım; CSRF, Helmet, bcrypt, hız sınırı; SEO: başlık/açıklama, canonical, Open Graph, `sitemap.xml`, `robots.txt`, ürün yapılandırılmış verisi (JSON-LD) |
| Ürün görselleri ve fiyatlar şimdilik örnek olabilir, sonra kendisi güncelleyecek | Demo ürün ve fiyatlar; panelden fiyat, stok ve ürün/kategori görsel adresi güncellenebilir |
| Proje bitince Discord'dan iletişim | Teslim kanalı Discord (öğrenci müşteriye proje bitince yazacak) |

## 5. Tasarım ve ürün kararları → gerekçe (öğrenci kararları)

| Karar | Gerekçe |
| --- | --- |
| Sade, düz yüzeyli tasarım; tek vurgu rengi amber; açık ve koyu tema | Müşteri sade/şık/premium ve sarı-siyah istedi; renk Pinora logosuyla tutarlı; "şablon" görünümünden kaçınma |
| Ürün kutusunda oyunun gerçek logosu + miktar yazısı, logonun arkası kategoriye özel düz renk | Oyunun bir bakışta tanınması; kategoriler arası ayrım |
| Mobil öncelikli, 2 sütun ürün kartları | Oyuncu trafiği ağırlıkla mobil (varsayım); müşteri mobil uyumu istedi |
| Misafir ödeme + sipariş takibi | Üyelik sürtünmesini azaltır; müşteri ayrıca üyelik/sipariş geçmişi de istedi, ikisi birlikte sunuldu |
| Stok = kod satırları, sipariş sırasında rezervasyon | Aynı kodun iki kez satılmasını engeller |
| Ödeme sonrası otomatik teslim + e-posta | Manuel iş yükünü azaltır, 7/24 satış |
| Kupon sistemi, arama + filtre | Müşterinin istediği indirim tanımlama ve kolay ürün bulma |
| Panelden kategori logosu/rengi ve ürün başına özel görsel girilebilir | Müşteri görselleri sonra kendisi güncelleyecek; marka hakları müşteride kalır |
| Demo ödeme | Gerçek ödeme sağlayıcı sözleşmesi müşteri tarafından yapılmalı; mimari buna hazır (kart verisi alınmaz) |

## 6. Başarı ölçütleri

Müşterinin sözünden çıkan (nitel):
- Kullanıcılar siteyi rahatça anlayıp kullanabilmeli; görünüm profesyonel olmalı.
- Yönetim panelinden ürün, fiyat, stok, kategori, sipariş ve indirim işleri kolayca yapılabilmeli.

Öğrencinin eklediği ölçülebilir hedefler:
- Sipariş → kod teslimi süresi: saniyeler.
- Aynı kodun iki kişiye satılması: 0 (stok tutarsızlığı yok).
- 375 px genişlikte yatay kaydırma yok, tüm akış mobilde tamamlanabiliyor.

## 7. Müşteri geri bildirimi

Müşteri siteyi inceledikten sonra yazdığı e-postada (`02-musteri-tesekkur-eposta.png`) çalışmayı hayal ettiği gibi bulduğunu; tasarımı, renkleri, genel görünümü ve kullanım kolaylığını beğendiğini, özellikle istediği sadelik ve şık görünümün karşılanmasından memnun kaldığını belirtti.

## 8. Yayın ve teslim

- Canlı adres: <https://pinora-9d3z.onrender.com> (Render ücretsiz plan + Turso veritabanı; hareketsizlikte uyur, ilk açılış yavaş olabilir)
- GitHub deposu: <https://github.com/LADYEA/pinora>
- Yönetici girişi şifresi bu belgede ve depoda **yer almaz**; teslim paketinde ayrı bir dosyayla iletilir.
