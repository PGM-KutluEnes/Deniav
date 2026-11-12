const express = require('express');
const config = require('./config');
const db = require('./db');
const discord = require('./discord');
const access = require('./access');
const { forms, DEPTS, validate, publicForm } = require('./forms');
const { HttpError, wrap, isStaff, requireLogin, requireUser, requireStaff, saveImage, str, UPLOAD_DIR } = require('./util');
const { audit, notify } = require('./events');
const game = require('./game');

const router = express.Router();

const STATUS_TR = { pending: 'Bekleyen', interview: 'Mülakat', revision: 'Düzenlemede', approved: 'Onaylanan', rejected: 'Reddedilen' };
const TICKET_CATEGORIES = [
  { key: 'genel', label: 'Genel soru' },
  { key: 'bug', label: 'Hata bildirimi' },
  { key: 'kayip', label: 'Kayıp eşya / araç' },
  { key: 'sikayet', label: 'Oyuncu şikayeti' },
  { key: 'ban', label: 'Ban / ceza itirazı' },
  { key: 'bagis', label: 'Bağış / mağaza' },
  { key: 'diger', label: 'Başka bir konu' },
];
const CAT_KEYS = TICKET_CATEGORIES.map((c) => c.key);

const publicUser = (u) => u && ({
  id: u.id, name: u.name, username: u.username, avatar: u.avatar,
  staff: isStaff(u), admin: u.access.admin, support: u.access.support, players: !!u.access.players, updates: !!u.access.updates, owner: !!u.access.owner, review: u.access.review,
  whitelisted: !!u.access.whitelisted,
});

const avatarOf = (row, idKey = 'discord_id') => discord.avatarUrl(row[idKey], row.avatar);
const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

// ── genel ───────────────────────────────────────────────────────────────

router.get('/session', (req, res) => {
  // Gecici test girisi: sadece DEV_LOGIN=1 ve istek bu makineden geliyorsa.
  const devLogin = require('./auth').devAllowed(req);
  res.json({ user: publicUser(req.user), connect: config.fivemConnect, invite: config.discordInvite, categories: TICKET_CATEGORIES, devLogin });
});

let statusCache = { at: 0, data: null };
router.get('/status', wrap(async (_req, res) => {
  if (Date.now() - statusCache.at < 15_000 && statusCache.data) return res.json(statusCache.data);
  let data = { online: false, players: 0, max: 0 };
  if (config.fivemStatusUrl) {
    try {
      const sig = AbortSignal.timeout(2500);
      const [dyn, players] = await Promise.all([
        fetch(`${config.fivemStatusUrl}/dynamic.json`, { signal: sig }).then((r) => r.json()),
        fetch(`${config.fivemStatusUrl}/players.json`, { signal: sig }).then((r) => r.json()),
      ]);
      data = { online: true, players: Array.isArray(players) ? players.length : Number(dyn.clients) || 0, max: Number(dyn.sv_maxclients) || 0 };
    } catch { /* sunucu kapali */ }
  }
  statusCache = { at: Date.now(), data };
  res.json(data);
}));

router.get('/updates', wrap(async (_req, res) => {
  const rows = await db.q(
    `SELECT id, body, single, popup, image, DATE_FORMAT(date, '%Y-%m-%d') AS date, author_name, created_at
     FROM updates ORDER BY date DESC, id DESC LIMIT 60`);
  const list = rows.map((r) => ({ ...r, single: !!r.single, popup: !!r.popup, image: r.image && `/uploads/${r.image}` }));
  // Pop-up: son 14 gundeki en yeni paylasim; oyuncu her yeni paylasimi bir kez gorur.
  const cutoff = Date.now() - 14 * 86400_000;
  const popup = list.find((u) => new Date(u.created_at).getTime() > cutoff) || null;
  res.json({ updates: list, popup });
}));

// ── basvurular (oyuncu) ────────────────────────────────────────────────

// Ret sayisi ve yoneticinin verdigi ek haklar. MAX_REJECTS + ek hak kadar ret dolunca kilitlenir.
async function rejectInfo(userId, dept) {
  const r = await db.one(
    `SELECT (SELECT COUNT(*) FROM applications WHERE discord_id = ? AND dept = ? AND status = 'rejected') AS rejects,
       (SELECT COUNT(*) FROM apply_chances WHERE discord_id = ? AND dept = ?) AS chances,
       (SELECT MAX(created_at) FROM apply_chances WHERE discord_id = ? AND dept = ?) AS lastChance`,
    [userId, dept, userId, dept, userId, dept]);
  const rejects = Number(r.rejects);
  const limit = config.maxRejects + Number(r.chances);
  return { rejects, limit, blocked: config.maxRejects > 0 && rejects >= limit, lastChance: r.lastChance };
}

async function applyState(user, dept) {
  const userId = user.id;
  const last = await db.one(
    'SELECT id, status, reason, answers, revisions, created_at, updated_at FROM applications WHERE discord_id = ? AND dept = ? ORDER BY id DESC LIMIT 1',
    [userId, dept]);
  const rej = await rejectInfo(userId, dept);
  let canApply = true;
  let waitUntil = null;
  if (last && ['pending', 'interview', 'revision', 'approved'].includes(last.status)) canApply = false;
  // Yonetici retten sonra hak verdiyse bekleme yok.
  const chanceAfter = rej.lastChance && last && new Date(rej.lastChance) > new Date(last.updated_at);
  if (last && last.status === 'rejected' && rej.blocked) canApply = false;
  else if (last && last.status === 'rejected' && config.reapplyHours > 0 && !chanceAfter) {
    const until = new Date(new Date(last.updated_at).getTime() + config.reapplyHours * 3600_000);
    if (until > new Date()) { canApply = false; waitUntil = until; }
  }
  // Zaten whitelist'i olan tekrar whitelist basvurusu yapamaz.
  const already = dept === 'whitelist' && !!user.access.whitelisted;
  if (already) canApply = false;
  return { last, canApply, waitUntil, already, rejects: rej.rejects, blocked: last?.status === 'rejected' && rej.blocked, maxRejects: config.maxRejects };
}

router.get('/forms/:dept', wrap(async (req, res) => {
  const dept = req.params.dept;
  if (!forms[dept]) throw new HttpError(404, 'Böyle bir birim yok.');
  const out = { form: publicForm(dept), reapplyHours: config.reapplyHours };
  if (req.user) Object.assign(out, await applyState(req.user, dept));
  res.json(out);
}));

router.post('/applications/:dept', requireLogin, wrap(async (req, res) => {
  const dept = req.params.dept;
  if (!forms[dept]) throw new HttpError(404, 'Böyle bir birim yok.');
  // Birim basvurulari icin whitelist sart; whitelist basvurusu herkese acik.
  if (!forms[dept].public && !req.user.access.whitelisted) throw new HttpError(403, 'Önce whitelist başvurunun onaylanması gerekiyor.');
  const state = await applyState(req.user, dept);
  if (!state.canApply) throw new HttpError(409, 'Bu birime şu an yeni başvuru yapamazsın.');
  const { answers, errors } = validate(dept, req.body?.answers);
  if (errors) throw new HttpError(422, 'Bazı alanlar eksik ya da hatalı.', { errors });
  const r = await db.q('INSERT INTO applications (dept, discord_id, answers) VALUES (?, ?, ?)', [dept, req.user.id, JSON.stringify(answers)]);
  await db.q('INSERT INTO application_events (application_id, actor_id, actor_name, action) VALUES (?, ?, ?, ?)',
    [r.insertId, req.user.id, req.user.name, 'submit']);
  notify('applications', {
    title: `Yeni ${forms[dept].short} başvurusu`,
    description: `**${answers.ic_name || req.user.name}** · <@${req.user.id}> başvuru gönderdi.`,
    url: `/panel/${dept}/${r.insertId}`,
  });
  res.json({ ok: true, id: r.insertId });
}));

// Yetkili "duzenleme iste" dediyse oyuncu ayni basvuruyu duzeltip tekrar gonderir (bekleyenlere doner).
router.put('/applications/:dept/:id', requireLogin, wrap(async (req, res) => {
  const dept = req.params.dept;
  if (!forms[dept]) throw new HttpError(404, 'Böyle bir birim yok.');
  const a = await db.one('SELECT id, status, discord_id FROM applications WHERE id = ? AND dept = ?', [Number(req.params.id), dept]);
  if (!a || a.discord_id !== req.user.id) throw new HttpError(404, 'Başvuru bulunamadı.');
  if (a.status !== 'revision') throw new HttpError(409, 'Bu başvuru şu an düzenlenemez.');
  const { answers, errors } = validate(dept, req.body?.answers);
  if (errors) throw new HttpError(422, 'Bazı alanlar eksik ya da hatalı.', { errors });
  await db.q(
    "UPDATE applications SET answers = ?, status = 'pending', reason = NULL, revisions = revisions + 1, updated_at = UTC_TIMESTAMP() WHERE id = ?",
    [JSON.stringify(answers), a.id]);
  await db.q('INSERT INTO application_events (application_id, actor_id, actor_name, action) VALUES (?, ?, ?, ?)',
    [a.id, req.user.id, req.user.name, 'resubmit']);
  notify('applications', {
    title: `${forms[dept].short} başvurusu düzenlendi`,
    description: `**${answers.ic_name || req.user.name}** · <@${req.user.id}> başvurusunu düzenleyip tekrar gönderdi.`,
    url: `/panel/${dept}/${a.id}`,
  });
  res.json({ ok: true, id: a.id });
}));

// ── hesabim ────────────────────────────────────────────────────────────

router.get('/me', requireLogin, wrap(async (req, res) => {
  const apps = await db.q(
    'SELECT id, dept, status, reason, reviewer_name, created_at, updated_at FROM applications WHERE discord_id = ? ORDER BY id DESC', [req.user.id]);
  const tickets = await db.q(
    'SELECT id, category, subject, status, created_at, updated_at FROM tickets WHERE discord_id = ? ORDER BY updated_at DESC', [req.user.id]);
  res.json({ user: publicUser(req.user), applications: apps.map((a) => ({ ...a, deptName: forms[a.dept]?.short })), tickets });
}));

// ── destek (oyuncu + yetkili ortak) ───────────────────────────────────

async function loadTicket(id, user) {
  const t = await db.one(
    `SELECT t.*, u.username, u.display_name, u.avatar FROM tickets t LEFT JOIN users u ON u.discord_id = t.discord_id WHERE t.id = ?`, [id]);
  if (!t) throw new HttpError(404, 'Talep bulunamadı.');
  const staff = user.access.support;
  if (t.discord_id !== user.id && !staff) throw new HttpError(404, 'Talep bulunamadı.');
  return { t, staffView: staff };
}

async function ticketPayload(t, staffView) {
  const msgs = await db.q(
    `SELECT id, author_id, author_name, author_avatar, is_staff, internal, body, image, created_at FROM ticket_messages
     WHERE ticket_id = ? ${staffView ? '' : 'AND internal = 0'} ORDER BY id`, [t.id]);
  const out = {
    ticket: {
      id: t.id, category: t.category, subject: t.subject, status: t.status,
      assignee: t.assignee_name, assigneeId: t.assignee_id, created_at: t.created_at, updated_at: t.updated_at,
      owner: { id: t.discord_id, name: t.display_name || t.username, username: t.username, avatar: avatarOf(t) },
    },
    messages: msgs.map((m) => ({
      id: m.id, authorId: m.author_id, author: m.author_name, avatar: m.author_avatar && discord.avatarUrl(m.author_id, m.author_avatar),
      staff: !!m.is_staff, internal: !!m.internal, body: m.body, image: m.image && `/uploads/${m.image}`, created_at: m.created_at,
    })),
  };
  if (!staffView) out.messages.forEach((m) => { if (m.staff) m.avatar = null; });
  if (staffView) {
    out.otherTickets = await db.q('SELECT id, subject, status FROM tickets WHERE discord_id = ? AND id <> ? ORDER BY id DESC LIMIT 10', [t.discord_id, t.id]);
    out.applications = await db.q('SELECT id, dept, status FROM applications WHERE discord_id = ? ORDER BY id DESC LIMIT 10', [t.discord_id]);
    out.characters = await game.characters(t.discord_id);
  }
  return out;
}

router.get('/tickets', requireUser, wrap(async (req, res) => {
  const rows = await db.q(
    `SELECT t.id, t.category, t.subject, t.status, t.created_at, t.updated_at,
       (SELECT body FROM ticket_messages m WHERE m.ticket_id = t.id AND m.internal = 0 ORDER BY m.id DESC LIMIT 1) AS last
     FROM tickets t WHERE t.discord_id = ? ORDER BY t.updated_at DESC`, [req.user.id]);
  res.json({ tickets: rows });
}));

router.post('/tickets', requireUser, wrap(async (req, res) => {
  const category = String(req.body?.category || '');
  const subject = str(req.body?.subject, 120);
  const body = str(req.body?.body, 4000);
  if (!CAT_KEYS.includes(category)) throw new HttpError(422, 'Bir konu türü seç.');
  if (subject.length < 4) throw new HttpError(422, 'Başlık en az 4 karakter olmalı.');
  if (body.length < 10) throw new HttpError(422, 'Mesajın en az 10 karakter olmalı.');
  const open = await db.one("SELECT COUNT(*) AS n FROM tickets WHERE discord_id = ? AND status <> 'closed'", [req.user.id]);
  if (open.n >= 3) throw new HttpError(409, 'Aynı anda en fazla 3 açık talebin olabilir.');
  const image = saveImage(req.body?.image);
  const r = await db.q('INSERT INTO tickets (discord_id, category, subject) VALUES (?, ?, ?)', [req.user.id, category, subject]);
  await addMessage(r.insertId, req.user, body, image, false, false);
  notify('tickets', {
    title: `🎫 ${req.user.name} ticket açtı · #${r.insertId}`,
    description: `**${subject}**
<@${req.user.id}> · ${TICKET_CATEGORIES.find((c) => c.key === category).label}

${body.slice(0, 600)}`,
    url: `/panel/destek/${r.insertId}`,
  });
  res.json({ ok: true, id: r.insertId });
}));

router.get('/tickets/:id', requireUser, wrap(async (req, res) => {
  const { t } = await loadTicket(Number(req.params.id), req.user);
  // Oyuncu sayfasi her zaman oyuncu gorunumu; yetkili kendi talebine baksa bile ic notlari burada gormez.
  res.json(await ticketPayload(t, false));
}));

async function addMessage(ticketId, user, body, image, isStaff, internal) {
  const raw = await db.one('SELECT avatar FROM users WHERE discord_id = ?', [user.id]);
  await db.q(
    'INSERT INTO ticket_messages (ticket_id, author_id, author_name, author_avatar, is_staff, internal, body, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [ticketId, user.id, user.name, raw?.avatar || null, isStaff ? 1 : 0, internal ? 1 : 0, body, image]);
}

router.post('/tickets/:id/messages', requireUser, wrap(async (req, res) => {
  const { t } = await loadTicket(Number(req.params.id), req.user);
  if (t.discord_id !== req.user.id) throw new HttpError(403, 'Yetkili yanıtı panelden verilir.');
  if (t.status === 'closed') throw new HttpError(409, 'Bu talep kapandı. Yeni bir talep açabilirsin.');
  const body = str(req.body?.body, 4000);
  const image = saveImage(req.body?.image);
  if (!body && !image) throw new HttpError(422, 'Boş mesaj gönderilemez.');
  await addMessage(t.id, req.user, body, image, false, false);
  await db.q("UPDATE tickets SET status = 'waiting', updated_at = UTC_TIMESTAMP() WHERE id = ?", [t.id]);
  notify('tickets', {
    title: `#${t.id} talebine oyuncu yazdı`,
    description: `**${t.subject}**
<@${req.user.id}>: ${(body || '[görsel]').slice(0, 600)}`,
    url: `/panel/destek/${t.id}`,
  });
  res.json({ ok: true });
}));

// ── yetkili: basvurular ───────────────────────────────────────────────

const canReview = (a, req) => {
  const dept = req.params.dept || req.query.dept || req.appDept;
  return a.review.includes(dept);
};

router.get('/staff/overview', requireStaff((a) => a.panel && (a.admin || a.support || a.updates || a.review.length > 0)), wrap(async (req, res) => {
  const a = req.user.access;
  const apps = a.review.length
    ? await db.q(`SELECT dept, status, COUNT(*) AS n FROM applications WHERE dept IN (?) GROUP BY dept, status`, [a.review]) : [];
  const tickets = a.support ? await db.one("SELECT COUNT(*) AS n FROM tickets WHERE status = 'waiting'") : null;
  res.json({ apps, waitingTickets: tickets?.n ?? null });
}));

router.get('/staff/applications/:dept', requireStaff(canReview), wrap(async (req, res) => {
  const dept = req.params.dept;
  const status = STATUS_TR[req.query.status] ? req.query.status : 'pending';
  const rows = await db.q(
    `SELECT a.id, a.status, a.created_at, a.updated_at, a.discord_id, a.reviewer_name, a.revisions,
       JSON_UNQUOTE(JSON_EXTRACT(a.answers, '$.ic_name')) AS ic_name,
       JSON_UNQUOTE(JSON_EXTRACT(a.answers, '$.ooc_age')) AS ooc_age,
       u.username, u.display_name, u.avatar,
       (SELECT COUNT(*) FROM applications b WHERE b.discord_id = a.discord_id AND b.dept = a.dept AND b.id <= a.id) AS attempt,
       (SELECT COUNT(*) FROM applications b WHERE b.discord_id = a.discord_id AND b.dept = a.dept AND b.status = 'rejected') AS rejects
     FROM applications a LEFT JOIN users u ON u.discord_id = a.discord_id
     WHERE a.dept = ? AND a.status IN (?) ORDER BY a.${status === 'pending' ? 'created_at ASC' : 'updated_at DESC'} LIMIT 200`,
    // Duzenlemedeki basvurular ayri sekme yerine Bekleyen'de durur (listede etiketli).
    [dept, status === 'pending' ? ['pending', 'revision'] : [status]]);
  const counts = await db.q("SELECT IF(status = 'revision', 'pending', status) AS status, COUNT(*) AS n FROM applications WHERE dept = ? GROUP BY 1", [dept]);
  res.json({
    form: publicForm(dept),
    counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
    list: rows.map((r) => ({ ...r, name: r.display_name || r.username, avatar: avatarOf(r) })),
  });
}));

async function loadApp(req, _res, next) {
  try {
    const a = await db.one(
      'SELECT a.*, u.username, u.display_name, u.avatar FROM applications a LEFT JOIN users u ON u.discord_id = a.discord_id WHERE a.id = ?',
      [Number(req.params.id)]);
    if (!a) throw new HttpError(404, 'Başvuru bulunamadı.');
    req.app_ = a;
    req.appDept = a.dept;
    next();
  } catch (e) { next(e); }
}

router.get('/staff/application/:id', loadApp, requireStaff(canReview), wrap(async (req, res) => {
  const a = req.app_;
  const events = await db.q('SELECT actor_name, action, note, created_at FROM application_events WHERE application_id = ? ORDER BY id', [a.id]);
  const history = await db.q('SELECT id, dept, status, reason, created_at FROM applications WHERE discord_id = ? AND id <> ? ORDER BY id DESC', [a.discord_id, a.id]);
  res.json({
    form: publicForm(a.dept),
    application: {
      id: a.id, dept: a.dept, status: a.status, reason: a.reason, reviewer: a.reviewer_name, revisions: a.revisions,
      answers: parse(a.answers), created_at: a.created_at, updated_at: a.updated_at,
      user: { id: a.discord_id, name: a.display_name || a.username, username: a.username, avatar: avatarOf(a) },
    },
    events,
    rejects: await rejectInfo(a.discord_id, a.dept).then(({ rejects, limit, blocked }) => ({ count: rejects, limit, blocked })),
    history: history.map((h) => ({ ...h, deptName: forms[h.dept]?.short })),
    characters: await game.characters(a.discord_id),
  });
}));

const DM_TEXT = {
  interview: (f) => `**${f.name}** başvurun ön değerlendirmeden geçti, **mülakata** çağrıldın. Discord'da **⏳│ᴍüʟᴀᴋᴀᴛ ᴏᴅᴀsı** sesli kanalına girip bekle, yetkililer seninle orada görüşecek.`,
  // Whitelist bir birim degil: sehre kabul mesaji. LSPD/BCSO/EMS: birime hos geldin.
  approved: (f) => (f.key === 'whitelist'
    ? `Tebrikler! **${f.name}** onaylandı, Whitelist rolün verildi. **DeniaV Roleplay**'e hoş geldin, artık şehre girebilirsin. Sitedeki **Şehre Bağlan** butonuyla ya da FiveM'den sunucuya bağlanabilirsin. İyi roller!`
    : `Tebrikler! **${f.name}** başvurun **onaylandı**. Birime hoş geldin.`),
  revision: (f, reason) => `**${f.name}** başvurunda düzeltmen gereken yerler var; başvurunu düzenleyip tekrar gönderebilirsin.\n> ${reason.replace(/\n/g, '\n> ')}\n\nSitede **Başvurular** sayfasından başvurunu açıp düzenle.`,
  rejected: (f, reason) => `**${f.name}** başvurun maalesef **reddedildi**.\n> ${reason.replace(/\n/g, '\n> ')}\n\nSebebi sitede Hesabım sayfasından da görebilirsin.`,
};

router.post('/staff/application/:id', loadApp, requireStaff(canReview), wrap(async (req, res) => {
  const a = req.app_;
  const action = String(req.body?.action || '');
  const note = str(req.body?.note, 2000);
  const next = { interview: 'interview', approve: 'approved', reject: 'rejected', revise: 'revision', reopen: 'pending' }[action];
  if (action === 'note') {
    if (!note) throw new HttpError(422, 'Not boş olamaz.');
    await db.q('INSERT INTO application_events (application_id, actor_id, actor_name, action, note) VALUES (?, ?, ?, ?, ?)',
      [a.id, req.user.id, req.user.name, 'note', note]);
    audit(req.user, 'app.note', 'application', a.id, `${forms[a.dept].short} · ${parse(a.answers).ic_name || a.username}`, note);
    return res.json({ ok: true });
  }
  // Ret siniri dolan oyuncuya bir basvuru hakki daha: sadece yoneticiler.
  if (action === 'chance') {
    if (!req.user.access.admin) throw new HttpError(403, 'Tekrar şansı sadece yöneticiler verebilir.');
    if (!(await rejectInfo(a.discord_id, a.dept)).blocked) throw new HttpError(409, 'Bu oyuncu zaten yeniden başvurabiliyor.');
    await db.q('INSERT INTO apply_chances (discord_id, dept, granted_by) VALUES (?, ?, ?)', [a.discord_id, a.dept, req.user.name]);
    await db.q('INSERT INTO application_events (application_id, actor_id, actor_name, action, note) VALUES (?, ?, ?, ?, ?)',
      [a.id, req.user.id, req.user.name, 'chance', note || null]);
    audit(req.user, 'app.chance', 'application', a.id, `${forms[a.dept].short} · ${parse(a.answers).ic_name || a.username}`, note || null);
    if (config.dmOnDecision) discord.dm(a.discord_id, `**${forms[a.dept].name}** için yönetim sana bir başvuru hakkı daha verdi. Sitede yeniden başvurabilirsin.`);
    return res.json({ ok: true });
  }
  if (!next) throw new HttpError(400, 'Bilinmeyen işlem.');
  if (action === 'reject' && note.length < 5) throw new HttpError(422, 'Reddetme sebebini yaz (en az 5 karakter).');
  if (action === 'revise' && note.length < 5) throw new HttpError(422, 'Neyin düzeltilmesi gerektiğini yaz (en az 5 karakter).');
  if (action === 'revise' && !['pending', 'interview'].includes(a.status)) throw new HttpError(409, 'Sadece bekleyen ya da mülakattaki başvuru düzenlemeye gönderilebilir.');
  if (a.status === next) throw new HttpError(409, 'Başvuru zaten bu durumda.');

  await db.q(
    'UPDATE applications SET status = ?, reason = ?, reviewer_id = ?, reviewer_name = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
    [next, action === 'reject' || action === 'revise' ? note : null, req.user.id, req.user.name, a.id]);
  await db.q('INSERT INTO application_events (application_id, actor_id, actor_name, action, note) VALUES (?, ?, ?, ?, ?)',
    [a.id, req.user.id, req.user.name, action, note || null]);

  const form = forms[a.dept];
  const who = parse(a.answers).ic_name || a.display_name || a.username || a.discord_id;
  audit(req.user, `app.${action}`, 'application', a.id, `${form.short} · ${who}`, note || null);
  if (config.dmOnDecision && DM_TEXT[next]) discord.dm(a.discord_id, DM_TEXT[next](form, note));
  // Mulakat rolu: mulakata alininca verilir (mulakat odasina girebilsin), karar verilince geri alinir.
  if (next === 'interview') {
    discord.addRole(a.discord_id, config.roles.interview, 'Mülakata alındı').then((r) => { if (!r.ok) audit(req.user, 'app.rolefail', 'application', a.id, `${form.short} · ${who}`, `Mülakat rolü: ${r.error}`); });
  } else if (a.status === 'interview') {
    const still = await db.one("SELECT COUNT(*) AS n FROM applications WHERE discord_id = ? AND status = 'interview' AND id <> ?", [a.discord_id, a.id]);
    if (!still.n) discord.removeRole(a.discord_id, config.roles.interview, 'Mülakat bitti');
  }
  // Whitelist onayinda Whitelist rolu her zaman verilir; birimlerde GRANT_ROLE_ON_APPROVE'a bakilir.
  if (next === 'approved' && (form.grantsRole || config.grantRoleOnApprove)) {
    const role = await discord.addRole(a.discord_id, config.roles.member[a.dept], `${form.short} başvurusu onaylandı`);
    // Whitelist alan artik kayitli: Kayitsiz Uye rolu alinir (yarisa karsi 30 sn sonra bir kez daha).
    if (a.dept === 'whitelist') {
      const drop = () => config.roles.unregistered.forEach((rid) => discord.removeRole(a.discord_id, rid, 'Whitelist onaylandı'));
      drop();
      setTimeout(drop, 30_000).unref();
    }
    await db.q("UPDATE sessions SET access_at = '2000-01-01' WHERE discord_id = ?", [a.discord_id]);
    audit(req.user, role.ok ? 'app.role' : 'app.rolefail', 'application', a.id, `${form.short} · ${who}`, role.error || null);
    return res.json({ ok: true, role });
  }
  res.json({ ok: true });
}));

// ── yetkili: destek ───────────────────────────────────────────────────

const support = requireStaff((a) => a.support);

router.get('/staff/tickets', support, wrap(async (req, res) => {
  const status = ['waiting', 'answered', 'closed'].includes(req.query.status) ? req.query.status : 'waiting';
  const search = str(req.query.q, 60);
  const params = [status];
  let where = 't.status = ?';
  if (search) {
    const id = Number(search.replace('#', ''));
    where += ' AND (t.subject LIKE ? OR u.username LIKE ? OR u.display_name LIKE ?' + (id ? ' OR t.id = ?' : '') + ')';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    if (id) params.push(id);
  }
  const rows = await db.q(
    `SELECT t.id, t.category, t.subject, t.status, t.assignee_name, t.created_at, t.updated_at, t.discord_id, u.username, u.display_name, u.avatar
     FROM tickets t LEFT JOIN users u ON u.discord_id = t.discord_id WHERE ${where}
     ORDER BY ${status === 'waiting' ? 't.updated_at ASC' : 't.updated_at DESC'} LIMIT 200`, params);
  const counts = await db.q('SELECT status, COUNT(*) AS n FROM tickets GROUP BY status');
  res.json({
    counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
    list: rows.map((r) => ({ ...r, name: r.display_name || r.username, avatar: avatarOf(r) })),
  });
}));

router.get('/staff/ticket/:id', support, wrap(async (req, res) => {
  const { t } = await loadTicket(Number(req.params.id), req.user);
  res.json(await ticketPayload(t, true));
}));

router.post('/staff/ticket/:id', support, wrap(async (req, res) => {
  const { t } = await loadTicket(Number(req.params.id), req.user);
  const action = String(req.body?.action || '');
  if (action === 'reply' || action === 'note') {
    const body = str(req.body?.body, 4000);
    const image = saveImage(req.body?.image);
    if (!body && !image) throw new HttpError(422, 'Boş mesaj gönderilemez.');
    const internal = action === 'note';
    await addMessage(t.id, req.user, body, image, true, internal);
    if (!internal) {
      await db.q(
        `UPDATE tickets SET status = IF(status = 'closed', 'closed', 'answered'), updated_at = UTC_TIMESTAMP(),
           assignee_id = COALESCE(assignee_id, ?), assignee_name = COALESCE(assignee_name, ?) WHERE id = ?`,
        [req.user.id, req.user.name, t.id]);
    }
  } else if (action === 'claim') {
    await db.q('UPDATE tickets SET assignee_id = ?, assignee_name = ? WHERE id = ?', [req.user.id, req.user.name, t.id]);
  } else if (action === 'close') {
    await db.q("UPDATE tickets SET status = 'closed', updated_at = UTC_TIMESTAMP() WHERE id = ?", [t.id]);
  } else if (action === 'reopen') {
    await db.q("UPDATE tickets SET status = 'waiting', updated_at = UTC_TIMESTAMP() WHERE id = ?", [t.id]);
  } else {
    throw new HttpError(400, 'Bilinmeyen işlem.');
  }
  // Yanitlar kayda girmez (sohbette zaten var); ust/kapat/ac girer.
  if (['claim', 'close', 'reopen'].includes(action)) {
    audit(req.user, `ticket.${action}`, 'ticket', t.id, `#${t.id} ${t.subject} · ${t.display_name || t.username}`);
  }
  res.json({ ok: true });
}));

// ── yonetim: kalici silme ─────────────────────────────────────────────
// Basvuru ve talep silmeyi yoneticiler (ROLE_ADMIN + sahipler), islem kaydi silmeyi sahipler yapar.

const adminDelete = requireStaff((a) => a.admin);

router.delete('/staff/application/:id', loadApp, adminDelete, wrap(async (req, res) => {
  const a = req.app_;
  await db.q('DELETE FROM application_events WHERE application_id = ?', [a.id]);
  await db.q('DELETE FROM applications WHERE id = ?', [a.id]);
  audit(req.user, 'app.delete', 'application', a.id, `${forms[a.dept]?.short || a.dept} · ${parse(a.answers).ic_name || a.username || a.discord_id}`);
  res.json({ ok: true });
}));

router.delete('/staff/ticket/:id', adminDelete, wrap(async (req, res) => {
  const { t } = await loadTicket(Number(req.params.id), req.user);
  const imgs = await db.q('SELECT image FROM ticket_messages WHERE ticket_id = ? AND image IS NOT NULL', [t.id]);
  await db.q('DELETE FROM ticket_messages WHERE ticket_id = ?', [t.id]);
  await db.q('DELETE FROM tickets WHERE id = ?', [t.id]);
  for (const { image } of imgs) {
    try { require('fs').unlinkSync(require('path').join(UPLOAD_DIR, image)); } catch { /* zaten yok */ }
  }
  audit(req.user, 'ticket.delete', 'ticket', t.id, `#${t.id} ${t.subject} · ${t.display_name || t.username}`);
  res.json({ ok: true });
}));

router.delete('/staff/audit/:id', requireStaff((a) => a.owner), wrap(async (req, res) => {
  await db.q('DELETE FROM audit_log WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ── yetkili: oyuncu profili ───────────────────────────────────────────
// Sadece yetkililer: oyuncunun son 3 aydaki talepleri ve basvurulari. Oyuncu bu sayfayi goremez.

router.get('/staff/user/:id', requireStaff((a) => a.admin || a.support || a.review.length > 0), wrap(async (req, res) => {
  const id = String(req.params.id);
  if (!/^\d{17,20}$/.test(id)) throw new HttpError(400, 'Geçersiz kimlik.');
  const u = await db.one('SELECT discord_id, username, display_name, avatar, created_at, last_login FROM users WHERE discord_id = ?', [id]);
  if (!u) throw new HttpError(404, 'Oyuncu bulunamadı.');
  const tickets = await db.q(
    `SELECT t.id, t.category, t.subject, t.status, t.assignee_name, t.created_at, t.updated_at,
       (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id AND m.internal = 0) AS messages
     FROM tickets t WHERE t.discord_id = ? AND t.created_at >= UTC_TIMESTAMP() - INTERVAL 3 MONTH ORDER BY t.id DESC`, [id]);
  const a = req.user.access;
  const apps = await db.q('SELECT id, dept, status, reason, reviewer_name, created_at FROM applications WHERE discord_id = ? ORDER BY id DESC', [id]);
  res.json({
    user: { id: u.discord_id, name: u.display_name || u.username, username: u.username, avatar: avatarOf(u), firstSeen: u.created_at, lastLogin: u.last_login },
    tickets,
    characters: await game.characters(id),
    // Basvuru ayrintisi sadece o birimi degerlendirenlere.
    applications: apps.filter((x) => a.review.includes(x.dept)).map((x) => ({ ...x, deptName: forms[x.dept]?.short })),
  });
}));

// ── yetkili: oyuncular ────────────────────────────────────────────────
// Oyundaki karakterler: Discord adi, oyun ici ad, nakit, banka, meslek, su an oyunda mi.

router.get('/staff/players', requireStaff((a) => a.players), wrap(async (_req, res) => {
  const [chars, members] = await Promise.all([game.allCharacters(), access.guildMembers().catch(() => [])]);
  const byId = new Map(members.map((m) => [m.user.id, m]));
  const adm = game.adminCounts();
  // Sunucu acikken players.json'daki license'lar = su an oyunda olanlar.
  let online = new Set();
  if (config.fivemStatusUrl) {
    try {
      const list = await fetch(`${config.fivemStatusUrl}/players.json`, { signal: AbortSignal.timeout(2500) }).then((r) => r.json());
      online = new Set(list.flatMap((p) => p.identifiers || []).filter((i) => i.startsWith('license:')).map((i) => i.slice(8)));
    } catch { /* sunucu kapali */ }
  }
  res.json({
    players: chars.map((c) => {
      const m = c.discordId && byId.get(c.discordId);
      return {
        citizenid: c.citizenid, name: c.name, cash: c.cash, bank: c.bank,
        job: c.job, grade: c.grade, onduty: c.onduty, gang: c.gang, lastSeen: c.lastSeen,
        online: online.has(String(c.license).replace(/^license:/, '')),
        warns: Number(adm.warns[c.citizenid]) || 0,
        banned: adm.banned.has(c.license) || (c.discordId && adm.banned.has(`discord:${c.discordId}`)) || false,
        discord: c.discordId ? {
          id: c.discordId,
          name: m ? m.nick || m.user.global_name || m.user.username : null,
          username: m?.user.username || null,
          avatar: m ? discord.avatarUrl(c.discordId, m.user.avatar) : null,
        } : null,
      };
    }),
  });
}));

// Ekonomi ozeti: toplam para, en zenginler, mesleklere gore, 24 saatte anormal artis.
router.get('/staff/economy', requireStaff((a) => a.players), wrap(async (_req, res) => {
  res.json(await require('./economy').summary());
}));

// Plaka arama: aracin sahibi ve durumu.
router.get('/staff/plate', requireStaff((a) => a.players), wrap(async (req, res) => {
  const q = str(req.query.q, 12).toUpperCase().replace(/[^A-Z0-9 ]/g, '');
  if (q.length < 2) return res.json({ list: [] });
  res.json({ list: await game.findPlate(q) });
}));

// Oyuncu detayi: karakter, para, meslek, envanter, araclar, evler, ayni hesabin diger karakterleri.
router.get('/staff/players/char/:cid', requireStaff((a) => a.players), wrap(async (req, res) => {
  const cid = String(req.params.cid);
  if (!/^[A-Za-z0-9]{3,16}$/.test(cid)) throw new HttpError(400, 'Geçersiz karakter kimliği.');
  const d = await game.detail(cid);
  if (!d) throw new HttpError(404, 'Karakter bulunamadı.');
  const m = d.discordId && (await access.guildMembers().catch(() => [])).find((x) => x.user.id === d.discordId);
  const online = require('./live').positions().players.find((p) => p.cid === cid);
  const [bank, police] = await Promise.all([game.bankHistory(cid), game.policeRecord(cid)]);
  res.json({
    ...d,
    bankLog: bank, police, // d.bank bakiye; hareketler ayri alanda (ayni isim bakiyeyi eziyordu -> $NaN)
    admin: game.adminRecord(cid, d.license, d.discordId),
    online: !!online,
    position: online ? { x: online.x, y: online.y, live: true } : d.position,
    discord: d.discordId ? {
      id: d.discordId,
      name: m ? m.nick || m.user.global_name || m.user.username : null,
      username: m?.user.username || null,
      avatar: m ? discord.avatarUrl(d.discordId, m.user.avatar) : null,
    } : null,
  });
}));

// Canli harita: oyundaki oyuncularin konumu (DeniaV-weblink yollar, ~3 sn'de bir).
router.get('/staff/players/positions', requireStaff((a) => a.players), wrap(async (_req, res) => {
  const { at, players, stale } = require('./live').positions();
  const members = players.some((p) => p.discord) ? await access.guildMembers().catch(() => []) : [];
  const byId = new Map(members.map((m) => [m.user.id, m]));
  res.json({
    at, stale: !!stale,
    players: players.map((p) => {
      const m = p.discord && byId.get(p.discord);
      return {
        id: p.id, char: p.char || p.name, job: p.job, jobName: p.jobName, jobType: p.jobType, duty: p.duty, cid: p.cid, car: p.car, x: p.x, y: p.y, h: p.h,
        discord: p.discord ? { id: p.discord, name: m ? m.nick || m.user.global_name || m.user.username : p.name } : null,
      };
    }),
  });
}));

// ── sahipler: yetkiler sayfasi ────────────────────────────────────────
// Sunucudaki yetki rolleri, roldeki kisiler ve her kisinin panel izni (yesil/kirmizi).

const ownerOnly = requireStaff((a) => a.owner);
const TAB_NAME = { whitelist: 'Whitelist', lspd: 'LSPD', bcso: 'BCSO', ems: 'EMS', destek: 'Destek', oyuncular: 'Oyuncular' };
const isSeparator = (name) => /^[\s\-ㅤ_=|.]*$/.test(name.replace(/-/g, ''));

async function teamRoles() {
  const roles = await access.guildRoles();
  const floor = roles.find((r) => r.id === config.roles.teamFloor)?.position ?? Infinity;
  const reviewIds = Object.values(config.roles.review).flat();
  return roles
    .filter((r) => r.id !== config.discord.guildId && !r.managed && !/^[\s\-ㅤ]+$/.test(r.name) && !isSeparator(r.name))
    .filter((r) => r.position >= floor || reviewIds.includes(r.id))
    .sort((a, b) => b.position - a.position);
}

const cleanName = (n) => n.replace(/ㅤ/g, ' ').replace(/^[\s|]+/, '').replace(/\s+/g, ' ').trim();
// Ayni adli 'High Command' rolleri karismasin: degerlendiren rollere birim adi eklenir.
const roleLabel = (r) => {
  const dept = Object.entries(config.roles.review).find(([, ids]) => ids.includes(r.id))?.[0];
  return cleanName(r.name) + (dept ? ` (${dept.toUpperCase()})` : '');
};

router.get('/staff/team', ownerOnly, wrap(async (_req, res) => {
  const [roles, members] = await Promise.all([teamRoles(), access.guildMembers()]);
  res.json({
    roles: roles.map((r) => ({
      id: r.id, name: roleLabel(r), color: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : null,
      count: members.filter((m) => m.roles.includes(r.id)).length,
    })),
  });
}));

router.get('/staff/team/:roleId', ownerOnly, wrap(async (req, res) => {
  const [roles, members, all] = await Promise.all([teamRoles(), access.guildMembers(), access.guildRoles()]);
  const role = roles.find((r) => r.id === req.params.roleId);
  if (!role) throw new HttpError(404, 'Rol bulunamadı.');
  const pos = new Map(all.map((r) => [r.id, r]));
  const list = members.filter((m) => m.roles.includes(role.id) && !m.user.bot);
  const ids = list.map((m) => m.user.id);
  const [ov, tabOv] = await Promise.all([access.overrides(ids), access.deptOverrides(ids)]);
  res.json({
    role: { id: role.id, name: roleLabel(role) },
    members: list.map((m) => {
      const id = m.user.id;
      const top = m.roles.map((r) => pos.get(r)).filter(Boolean).sort((a, b) => b.position - a.position)[0];
      const tabs = access.applyTabs(discord.accessFromMember(m), tabOv.get(id));
      // computeAccess ile ayni kural olsun: rol tabani ya da herhangi bir sekme (Oyuncular dahil).
      const def = access.staffByRole(m.roles, all) || access.TABS.some((t) => access.tabOn(t, tabs));
      const owner = access.isOwner(id);
      const override = ov.has(id) ? ov.get(id) : null;
      return {
        id, owner, default: def, override,
        allowed: owner || (override ?? def),
        name: m.nick || m.user.global_name || m.user.username,
        username: m.user.username,
        avatar: discord.avatarUrl(id, m.user.avatar),
        topRole: top ? cleanName(top.name) : '',
      };
    }).sort((a, b) => Number(b.allowed) - Number(a.allowed) || a.name.localeCompare(b.name, 'tr')),
  });
}));

router.post('/staff/team/access/:userId', ownerOnly, wrap(async (req, res) => {
  const id = String(req.params.userId);
  if (!/^\d{17,20}$/.test(id)) throw new HttpError(400, 'Geçersiz kimlik.');
  if (access.isOwner(id)) throw new HttpError(409, 'Sahiplerin yetkisi değiştirilemez.');
  const allowed = req.body?.allowed;
  if (allowed === null) await db.q('DELETE FROM panel_access WHERE discord_id = ?', [id]);
  else if (typeof allowed === 'boolean') {
    await db.q(
      `INSERT INTO panel_access (discord_id, allowed, updated_by) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE allowed = VALUES(allowed), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP()`,
      [id, allowed ? 1 : 0, req.user.name]);
  } else throw new HttpError(400, 'allowed true, false ya da null olmalı.');
  // Kisinin acik oturumu bir sonraki istekte yeni izni alsin.
  await db.q("UPDATE sessions SET access_at = '2000-01-01' WHERE discord_id = ?", [id]);
  const m = (await access.guildMembers()).find((x) => x.user.id === id);
  const label = m ? (m.nick || m.user.global_name || m.user.username) : id;
  audit(req.user, allowed === null ? 'access.reset' : allowed ? 'access.allow' : 'access.deny', 'user', id, label);
  res.json({ ok: true });
}));

// Sekme rolleri: hangi Discord rolleri Whitelist/LSPD/BCSO/EMS/Destek sekmesini gorur.
// Rolu alan herkes sekmeyi kendiliginden gorur; kisi kisi ayar gerekmez.
router.get('/staff/team-tabs/:tab', ownerOnly, wrap(async (req, res) => {
  const tab = req.params.tab;
  if (!access.TABS.includes(tab)) throw new HttpError(404, 'Bilinmeyen sekme.');
  // Sadece soldaki Yetkiler listesindeki roller (DeniaV Team ve ustu + birim degerlendiricileri).
  const [roles, members] = await Promise.all([teamRoles(), access.guildMembers()]);
  const on = access.tabRoles(tab);
  res.json({
    tab, name: TAB_NAME[tab], custom: access.isCustom(tab),
    roles: roles
      .map((r) => ({
        id: r.id, name: roleLabel(r), color: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : null,
        count: members.filter((m) => m.roles.includes(r.id)).length,
        on: on.includes(r.id),
        admin: config.roles.admin.includes(r.id),
      })),
  });
}));

async function saveTab(req, tab, ids) {
  if (ids === null) await db.q('DELETE FROM panel_tab_roles WHERE tab = ?', [tab]);
  else {
    await db.q(
      `INSERT INTO panel_tab_roles (tab, roles, updated_by) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE roles = VALUES(roles), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP()`,
      [tab, JSON.stringify(ids), req.user.name]);
  }
  await access.loadTabRoles();
  // Herkesin sekmeleri bir sonraki istekte yeniden hesaplansin.
  await db.q("UPDATE sessions SET access_at = '2000-01-01'");
}

router.post('/staff/team-tabs/:tab', ownerOnly, wrap(async (req, res) => {
  const tab = req.params.tab;
  if (!access.TABS.includes(tab)) throw new HttpError(404, 'Bilinmeyen sekme.');
  const roleId = String(req.body?.roleId || '');
  const allowed = req.body?.allowed;
  if (typeof allowed !== 'boolean') throw new HttpError(400, 'allowed true ya da false olmalı.');
  const role = (await teamRoles()).find((r) => r.id === roleId);
  // Listede olmayan roller (or. Los Santos Medical Service, cete rolleri) yetki alamaz.
  if (!role) throw new HttpError(404, 'Bu rol yetki listesinde değil.');
  const cur = access.tabRoles(tab).filter((id) => id !== roleId);
  await saveTab(req, tab, allowed ? [...cur, roleId] : cur);
  audit(req.user, allowed ? 'access.allow' : 'access.deny', 'user', role.id, `${roleLabel(role)} rolü · ${TAB_NAME[tab]} sekmesi`);
  res.json({ ok: true });
}));

router.delete('/staff/team-tabs/:tab', ownerOnly, wrap(async (req, res) => {
  const tab = req.params.tab;
  if (!access.TABS.includes(tab)) throw new HttpError(404, 'Bilinmeyen sekme.');
  await saveTab(req, tab, null);
  audit(req.user, 'access.reset', 'user', null, `${TAB_NAME[tab]} sekmesi rolleri`);
  res.json({ ok: true });
}));

// Sekme ekraninda bir role tiklayinca: o roldeki kisiler ve bu sekmeyi gorup gormedikleri.

router.get('/staff/team-tabs/:tab/role/:roleId', ownerOnly, wrap(async (req, res) => {
  const tab = req.params.tab;
  if (!access.TABS.includes(tab)) throw new HttpError(404, 'Bilinmeyen sekme.');
  if (!(await teamRoles()).some((r) => r.id === req.params.roleId)) throw new HttpError(404, 'Bu rol yetki listesinde değil.');
  const members = (await access.guildMembers()).filter((m) => m.roles.includes(req.params.roleId) && !m.user.bot);
  const tabOv = await access.deptOverrides(members.map((m) => m.user.id));
  res.json({
    members: members.map((m) => {
      const id = m.user.id;
      const ov = tabOv.get(id) || {};
      return {
        id, owner: access.isOwner(id),
        on: access.isOwner(id) || access.tabOn(tab, access.applyTabs(discord.accessFromMember(m), ov)),
        custom: ov[tab] !== undefined,
        name: m.nick || m.user.global_name || m.user.username,
        username: m.user.username,
        avatar: discord.avatarUrl(id, m.user.avatar),
      };
    }).sort((a, b) => a.name.localeCompare(b.name, 'tr')),
  });
}));

// Tek kisinin tek sekmesi. Rolunden gelenle ayni olursa istisna silinir.
router.post('/staff/team-tabs/:tab/user/:userId', ownerOnly, wrap(async (req, res) => {
  const { tab, userId: id } = req.params;
  const allowed = req.body?.allowed;
  if (!access.TABS.includes(tab)) throw new HttpError(404, 'Bilinmeyen sekme.');
  if (!/^\d{17,20}$/.test(id)) throw new HttpError(400, 'Geçersiz kimlik.');
  if (typeof allowed !== 'boolean') throw new HttpError(400, 'allowed true ya da false olmalı.');
  if (access.isOwner(id)) throw new HttpError(409, 'Sahiplerin yetkisi değiştirilemez.');
  const m = (await access.guildMembers()).find((x) => x.user.id === id);
  if (!m) throw new HttpError(404, 'Kişi sunucuda değil.');
  if (allowed === access.tabOn(tab, discord.accessFromMember(m))) {
    await db.q('DELETE FROM panel_dept_access WHERE discord_id = ? AND dept = ?', [id, tab]);
  } else {
    await db.q(
      `INSERT INTO panel_dept_access (discord_id, dept, allowed, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE allowed = VALUES(allowed), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP()`,
      [id, tab, allowed ? 1 : 0, req.user.name]);
  }
  await db.q("UPDATE sessions SET access_at = '2000-01-01' WHERE discord_id = ?", [id]);
  audit(req.user, allowed ? 'access.allow' : 'access.deny', 'user', id, `${m.nick || m.user.global_name || m.user.username} · ${TAB_NAME[tab]} sekmesi`);
  res.json({ ok: true });
}));

// Roldeki herkesin panel iznini tek seferde ac/kapat/varsayilana dondur (sahipler haric).
router.post('/staff/team/role/:roleId', ownerOnly, wrap(async (req, res) => {
  const role = (await teamRoles()).find((r) => r.id === req.params.roleId);
  if (!role) throw new HttpError(404, 'Rol bulunamadı.');
  const allowed = req.body?.allowed;
  if (allowed !== null && typeof allowed !== 'boolean') throw new HttpError(400, 'allowed true, false ya da null olmalı.');
  const ids = (await access.guildMembers())
    .filter((m) => m.roles.includes(role.id) && !m.user.bot && !access.isOwner(m.user.id))
    .map((m) => m.user.id);
  if (ids.length) {
    if (allowed === null) await db.q('DELETE FROM panel_access WHERE discord_id IN (?)', [ids]);
    else {
      await db.q(
        `INSERT INTO panel_access (discord_id, allowed, updated_by) VALUES ?
         ON DUPLICATE KEY UPDATE allowed = VALUES(allowed), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP()`,
        [ids.map((id) => [id, allowed ? 1 : 0, req.user.name])]);
    }
    await db.q("UPDATE sessions SET access_at = '2000-01-01' WHERE discord_id IN (?)", [ids]);
  }
  audit(req.user, allowed === null ? 'access.reset' : allowed ? 'access.allow' : 'access.deny', 'user', role.id,
    `${roleLabel(role)} rolü (${ids.length} kişi)`);
  res.json({ ok: true, count: ids.length });
}));

// ── kurallar ──────────────────────────────────────────────────────────
// Kategoriler (ustte yan yana sekmeler) ve her kategoride baslik + metin bolumleri.

async function loadRules() {
  const cats = await db.q('SELECT id, name, updated_at FROM rule_categories ORDER BY sort, id');
  const secs = await db.q('SELECT id, category_id, title, body FROM rule_sections ORDER BY sort, id');
  return cats.map((c) => ({ ...c, sections: secs.filter((s) => s.category_id === c.id).map(({ id, title, body }) => ({ id, title, body })) }));
}

router.get('/rules', wrap(async (_req, res) => res.json({ categories: await loadRules() })));

const rulesEditor = requireStaff((a) => a.updates);

router.post('/staff/rules', rulesEditor, wrap(async (req, res) => {
  const name = str(req.body?.name, 60);
  if (!name) throw new HttpError(422, 'Kategori adı yaz.');
  const max = await db.one('SELECT COALESCE(MAX(sort), 0) AS m FROM rule_categories');
  const r = await db.q('INSERT INTO rule_categories (name, sort, updated_by) VALUES (?, ?, ?)', [name, max.m + 1, req.user.name]);
  audit(req.user, 'rules.create', 'rules', r.insertId, name);
  res.json({ ok: true, id: r.insertId });
}));

// Kategorinin adi ve butun bolumleri tek seferde kaydedilir (sira dizideki siradir).
router.put('/staff/rules/:id', rulesEditor, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await db.one('SELECT id FROM rule_categories WHERE id = ?', [id]))) throw new HttpError(404, 'Kategori bulunamadı.');
  const name = str(req.body?.name, 60);
  if (!name) throw new HttpError(422, 'Kategori adı boş olamaz.');
  const sections = (Array.isArray(req.body?.sections) ? req.body.sections : [])
    .map((s) => ({ title: str(s?.title, 160), body: str(s?.body, 8000) }))
    .filter((s) => s.title || s.body);
  if (sections.some((s) => !s.title)) throw new HttpError(422, 'Her bölümün bir başlığı olmalı.');
  if (sections.length > 100) throw new HttpError(422, 'Bir kategoride en fazla 100 bölüm olabilir.');
  await db.q('UPDATE rule_categories SET name = ?, updated_by = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [name, req.user.name, id]);
  await db.q('DELETE FROM rule_sections WHERE category_id = ?', [id]);
  for (let i = 0; i < sections.length; i++) {
    await db.q('INSERT INTO rule_sections (category_id, title, body, sort) VALUES (?, ?, ?, ?)', [id, sections[i].title, sections[i].body, i]);
  }
  audit(req.user, 'rules.save', 'rules', id, name, `${sections.length} bölüm`);
  res.json({ ok: true });
}));

// Kategorinin yerini bir sola / saga kaydir.
router.post('/staff/rules/:id/move', rulesEditor, wrap(async (req, res) => {
  const cats = await db.q('SELECT id FROM rule_categories ORDER BY sort, id');
  const i = cats.findIndex((c) => c.id === Number(req.params.id));
  const j = i + (req.body?.dir === 'left' ? -1 : 1);
  if (i < 0 || j < 0 || j >= cats.length) return res.json({ ok: true });
  [cats[i], cats[j]] = [cats[j], cats[i]];
  for (let k = 0; k < cats.length; k++) await db.q('UPDATE rule_categories SET sort = ? WHERE id = ?', [k, cats[k].id]);
  res.json({ ok: true });
}));

router.delete('/staff/rules/:id', rulesEditor, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const cat = await db.one('SELECT name FROM rule_categories WHERE id = ?', [id]);
  if (cat) audit(req.user, 'rules.delete', 'rules', id, cat.name);
  await db.q('DELETE FROM rule_sections WHERE category_id = ?', [id]);
  await db.q('DELETE FROM rule_categories WHERE id = ?', [id]);
  res.json({ ok: true });
}));

// ── sahipler: islem kaydi ─────────────────────────────────────────────

router.get('/staff/audit', ownerOnly, wrap(async (req, res) => {
  const q = str(req.query.q, 60);
  const type = ['application', 'ticket', 'user', 'update', 'rules', 'player'].includes(req.query.type) ? req.query.type : '';
  const before = Number(req.query.before) || 0;
  const where = [];
  const params = [];
  if (type) { where.push('target_type = ?'); params.push(type); }
  if (q) { where.push('(actor_name LIKE ? OR target_name LIKE ? OR detail LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (before) { where.push('id < ?'); params.push(before); }
  const rows = await db.q(
    `SELECT id, actor_id, actor_name, action, target_type, target_id, target_name, detail, created_at FROM audit_log
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT 100`, params);
  res.json({ list: rows, more: rows.length === 100 });
}));

// ── yetkili: guncellemeler ────────────────────────────────────────────

const adminOnly = requireStaff((a) => a.updates);

router.post('/staff/updates', adminOnly, wrap(async (req, res) => {
  const text = str(req.body?.body, 6000);
  const single = !!req.body?.single;
  const popup = !!req.body?.popup;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.date || '') ? req.body.date : new Date().toISOString().slice(0, 10);
  // Her satir ayri guncelleme; bastaki madde isaretleri atilir.
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*([-*•·]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  if (!lines.length) throw new HttpError(422, 'En az bir güncelleme yaz.');
  const image = saveImage(req.body?.image);
  const items = single ? [lines.join('\n')] : lines;
  for (let i = 0; i < items.length; i++) {
    await db.q('INSERT INTO updates (body, single, popup, image, date, author_id, author_name) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [items[i], single ? 1 : 0, popup && i === 0 ? 1 : 0, i === 0 ? image : null, date, req.user.id, req.user.name]);
  }
  if (config.updatesWebhook) {
    discord.webhook(config.updatesWebhook, {
      username: 'DeniaV Güncellemeler',
      embeds: [{
        title: 'Yeni güncelleme',
        description: items.map((l) => (single ? l : `• ${l}`)).join('\n').slice(0, 4000),
        color: 0xec1a8c,
        image: image ? { url: `${config.baseUrl}/uploads/${image}` } : undefined,
        footer: { text: `${req.user.name} · ${date}` },
      }],
    });
  }
  audit(req.user, 'updates.publish', 'update', null, items[0].slice(0, 120), items.length > 1 ? `${items.length} satır` : null);
  res.json({ ok: true, count: items.length });
}));

router.delete('/staff/updates/:id', adminOnly, wrap(async (req, res) => {
  const u = await db.one('SELECT body FROM updates WHERE id = ?', [Number(req.params.id)]);
  if (u) audit(req.user, 'updates.delete', 'update', Number(req.params.id), u.body.slice(0, 120));
  await db.q('DELETE FROM updates WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
}));

module.exports = { router, DEPTS };
