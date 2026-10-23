// Oturum: rastgele kimlik cerezde, gerisi veritabaninda. Roller birkac dakikada
// bir bottan tazelenir; whitelist rolu alinan oyuncunun oturumu kendiliginden duser.
const crypto = require('crypto');
const express = require('express');
const config = require('./config');
const db = require('./db');
const discord = require('./discord');
const { computeAccess } = require('./access');

const COOKIE = 'dv_sid';
const STATE_COOKIE = 'dv_state';
const SESSION_DAYS = 14;
const ACCESS_TTL_MS = 3 * 60 * 1000;

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setCookie(res, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (config.cookieSecure) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...[].concat(prev), parts.join('; ')]);
}

const sign = (v) => crypto.createHmac('sha256', config.sessionSecret || 'deniav').update(v).digest('hex').slice(0, 32);

// Sadece site ici yol: acik yonlendirme olmasin.
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)[\w\-/?=&.#%]*$/.test(n) ? n : '/');

function toUser(row, access) {
  return {
    id: row.discord_id,
    username: row.username,
    name: access.nick || row.display_name || row.username,
    avatar: discord.avatarUrl(row.discord_id, row.avatar),
    access,
  };
}

async function createSession(res, discordId, access) {
  const id = crypto.randomBytes(32).toString('hex');
  await db.q(
    'INSERT INTO sessions (id, discord_id, access, access_at, expires_at) VALUES (?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL ? DAY)',
    [id, discordId, JSON.stringify(access), SESSION_DAYS],
  );
  setCookie(res, COOKIE, id, SESSION_DAYS * 86400);
}

async function loadUser(req, res, next) {
  req.user = null;
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return next();
  try {
    const row = await db.one(
      `SELECT s.id, s.access, s.access_at, u.* FROM sessions s JOIN users u ON u.discord_id = s.discord_id
       WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP()`, [sid]);
    if (!row) return next();
    let access = typeof row.access === 'string' ? JSON.parse(row.access) : row.access;
    if (Date.now() - new Date(row.access_at).getTime() > ACCESS_TTL_MS) {
      try {
        access = await computeAccess(await discord.getMember(row.discord_id));
        await db.q('UPDATE sessions SET access = ?, access_at = UTC_TIMESTAMP() WHERE id = ?', [JSON.stringify(access), sid]);
      } catch (e) {
        // Discord'a ulasilamadiysa eski yetkilerle devam; bir sonraki istekte tekrar denenir.
        console.warn('[auth] rol tazelenemedi', e.message);
      }
    }
    // Whitelist'i olmayan da oturumda kalir (sadece whitelist basvurusu yapabilir); sunucudan cikan / kara listedeki duser.
    if (!access.inGuild || access.blacklisted) {
      await db.q('DELETE FROM sessions WHERE id = ?', [sid]);
      setCookie(res, COOKIE, '', 0);
      return next();
    }
    req.user = toUser(row, access);
    req.sid = sid;
  } catch (e) {
    console.error('[auth]', e);
  }
  next();
}

// Kapi: neden giremedigini ana sayfadaki bildirim soyler.
function gate(access) {
  if (!access.inGuild) return 'sunucu-yok';
  if (access.blacklisted) return 'engelli';
  return null;
}

async function finishLogin(res, user, next) {
  const access = await computeAccess(await discord.getMember(user.id));
  const deny = gate(access);
  if (deny) return res.redirect(`/?giris=${deny}`);
  await db.q(
    `INSERT INTO users (discord_id, username, display_name, avatar) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE username = VALUES(username), display_name = VALUES(display_name), avatar = VALUES(avatar), last_login = UTC_TIMESTAMP()`,
    [user.id, user.username, user.global_name || null, user.avatar || null],
  );
  await createSession(res, user.id, access);
  // Whitelist'i yoksa dogrudan whitelist basvurusuna.
  res.redirect(access.whitelisted ? safeNext(next) : '/basvuru/whitelist');
}

const router = express.Router();

router.get('/login', (req, res) => {
  if (config.missingOAuth().length) {
    console.warn('[auth] eksik .env degerleri:', config.missingOAuth().join(', '));
    return res.redirect('/?giris=ayar-eksik');
  }
  const nonce = crypto.randomBytes(16).toString('hex');
  const next = safeNext(req.query.next);
  setCookie(res, STATE_COOKIE, `${nonce}|${next}`, 600);
  res.redirect(discord.authorizeUrl(`${nonce}.${sign(nonce)}`));
});

router.get('/callback', async (req, res) => {
  const [nonce, next] = (parseCookies(req.headers.cookie)[STATE_COOKIE] || '').split('|');
  setCookie(res, STATE_COOKIE, '', 0);
  const { code, state, error } = req.query;
  if (error) return res.redirect('/?giris=iptal');
  if (!code || !nonce || state !== `${nonce}.${sign(nonce)}`) return res.redirect('/?giris=hata');
  try {
    const token = await discord.exchangeCode(String(code));
    const user = await discord.getOAuthUser(token);
    await finishLogin(res, user, next);
  } catch (e) {
    console.error('[auth] callback', e.message);
    res.redirect('/?giris=hata');
  }
});

// Yerel test girisi: OAuth olmadan, ama rol kontrolu yine gercek bottan.
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
// Apache uzerinden gelen istek de 127.0.0.1'den gorunur; vekil basligi varsa disaridandir.
const devAllowed = (req) => config.devLogin && isLocal(req) && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-host'];

router.get('/dev', async (req, res) => {
  const id = String(req.query.id || config.devLoginId);
  if (!devAllowed(req) || !/^\d{17,20}$/.test(id)) return res.status(404).end();
  try {
    const u = await discord.api(`/users/${id}`);
    await finishLogin(res, u, req.query.next);
  } catch (e) {
    res.status(500).send(e.message);
  }
});

router.post('/logout', async (req, res) => {
  if (req.sid) await db.q('DELETE FROM sessions WHERE id = ?', [req.sid]);
  setCookie(res, COOKIE, '', 0);
  res.json({ ok: true });
});

module.exports = { router, loadUser, devAllowed };
