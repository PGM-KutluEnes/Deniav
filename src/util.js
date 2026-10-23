const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const UPLOAD_DIR = path.join(__dirname, '..', 'data', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// async route hatalarini tek yerde yakala
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const isStaff = (u) => !!u && !!u.access.panel && (u.access.admin || u.access.support || u.access.players || u.access.updates || u.access.review.length > 0);

// Giris yapmis herkes (whitelist'i olmayan da).
function requireLogin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Giriş yapman gerekiyor.'));
  next();
}

// Giris + Whitelist rolu.
function requireUser(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Giriş yapman gerekiyor.'));
  if (!req.user.access.whitelisted) return next(new HttpError(403, 'Bunun için önce whitelist başvurunun onaylanması gerekiyor.'));
  next();
}

const requireStaff = (check) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Giriş yapman gerekiyor.'));
  if (!check(req.user.access, req)) return next(new HttpError(403, 'Bu bölüm için yetkin yok.'));
  next();
};

// Ayni kullanicidan / IP'den dakikada en fazla N yazma istegi.
function rateLimit(perMinute) {
  const hits = new Map();
  setInterval(() => hits.clear(), 60_000).unref();
  return (req, _res, next) => {
    if (req.method === 'GET') return next();
    const key = req.user?.id || req.ip;
    const n = (hits.get(key) || 0) + 1;
    hits.set(key, n);
    if (n > perMinute) return next(new HttpError(429, 'Çok hızlı gidiyorsun, biraz bekle.'));
    next();
  };
}

// Baska siteden gelen form/POST'lari reddet (CSRF).
function sameOrigin(req, _res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) return next(new HttpError(403, 'Geçersiz istek kaynağı.'));
    } catch {
      return next(new HttpError(403, 'Geçersiz istek kaynağı.'));
    }
  }
  if (Number(req.headers['content-length'] || 0) > 0 && !req.is('application/json')) return next(new HttpError(415, 'JSON bekleniyor.'));
  next();
}

const MAGIC = {
  png: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  gif: (b) => b.slice(0, 3).toString() === 'GIF',
  webp: (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP',
};
const MAX_IMAGE = 6 * 1024 * 1024;

// "data:image/png;base64,..." -> data/uploads/<rastgele>.png ; dosya adini dondurur.
function saveImage(dataUrl) {
  if (!dataUrl) return null;
  const m = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m) throw new HttpError(400, 'Görsel PNG, JPG, WEBP ya da GIF olmalı.');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_IMAGE) throw new HttpError(400, 'Görsel en fazla 6 MB olabilir.');
  if (!MAGIC[ext](buf)) throw new HttpError(400, 'Görsel dosyası bozuk görünüyor.');
  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return name;
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);

module.exports = { HttpError, wrap, isStaff, requireLogin, requireUser, requireStaff, rateLimit, sameOrigin, saveImage, str, UPLOAD_DIR };
