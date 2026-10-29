// Canli harita: DeniaV-weblink resource'u her 3 saniyede oyuncu konumlarini buraya yollar.
// Sadece bu makineden (Apache'den gecmeyen) ve WEBLINK_KEY ile gelen istek kabul edilir; konumlar bellekte durur.
const crypto = require('crypto');
const express = require('express');
const config = require('./config');

const router = express.Router();
let latest = { at: 0, players: [] };

const keyOk = (got) => {
  const want = Buffer.from(config.weblinkKey || '');
  const have = Buffer.from(String(got || ''));
  return want.length > 0 && want.length === have.length && crypto.timingSafeEqual(want, have);
};

const fromGame = (req) => {
  const local = req.socket.remoteAddress === '127.0.0.1' || req.socket.remoteAddress === '::1' || req.socket.remoteAddress === '::ffff:127.0.0.1';
  return local && !req.headers['x-forwarded-for'] && keyOk(req.headers['x-weblink-key']);
};

router.post('/positions', (req, res) => {
  if (!fromGame(req)) return res.status(403).json({ error: 'Yetkisiz.' });
  const list = Array.isArray(req.body?.players) ? req.body.players : [];
  latest = {
    at: Date.now(),
    players: list.slice(0, 256).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)).map((p) => ({
      id: Number(p.id) || 0,
      name: String(p.name || '').slice(0, 64),
      discord: /^\d{17,20}$/.test(p.discord || '') ? p.discord : null,
      license: typeof p.license === 'string' ? p.license.slice(0, 80) : null,
      cid: typeof p.cid === 'string' ? p.cid.slice(0, 16) : null,
      char: typeof p.char === 'string' ? p.char.slice(0, 64) : null,
      job: typeof p.job === 'string' ? p.job.slice(0, 48) : null,
      jobName: typeof p.jobName === 'string' ? p.jobName.slice(0, 32) : null,
      jobType: typeof p.jobType === 'string' ? p.jobType.slice(0, 32) : null,
      duty: !!p.duty,
      car: !!p.car,
      x: p.x, y: p.y, h: Number(p.h) || 0,
    })),
  };
  res.json({ ok: true });
});

// 15 saniyedir veri gelmediyse sunucu kapali ya da resource durmus sayilir.
const positions = () => (Date.now() - latest.at < 15_000 ? latest : { at: latest.at, players: [], stale: true });

// ── Izle: yetkili panelinde bir oyuncunun oyun ekrani ──
// Panel izlenen oyuncuyu buraya bildirir; DeniaV-weblink (izle.lua) saniyede bir listeyi sorar,
// screenshot-basic ile o oyuncunun ekranindan kare alip /frame'e yollar. Kareler sadece bellekte durur.
const WATCH_TTL = 8000;
const watches = new Map(); // oyun ici id -> son istek zamani
const frames = new Map(); // oyun ici id -> { at, buf }
const waiters = new Map(); // oyun ici id -> Set<fn>: yeni kare bekleyen paneller

router.get('/watch', (req, res) => {
  if (!fromGame(req)) return res.status(403).json({ error: 'Yetkisiz.' });
  const now = Date.now();
  for (const [id, t] of watches) if (now - t > WATCH_TTL) { watches.delete(id); frames.delete(id); }
  res.json({ ids: [...watches.keys()] });
});

router.post('/frame', (req, res) => {
  if (!fromGame(req)) return res.status(403).json({ error: 'Yetkisiz.' });
  const id = Number(req.body?.id);
  if (!watches.has(id)) return res.json({ ok: false });
  const m = /^data:image\/jpe?g;base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.image || ''));
  const buf = m && Buffer.from(m[1], 'base64');
  if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8) return res.status(400).json({ error: 'Kare bozuk.' });
  frames.set(id, { at: Date.now(), buf });
  for (const fn of waiters.get(id) || []) fn();
  res.json({ ok: true });
});

const { HttpError, requireStaff, sameOrigin, wrap } = require('./util');
const { audit } = require('./events');

const watch = express.Router();
watch.use(requireStaff((a) => a.players), sameOrigin);

// Karakter kimligi -> su an oyundaki oyuncu (yeniden baglanirsa oyun ici id degisir, cid degismez).
const onlineByCid = (cid) => {
  const p = positions().players.find((x) => x.cid === String(cid));
  if (!p) throw new HttpError(404, 'Oyuncu şu an oyunda değil.');
  return p;
};

// Izlemeyi baslat. Ayni yetkili ayni karakteri 10 dk icinde tekrar acarsa kayda bir daha yazilmaz.
const audited = new Map();
const auditOnce = (user, key, fn) => {
  const k = `${user.id}:${key}`;
  if (Date.now() - (audited.get(k) || 0) > 600_000) { audited.set(k, Date.now()); fn(); }
};

// Izle sayfasi (herkesin kucuk ekrani) acildi: kucuk ekranlar tek tek degil, bir kez kayda yazilir.
watch.post('/onizleme', (req, res) => {
  const n = positions().players.filter((p) => p.cid).length;
  auditOnce(req.user, '*', () => audit(req.user, 'player.watchall', 'player', null, `Oyundaki herkesin ekranı (${n} oyuncu)`));
  res.json({ ok: true });
});

// Kucuk ekran ya da izleme sayfasi kapandi: kare almayi hemen durdur (beklemeden).
watch.post('/:cid/stop', (req, res) => {
  const p = positions().players.find((x) => x.cid === String(req.params.cid));
  if (p) { watches.delete(p.id); frames.delete(p.id); }
  res.json({ ok: true });
});

watch.post('/:cid', wrap(async (req, res) => {
  const p = onlineByCid(req.params.cid);
  watches.set(p.id, Date.now());
  if (req.query.preview) return res.json({ id: p.id, cid: p.cid });
  auditOnce(req.user, p.cid, () => audit(req.user, 'player.watch', 'player', p.cid, `${p.char || p.name} (ID ${p.id})`));
  res.json({ id: p.id, cid: p.cid, char: p.char || p.name, name: p.name, job: p.job });
}));

// Siradaki kare: ?after=<son karenin zamani>. Yeni kare yoksa en fazla 5 sn bekler (204).
// Her istek izlemeyi canli tutar; sayfa kapaninca 8 sn icinde kare alma durur.
watch.get('/:cid/frame', wrap(async (req, res) => {
  const p = onlineByCid(req.params.cid);
  if (!watches.has(p.id)) throw new HttpError(409, 'İzleme başlatılmadı.');
  watches.set(p.id, Date.now());
  const after = Number(req.query.after) || 0;
  const send = () => {
    const f = frames.get(p.id);
    if (!f || f.at <= after) return false;
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Frame-At': String(f.at) }).send(f.buf);
    return true;
  };
  if (send()) return;
  const set = waiters.get(p.id) || new Set();
  waiters.set(p.id, set);
  const done = () => {
    clearTimeout(timer);
    set.delete(fn);
    if (!set.size) waiters.delete(p.id);
  };
  const fn = () => { done(); if (!res.headersSent) send(); };
  const timer = setTimeout(() => { done(); if (!res.headersSent) res.status(204).end(); }, 5000);
  set.add(fn);
  req.on('close', done);
}));

module.exports = { router, positions, watch };
