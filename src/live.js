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

router.post('/positions', (req, res) => {
  const local = req.socket.remoteAddress === '127.0.0.1' || req.socket.remoteAddress === '::1' || req.socket.remoteAddress === '::ffff:127.0.0.1';
  if (!local || req.headers['x-forwarded-for'] || !keyOk(req.headers['x-weblink-key'])) return res.status(403).json({ error: 'Yetkisiz.' });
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

module.exports = { router, positions };
