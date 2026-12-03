const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { createForm } = require('../lib/validate');
const { requireAuth } = require('../middleware');
const { limiter } = require('./shop');

const router = express.Router();

// Giriş sonrası yönlendirme: yalnızca site içi yollar kabul edilir
const safeNext = (s) => (typeof s === 'string' && /^\/(?!\/)[^\s]*$/.test(s) ? s : null);

// Zamanlama farkından e-posta var/yok bilgisi sızmasın diye sahte hash ile de karşılaştırma yapılır
const DUMMY_HASH = bcrypt.hashSync('dummy-password-1', 10);

// Giriş/kayıtta oturumu yeniden oluşturur; sepet ve sipariş erişimleri korunur.
function startSession(req, uid) {
  const { cart, orders, csrf } = req.session;
  req.session = { cart, orders, csrf, uid };
}

router.get('/giris', (req, res) => {
  if (req.user) return res.redirect('/hesabim');
  res.render('login', { title: 'Giriş Yap' });
});

router.post('/giris', limiter(20), async (req, res) => {
  const f = createForm(req.body);
  const email = f.email('email');
  const password = String(req.body.password || '');
  if (!password) f.fail('password', 'Şifre zorunludur.');
  if (f.ok) {
    const u = await db.get('SELECT * FROM users WHERE email = ?', [email]);
    const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);
    if (u && ok) {
      const next = safeNext(req.session.next);
      startSession(req, u.id);
      req.flash('success', `Hoş geldin, ${u.name.split(' ')[0]}!`);
      return res.redirect(next || (u.role === 'admin' ? '/yonetim' : '/hesabim'));
    }
    f.fail('email', 'E-posta veya şifre hatalı.');
  }
  res.status(422).render('login', { title: 'Giriş Yap', errors: f.errors, old: f.values });
});

router.get('/kayit', (req, res) => {
  if (req.user) return res.redirect('/hesabim');
  res.render('register', { title: 'Üye Ol' });
});

router.post('/kayit', limiter(10), async (req, res) => {
  const f = createForm(req.body);
  const name = f.text('name', 'Ad soyad', { min: 3, max: 80 });
  const email = f.email('email');
  const password = f.password('password', 'Şifre');
  const again = String(req.body.password2 || '');
  if (!f.errors.password && password !== again) f.fail('password2', 'Şifreler eşleşmiyor.');
  if (f.ok && (await db.get('SELECT id FROM users WHERE email = ?', [email]))) {
    f.fail('email', 'Bu e-posta adresiyle zaten bir hesap var.');
  }
  if (!f.ok) return res.status(422).render('register', { title: 'Üye Ol', errors: f.errors, old: f.values });

  const r = await db.run('INSERT INTO users (name, email, password_hash) VALUES (?,?,?)', [
    name, email, await bcrypt.hash(password, 10),
  ]);
  // Üye olmadan önce verdiği siparişleri hesabına bağla
  await db.run('UPDATE orders SET user_id = ? WHERE email = ? AND user_id IS NULL', [r.id, email]);
  startSession(req, r.id);
  req.flash('success', 'Hesabın oluşturuldu. Hoş geldin!');
  res.redirect('/hesabim');
});

router.post('/cikis', (req, res) => {
  const { cart, csrf } = req.session;
  req.session = { cart, csrf };
  req.flash('info', 'Çıkış yaptın.');
  res.redirect('/');
});

router.get('/hesabim', requireAuth, async (req, res) => {
  const orders = await db.all(
    `SELECT o.*, (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS item_count
     FROM orders o WHERE o.user_id = ? OR (o.user_id IS NULL AND o.email = ?) ORDER BY o.id DESC LIMIT 50`,
    [req.user.id, req.user.email]
  );
  res.render('account', { title: 'Hesabım', orders, old: { name: req.user.name } });
});

router.post('/hesabim/profil', requireAuth, async (req, res) => {
  const f = createForm(req.body);
  const name = f.text('name', 'Ad soyad', { min: 3, max: 80 });
  if (!f.ok) {
    const orders = await db.all('SELECT o.*, 0 AS item_count FROM orders o WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 50', [req.user.id]);
    return res.status(422).render('account', { title: 'Hesabım', orders, errors: f.errors, old: f.values });
  }
  await db.run('UPDATE users SET name = ? WHERE id = ?', [name, req.user.id]);
  req.flash('success', 'Profilin güncellendi.');
  res.redirect('/hesabim');
});

router.post('/hesabim/sifre', requireAuth, limiter(10), async (req, res) => {
  const f = createForm(req.body);
  const current = String(req.body.current || '');
  const next = f.password('password', 'Yeni şifre');
  const u = await db.get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await bcrypt.compare(current, u.password_hash))) f.fail('current', 'Mevcut şifre hatalı.');
  if (!f.errors.password && next !== String(req.body.password2 || '')) f.fail('password2', 'Şifreler eşleşmiyor.');
  if (!f.ok) {
    const orders = await db.all('SELECT o.*, 0 AS item_count FROM orders o WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 50', [req.user.id]);
    return res.status(422).render('account', { title: 'Hesabım', orders, errors: f.errors, old: { name: req.user.name }, passwordFormOpen: true });
  }
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(next, 10), req.user.id]);
  req.flash('success', 'Şifren değiştirildi.');
  res.redirect('/hesabim');
});

module.exports = router;
