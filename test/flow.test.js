// Uçtan uca akış testi: gerçek HTTP istekleriyle sepet → kupon → ödeme → teslimat → yönetim CRUD.
// Çalıştırma: npm test   (geçici bir SQLite dosyası kullanır, gerçek veriye dokunmaz)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = path.join(os.tmpdir(), `pinora-test-${Date.now()}.db`);
process.env.DATABASE_URL = `file:${tmp.replace(/\\/g, '/')}`;
// Testte de sabit şifre tutulmaz: her çalıştırmada rastgele üretilir.
const ADMIN_EMAIL = 'admin@pinora.test';
const ADMIN_PASSWORD = 'T1' + require('crypto').randomBytes(9).toString('hex');
process.env.ADMIN_EMAIL = ADMIN_EMAIL;
process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
process.env.SEED_DEMO = 'true';
process.env.NODE_ENV = 'test';

const { createApp } = require('../src/app');
const db = require('../src/db');

let server;
let base;

// Çerez saklayan minik istemci
function client() {
  const jar = new Map();
  const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  async function req(method, url, form) {
    const headers = { cookie: cookieHeader() };
    let body;
    if (form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(base + url, { method, headers, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      const val = pair.slice(i + 1);
      if (/expires=thu, 01 jan 1970/i.test(c) || val === '') jar.delete(name);
      else jar.set(name, val);
    }
    const text = await res.text();
    return { status: res.status, location: res.headers.get('location'), text };
  }
  const csrfFrom = (html) => /name="_csrf" value="([a-f0-9]+)"/.exec(html)?.[1];
  return {
    get: (u) => req('GET', u),
    post: (u, f) => req('POST', u, f),
    // Sayfayı çekip CSRF belirtecini kullanarak form gönderir
    async submit(pageUrl, postUrl, fields) {
      const page = await req('GET', pageUrl);
      return req('POST', postUrl, { _csrf: csrfFrom(page.text), ...fields });
    },
    csrfFrom,
  };
}

test.before(async () => {
  const app = await createApp();
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  server.closeAllConnections();
  server.close();
  db.close();
  // Windows dosyayı birkaç ms daha kilitli tutabilir; temizlik başarısız olsa da test sonucu etkilenmez
  for (const ext of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(tmp + ext, { force: true });
    } catch {
      /* geçici dizinde kalması zararsız */
    }
  }
});

test('ana sayfa, katalog ve arama (Heyday → Hay Day eşlemesi dahil)', async () => {
  const c = client();
  const home = await c.get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /Valorant Points/);
  assert.match(home.text, /PUBG Mobile Hesap/);

  const search = await c.get('/urunler?q=heyday');
  assert.equal(search.status, 200);
  assert.match(search.text, /Hay Day 500 Elmas/);
  assert.doesNotMatch(search.text, /Valorant 475 VP/);

  const filtered = await c.get('/urunler?kategori=valorant-points&max=300&sirala=fiyat-azalan');
  assert.match(filtered.text, /Valorant 1000 VP/);
  assert.doesNotMatch(filtered.text, /Valorant 2050 VP/);

  assert.equal((await c.get('/kategori/olmayan')).status, 404);
  // Gerçek logolar statik dosya olarak sunulur; ürün kutusu logoyu kullanır
  assert.equal((await c.get('/img/pinora-logo.png')).status, 200);
  assert.equal((await c.get('/img/brands/valorant.png')).status, 200);
  assert.match(home.text, /\/img\/brands\/valorant\.png/);
  assert.match(home.text, /pinora-logo\.png/);
  assert.match(home.text, /data-theme-toggle/);
});

test('CSRF olmadan POST reddedilir', async () => {
  const c = client();
  await c.get('/');
  const r = await c.post('/sepet/ekle', { product_id: '1' });
  assert.equal(r.status, 403);
});

test('sepet → kupon → doğrulama hataları → ödeme → kod teslimi', async () => {
  const c = client();
  const p = await db.get("SELECT id, slug FROM products WHERE slug = 'valorant-2050-vp'");
  const stockBefore = Number(await db.value("SELECT COUNT(*) FROM codes WHERE product_id = ? AND status = 'available'", [p.id]));

  let r = await c.submit(`/urun/${p.slug}`, '/sepet/ekle', { product_id: p.id, qty: '2' });
  assert.equal(r.status, 302);
  const cart = await c.get('/sepet');
  assert.match(cart.text, /Valorant 2050 VP/);

  r = await c.submit('/sepet', '/sepet/kupon', { code: 'YOKBOYLEKUPON' });
  assert.equal(r.status, 302);
  r = await c.submit('/sepet', '/sepet/kupon', { code: 'suredoldu20' });
  assert.equal(r.status, 302);
  assert.doesNotMatch((await c.get('/sepet')).text, /SUREDOLDU20 ·/);
  r = await c.submit('/sepet', '/sepet/kupon', { code: 'hosgeldin10' });
  assert.match((await c.get('/sepet')).text, /HOSGELDIN10/);

  // Doğrulama: boş form
  r = await c.submit('/odeme', '/odeme', { full_name: '', email: 'gecersiz', phone: '123', payment_method: 'card' });
  assert.equal(r.status, 422);
  assert.match(r.text, /Ad soyad zorunludur/);
  assert.match(r.text, /Geçerli bir e-posta/);
  assert.match(r.text, /Geçerli bir cep telefonu/);
  assert.match(r.text, /sözleşmeyi onaylamalısın/);

  r = await c.submit('/odeme', '/odeme', {
    full_name: 'Test Müşteri', email: 'test@example.com', phone: '0532 123 45 67', payment_method: 'card', terms: 'on',
  });
  assert.equal(r.status, 302);
  const payUrl = r.location;
  assert.match(payUrl, /^\/odeme\/PN-/);

  // Stok ödeme öncesi rezerve edilir
  const reserved = Number(await db.value("SELECT COUNT(*) FROM codes WHERE product_id = ? AND status = 'available'", [p.id]));
  assert.equal(reserved, stockBefore - 2);

  const pay = await c.get(payUrl);
  assert.match(pay.text, /Test ödeme ortamı/);
  r = await c.submit(payUrl, `${payUrl}/onayla`, {});
  assert.equal(r.status, 302);
  const order = await c.get(r.location);
  assert.match(order.text, /Teslim edildi/);
  assert.match(order.text, /[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}/); // Valorant kod biçimi
  const no = r.location.split('/').pop();
  const row = await db.get('SELECT total_cents, subtotal_cents, discount_cents FROM orders WHERE order_no = ?', [no]);
  assert.equal(row.discount_cents, Math.floor(row.subtotal_cents * 0.1));
  assert.equal(row.total_cents, row.subtotal_cents - row.discount_cents);

  // Teslim e-postası kayda geçti
  assert.ok(Number(await db.value("SELECT COUNT(*) FROM emails WHERE subject LIKE ?", [`%${no}%`])) >= 1);

  // Başka oturum bu siparişi göremez (404); doğru e-posta ile takip edebilir
  const stranger = client();
  assert.equal((await stranger.get(`/siparis/${no}`)).status, 404);
  const bad = await stranger.submit('/siparis-takip', '/siparis-takip', { order_no: no, email: 'baska@example.com' });
  assert.equal(bad.status, 422);
  const good = await stranger.submit('/siparis-takip', '/siparis-takip', { order_no: no, email: 'test@example.com' });
  assert.equal(good.status, 302);
});

test('bekleyen sipariş iptal edilince stok geri döner; tükenen ürün sepete eklenemez', async () => {
  const c = client();
  const p = await db.get("SELECT id, slug FROM products WHERE slug = 'roblox-400-robux'");
  await c.submit(`/urun/${p.slug}`, '/sepet/ekle', { product_id: p.id, qty: '3' });
  const before = Number(await db.value("SELECT COUNT(*) FROM codes WHERE product_id = ? AND status = 'available'", [p.id]));
  let r = await c.submit('/odeme', '/odeme', { full_name: 'İptal Test', email: 'iptal@example.com', phone: '05321234567', payment_method: 'eft', terms: 'on' });
  const payUrl = r.location;
  assert.equal(Number(await db.value("SELECT COUNT(*) FROM codes WHERE product_id = ? AND status = 'available'", [p.id])), before - 3);
  await c.submit(payUrl, `${payUrl}/iptal`, {});
  assert.equal(Number(await db.value("SELECT COUNT(*) FROM codes WHERE product_id = ? AND status = 'available'", [p.id])), before);

  const out = await db.get("SELECT id, slug FROM products WHERE slug = 'valorant-11000-vp'");
  r = await c.submit(`/urun/${out.slug}`, '/sepet/ekle', { product_id: out.id, qty: '1' });
  assert.equal(r.status, 302);
  assert.match((await c.get('/sepet')).text, /Sepetin boş/);
});

test('üyelik: kayıt doğrulaması, giriş, hesabım', async () => {
  const c = client();
  let r = await c.submit('/kayit', '/kayit', { name: 'A', email: 'x', password: '123', password2: '999' });
  assert.equal(r.status, 422);
  assert.match(r.text, /en az 3 karakter/);
  assert.match(r.text, /Geçerli bir e-posta/);

  r = await c.submit('/kayit', '/kayit', { name: 'Yeni Üye', email: 'uye@example.com', password: 'Sifre1234', password2: 'Sifre1234' });
  assert.equal(r.status, 302);
  assert.equal(r.location, '/hesabim');
  assert.match((await c.get('/hesabim')).text, /uye@example\.com/);

  r = await c.submit('/hesabim', '/cikis', {});
  assert.equal((await c.get('/hesabim')).status, 302);

  r = await c.submit('/giris', '/giris', { email: 'uye@example.com', password: 'yanlis' });
  assert.equal(r.status, 422);
  assert.match(r.text, /E-posta veya şifre hatalı/);
  r = await c.submit('/giris', '/giris', { email: 'uye@example.com', password: 'Sifre1234' });
  assert.equal(r.status, 302);

  // Müşteri yönetim paneline giremez
  assert.equal((await c.get('/yonetim')).status, 403);
});

test('iletişim formu: doğrulama ve kayıt', async () => {
  const c = client();
  let r = await c.submit('/iletisim', '/iletisim', { name: 'T', email: 'a', subject: 'x', body: 'kısa' });
  assert.equal(r.status, 422);
  r = await c.submit('/iletisim', '/iletisim', { name: 'Test Kişi', email: 'kisi@example.com', subject: 'Kod sorusu', body: 'Merhaba, bir sorum var lütfen yardım edin.' });
  assert.equal(r.status, 302);
  assert.ok(await db.get("SELECT id FROM messages WHERE subject = 'Kod sorusu'"));
});

test('yönetim paneli: erişim kontrolü ve ürün/kategori/kupon CRUD', async () => {
  const anon = client();
  const guard = await anon.get('/yonetim/urunler');
  assert.equal(guard.status, 302);
  assert.equal(guard.location, '/giris');

  const a = client();
  let r = await a.submit('/giris', '/giris', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  assert.equal(r.location, '/yonetim');
  const dash = await a.get('/yonetim');
  assert.equal(dash.status, 200);
  assert.match(dash.text, /Toplam ciro/);

  // ---- Ürün: Create (önce doğrulama hatası)
  const cat = await db.get("SELECT id FROM categories WHERE slug = 'valorant-points'");
  r = await a.submit('/yonetim/urunler/yeni', '/yonetim/urunler', { category_id: cat.id, name: 'A', price: 'abc' });
  assert.equal(r.status, 422);
  assert.match(r.text, /geçerli bir tutar/);

  r = await a.submit('/yonetim/urunler/yeni', '/yonetim/urunler', {
    category_id: cat.id, name: 'Test Paketi 999 VP', amount_label: '999 VP', price: '1.249,90', old_price: '1.399,90',
    short_desc: 'Deneme', is_active: 'on', is_featured: 'on', codes: 'AAAA-1111\nBBBB-2222\nAAAA-1111',
  });
  assert.equal(r.status, 302);
  const created = await db.get("SELECT * FROM products WHERE name = 'Test Paketi 999 VP'");
  assert.ok(created);
  assert.equal(created.price_cents, 124990);
  assert.equal(Number(await db.value('SELECT COUNT(*) FROM codes WHERE product_id = ?', [created.id])), 2); // tekrar eden kod atıldı

  // ---- Read: vitrinde görünür ve aranabilir
  assert.match((await anon.get('/urunler?q=999+vp')).text, /Test Paketi 999 VP/);

  // ---- Update
  r = await a.submit(`/yonetim/urunler/${created.id}/duzenle`, `/yonetim/urunler/${created.id}`, {
    category_id: cat.id, name: 'Test Paketi 999 VP', amount_label: '999 VP', price: '999,00', short_desc: 'Güncellendi', is_active: 'on',
  });
  assert.equal(r.status, 302);
  assert.equal((await db.get('SELECT price_cents FROM products WHERE id = ?', [created.id])).price_cents, 99900);

  // ---- Stok kodu ekle / sil
  r = await a.submit(`/yonetim/urunler/${created.id}/kodlar`, `/yonetim/urunler/${created.id}/kodlar`, { codes: 'CCCC-3333\nAAAA-1111' });
  assert.equal(Number(await db.value('SELECT COUNT(*) FROM codes WHERE product_id = ?', [created.id])), 3);
  const code = await db.get("SELECT id FROM codes WHERE code = 'CCCC-3333'");
  await a.submit(`/yonetim/urunler/${created.id}/kodlar`, `/yonetim/kodlar/${code.id}/sil`, {});
  assert.equal(Number(await db.value('SELECT COUNT(*) FROM codes WHERE product_id = ?', [created.id])), 2);

  // ---- Delete
  r = await a.submit('/yonetim/urunler', `/yonetim/urunler/${created.id}/sil`, {});
  assert.equal(r.status, 302);
  assert.equal(await db.get('SELECT id FROM products WHERE id = ?', [created.id]), null);

  // Satılmış kodu olan ürün silinemez
  const sold = await db.get("SELECT product_id FROM codes WHERE status = 'sold' LIMIT 1");
  await a.submit('/yonetim/urunler', `/yonetim/urunler/${sold.product_id}/sil`, {});
  assert.ok(await db.get('SELECT id FROM products WHERE id = ?', [sold.product_id]));

  // ---- Kupon CRUD
  r = await a.submit('/yonetim/kuponlar/yeni', '/yonetim/kuponlar', { code: 'x', percent: '150' });
  assert.equal(r.status, 422);
  r = await a.submit('/yonetim/kuponlar/yeni', '/yonetim/kuponlar', { code: 'test25', percent: '25', is_active: 'on' });
  assert.equal(r.status, 302);
  const coupon = await db.get("SELECT * FROM coupons WHERE code = 'TEST25'");
  assert.equal(coupon.percent, 25);
  await a.submit(`/yonetim/kuponlar/${coupon.id}/duzenle`, `/yonetim/kuponlar/${coupon.id}`, { code: 'TEST25', percent: '30', is_active: 'on' });
  assert.equal((await db.get('SELECT percent FROM coupons WHERE id = ?', [coupon.id])).percent, 30);
  await a.submit('/yonetim/kuponlar', `/yonetim/kuponlar/${coupon.id}/sil`, {});
  assert.equal(await db.get('SELECT id FROM coupons WHERE id = ?', [coupon.id]), null);

  // ---- Kategori CRUD
  r = await a.submit('/yonetim/kategoriler/yeni', '/yonetim/kategoriler', { name: 'Free Fire Elmas', kind: 'pin', logo: '/img/brands/steam.png', tile_bg: '#ff0000', tile_fg: '#ffffff', is_active: 'on' });
  assert.equal(r.status, 302);
  const cc = await db.get("SELECT * FROM categories WHERE slug = 'free-fire-elmas'");
  assert.ok(cc);
  assert.match((await anon.get('/')).text, /Free Fire Elmas/);
  await a.submit('/yonetim/kategoriler', `/yonetim/kategoriler/${cc.id}/sil`, {});
  assert.equal(await db.get('SELECT id FROM categories WHERE id = ?', [cc.id]), null);

  // ---- Sipariş yönetimi ve mesajlar
  for (const p of ['/yonetim/siparisler', '/yonetim/kuponlar', '/yonetim/mesajlar', '/yonetim/kullanicilar', '/yonetim/e-postalar', '/yonetim/kategoriler', '/yonetim/urunler']) {
    assert.equal((await a.get(p)).status, 200, p);
  }
});

test('yönetim paneli: sipariş işlemleri, mesajlar, kategori düzenleme, görsel doğrulaması, kullanıcı ve e-posta sayfaları', async () => {
  const a = client();
  let r = await a.submit('/giris', '/giris', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  assert.equal(r.location, '/yonetim');
  const has =(res, text) => assert.ok(res.text.includes(text), `"${text}" bulunamadı (${res.status})`);

  // ---- Müşteri bir sipariş oluşturur (bekleyen, havale)
  const cust = client();
  const p = await db.get("SELECT id, slug FROM products WHERE slug = 'pubg-mobile-60-uc'");
  const stock = async () => Number(await db.value("SELECT COUNT(*) FROM codes WHERE product_id = ? AND status = 'available'", [p.id]));
  const before = await stock();
  await cust.submit(`/urun/${p.slug}`, '/sepet/ekle', { product_id: p.id, qty: '2' });
  r = await cust.submit('/odeme', '/odeme', { full_name: 'Panel Test', email: 'panel@example.com', phone: '05321234567', payment_method: 'eft', terms: 'on' });
  const no = r.location.split('/').pop();
  assert.equal(await stock(), before - 2);

  // Liste: durum filtresi + arama; detay sayfası rezerve kodları gösterir
  has(await a.get('/yonetim/siparisler?durum=pending&q=panel@example.com'), no);
  assert.ok(!(await a.get('/yonetim/siparisler?durum=delivered&q=panel@example.com')).text.includes(no));
  const detail = await a.get(`/yonetim/siparisler/${no}`);
  assert.equal(detail.status, 200);
  has(detail, 'Rezerve');
  assert.equal((await a.get('/yonetim/siparisler/YOK-123')).status, 404);

  // Geçersiz işlem durumu değiştirmez
  r = await a.submit(`/yonetim/siparisler/${no}`, `/yonetim/siparisler/${no}/durum`, { action: 'refund' });
  assert.equal((await db.get('SELECT status FROM orders WHERE order_no = ?', [no])).status, 'pending');
  has(await a.get(r.location), 'yapılamaz');

  // Onayla ve teslim et → kodlar satıldı, e-posta kaydı oluştu
  r = await a.submit(`/yonetim/siparisler/${no}`, `/yonetim/siparisler/${no}/durum`, { action: 'deliver' });
  assert.equal(r.status, 302);
  assert.equal((await db.get('SELECT status FROM orders WHERE order_no = ?', [no])).status, 'delivered');
  assert.equal(Number(await db.value("SELECT COUNT(*) FROM codes cd JOIN order_items oi ON oi.id = cd.order_item_id JOIN orders o ON o.id = oi.order_id WHERE o.order_no = ? AND cd.status = 'sold'", [no])), 2);
  has(await a.get('/yonetim/e-postalar'), no);
  has(await a.get(`/yonetim/siparisler/${no}`), 'İade edildi olarak işaretle');

  // Satılmış kod silinemez
  const soldCode = await db.get("SELECT id, product_id FROM codes WHERE status = 'sold' AND product_id = ? LIMIT 1", [p.id]);
  r = await a.submit(`/yonetim/urunler/${p.id}/kodlar`, `/yonetim/kodlar/${soldCode.id}/sil`, {});
  assert.ok(await db.get('SELECT id FROM codes WHERE id = ?', [soldCode.id]));
  has(await a.get(r.location), 'silinemez');

  // İade işareti
  await a.submit(`/yonetim/siparisler/${no}`, `/yonetim/siparisler/${no}/durum`, { action: 'refund' });
  assert.equal((await db.get('SELECT status FROM orders WHERE order_no = ?', [no])).status, 'refunded');

  // Yeni bekleyen sipariş → yönetici iptal eder → stok geri döner
  const mid = await stock();
  await cust.submit(`/urun/${p.slug}`, '/sepet/ekle', { product_id: p.id, qty: '1' });
  r = await cust.submit('/odeme', '/odeme', { full_name: 'Panel Test', email: 'panel@example.com', phone: '05321234567', payment_method: 'card', terms: 'on' });
  const no2 = r.location.split('/').pop();
  assert.equal(await stock(), mid - 1);
  await a.submit(`/yonetim/siparisler/${no2}`, `/yonetim/siparisler/${no2}/durum`, { action: 'cancel' });
  assert.equal((await db.get('SELECT status FROM orders WHERE order_no = ?', [no2])).status, 'cancelled');
  assert.equal(await stock(), mid);

  // ---- Mesajlar: aç (okundu olur), çözüldü, yeniden aç, sil
  const msg = await db.get("SELECT id FROM messages WHERE status = 'new' LIMIT 1");
  assert.equal((await a.get(`/yonetim/mesajlar/${msg.id}`)).status, 200);
  assert.equal((await db.get('SELECT status FROM messages WHERE id = ?', [msg.id])).status, 'read');
  await a.submit(`/yonetim/mesajlar/${msg.id}`, `/yonetim/mesajlar/${msg.id}/durum`, { status: 'closed' });
  assert.equal((await db.get('SELECT status FROM messages WHERE id = ?', [msg.id])).status, 'closed');
  has(await a.get('/yonetim/mesajlar?durum=closed'), 'Çözüldü');
  await a.submit(`/yonetim/mesajlar/${msg.id}`, `/yonetim/mesajlar/${msg.id}/durum`, { status: 'read' });
  assert.equal((await db.get('SELECT status FROM messages WHERE id = ?', [msg.id])).status, 'read');
  await a.submit('/yonetim/mesajlar', `/yonetim/mesajlar/${msg.id}/sil`, {});
  assert.equal(await db.get('SELECT id FROM messages WHERE id = ?', [msg.id]), null);
  assert.equal((await a.get(`/yonetim/mesajlar/${msg.id}`)).status, 404);

  // ---- Kategori düzenleme: geçersiz renk reddedilir, geçerli değişiklik kaydedilir, ürünlü kategori silinemez
  const cat = await db.get("SELECT * FROM categories WHERE slug = 'valorant-points'");
  r = await a.submit(`/yonetim/kategoriler/${cat.id}/duzenle`, `/yonetim/kategoriler/${cat.id}`, { name: cat.name, kind: 'pin', tile_bg: 'kirmizi', tile_fg: '#ffffff', logo: cat.logo, is_active: 'on' });
  assert.equal(r.status, 422);
  has(r, '#RRGGBB');
  r = await a.submit(`/yonetim/kategoriler/${cat.id}/duzenle`, `/yonetim/kategoriler/${cat.id}`, { name: cat.name, tagline: 'Yeni slogan', kind: 'pin', tile_bg: '#102030', tile_fg: '#eeeeee', logo: '/img/brands/valorant.png', keywords: cat.keywords, sort_order: '1', is_active: 'on' });
  assert.equal(r.status, 302);
  const catAfter = await db.get('SELECT * FROM categories WHERE id = ?', [cat.id]);
  assert.equal(catAfter.tagline, 'Yeni slogan');
  assert.equal(catAfter.tile_bg, '#102030');
  r = await a.submit(`/yonetim/kategoriler/${cat.id}/duzenle`, `/yonetim/kategoriler/${cat.id}`, { name: cat.name, kind: 'pin', tile_bg: '#102030', tile_fg: '#eeeeee', logo: 'javascript:alert(1)', is_active: 'on' });
  assert.equal(r.status, 422);
  r = await a.submit('/yonetim/kategoriler', `/yonetim/kategoriler/${cat.id}/sil`, {});
  assert.ok(await db.get('SELECT id FROM categories WHERE id = ?', [cat.id]));
  has(await a.get(r.location), 'ürün var');
  // Pasif kategori sitede görünmez, tekrar aktifleşince döner
  await a.submit(`/yonetim/kategoriler/${cat.id}/duzenle`, `/yonetim/kategoriler/${cat.id}`, { name: cat.name, kind: 'pin', tile_bg: '#102030', tile_fg: '#eeeeee', logo: cat.logo });
  assert.equal(Number((await db.get('SELECT is_active FROM categories WHERE id = ?', [cat.id])).is_active), 0);
  assert.equal((await client().get('/kategori/valorant-points')).status, 404);
  await a.submit(`/yonetim/kategoriler/${cat.id}/duzenle`, `/yonetim/kategoriler/${cat.id}`, { name: cat.name, kind: 'pin', tile_bg: '#102030', tile_fg: '#eeeeee', logo: cat.logo, is_active: 'on' });
  assert.equal((await client().get('/kategori/valorant-points')).status, 200);

  // ---- Ürün formu: eski fiyat satış fiyatından yüksek olmalı; görsel adresi yalnızca https veya /img/
  const prod = await db.get("SELECT * FROM products WHERE slug = 'valorant-475-vp'");
  const base = { category_id: prod.category_id, name: prod.name, amount_label: prod.amount_label, price: '109,90', is_active: 'on' };
  r = await a.submit(`/yonetim/urunler/${prod.id}/duzenle`, `/yonetim/urunler/${prod.id}`, { ...base, old_price: '50,00' });
  assert.equal(r.status, 422);
  has(r, 'Eski fiyat');
  r = await a.submit(`/yonetim/urunler/${prod.id}/duzenle`, `/yonetim/urunler/${prod.id}`, { ...base, image_url: 'http://example.com/a.png' });
  assert.equal(r.status, 422);
  r = await a.submit(`/yonetim/urunler/${prod.id}/duzenle`, `/yonetim/urunler/${prod.id}`, { ...base, image_url: '/img/brands/steam.png' });
  assert.equal(r.status, 302);
  has(await client().get('/urun/valorant-475-vp'), '/img/brands/steam.png');
  await a.submit(`/yonetim/urunler/${prod.id}/duzenle`, `/yonetim/urunler/${prod.id}`, { ...base, image_url: '' });
  assert.equal((await db.get('SELECT image_url FROM products WHERE id = ?', [prod.id])).image_url, '');

  // ---- Kupon: aynı kod ikinci kez eklenemez
  r = await a.submit('/yonetim/kuponlar/yeni', '/yonetim/kuponlar', { code: 'hosgeldin10', percent: '5' });
  assert.equal(r.status, 422);
  has(r, 'zaten var');

  // ---- Kullanıcılar, e-postalar, panel özeti ve tüm yönetim sayfaları
  has(await a.get('/yonetim/kullanicilar'), 'admin@pinora.test');
  has(await a.get('/yonetim'), 'Toplam ciro');
  for (const path of ['/yonetim/urunler?q=valorant&kategori=' + cat.id, `/yonetim/urunler/${prod.id}/duzenle`, `/yonetim/urunler/${prod.id}/kodlar?durum=sold`, '/yonetim/urunler/yeni', '/yonetim/kategoriler/yeni', `/yonetim/kategoriler/${cat.id}/duzenle`, '/yonetim/kuponlar/yeni', '/yonetim/mesajlar']) {
    assert.equal((await a.get(path)).status, 200, path);
  }
});

test('yönetici hesabı: ADMIN_EMAIL için ek yönetici açılır, var olan hesap yükseltilmez, şifre kodda yok', async () => {
  const { ensureAdmin } = require('../src/seed');
  const config = require('../src/config');
  const before = { email: config.adminEmail, pw: config.adminPassword };
  const second = 'ikinci-yonetici@example.com';
  const secondPw = 'K9' + require('crypto').randomBytes(9).toString('hex');
  try {
    // Yeni e-posta + açık şifre → ikinci yönetici oluşur ve giriş yapabilir
    config.adminEmail = second;
    config.adminPassword = secondPw;
    await ensureAdmin();
    assert.equal((await db.get('SELECT role FROM users WHERE email = ?', [second])).role, 'admin');
    const a = client();
    const r = await a.submit('/giris', '/giris', { email: second, password: secondPw });
    assert.equal(r.location, '/yonetim');
    // Tekrar çalıştırmak ikinci kayıt açmaz
    await ensureAdmin();
    assert.equal(Number(await db.value('SELECT COUNT(*) FROM users WHERE email = ?', [second])), 1);

    // Başka bir yönetici varken şifre verilmezse yeni hesap açılmaz
    config.adminEmail = 'sifresiz@example.com';
    config.adminPassword = '';
    await ensureAdmin();
    assert.equal(await db.get('SELECT id FROM users WHERE email = ?', ['sifresiz@example.com']), null);

    // Aynı e-postayla önceden kayıt olmuş sıradan kullanıcı otomatik yönetici yapılmaz
    await db.run("INSERT INTO users (name, email, password_hash, role) VALUES ('Kayıtlı', 'kayitli@example.com', 'x', 'user')");
    config.adminEmail = 'kayitli@example.com';
    config.adminPassword = secondPw;
    await ensureAdmin();
    assert.equal((await db.get('SELECT role FROM users WHERE email = ?', ['kayitli@example.com'])).role, 'user');
  } finally {
    config.adminEmail = before.email;
    config.adminPassword = before.pw;
  }
});

test('SEO: canonical, Open Graph, sitemap.xml, robots.txt ve ürün yapılandırılmış verisi', async () => {
  const c = client();
  const home = await c.get('/');
  assert.match(home.text, /<link rel="canonical" href="http:\/\/[^"]+\/">/);
  assert.match(home.text, /property="og:description"/);
  assert.match(home.text, /property="og:image"/);

  const sm = await c.get('/sitemap.xml');
  assert.equal(sm.status, 200);
  assert.match(sm.text, /<urlset/);
  assert.match(sm.text, /\/urun\/valorant-475-vp</);
  assert.match(sm.text, /\/kategori\/valorant-points</);
  assert.ok(!/yonetim|odeme|hesabim/.test(sm.text), 'sitemap özel sayfaları içermemeli');

  const robots = await c.get('/robots.txt');
  assert.match(robots.text, /Sitemap: http:\/\/[^\s]+\/sitemap\.xml/);
  assert.match(robots.text, /Disallow: \/yonetim/);

  const pdp = await c.get('/urun/valorant-475-vp');
  const m = pdp.text.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
  assert.ok(m, 'ürün sayfasında JSON-LD yok');
  const ld = JSON.parse(m[1]);
  assert.equal(ld['@type'], 'Product');
  assert.equal(ld.offers.priceCurrency, 'TRY');
  assert.match(ld.offers.price, /^\d+\.\d{2}$/);
});
