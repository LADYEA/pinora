# Proje Briefi — Pinora (e-pin satış sitesi)

> **ÖNEMLİ — Teslimden önce doldurulması gerekenler:** Ödev şartı gereği proje *gerçek bir müşteri* ve *brief kanıtı* gerektirir. Aşağıdaki **[DOLDUR]** işaretli alanlara gerçek müşteri bilgisi ve kanıtı (yazışma ekran görüntüsü, imzalı brief, e-posta, görüşme notu) eklenmelidir. Bu bilgiler uydurulmamalıdır; kanıtı bulunmayan proje “gerçek müşteri” koşulunu karşılamış sayılmaz.
>
> **Nasıl doldurulur:** Görüşme soruları, kanıt türleri ve hangi cevabın hangi bölüme gideceği `docs/MUSTERI_GORUSME_REHBERI.md` içinde. Kanıtlar `docs/kanit/` klasörüne konur. Müşterinin söylemediği hiçbir şey bu belgeye yazılmaz; bilinmeyen alan **[DOLDUR]** olarak kalır.

## 1. Müşteri

| Alan | Bilgi |
| --- | --- |
| Müşteri / işletme adı | **[DOLDUR]** |
| Yetkili kişi ve iletişim | **[DOLDUR]** |
| Görüşme tarihi / yöntemi | **[DOLDUR]** |
| Mevcut durum (varsa eski site, sosyal medya, WhatsApp satışı…) | **[DOLDUR]** |
| Kanıt dosyaları | **[DOLDUR]** — `docs/kanit/` klasörüne ekran görüntüsü / yazışma / imzalı brief |

## 2. Problem ve hedef

**Problem (müşteri ağzından doldurulacak):** **[DOLDUR]** — *Aşağıdaki cümle yalnızca bir ÖRNEK ÇERÇEVEDİR, müşterinin sözü değildir; görüşmeden sonra müşterinin gerçek sözleriyle değiştir, söylemediği maddeleri sil.* Örnek: Oyun içi bakiye ve hesap satışı şu an manuel yürütülüyor (mesajlaşma ile sipariş, elle kod gönderimi, ödeme takibi). Bu yüzden teslimat gecikiyor, aynı kod iki kişiye gidebiliyor, stok takibi kâğıt/tabloda tutuluyor.

**Hedef:** Siparişten teslimata kadar tüm akışı otomatikleştiren, mobilde rahat kullanılan, müşterinin kendi başına yönetebildiği bir satış sitesi.

## 3. Hedef kitle

*Aşağıdakiler genel sektör varsayımlarıdır; müşteriyle görüşünce doğrula veya kendi verisiyle değiştir (soru 4).*

- 14–30 yaş oyuncular; ağırlıkla **mobil** cihazdan, gece saatlerinde ve **hız** bekleyerek alışveriş yapar.
- Ebeveyn adına alışveriş yapan kişiler: güven işaretleri (anında teslim, destek, açık iade koşulu) ister.
- Üyelik zorunluluğundan kaçınır → **misafir ödeme** ve sipariş numarasıyla takip.

## 4. Kapsam (müşterinin istediği ürünler)

Valorant Points · PUBG Mobile UC · Roblox Robux · Hay Day (Heyday) ürünleri · PUBG Mobile hesapları (+ eklenen: Steam cüzdan kodu).

## 5. Tasarım ve ürün kararları → gerekçe

| Karar | Gerekçe |
| --- | --- |
| Sade, düz yüzeyli tasarım; tek vurgu rengi (Pinora logosundaki amber); **açık ve koyu tema** | Gündüz/gece kullanım tercihi, “şablon/yapay zekâ” görünümünden kaçınma, logoyla tutarlı marka |
| Ürün kutusunda oyunun gerçek logosu + miktar yazısı, logonun arkası kategoriye özel düz renk | Oyunun bir bakışta tanınması; kategoriler arası ayrım |
| Mobil öncelikli, 2 sütun ürün kartları, tablolar mobilde kart görünümüne dönüşür | Trafik ağırlıkla mobil |
| Misafir ödeme + sipariş takibi | Üyelik sürtünmesini azaltır |
| Stok = kod satırları, sipariş sırasında rezervasyon | Aynı kodun iki kez satılmasını engeller; müşteri “son 2 adet” görür |
| Ödeme sonrası otomatik teslim + e-posta | Manuel iş yükünü sıfırlar, 7/24 satış |
| Panelde ürün/kategori/kupon/stok CRUD, sipariş yönetimi | Müşteri teknik destek olmadan kendi mağazasını yönetir |
| Kupon sistemi, arama + filtre | Kampanya yapabilme, doğru ürüne hızlı ulaşma |
| Panelden kategori logosu/rengi ve ürün başına özel görsel girilebilir | Yeni oyun eklenince koda dokunmadan görsel verilebilir; marka hakları müşteride kalır |
| Demo ödeme | Gerçek sağlayıcı sözleşmesi müşteri tarafından yapılmalı; mimari buna hazır |

## 6. Başarı ölçütleri

- Sipariş → kod teslimi süresi: saniyeler (manuel süreçte dakikalar/saatler)
- Stok tutarsızlığı / mükerrer kod: 0
- Mobil kullanılabilirlik: 375 px genişlikte yatay kaydırma yok, tüm akış tamamlanabiliyor

## 7. Yayın ve teslim

- Canlı adres: <https://pinora-9d3z.onrender.com> (Render ücretsiz plan + Turso veritabanı; hareketsizlikte uyur, ilk açılış yavaş olabilir)
- GitHub deposu: <https://github.com/LADYEA/pinora>
- Yönetici girişi müşteriye ayrıca ve güvenli kanaldan iletilir (şifre bu belgede **yer almaz**).
