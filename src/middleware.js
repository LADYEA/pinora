const crypto = require('crypto');
const config = require('./config');
const db = require('./db');
const fmt = require('./lib/format');

// 24x24 çizgi ikonları (kendi çizimimiz); şablonlarda <%- icon('cart') %>
const ICONS = {
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  headset: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/><path d="M19 20c0 1.5-2 2-5 2"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.4 12h11.2L21 7H6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v8h14v-8M12 8C10 3 6 4 7 6s4 2 5 2zM12 8c2-5 6-4 5-2s-4 2-5 2z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  package: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  logout: '<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>',
  home: '<path d="m3 11 9-8 9 8M5 10v10h14V10"/>',
  chart: '<path d="M4 20V4M4 20h16M8 16v-5M13 16V8M18 16v-3"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5M17 4.5a3.5 3.5 0 0 1 0 7M22 20c0-2.5-1.8-4.3-4.5-5"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  game: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10v5M4.5 12.5h5M15 11.5h.01M18 13.5h.01"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
const icon = (name, size = 20) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

// Üst menüdeki kategori şeridi için kısa süreli önbellek
let navCache = { at: 0, rows: [] };
async function navCategories() {
  if (Date.now() - navCache.at > 30000) {
    navCache = { at: Date.now(), rows: await db.all('SELECT slug, name, logo, tile_bg, tile_fg FROM categories WHERE is_active = 1 ORDER BY sort_order, name') };
  }
  return navCache.rows;
}

// Oturumdaki kullanıcıyı yükler, şablonlar için ortak değişkenleri hazırlar, flash mesajlarını taşır.
async function attachLocals(req, res, next) {
  const s = req.session;
  req.flash = (type, text) => {
    // req.session değiştirilmiş olabilir (giriş/çıkış); her seferinde güncel nesneyi kullan
    req.session.flash = [...(req.session.flash || []), { type, text }].slice(-4);
  };

  req.user = null;
  if (s.uid) {
    const u = await db.get('SELECT id, name, email, role FROM users WHERE id = ?', [s.uid]);
    if (u) req.user = u;
    else delete s.uid;
  }

  res.locals.flash = s.flash || [];
  if (s.flash) delete s.flash;

  const cart = s.cart || {};
  res.locals.cartCount = Object.values(cart).reduce((a, b) => a + (Number(b) || 0), 0);
  res.locals.user = req.user;
  res.locals.site = { name: config.siteName, url: config.siteUrl };
  // Arama motorları için tam adres (SITE_URL yoksa isteğin kendi adresi; proxy arkasında https doğru gelir)
  res.locals.origin = config.siteUrl || `${req.protocol}://${req.get('host')}`;
  res.locals.path = req.path;
  res.locals.errors = {};
  res.locals.old = {};
  res.locals.title = '';
  res.locals.metaDesc = '';

  res.locals.navCategories = await navCategories();

  Object.assign(res.locals, {
    icon,
    money: fmt.money,
    number: fmt.number,
    date: fmt.date,
    day: fmt.day,
    ORDER_STATUS: fmt.ORDER_STATUS,
    MESSAGE_STATUS: fmt.MESSAGE_STATUS,
    PAYMENT_METHODS: fmt.PAYMENT_METHODS,
    parseAttrs: fmt.parseAttrs,
    discountPct: (p) =>
      p.old_price_cents && p.old_price_cents > p.price_cents
        ? Math.round((1 - p.price_cents / p.old_price_cents) * 100)
        : 0,
  });
  next();
}

function csrf(req, res, next) {
  const s = req.session;
  if (!s.csrf) s.csrf = crypto.randomBytes(18).toString('hex');
  res.locals.csrf = s.csrf;
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const sent = String((req.body && req.body._csrf) || '');
  const a = Buffer.from(sent);
  const b = Buffer.from(s.csrf);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  res.status(403).render('error', {
    title: 'Oturum doğrulanamadı',
    code: 403,
    message: 'Formun süresi dolmuş olabilir. Sayfayı yenileyip tekrar dene.',
  });
}

const requireAuth = (req, res, next) => {
  if (req.user) return next();
  req.session.next = req.originalUrl;
  req.flash('info', 'Devam etmek için giriş yapmalısın.');
  res.redirect('/giris');
};

const requireAdmin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next();
  if (!req.user) {
    req.session.next = req.originalUrl;
    return res.redirect('/giris');
  }
  res.status(403).render('error', { title: 'Yetkin yok', code: 403, message: 'Bu sayfa yalnızca yöneticilere açıktır.' });
};

// Referer'dan yalnızca aynı site içi yolu döndürür (open-redirect'i önler)
function safeBack(req, fallback = '/') {
  try {
    const ref = req.get('referer');
    if (!ref) return fallback;
    const u = new URL(ref);
    if (u.host !== req.get('host')) return fallback;
    return u.pathname + u.search;
  } catch {
    return fallback;
  }
}

module.exports = { attachLocals, csrf, requireAuth, requireAdmin, safeBack };
