const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieSession = require('cookie-session');
const config = require('./config');
const db = require('./db');
const { seedIfEmpty } = require('./seed');
const { attachLocals, csrf } = require('./middleware');
const shop = require('./services/shop');

async function createApp() {
  await db.init();
  await seedIfEmpty();

  const app = express();
  app.set('trust proxy', 1); // Render / Railway gibi proxy arkasında doğru https & IP algısı
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          ...(config.isProd ? { upgradeInsecureRequests: [] } : {}),
        },
      },
    })
  );

  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: config.isProd ? '7d' : 0 }));
  app.use(express.urlencoded({ extended: false, limit: '60kb' }));
  app.use(
    cookieSession({
      name: 'pn_oturum',
      keys: [config.sessionSecret],
      maxAge: 7 * 24 * 3600 * 1000,
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProd,
    })
  );
  app.use(attachLocals);
  app.use(csrf);

  app.use(require('./routes/shop'));
  app.use(require('./routes/auth'));
  app.use('/yonetim', require('./routes/admin'));

  app.use((req, res) => {
    res.status(404).render('error', { title: 'Sayfa bulunamadı', code: 404, message: 'Aradığın sayfa taşınmış ya da hiç var olmamış olabilir.' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return;
    res.status(500).render('error', {
      title: 'Bir sorun oluştu',
      code: 500,
      message: 'Beklenmedik bir hata oldu. Lütfen biraz sonra tekrar dene.',
    });
  });

  // Süresi dolan sipariş rezervasyonlarını periyodik temizle
  const timer = setInterval(() => shop.expireStaleOrders().catch((e) => console.error('expire:', e.message)), 5 * 60 * 1000);
  timer.unref();

  return app;
}

module.exports = { createApp };
