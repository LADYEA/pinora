// Otomatik e-posta: SMTP tanımlıysa gerçekten gönderir, her durumda "emails" tablosuna kaydeder.
// SMTP yoksa e-postalar yönetim panelindeki "E-posta kayıtları" sayfasında görülebilir.
const nodemailer = require('nodemailer');
const config = require('../config');
const db = require('../db');

let transporter = null;
if (config.smtp.host) {
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

async function sendMail({ to, subject, text }) {
  let status = 'logged';
  let error = '';
  if (transporter) {
    try {
      await transporter.sendMail({ from: config.smtp.from, to, subject, text });
      status = 'sent';
    } catch (err) {
      status = 'failed';
      error = String(err.message || err).slice(0, 300);
    }
  }
  try {
    await db.run('INSERT INTO emails (to_email, subject, body, status, error) VALUES (?,?,?,?,?)', [to, subject, text, status, error]);
  } catch (err) {
    console.error('E-posta kaydı yazılamadı:', err.message);
  }
  return status;
}

module.exports = { sendMail, smtpEnabled: Boolean(transporter) };
