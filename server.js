const config = require('./src/config');
const { createApp } = require('./src/app');

createApp()
  .then((app) => {
    app.listen(config.port, () => {
      console.log(`${config.siteName} çalışıyor → http://localhost:${config.port}`);
      if (config.isProd && !config.sessionSecretFromEnv) {
        console.warn('UYARI: SESSION_SECRET tanımlı değil; her yeniden başlatmada oturumlar sıfırlanır.');
      }
    });
  })
  .catch((err) => {
    console.error('Uygulama başlatılamadı:', err);
    process.exit(1);
  });
