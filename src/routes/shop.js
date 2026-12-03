const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const config = require('../config');
const shop = require('../services/shop');
const { createForm } = require('../lib/validate');
const { safeBack } = require('../middleware');
const fmt = require('../lib/format');

const router = express.Router();

const limiter = (limit, windowMin = 15) =>
  rateLimit({
    windowMs: windowMin * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).render('error', {
        title: 'Çok fazla deneme',
        code: 429,
        message: 'Kısa sürede çok fazla istek gönderdin. Lütfen biraz bekleyip tekrar dene.',
      }),
  });

// ---------- Ana sayfa ----------
router.get('/', async (req, res) => {
  const [categories, featured, deals] = await Promise.all([shop.categories(), shop.featured(8), shop.deals(5)]);
  res.render('home', {
    title: 'Oyun E-pin, Bakiye ve Hesap Satışı',
    metaDesc: 'Valorant Points, PUBG Mobile UC, Roblox Robux, Hay Day elmas ve PUBG Mobile hesapları. Anında teslimat, güvenli alışveriş.',
    categories,
    featured,
    deals,
  });
});

// ---------- Katalog ----------
function parseTl(v) {
  const s = String(v || '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

async function catalog(req, res, forcedCategory) {
  const q = String(req.query.q || '').slice(0, 60);
  const filters = {
    q,
    category: forcedCategory || String(req.query.kategori || ''),
    min: parseTl(req.query.min),
    max: parseTl(req.query.max),
    inStock: req.query.stok === '1',
    sort: String(req.query.sirala || 'populer'),
    page: Math.max(1, parseInt(req.query.sayfa, 10) || 1),
  };
  if (!['populer', 'fiyat-artan', 'fiyat-azalan', 'yeni'].includes(filters.sort)) filters.sort = 'populer';

  const [categories, result] = await Promise.all([shop.categories(), shop.listProducts(filters)]);
  const activeCategory = categories.find((c) => c.slug === filters.category) || null;
  if (forcedCategory && !activeCategory) return false;

  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (!forcedCategory && filters.category) params.set('kategori', filters.category);
  if (req.query.min) params.set('min', String(req.query.min));
  if (req.query.max) params.set('max', String(req.query.max));
  if (filters.inStock) params.set('stok', '1');
  if (filters.sort !== 'populer') params.set('sirala', filters.sort);
  const base = forcedCategory ? `/kategori/${forcedCategory}` : '/urunler';
  const pageUrl = (n) => {
    const p = new URLSearchParams(params);
    if (n > 1) p.set('sayfa', String(n));
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  res.render('catalog', {
    title: activeCategory ? activeCategory.name : q ? `“${q}” arama sonuçları` : 'Tüm Ürünler',
    metaDesc: activeCategory ? activeCategory.tagline : 'Tüm oyun kodları ve hesap ilanları',
    categories,
    activeCategory,
    result,
    filters: { ...filters, minRaw: String(req.query.min || ''), maxRaw: String(req.query.max || '') },
    pageUrl,
    base,
    forcedCategory: Boolean(forcedCategory),
  });
  return true;
}

router.get('/urunler', async (req, res) => {
  await catalog(req, res, '');
});
router.get('/kategori/:slug', async (req, res, next) => {
  if (!(await catalog(req, res, req.params.slug))) next();
});

router.get('/urun/:slug', async (req, res, next) => {
  const product = await shop.productBySlug(req.params.slug);
  if (!product) return next();
  const related = await shop.related(product);
  res.render('product', {
    title: product.name,
    metaDesc: `${product.name} — ${product.short_desc}`,
    product,
    related,
    howto: (await db.value('SELECT howto FROM categories WHERE id = ?', [product.category_id])) || '',
    maxQty: Math.min(shop.MAX_QTY, product.stock),
  });
});

// Arama kutusu için öneriler
router.get('/api/ara', limiter(120, 1), async (req, res) => {
  const q = String(req.query.q || '').slice(0, 60);
  const rows = q.trim().length < 2 ? [] : await shop.suggest(q);
  res.json(
    rows.map((p) => ({
      name: p.name,
      category: p.category_name,
      price: fmt.money(p.price_cents),
      stock: p.stock,
      url: `/urun/${p.slug}`,
      logo: p.logo || '',
      bg: p.tile_bg,
      fg: p.tile_fg,
      label: p.amount_label || '',
      photo: p.image_url || '',
    }))
  );
});

// ---------- Sepet ----------
router.get('/sepet', async (req, res) => {
  const cart = await shop.hydrateCart(req.session.cart);
  // Geçersiz/tükenen ürünleri oturumdan temizle
  req.session.cart = Object.fromEntries(cart.items.map((i) => [i.product.id, i.qty]));
  cart.problems.forEach((m) => res.locals.flash.push({ type: 'warn', text: m }));

  let coupon = null;
  let discount = 0;
  if (req.session.coupon) {
    const c = await shop.checkCoupon(req.session.coupon, cart.subtotal);
    if (c.error) {
      res.locals.flash.push({ type: 'warn', text: `Kupon kaldırıldı: ${c.error}` });
      delete req.session.coupon;
    } else {
      coupon = c.coupon;
      discount = c.discount;
    }
  }
  res.render('cart', {
    title: 'Sepetim',
    cart,
    coupon,
    discount,
    total: Math.max(0, cart.subtotal - discount),
    maxQty: shop.MAX_QTY,
  });
});

router.post('/sepet/ekle', async (req, res) => {
  const id = parseInt(req.body.product_id, 10);
  const p = id ? await db.get(`SELECT p.id, p.name, (SELECT COUNT(*) FROM codes WHERE product_id = p.id AND status = 'available') AS stock FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ? AND p.is_active = 1 AND c.is_active = 1`, [id]) : null;
  if (!p) {
    req.flash('error', 'Ürün bulunamadı.');
    return res.redirect(safeBack(req, '/urunler'));
  }
  if (p.stock <= 0) {
    req.flash('error', `“${p.name}” şu an stokta yok.`);
    return res.redirect(safeBack(req, '/urunler'));
  }
  const qty = Math.max(1, Math.min(shop.MAX_QTY, parseInt(req.body.qty, 10) || 1));
  const cart = { ...(req.session.cart || {}) };
  const next = Math.min((Number(cart[p.id]) || 0) + qty, shop.MAX_QTY, p.stock);
  cart[p.id] = next;
  req.session.cart = cart;
  if (req.body.buy_now) return res.redirect('/sepet');
  req.flash('success', `“${p.name}” sepete eklendi.`);
  res.redirect(safeBack(req, '/sepet'));
});

router.post('/sepet/guncelle', (req, res) => {
  const cart = {};
  for (const [k, v] of Object.entries(req.body || {})) {
    const m = /^qty_(\d+)$/.exec(k);
    if (!m) continue;
    const qty = Math.min(shop.MAX_QTY, parseInt(v, 10) || 0);
    if (qty > 0) cart[m[1]] = qty;
  }
  req.session.cart = cart;
  req.flash('success', 'Sepet güncellendi.');
  res.redirect('/sepet');
});

router.post('/sepet/sil', (req, res) => {
  const cart = { ...(req.session.cart || {}) };
  delete cart[String(parseInt(req.body.product_id, 10))];
  req.session.cart = cart;
  res.redirect('/sepet');
});

router.post('/sepet/kupon', limiter(30), async (req, res) => {
  const cart = await shop.hydrateCart(req.session.cart);
  const r = await shop.checkCoupon(req.body.code, cart.subtotal);
  if (r.error) req.flash('error', r.error);
  else {
    req.session.coupon = r.coupon.code;
    req.flash('success', `%${r.coupon.percent} indirim kuponu uygulandı.`);
  }
  res.redirect('/sepet');
});

router.post('/sepet/kupon-kaldir', (req, res) => {
  delete req.session.coupon;
  res.redirect('/sepet');
});

// ---------- Ödeme (checkout) ----------
async function checkoutContext(req) {
  const cart = await shop.hydrateCart(req.session.cart);
  let discount = 0;
  let coupon = null;
  if (req.session.coupon) {
    const c = await shop.checkCoupon(req.session.coupon, cart.subtotal);
    if (!c.error) {
      coupon = c.coupon;
      discount = c.discount;
    }
  }
  return { cart, coupon, discount, total: Math.max(0, cart.subtotal - discount) };
}

router.get('/odeme', async (req, res) => {
  await shop.expireStaleOrders();
  const ctx = await checkoutContext(req);
  if (!ctx.cart.items.length) {
    req.flash('info', 'Sepetin boş. Önce bir ürün ekle.');
    return res.redirect('/urunler');
  }
  res.render('checkout', {
    title: 'Ödeme',
    ...ctx,
    old: { full_name: req.user ? req.user.name : '', email: req.user ? req.user.email : '', payment_method: 'card' },
  });
});

router.post('/odeme', limiter(40), async (req, res) => {
  await shop.expireStaleOrders();
  const ctx = await checkoutContext(req);
  if (!ctx.cart.items.length) return res.redirect('/sepet');

  const f = createForm(req.body);
  const data = {
    full_name: f.text('full_name', 'Ad soyad', { min: 3, max: 80 }),
    email: f.email('email'),
    phone: f.phone('phone', 'Telefon'),
    payment_method: f.choice('payment_method', 'Ödeme yöntemi', Object.keys(fmt.PAYMENT_METHODS)),
  };
  if (!f.bool('terms')) f.fail('terms', 'Devam etmek için sözleşmeyi onaylamalısın.');
  if (!f.ok) {
    return res.status(422).render('checkout', { title: 'Ödeme', ...ctx, errors: f.errors, old: f.values });
  }

  try {
    const order = await shop.createOrder({
      items: ctx.cart.items,
      form: data,
      userId: req.user ? req.user.id : null,
      couponCode: ctx.coupon ? ctx.coupon.code : '',
    });
    req.session.cart = {};
    delete req.session.coupon;
    req.session.orders = [order.order_no, ...(req.session.orders || [])].slice(0, 10);
    res.redirect(`/odeme/${order.order_no}`);
  } catch (err) {
    if (err instanceof shop.StockError) {
      req.flash('error', err.message);
      return res.redirect('/sepet');
    }
    throw err;
  }
});

const canView = (req, order) =>
  Boolean(
    (req.user && req.user.role === 'admin') ||
      (req.user && order.user_id === req.user.id) ||
      (req.session.orders || []).includes(order.order_no)
  );

async function loadOrder(req, res, next) {
  await shop.expireStaleOrders();
  const order = await shop.orderByNo(String(req.params.no || '').toUpperCase());
  if (!order || !canView(req, order)) return next('route');
  req.order = order;
  next();
}

// Test ödeme ekranı: gerçek kart bilgisi istenmez, ödeme simüle edilir.
router.get('/odeme/:no', loadOrder, (req, res) => {
  const order = req.order;
  if (order.status !== 'pending') return res.redirect(`/siparis/${order.order_no}`);
  const expires = fmt.parseDate(order.created_at).getTime() + config.orderExpiryMinutes * 60000;
  res.render('payment', { title: 'Ödeme', order, expiresAt: new Date(expires).toISOString() });
});

router.post('/odeme/:no/onayla', loadOrder, async (req, res) => {
  const r = await shop.payOrder(req.order.order_no);
  if (r.ok) req.flash('success', 'Ödeme alındı, ürünlerin teslim edildi!');
  else req.flash('error', 'Bu sipariş artık ödenemez (iptal edilmiş veya süresi dolmuş olabilir).');
  res.redirect(`/siparis/${req.order.order_no}`);
});

router.post('/odeme/:no/iptal', loadOrder, async (req, res) => {
  await shop.cancelOrder(req.order.order_no);
  req.flash('info', 'Siparişin iptal edildi, ürünler stoğa geri bırakıldı.');
  res.redirect('/siparis/' + req.order.order_no);
});

router.get('/siparis/:no', loadOrder, (req, res) => {
  res.render('order', { title: `Sipariş ${req.order.order_no}`, order: req.order });
});

router.get('/siparis-takip', (req, res) => {
  res.render('track', { title: 'Sipariş Takibi' });
});

router.post('/siparis-takip', limiter(15), async (req, res) => {
  const f = createForm(req.body);
  const no = f.text('order_no', 'Sipariş numarası', { max: 30 }).toUpperCase();
  const email = f.email('email');
  if (f.ok) {
    const order = await db.get('SELECT order_no, email FROM orders WHERE order_no = ?', [no]);
    if (order && order.email.toLowerCase() === email) {
      req.session.orders = [order.order_no, ...(req.session.orders || []).filter((n) => n !== order.order_no)].slice(0, 10);
      return res.redirect(`/siparis/${order.order_no}`);
    }
    f.fail('order_no', 'Bu sipariş numarası ve e-posta ile eşleşen bir sipariş bulunamadı.');
  }
  res.status(422).render('track', { title: 'Sipariş Takibi', errors: f.errors, old: f.values });
});

// ---------- İçerik sayfaları ----------
router.get('/sss', (req, res) => res.render('faq', { title: 'Sıkça Sorulan Sorular' }));
router.get('/gizlilik-politikasi', (req, res) => res.render('legal', { title: 'Gizlilik Politikası ve KVKK', doc: 'privacy' }));
router.get('/kullanim-kosullari', (req, res) => res.render('legal', { title: 'Mesafeli Satış ve Kullanım Koşulları', doc: 'terms' }));

router.get('/iletisim', (req, res) => {
  res.render('contact', {
    title: 'İletişim ve Destek',
    old: { name: req.user ? req.user.name : '', email: req.user ? req.user.email : '', order_no: String(req.query.siparis || '') },
  });
});

router.post('/iletisim', limiter(8), async (req, res) => {
  const f = createForm(req.body);
  const data = {
    name: f.text('name', 'Ad soyad', { min: 2, max: 80 }),
    email: f.email('email'),
    subject: f.text('subject', 'Konu', { min: 3, max: 120 }),
    body: f.text('body', 'Mesaj', { min: 10, max: 2000, multiline: true }),
    order_no: f.text('order_no', 'Sipariş numarası', { max: 30, optional: true }).toUpperCase(),
  };
  if (!f.ok) return res.status(422).render('contact', { title: 'İletişim ve Destek', errors: f.errors, old: f.values });
  await db.run('INSERT INTO messages (name, email, subject, body, order_no) VALUES (?,?,?,?,?)', [
    data.name, data.email, data.subject, data.body, data.order_no,
  ]);
  req.flash('success', 'Mesajın bize ulaştı. En kısa sürede e-posta ile dönüş yapacağız.');
  res.redirect('/iletisim');
});

router.get('/saglik', async (req, res) => {
  await db.value('SELECT 1');
  res.json({ ok: true });
});

router.get('/robots.txt', (req, res) => {
  res
    .type('text/plain')
    .send(
      'User-agent: *\nDisallow: /yonetim\nDisallow: /odeme\nDisallow: /siparis\nDisallow: /hesabim\n' +
        `Sitemap: ${res.locals.origin}/sitemap.xml\n`
    );
});

// Arama motorları için site haritası: vitrin sayfaları, aktif kategoriler ve aktif ürünler
router.get('/sitemap.xml', async (req, res) => {
  const origin = res.locals.origin;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const urls = ['/', '/urunler', '/sss', '/iletisim'].map((p) => ({ loc: p }));
  const cats = await db.all('SELECT slug FROM categories WHERE is_active = 1 ORDER BY sort_order, id');
  cats.forEach((c) => urls.push({ loc: `/kategori/${c.slug}` }));
  const prods = await db.all(
    `SELECT p.slug, p.updated_at FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.is_active = 1 AND c.is_active = 1 ORDER BY p.id`
  );
  prods.forEach((p) => urls.push({ loc: `/urun/${p.slug}`, mod: String(p.updated_at || '').slice(0, 10) }));
  const body = urls
    .map((u) => `  <url><loc>${esc(origin + u.loc)}</loc>${u.mod ? `<lastmod>${esc(u.mod)}</lastmod>` : ''}</url>`)
    .join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

module.exports = router;
module.exports.limiter = limiter;
