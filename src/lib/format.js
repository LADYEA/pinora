const crypto = require('crypto');

const TL = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const NUM = new Intl.NumberFormat('tr-TR');

const money = (cents) => TL.format((Number(cents) || 0) / 100);
const number = (n) => NUM.format(Number(n) || 0);

// SQLite 'YYYY-MM-DD HH:MM:SS' (UTC) -> Date
function parseDate(s) {
  if (!s) return null;
  const d = new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? null : d;
}

const DATE_FMT = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const DAY_FMT = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: 'long', year: 'numeric' });

const date = (s) => {
  const d = parseDate(s);
  return d ? DATE_FMT.format(d) : '—';
};
const day = (s) => {
  const d = parseDate(s);
  return d ? DAY_FMT.format(d) : '—';
};

const TR_MAP = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

// Arama ve slug için: küçük harf, Türkçe karakterleri sadeleştir
function fold(text) {
  return String(text || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/[çğıöşüâîû]/g, (c) => TR_MAP[c] || c)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '');
}

function slugify(text) {
  return fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function searchText(...parts) {
  return fold(parts.join(' '))
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ORDER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomChars(n, alphabet = ORDER_CODE_ALPHABET) {
  const bytes = crypto.randomBytes(n);
  let out = '';
  for (let i = 0; i < n; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function orderNo() {
  const d = new Date(Date.now() + 3 * 3600 * 1000);
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, '');
  return `PN-${ymd}-${randomChars(5)}`;
}

const ORDER_STATUS = {
  pending: { label: 'Ödeme bekleniyor', tone: 'warn' },
  delivered: { label: 'Teslim edildi', tone: 'ok' },
  cancelled: { label: 'İptal edildi', tone: 'danger' },
  refunded: { label: 'İade edildi', tone: 'muted' },
};
const PAYMENT_METHODS = {
  card: 'Kredi / Banka kartı',
  eft: 'Havale / EFT',
  mobile: 'Mobil ödeme',
};
const MESSAGE_STATUS = {
  new: { label: 'Yeni', tone: 'warn' },
  read: { label: 'Okundu', tone: 'info' },
  closed: { label: 'Çözüldü', tone: 'ok' },
};

function parseAttrs(json) {
  try {
    const arr = JSON.parse(json || '[]');
    return Array.isArray(arr) ? arr.filter((r) => Array.isArray(r) && r.length === 2) : [];
  } catch {
    return [];
  }
}

// "Başlık: Değer" satırlarını [[başlık, değer]] listesine çevirir
function attrsFromText(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(':');
      return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : null;
    })
    .filter((r) => r && r[0] && r[1])
    .slice(0, 20);
}
const attrsToText = (json) => parseAttrs(json).map(([k, v]) => `${k}: ${v}`).join('\n');

module.exports = {
  money,
  number,
  date,
  day,
  parseDate,
  fold,
  slugify,
  searchText,
  randomChars,
  orderNo,
  parseAttrs,
  attrsFromText,
  attrsToText,
  ORDER_STATUS,
  PAYMENT_METHODS,
  MESSAGE_STATUS,
};
