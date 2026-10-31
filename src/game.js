// Oyuncunun QBCore karakterleri. Discord hesabi oyuna en az bir kez DeniaV-weblink
// acikken girdiyse license'i bilinir; yoksa liste bos doner.
const db = require('./db');

const json = (v) => { try { return typeof v === 'string' ? JSON.parse(v) : v || {}; } catch { return {}; } };

async function characters(discordId) {
  try {
    const rows = await db.gq(
      `SELECT p.citizenid, p.name, p.charinfo, p.job, p.gang, p.last_updated
       FROM players p JOIN deniav_discord_links l ON l.license = p.license
       WHERE l.discord_id = ? ORDER BY p.last_updated DESC LIMIT 10`, [discordId]);
    return rows.map((r) => {
      const ci = json(r.charinfo);
      const job = json(r.job);
      const gang = json(r.gang);
      return {
        citizenid: r.citizenid,
        name: [ci.firstname, ci.lastname].filter(Boolean).join(' ') || r.name,
        job: job.label ? `${job.label}${job.grade?.name ? ` · ${job.grade.name}` : ''}` : null,
        gang: gang.name && gang.name !== 'none' ? gang.label || gang.name : null,
        lastSeen: r.last_updated,
      };
    });
  } catch (e) {
    console.warn('[game] karakterler okunamadi', e.message);
    return [];
  }
}

// Oyuncular sekmesi: butun karakterler + para + meslek. Discord'u sadece weblink eslesmesi olanlarda bilinir.
async function allCharacters() {
  const rows = await db.gq(
    `SELECT p.citizenid, p.license, p.name, p.charinfo, p.money, p.job, p.gang, p.last_updated, l.discord_id
     FROM players p LEFT JOIN deniav_discord_links l ON l.license = p.license
     ORDER BY p.last_updated DESC LIMIT 2000`);
  return rows.map((r) => {
    const ci = json(r.charinfo);
    const money = json(r.money);
    const job = json(r.job);
    const gang = json(r.gang);
    return {
      citizenid: r.citizenid,
      license: r.license,
      discordId: r.discord_id || null,
      name: [ci.firstname, ci.lastname].filter(Boolean).join(' ') || r.name,
      cash: Number(money.cash) || 0,
      bank: Number(money.bank) || 0,
      job: job.label || job.name || null,
      grade: job.grade?.name || null,
      onduty: !!job.onduty,
      gang: gang.name && gang.name !== 'none' ? gang.label || gang.name : null,
      lastSeen: r.last_updated,
    };
  });
}

// ── oyuncu detayi: esya ve arac adlari oyunun kendi dosyalarindan okunur ──
const fs = require('fs');
const path = require('path');
const RES = path.join(__dirname, '..', '..', 'resources');
const ITEM_IMG_DIR = path.join(RES, '[ox]', 'ox_inventory', 'web', 'images');
// Kiyafet esyalarinin (dvc_ust, dvc_alt...) fotograflari: DeniaV-clothing /kiyafetfoto ile cekilenler.
// Esyanin metadata.imageurl'u "nui://DeniaV-clothing/foto_inv/f/c11_382.webp" gibi; site /kiyafet/f/c11_382.webp verir.
const CLOTH_IMG_DIR = path.join(RES, '[script]', 'DeniaV-clothing', 'foto_inv');
const clothImage = (meta) => {
  const m = String(meta?.imageurl || '').match(/^nui:\/\/DeniaV-clothing\/foto_inv\/([mf])\/([a-z]\d+_\d+)\.webp$/);
  return m ? `/kiyafet/${m[1]}/${m[2]}.webp` : null;
};

// ox_inventory data/items.lua + weapons.lua: ['ad'] = { label = '...', client = { image = '...' } }
let items = null;
function itemInfo() {
  if (items) return items;
  items = {};
  for (const f of ['items.lua', 'weapons.lua']) {
    let text = '';
    try { text = fs.readFileSync(path.join(RES, '[ox]', 'ox_inventory', 'data', f), 'utf8'); } catch { continue; }
    let cur = null;
    for (const line of text.split('\n')) {
      const key = line.match(/^\s*\[['"]([^'"]+)['"]\]\s*=\s*\{/);
      if (key) { cur = key[1].toLowerCase(); items[cur] ||= {}; continue; }
      if (!cur) continue;
      const label = line.match(/^\s*label\s*=\s*['"](.+?)['"]/);
      if (label && !items[cur].label) items[cur].label = label[1];
      const image = line.match(/^\s*image\s*=\s*['"](.+?)['"]/);
      if (image && !items[cur].image) items[cur].image = image[1];
    }
  }
  return items;
}

// qb-core shared/vehicles.lua: { model = 'kanjo', name = 'Blista Kanjo', brand = 'Dinka', ... }
let vehicles = null;
function vehicleInfo() {
  if (vehicles) return vehicles;
  vehicles = {};
  let text = '';
  try { text = fs.readFileSync(path.join(RES, '[qb]', 'qb-core', 'shared', 'vehicles.lua'), 'utf8'); } catch { return vehicles; }
  for (const m of text.matchAll(/\{\s*model\s*=\s*'([^']+)'([^}]*)\}/g)) {
    const name = m[2].match(/name\s*=\s*'([^']+)'/)?.[1];
    const brand = m[2].match(/brand\s*=\s*'([^']+)'/)?.[1];
    vehicles[m[1].toLowerCase()] = [brand, name].filter(Boolean).join(' ') || null;
  }
  return vehicles;
}

const VEH_STATE = { 0: 'Dışarıda', 1: 'Garajda', 2: 'Çekilmiş' };

async function detail(citizenid) {
  const [p] = await db.gq(
    `SELECT p.citizenid, p.license, p.name, p.charinfo, p.money, p.job, p.gang, p.metadata, p.inventory, p.position, p.last_updated, l.discord_id
     FROM players p LEFT JOIN deniav_discord_links l ON l.license = p.license WHERE p.citizenid = ?`, [citizenid]);
  if (!p) return null;
  const ci = json(p.charinfo);
  const money = json(p.money);
  const job = json(p.job);
  const gang = json(p.gang);
  const meta = json(p.metadata);
  const pos = json(p.position);
  const info = itemInfo();
  const inventory = (Array.isArray(json(p.inventory)) ? json(p.inventory) : Object.values(json(p.inventory)))
    .filter((it) => it && it.name)
    .sort((a, b) => (a.slot || 0) - (b.slot || 0))
    .map((it) => {
      const def = info[String(it.name).toLowerCase()] || {};
      return { slot: it.slot, name: it.name, label: def.label || it.name, count: Number(it.count) || 1, image: def.image || `${it.name}.png`,
        src: clothImage(it.metadata), note: it.metadata?.description || null };
    });

  const vehNames = vehicleInfo();
  const vehRows = await db.gq(
    'SELECT plate, vehicle, garage, parking, state, fuel, engine, body, depotprice FROM player_vehicles WHERE citizenid = ? ORDER BY id', [citizenid]);
  const motel = await db.gq('SELECT room, label, floor_label, tenure, paid_until FROM deniav_motel_rooms WHERE owner = ?', [citizenid]).catch(() => []);
  const houses = await db.gq(
    `SELECT h.house, h.owner, h.rented, l.label, l.coords FROM player_houses h LEFT JOIN houselocations l ON l.name = h.house WHERE h.citizenid = ?`, [citizenid]).catch(() => []);
  // Ayni hesabin diger karakterleri.
  const others = await db.gq('SELECT citizenid, charinfo, last_updated FROM players WHERE license = ? AND citizenid <> ? ORDER BY last_updated DESC', [p.license, citizenid]);

  return {
    citizenid: p.citizenid,
    license: p.license,
    discordId: p.discord_id || null,
    name: [ci.firstname, ci.lastname].filter(Boolean).join(' ') || p.name,
    steamName: p.name,
    birthdate: ci.birthdate || null,
    gender: ci.gender === 1 || ci.gender === '1' ? 'Kadın' : ci.gender === 0 || ci.gender === '0' ? 'Erkek' : null,
    nationality: ci.nationality || null,
    phone: ci.phone || meta.phone?.number || null,
    account: ci.account || null,
    cash: Number(money.cash) || 0,
    bank: Number(money.bank) || 0,
    crypto: Number(money.crypto) || 0,
    job: job.label || job.name || null,
    grade: job.grade?.name || null,
    onduty: !!job.onduty,
    gang: gang.name && gang.name !== 'none' ? gang.label || gang.name : null,
    gangGrade: gang.name && gang.name !== 'none' ? gang.grade?.name || null : null,
    licences: Object.entries(meta.licences || {}).filter(([, v]) => v).map(([k]) => k),
    status: { dead: !!meta.isdead || !!meta.inlaststand, jail: Number(meta.injail) || 0, cuffed: !!meta.ishandcuffed, hunger: meta.hunger, thirst: meta.thirst, stress: meta.stress, armor: meta.armor },
    callsign: meta.callsign && meta.callsign !== 'NO CALLSIGN' ? meta.callsign : null,
    position: Number.isFinite(pos.x) ? { x: pos.x, y: pos.y } : null,
    lastSeen: p.last_updated,
    inventory,
    vehicles: vehRows.map((v) => ({
      plate: v.plate, model: v.vehicle, label: vehNames[String(v.vehicle).toLowerCase()] || v.vehicle,
      garage: v.garage || v.parking || null, state: VEH_STATE[v.state] || String(v.state),
      fuel: Math.round(Number(v.fuel) || 0), engine: Math.round((Number(v.engine) || 0) / 10), body: Math.round((Number(v.body) || 0) / 10),
      depot: Number(v.depotprice) || 0,
    })),
    houses: [
      ...houses.map((h) => ({ type: 'Ev', label: h.label || h.house, detail: h.rented ? 'Kirada' : h.owner ? 'Sahibi' : 'Anahtarı var' })),
      ...motel.map((m) => ({ type: 'Motel', label: `Oda ${m.label || m.room}`, detail: [m.floor_label, m.tenure === 'rent' ? 'Kiralık' : 'Satın alındı', m.paid_until && `${new Date(m.paid_until * 1000).toLocaleDateString('tr-TR')} tarihine kadar ödendi`].filter(Boolean).join(' · ') })),
    ],
    others: others.map((o) => { const c = json(o.charinfo); return { citizenid: o.citizenid, name: [c.firstname, c.lastname].filter(Boolean).join(' '), lastSeen: o.last_updated }; }),
  };
}

// Plaka arama (sahte plaka da). Sahibinin karakter adiyla.
async function findPlate(q) {
  const rows = await db.gq(
    `SELECT v.plate, v.fakeplate, v.vehicle, v.garage, v.parking, v.state, v.citizenid, p.charinfo
     FROM player_vehicles v LEFT JOIN players p ON p.citizenid = v.citizenid
     WHERE REPLACE(v.plate, ' ', '') LIKE ? OR REPLACE(v.fakeplate, ' ', '') LIKE ? ORDER BY v.plate LIMIT 20`,
    [`%${q.replace(/ /g, '')}%`, `%${q.replace(/ /g, '')}%`]);
  const names = vehicleInfo();
  return rows.map((v) => {
    const ci = json(v.charinfo);
    return {
      plate: v.plate, fakeplate: v.fakeplate && v.fakeplate !== 'null' ? v.fakeplate : null,
      label: names[String(v.vehicle).toLowerCase()] || v.vehicle,
      garage: v.garage || v.parking || null, state: VEH_STATE[v.state] || String(v.state),
      citizenid: v.citizenid, owner: [ci.firstname, ci.lastname].filter(Boolean).join(' ') || v.citizenid,
    };
  });
}

// tgiann-bank: karakterin hesaplarindaki son hareketler.
async function bankHistory(citizenid) {
  const rows = await db.gq(
    `SELECT h.type, h.amount, h.timestamp, h.targetIban, h.targetName, h.note, h.location, a.iban, a.type AS accType, a.name AS accName
     FROM tgiann_bank_history h JOIN tgiann_bank_accounts a ON a.id = h.accountid
     WHERE a.owner = ? OR a.iban IN (SELECT iban FROM tgiann_bank_player_accounts WHERE citizenid = ?)
     ORDER BY h.timestamp DESC, h.id DESC LIMIT 50`, [citizenid, citizenid]).catch(() => []);
  const TYPE = { deposit: 'Yatırma', withdraw: 'Çekme', transfer: 'Transfer', transfer_in: 'Gelen transfer', transfer_out: 'Giden transfer', payment: 'Ödeme', salary: 'Maaş' };
  const clean = (v) => (v && v !== 'null' ? v : null);
  const bank = rows.map((r) => ({
    type: TYPE[r.type] || r.type,
    out: ['withdraw', 'transfer_out', 'payment'].includes(r.type),
    amount: Number(r.amount) || 0,
    at: r.timestamp ? new Date(Number(r.timestamp) * 1000).toISOString() : null,
    target: clean(r.targetName) || clean(r.targetIban),
    note: clean(r.note),
    account: r.accType === 'player_main' ? 'Ana hesap' : clean(r.accName) || r.iban,
  }));
  // Yasal mesleklerden alinan paralar (DeniaV-weblink meslek.lua): "+300 Taksicilik". Bir kismi nakit
  // verildigi icin oyundaki banka gecmisinde yok; burada banka hareketleriyle tarih sirasina karisir.
  const jobs = (await db.gq(
    'SELECT job, amount, created_at FROM deniav_job_income WHERE citizenid = ? ORDER BY id DESC LIMIT 50', [citizenid]).catch(() => []))
    .map((r) => ({ type: r.job, out: false, amount: Number(r.amount) || 0, at: r.created_at ? new Date(r.created_at).toISOString() : null, target: null, note: 'Meslek kazancı', account: null }));
  return [...bank, ...jobs].sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 50);
}

// qs-police: notlar, cezalar, rozet, aranma/tehlikeli isareti.
async function policeRecord(citizenid) {
  const safe = (p) => p.catch(() => []);
  const [notes, penalties, badges, flags] = await Promise.all([
    safe(db.gq('SELECT job, title, content, sent_by, created_at FROM qs_police_player_notes WHERE identifier = ? ORDER BY id DESC LIMIT 30', [citizenid])),
    safe(db.gq('SELECT job, applied_by, total_fine, payed, total_months, charges, applied_at FROM qs_police_player_penalties WHERE identifier = ? ORDER BY id DESC LIMIT 30', [citizenid])),
    safe(db.gq('SELECT job, badge FROM qs_police_player_badges WHERE identifier = ?', [citizenid])),
    safe(db.gq('SELECT dangerous, wanted FROM qs_police_players WHERE identifier = ?', [citizenid])),
  ]);
  const charges = (v) => { const c = json(v); return (Array.isArray(c) ? c : Object.values(c)).map((x) => x?.label || x?.name || x?.title || (typeof x === 'string' ? x : null)).filter(Boolean); };
  return {
    wanted: flags[0]?.wanted === 'Y', dangerous: flags[0]?.dangerous === 'Y',
    badges: badges.map((b) => ({ job: String(b.job).toUpperCase(), badge: b.badge })),
    notes: notes.map((n) => ({ job: String(n.job || '').toUpperCase(), title: n.title, content: n.content, by: n.sent_by, at: n.created_at })),
    penalties: penalties.map((p) => ({ job: String(p.job || '').toUpperCase(), by: p.applied_by, fine: Number(p.total_fine) || 0, paid: p.payed === 'Y', months: Number(p.total_months) || 0, charges: charges(p.charges), at: p.applied_at })),
  };
}

// izzy-adminv2: banlar (license/discord ile) ve uyari sayisi (citizenid ile). Dosyalar her istekte okunur.
const IZZY = path.join(RES, '[script]', 'izzy-adminv2');
function adminRecord(citizenid, license, discordId) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(IZZY, f), 'utf8')); } catch { return null; } };
  const bans = read('bans.json');
  const warns = read('warns.json') || {};
  const ids = new Set([license, license && license.replace(/^license:/, 'license2:'), discordId && `discord:${discordId}`].filter(Boolean));
  const now = Date.now() / 1000;
  return {
    warns: Number(warns[citizenid]) || 0,
    bans: (Array.isArray(bans) ? bans : Object.values(bans || {}))
      .filter((b) => (b.identifiers || []).some((i) => ids.has(i)))
      .map((b) => ({
        reason: b.reason || null, charName: b.charName || null, name: b.name || null,
        at: Number(b.id) > 1e9 ? new Date(Number(b.id) * 1000).toISOString() : null,
        until: Number(b.expireDate) > 0 ? new Date(Number(b.expireDate) * 1000).toISOString() : null,
        permanent: Number(b.expireDate) > now + 3650 * 86400,
        active: !(Number(b.expireDate) > 0) || Number(b.expireDate) > now,
      })),
  };
}

// Oyuncular tablosu icin: herkesin uyari ve aktif ban sayisi.
function adminCounts() {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(IZZY, f), 'utf8')); } catch { return null; } };
  const warns = read('warns.json') || {};
  const bans = read('bans.json');
  const now = Date.now() / 1000;
  const banned = new Set((Array.isArray(bans) ? bans : Object.values(bans || {}))
    .filter((b) => !(Number(b.expireDate) > 0) || Number(b.expireDate) > now)
    .flatMap((b) => b.identifiers || []));
  return { warns, banned };
}

module.exports = { characters, allCharacters, detail, findPlate, bankHistory, policeRecord, adminRecord, adminCounts, ITEM_IMG_DIR, CLOTH_IMG_DIR };
