const db = require('../db');
const config = require('../config');
const { orderNo, searchText } = require('../lib/format');
const { sendMail } = require('../lib/mailer');
const { money, PAYMENT_METHODS } = require('../lib/format');

const STOCK_SQL = "(SELECT COUNT(*) FROM codes cd WHERE cd.product_id = p.id AND cd.status = 'available')";
const PRODUCT_SELECT = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.logo AS logo,
         c.kind AS kind, c.tile_bg, c.tile_fg, ${STOCK_SQL} AS stock
  FROM products p JOIN categories c ON c.id = p.category_id`;

const PAGE_SIZE = 12;
const MAX_QTY = 10;

const SORTS = {
  populer: 'p.is_featured DESC, c.sort_order ASC, p.sort_order ASC, p.price_cents ASC',
  'fiyat-artan': 'p.price_cents ASC',
  'fiyat-azalan': 'p.price_cents DESC',
  yeni: 'p.id DESC',
};

function categories({ onlyActive = true } = {}) {
  return db.all(
    `SELECT c.*,
       (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count,
       (SELECT MIN(p.price_cents) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS min_price
     FROM categories c ${onlyActive ? 'WHERE c.is_active = 1' : ''}
     ORDER BY c.sort_order, c.name`
  );
}

// Katalog filtreleme: arama, kategori, fiyat aralığı, stok, sıralama, sayfalama
async function listProducts({ q = '', category = '', min = null, max = null, inStock = false, sort = 'populer', page = 1 } = {}) {
  const where = ['p.is_active = 1', 'c.is_active = 1'];
  const args = [];
  const terms = searchText(q).split(' ').filter(Boolean).slice(0, 6);
  for (const t of terms) {
    where.push('p.search_text LIKE ?');
    args.push(`%${t}%`);
  }
  if (category) {
    where.push('c.slug = ?');
    args.push(category);
  }
  if (min !== null) {
    where.push('p.price_cents >= ?');
    args.push(min);
  }
  if (max !== null) {
    where.push('p.price_cents <= ?');
    args.push(max);
  }
  if (inStock) where.push(`${STOCK_SQL} > 0`);

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = Number(
    await db.value(`SELECT COUNT(*) FROM products p JOIN categories c ON c.id = p.category_id ${whereSql}`, args)
  );
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), pages);
  const items = await db.all(
    `${PRODUCT_SELECT} ${whereSql} ORDER BY ${SORTS[sort] || SORTS.populer} LIMIT ? OFFSET ?`,
    [...args, PAGE_SIZE, (current - 1) * PAGE_SIZE]
  );
  return { items, total, pages, page: current };
}

function featured(limit = 8) {
  return db.all(
    `${PRODUCT_SELECT} WHERE p.is_active = 1 AND c.is_active = 1 AND p.is_featured = 1
     ORDER BY c.sort_order, p.sort_order LIMIT ?`,
    [limit]
  );
}

// İndirimli ve stokta olan ürünler (ana sayfadaki "Fırsatlar" listesi)
function deals(limit = 5) {
  return db.all(
    `${PRODUCT_SELECT}
     WHERE p.is_active = 1 AND c.is_active = 1 AND p.old_price_cents > p.price_cents AND ${STOCK_SQL} > 0
     ORDER BY (p.old_price_cents - p.price_cents) * 1.0 / p.old_price_cents DESC, p.id LIMIT ?`,
    [limit]
  );
}

function productBySlug(slug) {
  return db.get(`${PRODUCT_SELECT} WHERE p.slug = ? AND p.is_active = 1 AND c.is_active = 1`, [slug]);
}

function related(product, limit = 4) {
  return db.all(
    `${PRODUCT_SELECT} WHERE p.category_id = ? AND p.id != ? AND p.is_active = 1
     ORDER BY ABS(p.price_cents - ?) LIMIT ?`,
    [product.category_id, product.id, product.price_cents, limit]
  );
}

async function suggest(q) {
  const terms = searchText(q).split(' ').filter(Boolean).slice(0, 4);
  if (!terms.length) return [];
  const where = terms.map(() => 'p.search_text LIKE ?').join(' AND ');
  return db.all(
    `${PRODUCT_SELECT} WHERE p.is_active = 1 AND c.is_active = 1 AND ${where}
     ORDER BY p.is_featured DESC, p.price_cents ASC LIMIT 6`,
    terms.map((t) => `%${t}%`)
  );
}

// ---------- Sepet ----------

// Oturumdaki {id: adet} haritasını güncel ürün/stok bilgisiyle birleştirir.
async function hydrateCart(cart) {
  const ids = Object.keys(cart || {})
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 30);
  if (!ids.length) return { items: [], subtotal: 0, count: 0, problems: [] };
  const rows = await db.all(
    `${PRODUCT_SELECT} WHERE p.id IN (${ids.map(() => '?').join(',')}) AND p.is_active = 1 AND c.is_active = 1`,
    ids
  );
  const items = [];
  const problems = [];
  let subtotal = 0;
  let count = 0;
  for (const p of rows) {
    const wanted = Math.max(1, Math.min(MAX_QTY, Number(cart[p.id]) || 1));
    const qty = Math.min(wanted, p.stock);
    if (p.stock <= 0) {
      problems.push(`“${p.name}” tükendi, sepetten çıkarıldı.`);
      continue;
    }
    if (qty < wanted) problems.push(`“${p.name}” için stokta yalnızca ${p.stock} adet var, adet güncellendi.`);
    const line = qty * p.price_cents;
    items.push({ product: p, qty, line });
    subtotal += line;
    count += qty;
  }
  return { items, subtotal, count, problems };
}

async function checkCoupon(code, subtotal) {
  code = String(code || '').trim().toUpperCase();
  if (!code) return { error: 'Kupon kodu girin.' };
  const c = await db.get('SELECT * FROM coupons WHERE code = ?', [code]);
  if (!c || !c.is_active) return { error: 'Geçersiz kupon kodu.' };
  if (c.expires_at && c.expires_at < new Date().toISOString().slice(0, 10)) return { error: 'Bu kuponun süresi dolmuş.' };
  if (c.max_uses !== null && c.used_count >= c.max_uses) return { error: 'Bu kuponun kullanım hakkı bitmiş.' };
  if (subtotal < c.min_total_cents) return { error: `Bu kupon en az ${money(c.min_total_cents)} tutarındaki sepetlerde geçerli.` };
  const discount = Math.floor((subtotal * c.percent) / 100);
  return { coupon: c, discount };
}

// ---------- Sipariş ----------

class StockError extends Error {}

async function createOrder({ items, form, userId, couponCode }) {
  return db.tx(async (t) => {
    let subtotal = 0;
    const lines = [];
    for (const { product, qty } of items) {
      const fresh = await t.get(
        `SELECT p.id, p.name, p.price_cents, p.is_active FROM products p WHERE p.id = ?`,
        [product.id]
      );
      if (!fresh || !fresh.is_active) throw new StockError(`“${product.name}” artık satışta değil.`);
      subtotal += fresh.price_cents * qty;
      lines.push({ ...fresh, qty });
    }

    let discount = 0;
    let appliedCoupon = '';
    if (couponCode) {
      const c = await t.get('SELECT * FROM coupons WHERE code = ?', [couponCode]);
      const valid =
        c &&
        c.is_active &&
        !(c.expires_at && c.expires_at < new Date().toISOString().slice(0, 10)) &&
        !(c.max_uses !== null && c.used_count >= c.max_uses) &&
        subtotal >= c.min_total_cents;
      if (valid) {
        discount = Math.floor((subtotal * c.percent) / 100);
        appliedCoupon = c.code;
        await t.run('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?', [c.id]);
      }
    }

    const no = orderNo();
    const total = Math.max(0, subtotal - discount);
    const order = await t.run(
      `INSERT INTO orders (order_no, user_id, email, full_name, phone, subtotal_cents, discount_cents, total_cents,
                           coupon_code, status, payment_method)
       VALUES (?,?,?,?,?,?,?,?,?,'pending',?)`,
      [no, userId || null, form.email, form.full_name, form.phone, subtotal, discount, total, appliedCoupon, form.payment_method]
    );

    for (const l of lines) {
      const item = await t.run(
        'INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents, quantity) VALUES (?,?,?,?,?)',
        [order.id, l.id, l.name, l.price_cents, l.qty]
      );
      // Stoktan kodları rezerve et (ödeme gelene kadar başkası alamaz)
      const reserved = await t.run(
        `UPDATE codes SET status = 'reserved', order_item_id = ?
         WHERE id IN (SELECT id FROM codes WHERE product_id = ? AND status = 'available' ORDER BY id LIMIT ?)`,
        [item.id, l.id, l.qty]
      );
      if (reserved.changes < l.qty) throw new StockError(`“${l.name}” için yeterli stok kalmadı.`);
    }
    return { id: order.id, order_no: no, total };
  });
}

async function orderByNo(no) {
  const order = await db.get('SELECT * FROM orders WHERE order_no = ?', [no]);
  if (!order) return null;
  return withItems(order);
}

async function orderById(id) {
  const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
  return order ? withItems(order) : null;
}

async function withItems(order) {
  const items = await db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [order.id]);
  for (const it of items) {
    it.codes =
      order.status === 'delivered' || order.status === 'refunded'
        ? await db.all("SELECT id, code FROM codes WHERE order_item_id = ? AND status = 'sold' ORDER BY id", [it.id])
        : [];
  }
  order.items = items;
  return order;
}

function deliveryEmailText(order) {
  const lines = [
    `Merhaba ${order.full_name},`,
    '',
    `${order.order_no} numaralı siparişin teslim edildi. Ürün kodların aşağıda:`,
    '',
  ];
  for (const it of order.items) {
    lines.push(`• ${it.product_name} × ${it.quantity}`);
    for (const c of it.codes) lines.push(`    ${c.code}`);
    lines.push('');
  }
  lines.push(
    `Toplam: ${money(order.total_cents)} (${PAYMENT_METHODS[order.payment_method] || order.payment_method})`,
    '',
    'Kodlarını kimseyle paylaşma. Sorun yaşarsan sipariş numaranla bize yazabilirsin.',
    '',
    `${config.siteName} Destek`
  );
  return lines.join('\n');
}

// Ödemeyi onaylar: kodlar satıldı olur, sipariş teslim edilir, e-posta gönderilir.
async function payOrder(no) {
  const result = await db.tx(async (t) => {
    const order = await t.get('SELECT * FROM orders WHERE order_no = ?', [no]);
    if (!order) return { ok: false, reason: 'notfound' };
    if (order.status !== 'pending') return { ok: false, reason: order.status };
    await t.run(
      `UPDATE codes SET status = 'sold', sold_at = datetime('now')
       WHERE status = 'reserved' AND order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)`,
      [order.id]
    );
    await t.run(
      "UPDATE orders SET status = 'delivered', paid_at = datetime('now'), delivered_at = datetime('now') WHERE id = ?",
      [order.id]
    );
    return { ok: true };
  });
  if (result.ok) {
    const order = await orderByNo(no);
    await sendMail({
      to: order.email,
      subject: `${config.siteName} · ${order.order_no} siparişin teslim edildi`,
      text: deliveryEmailText(order),
    });
  }
  return result;
}

// Bekleyen siparişi iptal eder ve rezerve kodları stoğa geri bırakır.
async function cancelOrder(no, status = 'cancelled') {
  return db.tx(async (t) => {
    const order = await t.get('SELECT * FROM orders WHERE order_no = ?', [no]);
    if (!order || order.status !== 'pending') return false;
    await t.run(
      `UPDATE codes SET status = 'available', order_item_id = NULL
       WHERE status = 'reserved' AND order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)`,
      [order.id]
    );
    if (order.coupon_code) {
      await t.run('UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE code = ?', [order.coupon_code]);
    }
    await t.run('UPDATE orders SET status = ? WHERE id = ?', [status, order.id]);
    return true;
  });
}

// Süresi dolan (ödenmemiş) siparişlerin rezervasyonunu serbest bırakır.
async function expireStaleOrders() {
  const stale = await db.all(
    "SELECT order_no FROM orders WHERE status = 'pending' AND created_at < datetime('now', ?)",
    [`-${config.orderExpiryMinutes} minutes`]
  );
  let n = 0;
  for (const o of stale) if (await cancelOrder(o.order_no)) n += 1;
  return n;
}

async function reindexProduct(t, id) {
  const p = await t.get(
    `SELECT p.name, p.amount_label, p.short_desc, c.name AS cname, c.keywords
     FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`,
    [id]
  );
  if (!p) return;
  await t.run('UPDATE products SET search_text = ? WHERE id = ?', [
    searchText(p.name, p.amount_label, p.short_desc, p.cname, p.keywords),
    id,
  ]);
}

async function reindexAll() {
  const rows = await db.all('SELECT id FROM products');
  for (const r of rows) await reindexProduct(db, r.id);
}

module.exports = {
  PAGE_SIZE,
  MAX_QTY,
  StockError,
  categories,
  listProducts,
  featured,
  deals,
  productBySlug,
  related,
  suggest,
  hydrateCart,
  checkCoupon,
  createOrder,
  orderByNo,
  orderById,
  payOrder,
  cancelOrder,
  expireStaleOrders,
  reindexProduct,
  reindexAll,
};
