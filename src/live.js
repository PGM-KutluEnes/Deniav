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
// Panel izlenen oyuncuyu buraya bildirir; DeniaV-weblink (izle.lua) saniyede bir listeyi sorar, oyuncunun
// oyunu ekrandan kucuk kareler alip /frame'e yollar. Kareler sadece bellekte durur (oyuncu basina son 4 kare).
// Sabit 15 kare/sn (31.10).
// 31.10 (2): oyuncunun oyunu kareleri DOGRUDAN buraya yollar (/kare/<token>/<no>, https). Eskiden oyun
// sunucusundan geciyordu: NUI'den http adrese gonderim tarayicida engelleniyordu, net event ile gonderim
// de FiveGuard SafeEvents'e takilip ban yediriyordu. Token'i burada uretilir, DeniaV-weblink /watch'tan
// alip oyuncuya verir; tahmin edilemez ve izleme bitince silinir.
const WATCH_TTL = 8000;
const KEEP = 4;
const watches = new Map(); // oyun ici id -> { at: son istek, fullAt: buyuk ekranin son istegi }
const frames = new Map(); // oyun ici id -> [{ seq, at, buf }] (eskiden yeniye)
const waiters = new Map(); // oyun ici id -> Set<fn>: yeni kare bekleyen paneller
const seqs = new Map(); // oyun ici id -> son karenin sira no'su (izleme yeniden baslasa da geri gitmez)
const tokens = new Map(); // oyun ici id -> { token, start, lastAt, lastNo }

const touch = (id, full) => {
  const w = watches.get(id) || { at: 0, fullAt: 0 };
  w.at = Date.now();
  if (full) w.fullAt = w.at;
  watches.set(id, w);
  if (!tokens.has(id)) tokens.set(id, { token: crypto.randomBytes(16).toString('hex'), start: Date.now(), lastAt: 0, lastNo: 0 });
};
const unwatch = (id) => { watches.delete(id); frames.delete(id); tokens.delete(id); };

router.get('/watch', (req, res) => {
  if (!fromGame(req)) return res.status(403).json({ error: 'Yetkisiz.' });
  const now = Date.now();
  for (const [id, w] of watches) if (now - w.at > WATCH_TTL) unwatch(id);
  const tok = {};
  const stale = [];
  for (const [id, t] of tokens) {
    tok[id] = t.token;
    // 5 sn'dir dogrudan kare gelmiyorsa sunucu screenshot-basic yedegini kullanir
    if (now - Math.max(t.lastAt, t.start) > 5000) stale.push(id);
  }
  res.json({ ids: [...watches.keys()], fast: [...watches].filter(([, w]) => now - w.fullAt < WATCH_TTL).map(([id]) => id), tokens: tok, stale });
});

const addFrame = (id, buf) => {
  const list = frames.get(id) || [];
  const seq = (seqs.get(id) || 0) + 1;
  seqs.set(id, seq);
  list.push({ seq, at: Date.now(), buf });
  if (list.length > KEEP) list.shift();
  frames.set(id, list);
  for (const fn of [...(waiters.get(id) || [])]) fn();
};
const decode = (dataUrl) => {
  const m = /^data:image\/jpe?g;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  const buf = m && Buffer.from(m[1], 'base64');
  return buf && buf[0] === 0xff && buf[1] === 0xd8 ? buf : null;
};

// Yedek: oyun sunucusunun screenshot-basic ile aldigi kare (DeniaV-weblink izle.lua).
router.post('/frame', (req, res) => {
  if (!fromGame(req)) return res.status(403).json({ error: 'Yetkisiz.' });
  const id = Number(req.body?.id);
  if (!watches.has(id)) return res.json({ ok: false });
  const buf = decode(req.body?.image);
  if (!buf) return res.status(400).json({ error: 'Kare bozuk.' });
  addFrame(id, buf);
  res.json({ ok: true });
});

// Oyuncunun oyunundan dogrudan gelen kare (DeniaV-weblink ui/izle.html). Govde duz yazi "data:image/jpeg;base64,...".
// Istek NUI sayfasindan (https://cfx-nui-DeniaV-weblink) geliyor: CORS izni gerekiyor, cerez/oturum yok.
const byToken = (token) => {
  for (const [id, t] of tokens) if (t.token === token) return [id, t];
  return [];
};
const cors = (res) => res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' });
router.options(['/kare/:token/:no', '/izle-rapor/:token'], (_req, res) => cors(res).status(204).end());
router.post('/kare/:token/:no', express.text({ type: () => true, limit: '1500kb' }), (req, res) => {
  cors(res);
  const [id, t] = byToken(String(req.params.token));
  if (!t || !watches.has(id)) return res.status(403).end();
  const no = Number(req.params.no) || 0;
  if (no <= t.lastNo) return res.status(204).end(); // gec gelen eski kare
  const buf = decode(req.body);
  if (!buf) return res.status(400).end();
  t.lastNo = no;
  t.lastAt = Date.now();
  addFrame(id, buf);
  res.status(204).end();
});
// Teshis mesajlari (ilk kare gitti, yol dolu...): pm2 loguna yazilir.
router.post('/izle-rapor/:token', express.text({ type: () => true, limit: '4kb' }), (req, res) => {
  cors(res);
  const [id] = byToken(String(req.params.token));
  if (id == null) return res.status(403).end();
  const p = positions().players.find((x) => x.id === id);
  console.log(`[izle] ${p?.name || '?'} (ID ${id}): ${String(req.body || '').slice(0, 300)}`);
  res.status(204).end();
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
  if (p) unwatch(p.id);
  res.json({ ok: true });
});

watch.post('/:cid', wrap(async (req, res) => {
  const p = onlineByCid(req.params.cid);
  touch(p.id, !req.query.preview);
  if (req.query.preview) return res.json({ id: p.id, cid: p.cid });
  auditOnce(req.user, p.cid, () => audit(req.user, 'player.watch', 'player', p.cid, `${p.char || p.name} (ID ${p.id})`));
  res.json({ id: p.id, cid: p.cid, char: p.char || p.name, name: p.name, job: p.job });
}));

// Kare: ?seq=<sira no> o kareyi (ya da ondan sonraki ilk kareyi) verir, 0 = en son kare. Henuz gelmediyse
// en fazla 5 sn bekler (204). Panel ayni anda iki sonraki kareyi ister, boylece kareler arasinda gidis-donus
// beklenmez. Istenen kare cok eskide kaldiysa en son kare gelir. ?full=1 buyuk ekran (hizli mod).
// Her istek izlemeyi canli tutar; sayfa kapaninca 8 sn icinde kare alma durur.
watch.get('/:cid/frame', wrap(async (req, res) => {
  const p = onlineByCid(req.params.cid);
  if (!watches.has(p.id)) throw new HttpError(409, 'İzleme başlatılmadı.');
  touch(p.id, !!req.query.full);
  const want = Number(req.query.seq) || 0;
  const send = () => {
    const list = frames.get(p.id);
    if (!list?.length) return false;
    const last = list[list.length - 1];
    const f = !want || want < list[0].seq ? last : list.find((x) => x.seq >= want);
    if (!f) return false;
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Frame-Seq': String(f.seq), 'X-Frame-At': String(f.at) }).send(f.buf);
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
  const fn = () => { if (res.headersSent || send()) done(); };
  const timer = setTimeout(() => { done(); if (!res.headersSent) res.status(204).end(); }, 5000);
  set.add(fn);
  req.on('close', done);
}));

module.exports = { router, positions, watch };
