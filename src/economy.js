// Ekonomi ozeti: oyundaki toplam para, en zenginler, mesleklere gore dagilim ve anormal artis uyarisi.
// Karsilastirma icin her saat butun karakterlerin parasi deniav_web.economy_snapshots'a yazilir (14 gun tutulur).
const db = require('./db');
const game = require('./game');

const ALERT_ABS = Number(process.env.ECONOMY_ALERT || 250000); // 24 saatte bu kadar artis uyari
const ALERT_RATIO = 5; // ya da en az 50.000 artisla 5 kat

async function snapshot() {
  try {
    const chars = await game.allCharacters();
    if (!chars.length) return;
    await db.q('INSERT INTO economy_snapshots (citizenid, cash, bank) VALUES ?', [chars.map((c) => [c.citizenid, c.cash, c.bank])]);
    await db.q('DELETE FROM economy_snapshots WHERE taken_at < UTC_TIMESTAMP() - INTERVAL 14 DAY');
  } catch (e) {
    console.warn('[ekonomi] kayit alinamadi', e.message);
  }
}

function start() {
  snapshot();
  setInterval(snapshot, 60 * 60_000).unref();
}

async function summary() {
  const chars = await game.allCharacters();
  const total = (c) => c.cash + c.bank;
  // Her karakterin 20-28 saat onceki en yeni kaydi.
  const prev = await db.q(
    `SELECT s.citizenid, s.cash + s.bank AS total, s.taken_at FROM economy_snapshots s
     JOIN (SELECT citizenid, MAX(taken_at) AS t FROM economy_snapshots
           WHERE taken_at <= UTC_TIMESTAMP() - INTERVAL 20 HOUR AND taken_at >= UTC_TIMESTAMP() - INTERVAL 48 HOUR GROUP BY citizenid) m
       ON m.citizenid = s.citizenid AND m.t = s.taken_at`);
  const before = new Map(prev.map((r) => [r.citizenid, Number(r.total)]));
  const sum = chars.reduce((a, c) => a + total(c), 0);
  const cash = chars.reduce((a, c) => a + c.cash, 0);
  const bank = chars.reduce((a, c) => a + c.bank, 0);

  const byJob = new Map();
  for (const c of chars) {
    const k = c.job || 'İşsiz';
    const j = byJob.get(k) || { job: k, count: 0, total: 0 };
    j.count += 1;
    j.total += total(c);
    byJob.set(k, j);
  }

  const alerts = [];
  for (const c of chars) {
    if (!before.has(c.citizenid)) continue;
    const was = before.get(c.citizenid);
    const diff = total(c) - was;
    if (diff >= ALERT_ABS || (diff >= 50000 && was > 0 && total(c) / was >= ALERT_RATIO)) {
      alerts.push({ citizenid: c.citizenid, name: c.name, before: was, now: total(c), diff });
    }
  }
  const comparable = chars.filter((c) => before.has(c.citizenid));
  const change24 = before.size ? comparable.reduce((a, c) => a + total(c), 0) - comparable.reduce((a, c) => a + before.get(c.citizenid), 0) : null;

  return {
    count: chars.length, total: sum, cash, bank, average: chars.length ? Math.round(sum / chars.length) : 0,
    change24, alertLimit: ALERT_ABS,
    top: chars.slice().sort((a, b) => total(b) - total(a)).slice(0, 10)
      .map((c) => ({ citizenid: c.citizenid, name: c.name, job: c.job, cash: c.cash, bank: c.bank, total: total(c) })),
    byJob: [...byJob.values()].sort((a, b) => b.total - a.total),
    alerts: alerts.sort((a, b) => b.diff - a.diff),
  };
}

module.exports = { start, summary };
