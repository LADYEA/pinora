// Demo verisi: kategoriler, ürünler, stok kodları, kuponlar, örnek siparişler ve yönetici hesabı.
// Gerçek mağazada SEED_DEMO=false yapın; yalnızca yönetici hesabı oluşturulur.
const bcrypt = require('bcryptjs');
const db = require('./db');
const config = require('./config');
const { searchText, randomChars, slugify } = require('./lib/format');

const CATEGORIES = [
  {
    slug: 'valorant-points', name: 'Valorant Points', kind: 'pin',
    logo: '/img/brands/valorant.png', tile_bg: '#0f1923', tile_fg: '#ffffff', keywords: 'valorant vp riot points ajan skin',
    tagline: 'Ajan, skin ve Battle Pass için VP yükle',
    howto: 'Satın aldığın kodu al.\nRiot Games hesabınla oyunun resmi mağazasında “Kod Kullan” bölümüne gir.\nKodu yapıştır ve onayla; VP bakiyen anında hesabına yansır.',
  },
  {
    slug: 'pubg-mobile-uc', name: 'PUBG Mobile UC', kind: 'pin',
    logo: '/img/brands/pubg-mobile.png', tile_bg: '#f2a900', tile_fg: '#141414', keywords: 'pubg mobile uc unknown cash royale pass',
    tagline: 'Royale Pass ve skinler için UC kodları',
    howto: 'Satın aldığın UC kodunu al.\nPUBG Mobile mağazasındaki “Kod Kullan / Redeem” bölümünü aç.\nOyuncu ID’ni girip kodu onayla; UC bakiyen güncellenir.',
  },
  {
    slug: 'roblox-robux', name: 'Roblox Robux', kind: 'pin',
    logo: '/img/brands/roblox.png', tile_bg: '#e6e8ec', tile_fg: '#141414', keywords: 'roblox robux rbx hediye karti',
    tagline: 'Avatar, oyun içi öğeler ve game pass için Robux',
    howto: 'Satın aldığın Roblox kodunu al.\nRoblox hesabınla giriş yapıp “Kod Kullan (Redeem)” sayfasını aç.\nKodu gir; Robux bakiyen hesabına eklenir.',
  },
  {
    slug: 'hay-day-elmas', name: 'Hay Day Elmas', kind: 'pin',
    logo: '/img/brands/hay-day.jpg', tile_bg: '#f3ead0', tile_fg: '#3a2c0e', keywords: 'hay day heyday hayday elmas diamond ciftlik',
    tagline: 'Çiftliğini büyütmek için elmas paketleri',
    howto: 'Satın aldığın kodu al.\nHay Day’de ayarlardan ya da mağazadan kod kullanma bölümünü aç.\nKodu gir ve onayla; elmasların çiftliğine eklenir.',
  },
  {
    slug: 'pubg-mobile-hesap', name: 'PUBG Mobile Hesap', kind: 'account',
    logo: '/img/brands/pubg-mobile.png', tile_bg: '#cfd4db', tile_fg: '#141414', keywords: 'pubg mobile hesap account satilik skin conqueror ace',
    tagline: 'Kontrol edilmiş, güvenli devir garantili hesaplar',
    howto: 'Hesap bilgileri siparişin teslim edilince sipariş sayfanda ve e-postanda görünür.\nGiriş yaptıktan hemen sonra e-posta ve şifre bilgilerini kendine ait olanlarla değiştir.\nSorun olursa sipariş numaranla destek ekibine yaz.',
  },
  {
    slug: 'steam-cuzdan', name: 'Steam Cüzdan Kodu', kind: 'pin',
    logo: '/img/brands/steam.png', tile_bg: '#dfe7f0', tile_fg: '#17212e', keywords: 'steam cuzdan wallet kod oyun tl',
    tagline: 'Oyun, DLC ve market alışverişi için TL bakiye',
    howto: 'Satın aldığın cüzdan kodunu al.\nSteam’de Hesap ayrıntıları → “Steam cüzdan kodu kullan” bölümünü aç.\nKodu gir; bakiyen anında cüzdanına eklenir.',
  },
];

const DESC = {
  pin: (c, label) =>
    `${label} paketi. Ödeme onaylandığı anda kodun sipariş sayfanda gösterilir ve e-posta adresine gönderilir. ` +
    `${c.name} kodları tek kullanımlıktır; kullanılmış kodlar için iade yapılamaz, bu yüzden kodunu kimseyle paylaşma.`,
};

// [kategori slug, ürün adı, etiket, fiyat TL, eski fiyat TL | null, öne çıkan, stok adedi]
const PINS = [
  ['valorant-points', 'Valorant 475 VP', '475 VP', 109.9, 119.9, 0, 14],
  ['valorant-points', 'Valorant 1000 VP', '1000 VP', 219.9, null, 1, 12],
  ['valorant-points', 'Valorant 2050 VP', '2050 VP', 439.9, 459.9, 1, 10],
  ['valorant-points', 'Valorant 3650 VP', '3650 VP', 769.9, null, 0, 8],
  ['valorant-points', 'Valorant 5350 VP', '5350 VP', 1099.9, null, 0, 6],
  ['valorant-points', 'Valorant 11000 VP', '11000 VP', 2199.9, null, 0, 0],
  ['pubg-mobile-uc', 'PUBG Mobile 60 UC', '60 UC', 34.9, null, 0, 20],
  ['pubg-mobile-uc', 'PUBG Mobile 325 UC', '325 UC', 179.9, null, 0, 15],
  ['pubg-mobile-uc', 'PUBG Mobile 660 UC', '660 UC', 359.9, 379.9, 1, 12],
  ['pubg-mobile-uc', 'PUBG Mobile 1800 UC', '1800 UC', 899.9, null, 1, 9],
  ['pubg-mobile-uc', 'PUBG Mobile 3850 UC', '3850 UC', 1799.9, null, 0, 2],
  ['pubg-mobile-uc', 'PUBG Mobile 8100 UC', '8100 UC', 3599.9, null, 0, 5],
  ['roblox-robux', 'Roblox 400 Robux', '400 Robux', 169.9, null, 0, 14],
  ['roblox-robux', 'Roblox 800 Robux', '800 Robux', 329.9, 349.9, 1, 11],
  ['roblox-robux', 'Roblox 1700 Robux', '1700 Robux', 649.9, null, 0, 9],
  ['roblox-robux', 'Roblox 4500 Robux', '4500 Robux', 1649.9, null, 1, 6],
  ['roblox-robux', 'Roblox 10000 Robux', '10000 Robux', 3549.9, null, 0, 4],
  ['hay-day-elmas', 'Hay Day 80 Elmas', '80 Elmas', 49.9, null, 0, 16],
  ['hay-day-elmas', 'Hay Day 170 Elmas', '170 Elmas', 99.9, null, 0, 12],
  ['hay-day-elmas', 'Hay Day 500 Elmas', '500 Elmas', 279.9, 299.9, 1, 10],
  ['hay-day-elmas', 'Hay Day 1200 Elmas', '1200 Elmas', 599.9, null, 0, 7],
  ['hay-day-elmas', 'Hay Day 2500 Elmas', '2500 Elmas', 1149.9, null, 1, 5],
  ['steam-cuzdan', 'Steam 100 TL Cüzdan Kodu', '100 TL', 104.9, null, 0, 18],
  ['steam-cuzdan', 'Steam 250 TL Cüzdan Kodu', '250 TL', 259.9, null, 1, 14],
  ['steam-cuzdan', 'Steam 500 TL Cüzdan Kodu', '500 TL', 519.9, null, 0, 9],
  ['steam-cuzdan', 'Steam 1000 TL Cüzdan Kodu', '1000 TL', 1029.9, null, 0, 6],
];

// Hesap ilanları (her ilan tek adet): ad, etiket, fiyat, eski fiyat, öne çıkan, özellikler
const ACCOUNTS = [
  ['PUBG Mobile Conqueror Hesabı · Lv 82', 'Lv 82 · Conqueror', 3499.9, 3999.9, 1,
    'Seviye: 82\nEn yüksek derece: Conqueror\nSkin sayısı: 64\nMythic kıyafet: 7\nSilah skini (gelişmiş): 18\nE-posta değişimi: Yapılabilir\nBölge: Avrupa'],
  ['PUBG Mobile Ace Master Hesabı · Lv 68', 'Lv 68 · Ace', 1899.9, null, 1,
    'Seviye: 68\nEn yüksek derece: Ace\nSkin sayısı: 31\nMythic kıyafet: 2\nSilah skini (gelişmiş): 6\nE-posta değişimi: Yapılabilir\nBölge: Avrupa'],
  ['PUBG Mobile Başlangıç Hesabı · Lv 40', 'Lv 40 · Crown', 549.9, null, 0,
    'Seviye: 40\nEn yüksek derece: Crown\nSkin sayısı: 12\nMythic kıyafet: —\nE-posta değişimi: Yapılabilir\nBölge: Avrupa'],
  ['PUBG Mobile Koleksiyoncu Hesabı · Lv 74', 'Lv 74 · 120+ skin', 6999.9, 7499.9, 0,
    'Seviye: 74\nEn yüksek derece: Ace Master\nSkin sayısı: 120+\nMythic kıyafet: 11\nSilah skini (gelişmiş): 29\nE-posta değişimi: Yapılabilir\nBölge: Avrupa'],
  ['PUBG Mobile Diamond Hesabı · Lv 55', 'Lv 55 · Diamond', 1249.9, null, 0,
    'Seviye: 55\nEn yüksek derece: Diamond\nSkin sayısı: 22\nMythic kıyafet: 1\nE-posta değişimi: Yapılabilir\nBölge: Avrupa'],
  ['PUBG Mobile Yayıncı Paketi · Lv 79', 'Lv 79 · 150+ skin', 9999.9, null, 0,
    'Seviye: 79\nEn yüksek derece: Conqueror\nSkin sayısı: 150+\nMythic kıyafet: 14\nSilah skini (gelişmiş): 34\nE-posta değişimi: Yapılabilir\nBölge: Avrupa'],
];

const FIRST = ['Ahmet', 'Elif', 'Mehmet', 'Zeynep', 'Can', 'Selin', 'Burak', 'Derya', 'Emre', 'Ayşe', 'Kaan', 'Deniz'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Şahin', 'Aydın', 'Öztürk', 'Arslan'];

function makeCode(slug) {
  const g = (n) => randomChars(n, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  if (slug === 'valorant-points') return `${g(5)}-${g(5)}-${g(5)}-${g(5)}`;
  if (slug === 'pubg-mobile-uc') return `${g(4)}-${g(4)}-${g(4)}-${g(4)}`;
  if (slug === 'roblox-robux') return `${g(4)}-${g(4)}-${g(4)}`;
  if (slug === 'steam-cuzdan') return `${g(5)}-${g(5)}-${g(5)}`;
  return `${g(4)}-${g(4)}-${g(4)}-${g(4)}`;
}

// ADMIN_EMAIL adresine ait yönetici hesabı yoksa oluşturur. Kodda sabit şifre tutulmaz:
// ADMIN_PASSWORD verilmediyse rastgele bir şifre üretilip bir kez konsola/günlüğe yazılır.
async function ensureAdmin() {
  const owner = await db.get('SELECT id, role FROM users WHERE email = ?', [config.adminEmail]);
  if (owner) {
    // Bu adresle daha önce herkese açık kayıt olunmuşsa otomatik yükseltme yapılmaz (hesap ele geçirmeyi önler).
    if (owner.role !== 'admin') console.warn(`UYARI: ${config.adminEmail} yönetici değil; otomatik yükseltilmedi.`);
    return;
  }
  // Başka bir yönetici zaten varsa, şifre açıkça verilmedikçe yeni yönetici açılmaz.
  const anyAdmin = await db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (anyAdmin && !config.adminPassword) return;

  let pw = config.adminPassword;
  let generated = false;
  if (!pw) {
    pw = randomChars(14, 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    generated = true;
  }
  await db.run('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)', [
    'Yönetici',
    config.adminEmail,
    await bcrypt.hash(pw, 10),
    'admin',
  ]);
  if (generated) {
    console.log('────────────────────────────────────────────');
    console.log(`Yönetici hesabı oluşturuldu: ${config.adminEmail}`);
    console.log(`Geçici şifre: ${pw}`);
    console.log('ADMIN_PASSWORD ortam değişkeni tanımlayıp şifreyi değiştirmeniz önerilir.');
    console.log('────────────────────────────────────────────');
  }
}

async function seedCatalog() {
  const catId = {};
  let order = 1;
  for (const c of CATEGORIES) {
    const r = await db.run(
      `INSERT INTO categories (slug, name, tagline, keywords, howto, logo, tile_bg, tile_fg, kind, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [c.slug, c.name, c.tagline, c.keywords, c.howto, c.logo, c.tile_bg, c.tile_fg, c.kind, order++]
    );
    catId[c.slug] = { id: r.id, ...c };
  }

  let sort = 1;
  const addProduct = async (cat, name, label, price, old, feat, shortDesc, description, attrs, stock) => {
    const r = await db.run(
      `INSERT INTO products (category_id, slug, name, amount_label, short_desc, description, price_cents,
                             old_price_cents, attrs, search_text, is_featured, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        cat.id, slugify(name), name, label, shortDesc, description,
        Math.round(price * 100), old ? Math.round(old * 100) : null,
        JSON.stringify(attrs || []),
        searchText(name, label, shortDesc, cat.name, cat.keywords),
        feat, sort++,
      ]
    );
    for (let i = 0; i < stock; i++) {
      const code =
        cat.kind === 'account'
          ? `Giriş: örnek-hesap-${r.id}@example.com\nŞifre: Demo-${randomChars(8)}\n(Demo verisidir — gerçek hesap bilgisi değildir)`
          : makeCode(cat.slug);
      await db.run('INSERT INTO codes (product_id, code) VALUES (?,?)', [r.id, code]);
    }
    return r.id;
  };

  for (const [slug, name, label, price, old, feat, stock] of PINS) {
    const cat = catId[slug];
    await addProduct(cat, name, label, price, old, feat, 'Anında teslimat · Tek kullanımlık kod', DESC.pin(cat, label), [], stock);
  }
  for (const [name, label, price, old, feat, attrText] of ACCOUNTS) {
    const attrs = attrText.split('\n').map((l) => l.split(': ')).filter((p) => p.length === 2);
    await addProduct(
      catId['pubg-mobile-hesap'], name, label, price, old, feat,
      'Güvenli devir · Sipariş sonrası anında teslim',
      'Tek adet satılan, satış öncesi kontrol edilmiş hesap. Teslimden sonra e-posta ve şifre bilgilerini kendine ait olanlarla değiştirmeni öneririz. ' +
        'Hesap satışları oyun yayıncısının kullanım koşullarına tabidir; alıcı bu riski kabul etmiş sayılır.',
      attrs, 1
    );
  }
}

async function seedCoupons() {
  const today = new Date();
  const plus = (d) => new Date(today.getTime() + d * 86400000).toISOString().slice(0, 10);
  const rows = [
    ['HOSGELDIN10', 10, 10000, null, plus(365)],
    ['YAZ15', 15, 50000, 50, plus(90)],
    ['SUREDOLDU20', 20, 0, null, plus(-10)],
  ];
  for (const [code, pct, min, max, exp] of rows) {
    await db.run('INSERT INTO coupons (code, percent, min_total_cents, max_uses, expires_at) VALUES (?,?,?,?,?)', [
      code, pct, min, max, exp,
    ]);
  }
}

// Panel grafikleri ve listeleri dolu görünsün diye geçmiş günlere yayılmış örnek siparişler
async function seedOrders() {
  const products = await db.all(
    `SELECT p.id, p.name, p.price_cents FROM products p JOIN categories c ON c.id = p.category_id
     WHERE c.kind = 'pin' AND (SELECT COUNT(*) FROM codes WHERE product_id = p.id AND status = 'available') > 8`
  );
  const methods = ['card', 'card', 'eft', 'mobile'];
  const rnd = (n) => Math.floor(Math.random() * n);
  for (let i = 1; i <= 22; i++) {
    const daysAgo = Math.min(13, Math.floor(i / 1.7));
    const hoursAgo = rnd(20);
    const when = `-${daysAgo} days`;
    const when2 = `-${hoursAgo} hours`;
    const pick = [products[rnd(products.length)]];
    if (i % 3 === 0) pick.push(products[rnd(products.length)]);
    const status = i === 7 ? 'cancelled' : i === 11 ? 'refunded' : 'delivered';
    const subtotal = pick.reduce((s, p) => s + p.price_cents, 0);
    const name = `${FIRST[rnd(FIRST.length)]} ${LAST[rnd(LAST.length)]}`;
    const no = `PN-DEMO-${String(i).padStart(3, '0')}`;
    const o = await db.run(
      `INSERT INTO orders (order_no, email, full_name, phone, subtotal_cents, total_cents, status, payment_method,
                           created_at, paid_at, delivered_at)
       VALUES (?,?,?,?,?,?,?,?, datetime('now', ?, ?), ${status === 'cancelled' ? 'NULL' : "datetime('now', ?, ?)"}, ${
         status === 'cancelled' ? 'NULL' : "datetime('now', ?, ?)"
       })`,
      [
        no, `musteri${i}@example.com`, name, '05320000000', subtotal, subtotal, status, methods[rnd(methods.length)],
        when, when2,
        ...(status === 'cancelled' ? [] : [when, when2, when, when2]),
      ]
    );
    for (const p of pick) {
      const it = await db.run(
        'INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents, quantity) VALUES (?,?,?,?,1)',
        [o.id, p.id, p.name, p.price_cents]
      );
      if (status !== 'cancelled') {
        await db.run(
          `UPDATE codes SET status = 'sold', order_item_id = ?, sold_at = datetime('now', ?)
           WHERE id = (SELECT id FROM codes WHERE product_id = ? AND status = 'available' ORDER BY id LIMIT 1)`,
          [it.id, when, p.id]
        );
      }
    }
  }
}

async function seedMessages() {
  await db.run(
    "INSERT INTO messages (name, email, subject, body, order_no, status, created_at) VALUES (?,?,?,?,?,?, datetime('now','-1 days'))",
    ['Örnek Müşteri', 'musteri3@example.com', 'Kod hangi bölgede geçerli?', 'Merhaba, aldığım Valorant kodu TR bölgesinde kullanılabilir mi?', '', 'new']
  );
  await db.run(
    "INSERT INTO messages (name, email, subject, body, order_no, status, created_at) VALUES (?,?,?,?,?,?, datetime('now','-3 days'))",
    ['Örnek Müşteri', 'musteri5@example.com', 'Fatura talebi', 'Siparişim için fatura rica ediyorum.', 'PN-DEMO-005', 'read']
  );
}

async function seedIfEmpty() {
  const count = Number(await db.value('SELECT COUNT(*) FROM categories'));
  if (count === 0 && config.seedDemo) {
    await seedCatalog();
    await seedCoupons();
    await seedOrders();
    await seedMessages();
    console.log('Demo verisi yüklendi.');
  }
  await ensureAdmin();
}

async function resetAll() {
  for (const t of ['emails', 'messages', 'order_items', 'orders', 'coupons', 'codes', 'products', 'categories', 'users']) {
    await db.run(`DROP TABLE IF EXISTS ${t}`);
  }
  await db.init();
  await seedIfEmpty();
}

module.exports = { seedIfEmpty, resetAll, ensureAdmin };

if (require.main === module) {
  (async () => {
    await db.init();
    if (process.argv.includes('--reset')) await resetAll();
    else await seedIfEmpty();
    console.log('Tamam.');
    db.close();
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
