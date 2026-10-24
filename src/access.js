// Panel erisimi: Discord rolleri + sahiplerin elle verdigi izin.
//  - Sahipler (OWNER_IDS): her sey + "Yetkiler" sayfasi.
//  - Varsayilan: en yuksek rolu ROLE_STAFF_FLOOR (Staff) ve ustu olan panele girer.
//  - Yetkiler sayfasinda yesil/kirmizi yapilan kisi icin varsayilan yerine o gecerli (panel_access).
const config = require('./config');
const db = require('./db');
const discord = require('./discord');

let rolesCache = { at: 0, list: [] };
async function guildRoles() {
  if (Date.now() - rolesCache.at < 5 * 60_000 && rolesCache.list.length) return rolesCache.list;
  const list = await discord.api(`/guilds/${config.discord.guildId}/roles`);
  rolesCache = { at: Date.now(), list };
  return list;
}

let membersCache = { at: 0, list: [] };
async function guildMembers() {
  if (Date.now() - membersCache.at < 60_000 && membersCache.list.length) return membersCache.list;
  const out = [];
  let after = '0';
  for (;;) {
    const page = await discord.api(`/guilds/${config.discord.guildId}/members?limit=1000&after=${after}`);
    out.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].user.id;
  }
  membersCache = { at: Date.now(), list: out };
  return out;
}

const isOwner = (id) => config.owners.includes(id);

// Rolune gore varsayilan: Staff ve ustu mu?
function staffByRole(memberRoles, roles) {
  const pos = new Map(roles.map((r) => [r.id, r.position]));
  const floor = pos.get(config.roles.staffFloor);
  if (floor == null) return false;
  return memberRoles.some((id) => (pos.get(id) ?? -1) >= floor);
}

async function overrides(ids) {
  if (!ids.length) return new Map();
  const rows = await db.q('SELECT discord_id, allowed FROM panel_access WHERE discord_id IN (?)', [ids]);
  return new Map(rows.map((r) => [r.discord_id, !!r.allowed]));
}

// Sekme rolleri (Yetkiler sayfasinin ustundeki Whitelist/LSPD/BCSO/EMS/Destek/Oyuncular). Birim sekmeleri
// review'a, digerleri FLAG_TABS'taki alana (config.roles.<alan> + access.<alan>) karsilik gelir.
// Sayfadan kaydedilen liste .env'dekinin yerine gecer; discord.accessFromMember config.roles'u okudugu icin oraya yazilir.
const FLAG_TABS = { destek: 'support', oyuncular: 'players' };
const TABS = [...Object.keys(config.roles.review), ...Object.keys(FLAG_TABS)];
const tabRoles = (t) => (FLAG_TABS[t] ? config.roles[FLAG_TABS[t]] : config.roles.review[t]);
// Varsayilan: .env'deki sekme rolleri + yonetim rolleri (ROLE_ADMIN).
const ENV_TABS = Object.fromEntries(TABS.map((t) => [t, [...new Set([...config.roles.admin, ...(tabRoles(t) || [])])]]));
const custom = new Set();

function setTabRoles(t, ids) {
  if (FLAG_TABS[t]) config.roles[FLAG_TABS[t]] = ids;
  else config.roles.review[t] = ids;
}

async function loadTabRoles() {
  const rows = await db.q('SELECT tab, roles FROM panel_tab_roles');
  custom.clear();
  for (const t of TABS) setTabRoles(t, ENV_TABS[t]);
  for (const r of rows) {
    if (!TABS.includes(r.tab)) continue;
    setTabRoles(r.tab, typeof r.roles === 'string' ? JSON.parse(r.roles) : r.roles);
    custom.add(r.tab);
  }
}

async function deptOverrides(ids) {
  const out = new Map();
  if (!ids.length) return out;
  const rows = await db.q('SELECT discord_id, dept, allowed FROM panel_dept_access WHERE discord_id IN (?)', [ids]);
  for (const r of rows) {
    if (!out.has(r.discord_id)) out.set(r.discord_id, {});
    out.get(r.discord_id)[r.dept] = !!r.allowed;
  }
  return out;
}

// Rolden gelen sekmeler + kisiye ozel istisnalar.
function applyTabs(base, ov = {}) {
  const out = { review: Object.keys(config.roles.review).filter((d) => ov[d] ?? base.review.includes(d)) };
  for (const [t, key] of Object.entries(FLAG_TABS)) out[key] = ov[t] ?? !!base[key];
  return out;
}
const tabOn = (t, a) => (FLAG_TABS[t] ? !!a[FLAG_TABS[t]] : a.review.includes(t));

async function computeAccess(member) {
  const base = discord.accessFromMember(member);
  if (!member) return { ...base, owner: false, panel: false };
  const id = member.user.id;
  const owner = isOwner(id);
  const tabs = applyTabs(base, (await deptOverrides([id])).get(id));
  // Sekmesi olan (or. EMS rolu) Staff altinda da olsa paneli varsayilan olarak gorur.
  const def = staffByRole(member.roles || [], await guildRoles()) || TABS.some((t) => tabOn(t, tabs));
  const ov = (await overrides([id])).get(id);
  const panel = owner || (ov ?? def);

  let { admin } = base;
  // Guncellemeler, Kurallar ve Giris Ekrani sekmeleri: yalnizca sahipler (OWNER_IDS).
  let updates = owner;
  let { support, review, players } = tabs;
  // Sahipler her seyi gorur: tum sekmeler, Guncellemeler/Kurallar, Yetkiler.
  if (owner) { admin = true; support = true; players = true; updates = true; review = Object.keys(config.roles.review); }
  if (!panel) {
    admin = false; support = false; players = false; review = []; updates = false;
  } else if (!admin && !support && !players && !updates && !review.length) {
    // Yesile alinan ama sekme rolu olmayan yetkili en azindan destegi gorur.
    support = true;
  }
  const wl = (member.roles || []).some((r) => config.roles.whitelist.includes(r));
  return { ...base, owner, panel, admin, support, players, review, updates, whitelisted: wl || panel };
}

module.exports = { computeAccess, guildRoles, guildMembers, staffByRole, overrides, deptOverrides, applyTabs, tabOn, isOwner, TABS, tabRoles, setTabRoles, loadTabRoles, isCustom: (t) => custom.has(t) };
