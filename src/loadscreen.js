// Oyuna giriste gorunen yukleme ekrani (DeniaV-loading) ayarlari: muzik, arka plan fotograflari ya da
// video, ipuclari. Panelde sadece sahipler duzenler. Yukleme ekrani acilirken GET /api/loadscreen'den
// okur; site erisilemezse resource'un kendi config.js'i kullanilir.
// Medya dosyalari data/uploads/loading/ altinda, /uploads/loading/... adresinden sunulur.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const config = require('./config');
const { HttpError, wrap, requireStaff, str, UPLOAD_DIR } = require('./util');
const { audit } = require('./events');

const DIR = path.join(UPLOAD_DIR, 'loading');
const RES_WEB = path.join(__dirname, '..', '..', 'resources', '[script]', 'DeniaV-loading', 'web');
const TYPES = {
  'audio/mpeg': ['.mp3', 'audio'], 'audio/ogg': ['.ogg', 'audio'], 'audio/wav': ['.wav', 'audio'], 'audio/x-wav': ['.wav', 'audio'],
  'image/webp': ['.webp', 'image'], 'image/jpeg': ['.jpg', 'image'], 'image/png': ['.png', 'image'],
  'video/mp4': ['.mp4', 'video'], 'video/webm': ['.webm', 'video'],
};
const MAX = { audio: 15, image: 8, video: 80 }; // MB

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const isMedia = (u) => typeof u === 'string' && /^\/uploads\/loading\/[a-f0-9]{16}\.(mp3|ogg|wav|webp|jpg|png|mp4|webm)$/.test(u);

// Ilk acilista: resource'taki mevcut ayarlar (config.js) ve dosyalar siteye alinir, panel bugunku halden baslar.
function seedFromResource() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(RES_WEB, 'config.js'), 'utf8'), sandbox, { timeout: 500 });
  const c = sandbox.window.DV_CONFIG || {};
  fs.mkdirSync(DIR, { recursive: true });
  const copy = (rel) => {
    const src = path.join(RES_WEB, rel);
    if (!fs.existsSync(src)) return null;
    const name = crypto.randomBytes(8).toString('hex') + path.extname(rel).toLowerCase();
    fs.copyFileSync(src, path.join(DIR, name));
    return `/uploads/loading/${name}`;
  };
  return clean({
    music: { on: c.muzik?.acik !== false, url: c.muzik?.dosya ? copy(c.muzik.dosya) : null, title: 'Midnight Synthwave', artist: 'The_Mountain', volume: c.muzik?.ses ?? 0.25 },
    background: {
      mode: 'images',
      images: (c.arkaPlan?.gorseller || []).map(copy).filter(Boolean),
      video: null,
      duration: c.arkaPlan?.sure, fade: c.arkaPlan?.gecis, motion: c.arkaPlan?.hareket, shade: c.arkaPlan?.perde,
    },
    tips: c.ipuclari || [],
    tipDuration: c.ipucuSure,
  });
}

const isImg = (u) => isMedia(u) && /\.(webp|jpg|png)$/.test(u);
const isAudio = (u) => isMedia(u) && /\.(mp3|ogg|wav)$/.test(u);
// Onceki sarkilar: "Sarkiyi degistir" deyince eskisi buraya iner, tek tikla geri konur.
const song = (x) => (x && isAudio(x.url) ? { url: x.url, title: str(x.title, 80), artist: str(x.artist, 80), cover: isImg(x.cover) ? x.cover : null } : null);

function clean(s) {
  const m = s.music || {};
  const b = s.background || {};
  return {
    music: {
      on: m.on !== false, url: isMedia(m.url) ? m.url : null, title: str(m.title, 80), artist: str(m.artist, 80),
      cover: isImg(m.cover) ? m.cover : null, volume: clamp(m.volume, 0, 1, 0.25),
      library: (Array.isArray(m.library) ? m.library : []).map(song).filter((x) => x && x.url !== m.url)
        .filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i).slice(0, 20),
    },
    background: {
      mode: b.mode === 'video' ? 'video' : 'images',
      images: (Array.isArray(b.images) ? b.images : []).filter(isMedia).slice(0, 30),
      video: isMedia(b.video) ? b.video : null,
      duration: clamp(b.duration, 5, 60, 14),
      fade: clamp(b.fade, 0.3, 6, 3),
      motion: clamp(b.motion, 0, 2, 0.5),
      shade: clamp(b.shade, 0, 0.9, 0.4),
    },
    tips: (Array.isArray(s.tips) ? s.tips : []).map((t) => str(t, 200)).filter(Boolean).slice(0, 30),
    tipDuration: clamp(s.tipDuration, 4, 30, 8),
  };
}

async function load() {
  const row = await db.one("SELECT value FROM site_settings WHERE name = 'loadscreen'");
  if (row) return typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
  const seeded = seedFromResource();
  await save(seeded, 'Kurulum');
  return seeded;
}

async function save(s, by) {
  await db.q(
    `INSERT INTO site_settings (name, value, updated_by) VALUES ('loadscreen', ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP()`,
    [JSON.stringify(s), by]);
}

// Yukleme ekrani icin: tam adresli. nui:// kaynagindan okundugu icin CORS acik.
const abs = (u) => (u ? `${config.baseUrl}${u}` : null);
async function publicSettings() {
  const s = await load();
  return {
    muzik: { acik: s.music.on && !!s.music.url, dosya: abs(s.music.url), ses: s.music.volume, ad: s.music.title, sanatci: s.music.artist, kapak: abs(s.music.cover) },
    arkaPlan: {
      tur: s.background.mode,
      gorseller: s.background.images.map(abs),
      video: abs(s.background.video),
      sure: s.background.duration, gecis: s.background.fade, hareket: s.background.motion, perde: s.background.shade,
    },
    ipuclari: s.tips,
    ipucuSure: s.tipDuration,
  };
}

const router = express.Router();
const ownerOnly = requireStaff((a) => a.owner);

router.get('/loadscreen', wrap(async (_req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Cache-Control', 'no-cache');
  res.json(await publicSettings());
}));

router.get('/staff/loadscreen', ownerOnly, wrap(async (_req, res) => {
  const row = await db.one("SELECT updated_by, updated_at FROM site_settings WHERE name = 'loadscreen'");
  res.json({ settings: await load(), updatedBy: row?.updated_by || null, updatedAt: row?.updated_at || null, limits: MAX });
}));

router.put('/staff/loadscreen', ownerOnly, wrap(async (req, res) => {
  const s = clean(req.body || {});
  if (s.background.mode === 'video' && !s.background.video) throw new HttpError(422, 'Video modunda bir video yükle.');
  if (s.background.mode === 'images' && !s.background.images.length) throw new HttpError(422, 'En az bir arka plan fotoğrafı olmalı.');
  await save(s, req.user.name);
  audit(req.user, 'loadscreen.save', 'update', null, 'Giriş ekranı', `${s.background.mode === 'video' ? 'video' : `${s.background.images.length} fotoğraf`}, müzik ${s.music.on ? 'açık' : 'kapalı'}`);
  // Kullanilmayan eski dosyalari temizle.
  const used = new Set([s.music.url, s.music.cover, s.background.video, ...s.background.images, ...s.music.library.flatMap((x) => [x.url, x.cover])].filter(Boolean).map((u) => path.basename(u)));
  for (const f of fs.readdirSync(DIR)) if (!used.has(f) && Date.now() - fs.statSync(path.join(DIR, f)).mtimeMs > 6 * 3600_000) fs.unlinkSync(path.join(DIR, f));
  res.json({ ok: true });
}));

// Medya yukleme: ham dosya govdesi (JSON degil), Content-Type turu belirler. Sadece sahipler, ayni siteden.
const media = express.Router();
media.post('/', (req, res, next) => {
  if (!req.user?.access?.owner) return next(new HttpError(403, 'Bu bölüm için yetkin yok.'));
  const origin = req.headers.origin;
  try { if (origin && new URL(origin).host !== req.headers.host) return next(new HttpError(403, 'Geçersiz istek kaynağı.')); } catch { return next(new HttpError(403, 'Geçersiz istek kaynağı.')); }
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!TYPES[type]) return next(new HttpError(415, 'Desteklenmeyen dosya türü. Müzik: MP3/OGG/WAV, fotoğraf: WEBP/JPG/PNG, video: MP4/WEBM.'));
  next();
}, express.raw({ type: () => true, limit: `${MAX.video}mb` }), (req, res, next) => {
  try {
    const type = String(req.headers['content-type']).split(';')[0].trim().toLowerCase();
    const [ext, kind] = TYPES[type];
    if (!req.body?.length) throw new HttpError(422, 'Dosya boş.');
    if (req.body.length > MAX[kind] * 1024 * 1024) throw new HttpError(413, `Dosya çok büyük (en fazla ${MAX[kind]} MB).`);
    fs.mkdirSync(DIR, { recursive: true });
    const name = crypto.randomBytes(8).toString('hex') + ext;
    fs.writeFileSync(path.join(DIR, name), req.body);
    res.json({ ok: true, url: `/uploads/loading/${name}`, kind, size: req.body.length });
  } catch (e) { next(e); }
});

module.exports = { router, media };
