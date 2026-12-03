// Yönetim paneli: ürün/kategori/kupon CRUD, stok kodu yönetimi, sipariş, mesaj ve e-posta kayıtları.
const express = require('express');
const db = require('../db');
const shop = require('../services/shop');
const fmt = require('../lib/format');
const { createForm } = require('../lib/validate');
const { requireAdmin } = require('../middleware');

const router = express.Router();
router.use(requireAdmin);
router.use((req, res, next) => {
  res.locals.adminPath = req.originalUrl.split('?')[0];
  next();
});

const A = '/yonetim';
const render = (res, view, data = {}) => res.render(`admin/${view}`, data);

// ---------- Panel özeti ----------
router.get('/', async (req, res) => {
  await shop.expireStaleOrders();
  const [stats, daily, low, recent, msgs] = await Promise.all([
    db.get(`
      SELECT
        COALESCE(SUM(CASE WHEN status='delivered' THEN total_cents END),0) AS revenue,
        COALESCE(SUM(CASE WHEN status='delivered' AND date(paid_at,'+3 hours') = date('now','+3 hours') THEN total_cents END),0) AS today_revenue,
        COUNT(CASE WHEN status='delivered' THEN 1 END) AS delivered,
        COUNT(CASE WHEN status='pending' THEN 1 END) AS pending,
        (SELECT COUNT(*) FROM users WHERE role='user') AS customers,
        (SELECT COUNT(*) FROM messages WHERE status='new') AS new_messages
      FROM orders`),
    db.all(`
      SELECT date(paid_at,'+3 hours') AS d, SUM(total_cents) AS total, COUNT(*) AS n
      FROM orders WHERE status='delivered' AND paid_at >= datetime('now','-14 days')
      GROUP BY d ORDER BY d`),
    db.all(`
      SELECT p.id, p.name, (SELECT COUNT(*) FROM codes WHERE product_id=p.id AND status='available') AS stock
      FROM products p WHERE p.is_active = 1 ORDER BY stock ASC, p.name LIMIT 6`),
    db.all('SELECT * FROM orders ORDER BY id DESC LIMIT 6'),
    db.all("SELECT * FROM messages WHERE status = 'new' ORDER BY id DESC LIMIT 4"),
  ]);

  // Son 14 günü boşluksuz hazırla
  const map = new Map(daily.map((r) => [r.d, r]));
  const chart = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() + 3 * 3600000 - i * 86400000).toISOString().slice(0, 10);
    const r = map.get(d);
    chart.push({ d, label: d.slice(8, 10) + '.' + d.slice(5, 7), total: r ? r.total : 0, n: r ? r.n : 0 });
  }
  render(res, 'dashboard', { title: 'Panel', stats, chart, low, recent, msgs });
});

// ---------- Ürünler (CRUD) ----------
const PRODUCT_LIST = `
  SELECT p.*, c.name AS category_name, c.kind, c.logo AS logo, c.tile_bg, c.tile_fg,
    (SELECT COUNT(*) FROM codes WHERE product_id=p.id AND status='available') AS stock,
    (SELECT COUNT(*) FROM codes WHERE product_id=p.id AND status='sold') AS sold
  FROM products p JOIN categories c ON c.id = p.category_id`;

router.get('/urunler', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 60);
  const cat = parseInt(req.query.kategori, 10) || 0;
  const where = [];
  const args = [];
  if (q) {
    where.push('p.search_text LIKE ?');
    args.push(`%${fmt.searchText(q)}%`);
  }
  if (cat) {
    where.push('p.category_id = ?');
    args.push(cat);
  }
  const products = await db.all(
    `${PRODUCT_LIST} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.sort_order, p.sort_order, p.id`,
    args
  );
  render(res, 'products', { title: 'Ürünler', products, categories: await shop.categories({ onlyActive: false }), q, cat });
});

async function productForm(res, status, extra = {}) {
  const categories = await shop.categories({ onlyActive: false });
  res.status(status);
  render(res, 'product-form', { categories, ...extra });
}

router.get('/urunler/yeni', (req, res) =>
  productForm(res, 200, {
    title: 'Yeni ürün',
    product: null,
    old: { is_active: true, sort_order: '0', category_id: req.query.kategori || '' },
  })
);

async function parseProduct(req, id) {
  const f = createForm(req.body);
  const categories = await db.all('SELECT id FROM categories');
  const d = {
    category_id: f.int('category_id', 'Kategori', { min: 1 }),
    name: f.text('name', 'Ürün adı', { min: 3, max: 120 }),
    amount_label: f.text('amount_label', 'Etiket', { max: 40, optional: true }),
    short_desc: f.text('short_desc', 'Kısa açıklama', { max: 160, optional: true }),
    description: f.text('description', 'Açıklama', { max: 3000, optional: true, multiline: true }),
    price_cents: f.money('price', 'Satış fiyatı'),
    old_price_cents: f.money('old_price', 'Eski fiyat', { optional: true }),
    image_url: f.image('image_url', 'Görsel adresi'),
    is_featured: f.bool('is_featured') ? 1 : 0,
    is_active: f.bool('is_active') ? 1 : 0,
    sort_order: f.int('sort_order', 'Sıra', { min: 0, max: 9999, optional: true, def: 0 }),
  };
  if (d.category_id && !categories.some((c) => c.id === d.category_id)) f.fail('category_id', 'Kategori bulunamadı.');
  if (d.old_price_cents !== null && d.price_cents !== null && d.old_price_cents <= d.price_cents) {
    f.fail('old_price', 'Eski fiyat, satış fiyatından yüksek olmalıdır.');
  }
  const attrsText = f.text('attrs', 'Özellikler', { max: 1500, optional: true, multiline: true });
  d.attrs = JSON.stringify(fmt.attrsFromText(attrsText));

  // Benzersiz slug
  let slug = fmt.slugify(String(req.body.slug || '').trim() || d.name || '');
  if (!slug) f.fail('name', 'Ürün adından geçerli bir adres üretilemedi.');
  else {
    const clash = await db.get('SELECT id FROM products WHERE slug = ? AND id != ?', [slug, id || 0]);
    if (clash) slug = `${slug}-${fmt.randomChars(3).toLowerCase()}`;
  }
  f.values.slug = slug;
  d.slug = slug;
  return { f, d };
}

router.post('/urunler', async (req, res) => {
  const { f, d } = await parseProduct(req, 0);
  if (!f.ok) return productForm(res, 422, { title: 'Yeni ürün', product: null, errors: f.errors, old: f.values });
  const codes = parseCodes(req.body.codes);
  const id = await db.tx(async (t) => {
    const r = await t.run(
      `INSERT INTO products (category_id, slug, name, amount_label, short_desc, description, price_cents, old_price_cents,
                             attrs, image_url, is_featured, is_active, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [d.category_id, d.slug, d.name, d.amount_label, d.short_desc, d.description, d.price_cents, d.old_price_cents,
        d.attrs, d.image_url, d.is_featured, d.is_active, d.sort_order]
    );
    await shop.reindexProduct(t, r.id);
    for (const c of codes) await t.run('INSERT INTO codes (product_id, code) VALUES (?,?)', [r.id, c]);
    return r.id;
  });
  req.flash('success', `Ürün eklendi${codes.length ? ` (${codes.length} kod stoğa girildi)` : ''}.`);
  res.redirect(`${A}/urunler/${id}/duzenle`);
});

router.get('/urunler/:id/duzenle', async (req, res, next) => {
  const product = await db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!product) return next();
  productForm(res, 200, {
    title: `Düzenle: ${product.name}`,
    product,
    old: {
      ...product,
      price: (product.price_cents / 100).toFixed(2).replace('.', ','),
      old_price: product.old_price_cents ? (product.old_price_cents / 100).toFixed(2).replace('.', ',') : '',
      is_active: Boolean(product.is_active),
      is_featured: Boolean(product.is_featured),
      attrs: fmt.attrsToText(product.attrs),
    },
  });
});

router.post('/urunler/:id', async (req, res, next) => {
  const product = await db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!product) return next();
  const { f, d } = await parseProduct(req, product.id);
  if (!f.ok) return productForm(res, 422, { title: `Düzenle: ${product.name}`, product, errors: f.errors, old: f.values });
  await db.tx(async (t) => {
    await t.run(
      `UPDATE products SET category_id=?, slug=?, name=?, amount_label=?, short_desc=?, description=?, price_cents=?,
         old_price_cents=?, attrs=?, image_url=?, is_featured=?, is_active=?, sort_order=?, updated_at=datetime('now')
       WHERE id=?`,
      [d.category_id, d.slug, d.name, d.amount_label, d.short_desc, d.description, d.price_cents, d.old_price_cents,
        d.attrs, d.image_url, d.is_featured, d.is_active, d.sort_order, product.id]
    );
    await shop.reindexProduct(t, product.id);
  });
  req.flash('success', 'Ürün güncellendi.');
  res.redirect(`${A}/urunler`);
});

router.post('/urunler/:id/sil', async (req, res, next) => {
  const product = await db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!product) return next();
  const used = Number(await db.value("SELECT COUNT(*) FROM codes WHERE product_id = ? AND status != 'available'", [product.id]));
  if (used > 0) {
    req.flash('error', `“${product.name}” için ${used} satılmış/rezerve kod var; sipariş geçmişi bozulmasın diye silinemez. Bunun yerine pasif yapabilirsin.`);
    return res.redirect(`${A}/urunler/${product.id}/duzenle`);
  }
  await db.tx(async (t) => {
    await t.run('DELETE FROM codes WHERE product_id = ?', [product.id]);
    await t.run('UPDATE order_items SET product_id = NULL WHERE product_id = ?', [product.id]);
    await t.run('DELETE FROM products WHERE id = ?', [product.id]);
  });
  req.flash('success', `“${product.name}” silindi.`);
  res.redirect(`${A}/urunler`);
});

// ---------- Stok kodları ----------
function parseCodes(text) {
  const seen = new Set();
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const c = line.trim();
    if (!c || c.length > 500 || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
    if (out.length >= 500) break;
  }
  return out;
}

router.get('/urunler/:id/kodlar', async (req, res, next) => {
  const product = await db.get(
    'SELECT p.*, c.kind, c.name AS category_name FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?',
    [req.params.id]
  );
  if (!product) return next();
  const status = ['available', 'reserved', 'sold'].includes(req.query.durum) ? req.query.durum : '';
  const codes = await db.all(
    `SELECT cd.*, o.order_no FROM codes cd
     LEFT JOIN order_items oi ON oi.id = cd.order_item_id LEFT JOIN orders o ON o.id = oi.order_id
     WHERE cd.product_id = ? ${status ? 'AND cd.status = ?' : ''} ORDER BY cd.id DESC LIMIT 300`,
    status ? [product.id, status] : [product.id]
  );
  const counts = await db.all('SELECT status, COUNT(*) AS n FROM codes WHERE product_id = ? GROUP BY status', [product.id]);
  render(res, 'codes', {
    title: `Stok: ${product.name}`,
    product,
    codes,
    status,
    counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
  });
});

router.post('/urunler/:id/kodlar', async (req, res, next) => {
  const product = await db.get('SELECT id, name FROM products WHERE id = ?', [req.params.id]);
  if (!product) return next();
  const codes = parseCodes(req.body.codes);
  if (!codes.length) {
    req.flash('error', 'Eklenecek kod bulunamadı. Her satıra bir kod yaz.');
    return res.redirect(`${A}/urunler/${product.id}/kodlar`);
  }
  const existing = new Set(
    (await db.all('SELECT code FROM codes WHERE product_id = ?', [product.id])).map((r) => r.code)
  );
  const fresh = codes.filter((c) => !existing.has(c));
  await db.tx(async (t) => {
    for (const c of fresh) await t.run('INSERT INTO codes (product_id, code) VALUES (?,?)', [product.id, c]);
  });
  const dup = codes.length - fresh.length;
  req.flash('success', `${fresh.length} kod stoğa eklendi${dup ? `, ${dup} tekrar eden kod atlandı` : ''}.`);
  res.redirect(`${A}/urunler/${product.id}/kodlar`);
});

router.post('/kodlar/:id/sil', async (req, res, next) => {
  const code = await db.get('SELECT * FROM codes WHERE id = ?', [req.params.id]);
  if (!code) return next();
  if (code.status !== 'available') {
    req.flash('error', 'Satılmış veya rezerve edilmiş kod silinemez.');
  } else {
    await db.run('DELETE FROM codes WHERE id = ?', [code.id]);
    req.flash('success', 'Kod silindi.');
  }
  res.redirect(`${A}/urunler/${code.product_id}/kodlar`);
});

// ---------- Kategoriler (CRUD) ----------
router.get('/kategoriler', async (req, res) => {
  render(res, 'categories', { title: 'Kategoriler', categories: await shop.categories({ onlyActive: false }) });
});

const emptyCat = { logo: '', tile_bg: '#1b1c20', tile_fg: '#ffffff', kind: 'pin', sort_order: '0', is_active: true };
router.get('/kategoriler/yeni', (req, res) => render(res, 'category-form', { title: 'Yeni kategori', category: null, old: emptyCat }));

function parseCategory(req, id) {
  const f = createForm(req.body);
  const d = {
    name: f.text('name', 'Kategori adı', { min: 2, max: 60 }),
    tagline: f.text('tagline', 'Slogan', { max: 120, optional: true }),
    keywords: f.text('keywords', 'Arama anahtar kelimeleri', { max: 200, optional: true }),
    howto: f.text('howto', 'Nasıl kullanılır', { max: 800, optional: true, multiline: true }),
    logo: f.image('logo', 'Logo adresi'),
    tile_bg: f.color('tile_bg', 'Kutu rengi', '#1b1c20'),
    tile_fg: f.color('tile_fg', 'Yazı rengi', '#ffffff'),
    kind: f.choice('kind', 'Ürün türü', ['pin', 'account']),
    sort_order: f.int('sort_order', 'Sıra', { min: 0, max: 9999, optional: true, def: 0 }),
    is_active: f.bool('is_active') ? 1 : 0,
  };
  d.slug = fmt.slugify(String(req.body.slug || '').trim() || d.name || '');
  if (!d.slug) f.fail('name', 'Adından geçerli bir adres üretilemedi.');
  f.values.slug = d.slug;
  return { f, d };
}

router.post('/kategoriler', async (req, res) => {
  const { f, d } = parseCategory(req, 0);
  if (f.ok && (await db.get('SELECT id FROM categories WHERE slug = ?', [d.slug]))) f.fail('name', 'Bu adla bir kategori zaten var.');
  if (!f.ok) {
    res.status(422);
    return render(res, 'category-form', { title: 'Yeni kategori', category: null, errors: f.errors, old: f.values });
  }
  await db.run(
    `INSERT INTO categories (slug, name, tagline, keywords, howto, logo, tile_bg, tile_fg, kind, sort_order, is_active)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [d.slug, d.name, d.tagline, d.keywords, d.howto, d.logo, d.tile_bg, d.tile_fg, d.kind, d.sort_order, d.is_active]
  );
  req.flash('success', 'Kategori eklendi.');
  res.redirect(`${A}/kategoriler`);
});

router.get('/kategoriler/:id/duzenle', async (req, res, next) => {
  const category = await db.get('SELECT * FROM categories WHERE id = ?', [req.params.id]);
  if (!category) return next();
  render(res, 'category-form', { title: `Düzenle: ${category.name}`, category, old: { ...category, is_active: Boolean(category.is_active) } });
});

router.post('/kategoriler/:id', async (req, res, next) => {
  const category = await db.get('SELECT * FROM categories WHERE id = ?', [req.params.id]);
  if (!category) return next();
  const { f, d } = parseCategory(req, category.id);
  if (f.ok && (await db.get('SELECT id FROM categories WHERE slug = ? AND id != ?', [d.slug, category.id]))) {
    f.fail('name', 'Bu adla başka bir kategori var.');
  }
  if (!f.ok) {
    res.status(422);
    return render(res, 'category-form', { title: `Düzenle: ${category.name}`, category, errors: f.errors, old: f.values });
  }
  await db.run(
    `UPDATE categories SET slug=?, name=?, tagline=?, keywords=?, howto=?, logo=?, tile_bg=?, tile_fg=?, kind=?,
       sort_order=?, is_active=? WHERE id=?`,
    [d.slug, d.name, d.tagline, d.keywords, d.howto, d.logo, d.tile_bg, d.tile_fg, d.kind, d.sort_order, d.is_active, category.id]
  );
  await shop.reindexAll(); // kategori adı/anahtar kelimeleri aramayı etkiler
  req.flash('success', 'Kategori güncellendi.');
  res.redirect(`${A}/kategoriler`);
});

router.post('/kategoriler/:id/sil', async (req, res, next) => {
  const category = await db.get('SELECT * FROM categories WHERE id = ?', [req.params.id]);
  if (!category) return next();
  const n = Number(await db.value('SELECT COUNT(*) FROM products WHERE category_id = ?', [category.id]));
  if (n > 0) {
    req.flash('error', `Bu kategoride ${n} ürün var. Önce ürünleri taşı/sil ya da kategoriyi pasif yap.`);
  } else {
    await db.run('DELETE FROM categories WHERE id = ?', [category.id]);
    req.flash('success', 'Kategori silindi.');
  }
  res.redirect(`${A}/kategoriler`);
});

// ---------- Siparişler ----------
router.get('/siparisler', async (req, res) => {
  await shop.expireStaleOrders();
  const status = Object.keys(fmt.ORDER_STATUS).includes(req.query.durum) ? req.query.durum : '';
  const q = String(req.query.q || '').trim().slice(0, 60);
  const where = [];
  const args = [];
  if (status) {
    where.push('o.status = ?');
    args.push(status);
  }
  if (q) {
    where.push('(o.order_no LIKE ? OR o.email LIKE ? OR o.full_name LIKE ?)');
    args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const orders = await db.all(
    `SELECT o.*, (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS item_count
     FROM orders o ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.id DESC LIMIT 200`,
    args
  );
  render(res, 'orders', { title: 'Siparişler', orders, status, q });
});

router.get('/siparisler/:no', async (req, res, next) => {
  const order = await shop.orderByNo(req.params.no);
  if (!order) return next();
  // Yönetici rezerve/satılmış tüm kodları görebilir
  for (const it of order.items) {
    it.codes = await db.all("SELECT id, code, status FROM codes WHERE order_item_id = ? ORDER BY id", [it.id]);
  }
  render(res, 'order-detail', { title: `Sipariş ${order.order_no}`, order });
});

router.post('/siparisler/:no/durum', async (req, res, next) => {
  const order = await shop.orderByNo(req.params.no);
  if (!order) return next();
  const action = String(req.body.action || '');
  if (action === 'deliver' && order.status === 'pending') {
    const r = await shop.payOrder(order.order_no);
    req.flash(r.ok ? 'success' : 'error', r.ok ? 'Ödeme onaylandı, ürünler teslim edildi ve müşteriye e-posta gönderildi.' : 'İşlem yapılamadı.');
  } else if (action === 'cancel' && order.status === 'pending') {
    await shop.cancelOrder(order.order_no);
    req.flash('success', 'Sipariş iptal edildi, kodlar stoğa döndü.');
  } else if (action === 'refund' && order.status === 'delivered') {
    await db.run("UPDATE orders SET status = 'refunded' WHERE id = ?", [order.id]);
    req.flash('success', 'Sipariş “iade edildi” olarak işaretlendi. (Teslim edilen kodlar geri alınamaz.)');
  } else {
    req.flash('error', 'Bu durum için bu işlem yapılamaz.');
  }
  res.redirect(`${A}/siparisler/${order.order_no}`);
});

// ---------- Kuponlar (CRUD) ----------
router.get('/kuponlar', async (req, res) => {
  render(res, 'coupons', { title: 'Kuponlar', coupons: await db.all('SELECT * FROM coupons ORDER BY id DESC'), today: new Date().toISOString().slice(0, 10) });
});
router.get('/kuponlar/yeni', (req, res) => render(res, 'coupon-form', { title: 'Yeni kupon', coupon: null, old: { is_active: true, percent: '10' } }));

function parseCoupon(req) {
  const f = createForm(req.body);
  const code = f.text('code', 'Kupon kodu', { min: 3, max: 24 }).toUpperCase();
  if (code && !/^[A-Z0-9_-]+$/.test(code)) f.fail('code', 'Kupon kodu yalnızca harf, rakam, - ve _ içerebilir.');
  f.values.code = code;
  const d = {
    code,
    percent: f.int('percent', 'İndirim yüzdesi', { min: 1, max: 90 }),
    min_total_cents: f.money('min_total', 'Minimum sepet tutarı', { optional: true, min: 0 }) || 0,
    max_uses: f.int('max_uses', 'Kullanım limiti', { min: 1, max: 1000000, optional: true, def: null }),
    expires_at: String(req.body.expires_at || '').trim() || null,
    is_active: f.bool('is_active') ? 1 : 0,
  };
  if (d.expires_at && !/^\d{4}-\d{2}-\d{2}$/.test(d.expires_at)) f.fail('expires_at', 'Geçerli bir tarih seçin.');
  f.values.expires_at = d.expires_at || '';
  return { f, d };
}

router.post('/kuponlar', async (req, res) => {
  const { f, d } = parseCoupon(req);
  if (f.ok && (await db.get('SELECT id FROM coupons WHERE code = ?', [d.code]))) f.fail('code', 'Bu kupon kodu zaten var.');
  if (!f.ok) {
    res.status(422);
    return render(res, 'coupon-form', { title: 'Yeni kupon', coupon: null, errors: f.errors, old: f.values });
  }
  await db.run('INSERT INTO coupons (code, percent, min_total_cents, max_uses, expires_at, is_active) VALUES (?,?,?,?,?,?)', [
    d.code, d.percent, d.min_total_cents, d.max_uses, d.expires_at, d.is_active,
  ]);
  req.flash('success', 'Kupon oluşturuldu.');
  res.redirect(`${A}/kuponlar`);
});

router.get('/kuponlar/:id/duzenle', async (req, res, next) => {
  const coupon = await db.get('SELECT * FROM coupons WHERE id = ?', [req.params.id]);
  if (!coupon) return next();
  render(res, 'coupon-form', {
    title: `Düzenle: ${coupon.code}`,
    coupon,
    old: {
      ...coupon,
      min_total: coupon.min_total_cents ? (coupon.min_total_cents / 100).toFixed(2).replace('.', ',') : '',
      max_uses: coupon.max_uses ?? '',
      expires_at: coupon.expires_at || '',
      is_active: Boolean(coupon.is_active),
    },
  });
});

router.post('/kuponlar/:id', async (req, res, next) => {
  const coupon = await db.get('SELECT * FROM coupons WHERE id = ?', [req.params.id]);
  if (!coupon) return next();
  const { f, d } = parseCoupon(req);
  if (f.ok && (await db.get('SELECT id FROM coupons WHERE code = ? AND id != ?', [d.code, coupon.id]))) f.fail('code', 'Bu kupon kodu başka bir kuponda kullanılıyor.');
  if (!f.ok) {
    res.status(422);
    return render(res, 'coupon-form', { title: `Düzenle: ${coupon.code}`, coupon, errors: f.errors, old: f.values });
  }
  await db.run('UPDATE coupons SET code=?, percent=?, min_total_cents=?, max_uses=?, expires_at=?, is_active=? WHERE id=?', [
    d.code, d.percent, d.min_total_cents, d.max_uses, d.expires_at, d.is_active, coupon.id,
  ]);
  req.flash('success', 'Kupon güncellendi.');
  res.redirect(`${A}/kuponlar`);
});

router.post('/kuponlar/:id/sil', async (req, res, next) => {
  const coupon = await db.get('SELECT * FROM coupons WHERE id = ?', [req.params.id]);
  if (!coupon) return next();
  await db.run('DELETE FROM coupons WHERE id = ?', [coupon.id]);
  req.flash('success', `“${coupon.code}” kuponu silindi.`);
  res.redirect(`${A}/kuponlar`);
});

// ---------- Destek mesajları ----------
router.get('/mesajlar', async (req, res) => {
  const status = Object.keys(fmt.MESSAGE_STATUS).includes(req.query.durum) ? req.query.durum : '';
  const messages = await db.all(`SELECT * FROM messages ${status ? 'WHERE status = ?' : ''} ORDER BY id DESC LIMIT 200`, status ? [status] : []);
  render(res, 'messages', { title: 'Destek mesajları', messages, status });
});

router.get('/mesajlar/:id', async (req, res, next) => {
  const message = await db.get('SELECT * FROM messages WHERE id = ?', [req.params.id]);
  if (!message) return next();
  if (message.status === 'new') {
    await db.run("UPDATE messages SET status = 'read' WHERE id = ?", [message.id]);
    message.status = 'read';
  }
  render(res, 'message-detail', { title: message.subject, message });
});

router.post('/mesajlar/:id/durum', async (req, res, next) => {
  const message = await db.get('SELECT id FROM messages WHERE id = ?', [req.params.id]);
  if (!message) return next();
  const status = Object.keys(fmt.MESSAGE_STATUS).includes(req.body.status) ? req.body.status : 'read';
  await db.run('UPDATE messages SET status = ? WHERE id = ?', [status, message.id]);
  req.flash('success', 'Mesaj durumu güncellendi.');
  res.redirect(`${A}/mesajlar/${message.id}`);
});

router.post('/mesajlar/:id/sil', async (req, res) => {
  await db.run('DELETE FROM messages WHERE id = ?', [req.params.id]);
  req.flash('success', 'Mesaj silindi.');
  res.redirect(`${A}/mesajlar`);
});

// ---------- Kullanıcılar ve e-posta kayıtları ----------
router.get('/kullanicilar', async (req, res) => {
  const users = await db.all(
    `SELECT u.*, (SELECT COUNT(*) FROM orders WHERE user_id = u.id) AS order_count,
            (SELECT COALESCE(SUM(total_cents),0) FROM orders WHERE user_id = u.id AND status = 'delivered') AS spent
     FROM users u ORDER BY u.id DESC LIMIT 200`
  );
  render(res, 'users', { title: 'Kullanıcılar', users });
});

router.get('/e-postalar', async (req, res) => {
  const emails = await db.all('SELECT * FROM emails ORDER BY id DESC LIMIT 100');
  render(res, 'emails', { title: 'E-posta kayıtları', emails, smtp: require('../lib/mailer').smtpEnabled });
});

module.exports = router;
