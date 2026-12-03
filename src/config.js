const path = require('path');
const crypto = require('crypto');

// .env dosyası varsa yükle (bağımlılık gerektirmez; Node 20.12+)
try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch {
  /* .env yoksa sorun değil: ortam değişkenleri kullanılır */
}

const isProd = process.env.NODE_ENV === 'production';
const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

module.exports = {
  isProd,
  port: num(process.env.PORT, 3000),
  siteName: process.env.SITE_NAME || 'Pinora',
  siteUrl: (process.env.SITE_URL || '').replace(/\/$/, ''),

  // Yerelde dosya tabanlı SQLite, canlıda Turso (libsql://...) kullanılabilir.
  databaseUrl: process.env.DATABASE_URL || 'file:data/pinora.db',
  databaseToken: process.env.DATABASE_AUTH_TOKEN || undefined,

  sessionSecret:
    process.env.SESSION_SECRET || (isProd ? crypto.randomBytes(32).toString('hex') : 'dev-only-secret-change-me'),
  sessionSecretFromEnv: Boolean(process.env.SESSION_SECRET),

  adminEmail: (process.env.ADMIN_EMAIL || 'admin@pinora.test').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',

  // Bekleyen siparişin stok rezervasyon süresi (dakika)
  orderExpiryMinutes: num(process.env.ORDER_EXPIRY_MINUTES, 30),

  // Demo verisi (ürünler, örnek siparişler). Gerçek mağazada SEED_DEMO=false yapın.
  seedDemo: String(process.env.SEED_DEMO || 'true').toLowerCase() !== 'false',

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: num(process.env.SMTP_PORT, 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Pinora <no-reply@pinora.test>',
  },
};
