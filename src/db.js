const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');
const config = require('./config');

if (config.databaseUrl.startsWith('file:')) {
  const file = config.databaseUrl.slice(5).split('?')[0];
  if (file && file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
}

const client = createClient({ url: config.databaseUrl, authToken: config.databaseToken });

const toObj = (res, row) => {
  const o = {};
  res.columns.forEach((c, i) => {
    o[c] = row[i];
  });
  return o;
};

// Hem `client` hem de bir transaction nesnesi için aynı yardımcıları üretir.
function api(exec) {
  const run = (sql, args = []) => exec.execute({ sql, args });
  return {
    async all(sql, args = []) {
      const res = await run(sql, args);
      return res.rows.map((r) => toObj(res, r));
    },
    async get(sql, args = []) {
      const res = await run(sql, args);
      return res.rows[0] ? toObj(res, res.rows[0]) : null;
    },
    async value(sql, args = []) {
      const res = await run(sql, args);
      return res.rows[0] ? res.rows[0][0] : null;
    },
    async run(sql, args = []) {
      const res = await run(sql, args);
      return {
        changes: Number(res.rowsAffected || 0),
        id: res.lastInsertRowid !== undefined && res.lastInsertRowid !== null ? Number(res.lastInsertRowid) : null,
      };
    },
  };
}

const db = api(client);

// Atomik işlem: fn içinde verilen `t` ile yapılan tüm yazmalar ya hep ya hiç.
db.tx = async function tx(fn) {
  const t = await client.transaction('write');
  try {
    const result = await fn(api(t));
    await t.commit();
    return result;
  } catch (err) {
    try {
      await t.rollback();
    } catch {
      /* zaten kapanmış olabilir */
    }
    throw err;
  } finally {
    t.close();
  }
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  keywords TEXT NOT NULL DEFAULT '',
  howto TEXT NOT NULL DEFAULT '',
  logo TEXT NOT NULL DEFAULT '',
  tile_bg TEXT NOT NULL DEFAULT '#1b1c20',
  tile_fg TEXT NOT NULL DEFAULT '#ffffff',
  kind TEXT NOT NULL DEFAULT 'pin',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  amount_label TEXT NOT NULL DEFAULT '',
  short_desc TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  old_price_cents INTEGER,
  attrs TEXT NOT NULL DEFAULT '[]',
  image_url TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT '',
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);

CREATE TABLE IF NOT EXISTS codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available',
  order_item_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  sold_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_codes_product_status ON codes(product_id, status);
CREATE INDEX IF NOT EXISTS idx_codes_item ON codes(order_item_id);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  percent INTEGER NOT NULL,
  min_total_cents INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id),
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  coupon_code TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_method TEXT NOT NULL DEFAULT 'card',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT,
  delivered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(email);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER,
  product_name TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  quantity INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  order_no TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'logged',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

// Eski sürümde oluşturulmuş veritabanlarını yeni şemaya taşır (yalnızca eksik sütunları ekler).
const MIGRATIONS = [
  ['categories', 'logo', "TEXT NOT NULL DEFAULT ''"],
  ['categories', 'tile_bg', "TEXT NOT NULL DEFAULT '#1b1c20'"],
  ['categories', 'tile_fg', "TEXT NOT NULL DEFAULT '#ffffff'"],
];

db.init = async function init() {
  await client.executeMultiple(SCHEMA);
  for (const [table, column, def] of MIGRATIONS) {
    const cols = await db.all(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) await db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  }
};

db.close = () => client.close();

module.exports = db;
