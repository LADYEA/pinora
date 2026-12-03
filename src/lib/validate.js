// Küçük, bağımlılıksız form doğrulayıcı. Hata mesajları Türkçe ve alan bazlıdır.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function createForm(body) {
  const src = body || {};
  const errors = {};
  const values = {};

  const raw = (f) => {
    const v = src[f];
    if (v === undefined || v === null) return '';
    return Array.isArray(v) ? String(v[0] ?? '') : String(v);
  };
  const fail = (f, msg) => {
    if (!errors[f]) errors[f] = msg;
  };

  const form = {
    errors,
    values,
    fail,

    text(f, label, { min = 1, max = 200, optional = false, multiline = false } = {}) {
      let v = raw(f).trim();
      if (!multiline) v = v.replace(/\s+/g, ' ');
      values[f] = v;
      if (!v) {
        if (!optional) fail(f, `${label} zorunludur.`);
        return '';
      }
      if (v.length < min) fail(f, `${label} en az ${min} karakter olmalıdır.`);
      if (v.length > max) fail(f, `${label} en fazla ${max} karakter olabilir.`);
      return v;
    },

    email(f, label = 'E-posta') {
      const v = raw(f).trim().toLowerCase();
      values[f] = v;
      if (!v) fail(f, `${label} zorunludur.`);
      else if (v.length > 120 || !EMAIL_RE.test(v)) fail(f, 'Geçerli bir e-posta adresi girin.');
      return v;
    },

    password(f, label = 'Şifre', { min = 8, max = 72 } = {}) {
      const v = raw(f);
      if (!v) fail(f, `${label} zorunludur.`);
      else if (v.length < min) fail(f, `${label} en az ${min} karakter olmalıdır.`);
      else if (v.length > max) fail(f, `${label} en fazla ${max} karakter olabilir.`);
      else if (min >= 8 && !(/[A-Za-z]/.test(v) && /\d/.test(v))) fail(f, `${label} en az bir harf ve bir rakam içermelidir.`);
      return v;
    },

    phone(f, label = 'Telefon', { optional = false } = {}) {
      const v = raw(f).trim();
      values[f] = v;
      if (!v) {
        if (!optional) fail(f, `${label} zorunludur.`);
        return '';
      }
      let digits = v.replace(/[\s\-().]/g, '');
      if (digits.startsWith('+90')) digits = `0${digits.slice(3)}`;
      else if (digits.startsWith('90') && digits.length === 12) digits = `0${digits.slice(2)}`;
      else if (digits.length === 10 && digits.startsWith('5')) digits = `0${digits}`;
      if (!/^05\d{9}$/.test(digits)) {
        fail(f, 'Geçerli bir cep telefonu girin (örn. 0532 123 45 67).');
        return v;
      }
      return digits;
    },

    int(f, label, { min = -Infinity, max = Infinity, optional = false, def = null } = {}) {
      const v = raw(f).trim();
      values[f] = v;
      if (v === '') {
        if (optional) return def;
        fail(f, `${label} zorunludur.`);
        return null;
      }
      if (!/^-?\d+$/.test(v)) {
        fail(f, `${label} tam sayı olmalıdır.`);
        return null;
      }
      const n = Number(v);
      if (n < min || n > max) {
        const lo = Number.isFinite(min);
        const hi = Number.isFinite(max);
        fail(f, lo && hi ? `${label} ${min}–${max} aralığında olmalıdır.` : lo ? `${label} en az ${min} olmalıdır.` : `${label} en fazla ${max} olabilir.`);
        return null;
      }
      return n;
    },

    // "1.249,90" veya "1249.90" -> kuruş (tam sayı)
    money(f, label, { optional = false, min = 1, max = 100000000 } = {}) {
      let v = raw(f).trim().replace(/\s|₺|TL/gi, '');
      values[f] = raw(f).trim();
      if (!v) {
        if (optional) return null;
        fail(f, `${label} zorunludur.`);
        return null;
      }
      if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
      if (!/^\d+(\.\d{1,2})?$/.test(v)) {
        fail(f, `${label} geçerli bir tutar olmalıdır (örn. 149,90).`);
        return null;
      }
      const cents = Math.round(parseFloat(v) * 100);
      if (cents < min || cents > max) {
        fail(f, `${label} ${min / 100} ile ${max / 100} TL arasında olmalıdır.`);
        return null;
      }
      return cents;
    },

    choice(f, label, list, { optional = false, def = null } = {}) {
      const v = raw(f).trim();
      values[f] = v;
      if (!v) {
        if (optional) return def;
        fail(f, `${label} seçiniz.`);
        return null;
      }
      if (!list.includes(v)) {
        fail(f, `${label} geçersiz.`);
        return null;
      }
      return v;
    },

    bool(f) {
      const v = raw(f).toLowerCase();
      const on = v === 'on' || v === '1' || v === 'true';
      values[f] = on;
      return on;
    },

    url(f, label, { optional = true } = {}) {
      const v = raw(f).trim();
      values[f] = v;
      if (!v) {
        if (!optional) fail(f, `${label} zorunludur.`);
        return '';
      }
      if (!/^https:\/\/[^\s]+$/i.test(v) || v.length > 500) fail(f, `${label} https:// ile başlayan geçerli bir adres olmalıdır.`);
      return v;
    },

    // Görsel: https:// adresi ya da sitedeki /img/... dosyası
    image(f, label) {
      const v = raw(f).trim();
      values[f] = v;
      if (!v) return '';
      const ok = /^https:\/\/[^\s"'<>]+$/i.test(v) || /^\/img\/[A-Za-z0-9._\/-]+$/.test(v);
      if (!ok || v.length > 500 || v.includes('..')) fail(f, `${label} https:// ile başlamalı ya da /img/... biçiminde olmalıdır.`);
      return v;
    },

    color(f, label, def = '#ffffff') {
      const v = raw(f).trim() || def;
      values[f] = v;
      if (!/^#[0-9a-fA-F]{6}$/.test(v)) {
        fail(f, `${label} #RRGGBB biçiminde olmalıdır.`);
        return def;
      }
      return v;
    },

    raw,
    get ok() {
      return Object.keys(errors).length === 0;
    },
  };
  return form;
}

module.exports = { createForm, EMAIL_RE };
