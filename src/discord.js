// Discord: OAuth2 (kullanicinin kim oldugu) + bot token (sunucudaki rolleri).
// Roller OAuth'tan degil bottan okunur; kullanici kendi rolunu sahteleyemez.
const config = require('./config');

const API = 'https://discord.com/api/v10';

async function api(path, { method = 'GET', body, bot = true, token } = {}) {
  const headers = { Authorization: bot ? `Bot ${config.discord.botToken}` : `Bearer ${token}` };
  if (body) headers['Content-Type'] = 'application/json';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 429) {
      const wait = Number((await res.json().catch(() => ({}))).retry_after || 1);
      await new Promise((r) => setTimeout(r, Math.min(wait, 5) * 1000));
      continue;
    }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(`Discord ${method} ${path} -> ${res.status} ${data?.message || ''}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }
  throw new Error('Discord hiz siniri');
}

function authorizeUrl(state) {
  const p = new URLSearchParams({
    client_id: config.discord.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'identify',
    state,
    prompt: 'none',
  });
  return `https://discord.com/oauth2/authorize?${p}`;
}

async function exchangeCode(code) {
  const res = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.discord.clientId,
      client_secret: config.discord.clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) throw new Error(`OAuth token alinamadi: ${res.status} ${data?.error_description || data?.error || ''}`);
  return data.access_token;
}

const getOAuthUser = (token) => api('/users/@me', { bot: false, token });

// Sunucuda degilse null.
async function getMember(userId) {
  try {
    return await api(`/guilds/${config.discord.guildId}/members/${userId}`);
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

const has = (roles, list) => list.some((id) => roles.includes(id));

// Uyenin rollerinden sitedeki yetkiler cikarilir.
function accessFromMember(member) {
  if (!member) return { inGuild: false, whitelisted: false, blacklisted: false, admin: false, support: false, updates: false, review: [], roles: [] };
  const roles = member.roles || [];
  const r = config.roles;
  const admin = has(roles, r.admin);
  // Guncellemeler sekmesi role degil kisiye bagli (UPDATES_EDITORS).
  const updates = config.updatesEditors.includes(member.user?.id);
  // Sekmeler sadece sekme rollerine bakar; yonetim rolleri varsayilan listeye eklenir (access.js),
  // boylece Yetkiler sayfasindan onlar da kapatilabilir.
  const review = Object.keys(r.review).filter((d) => has(roles, r.review[d]));
  const support = has(roles, r.support);
  const players = has(roles, r.players);
  const staff = admin || support || updates || review.length > 0;
  return {
    inGuild: true,
    blacklisted: has(roles, r.blacklist),
    // Yetkililerin whitelist rolu olmasa da girebilmesi icin staff da sayilir.
    whitelisted: staff || has(roles, r.whitelist),
    admin,
    support,
    players,
    updates,
    review,
    nick: member.nick || null,
    roles,
  };
}

async function dm(userId, content) {
  try {
    const ch = await api('/users/@me/channels', { method: 'POST', body: { recipient_id: userId } });
    await api(`/channels/${ch.id}/messages`, { method: 'POST', body: { content } });
    return true;
  } catch (e) {
    console.warn('[discord] DM gonderilemedi', userId, e.message);
    return false;
  }
}

// Rolu verir, 4 sn sonra uyede gercekten duruyor mu bakar (baska bir bot geri almis olabilir).
// { ok, error } doner; ok=false ise sebebi error'da.
async function addRole(userId, roleId, reason) {
  if (!roleId) return { ok: false, error: 'rol id tanimli degil' };
  try {
    await api(`/guilds/${config.discord.guildId}/members/${userId}/roles/${roleId}`, { method: 'PUT' });
  } catch (e) {
    console.warn('[discord] rol verilemedi', userId, roleId, reason, e.message);
    return { ok: false, error: e.message };
  }
  await new Promise((r) => setTimeout(r, 4000));
  try {
    const m = await getMember(userId);
    if (!m) return { ok: false, error: 'oyuncu sunucuda degil' };
    if (!m.roles.includes(roleId)) {
      console.warn('[discord] rol verildi ama uyede yok (baska bir bot geri almis olabilir)', userId, roleId);
      return { ok: false, error: 'rol verildi ama birkaç saniye içinde geri alınmış (başka bir bot olabilir)' };
    }
  } catch (e) {
    return { ok: true, error: `dogrulanamadi: ${e.message}` };
  }
  return { ok: true };
}

// Rolu geri alir (yoksa sorun degil).
async function removeRole(userId, roleId, reason) {
  if (!roleId) return;
  try {
    await api(`/guilds/${config.discord.guildId}/members/${userId}/roles/${roleId}`, { method: 'DELETE' });
  } catch (e) {
    if (e.status !== 404) console.warn('[discord] rol geri alinamadi', userId, roleId, reason, e.message);
  }
}

async function webhook(url, payload) {
  if (!url) return;
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!res.ok) console.warn('[discord] webhook', res.status);
  } catch (e) {
    console.warn('[discord] webhook', e.message);
  }
}

const avatarUrl = (id, avatar) =>
  avatar ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.${avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
    : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(id) >> 22n) % 6}.png`;

module.exports = { authorizeUrl, exchangeCode, getOAuthUser, getMember, accessFromMember, dm, addRole, removeRole, webhook, avatarUrl, api };
