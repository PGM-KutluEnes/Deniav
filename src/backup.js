// Gece yedegi: oyun veritabani (GAME_DB_NAME) ve site veritabani her gece 05:00'te mysqldump ile
// sikistirilip DB_BACKUP_DIR'e yazilir (varsayilan: QBCore klasorunde _db-yedek), 14 gunden eskiler silinir.
// Sonuc sistem-log kanalina bildirilir. Geri yukleme: KURULUM.md "Veritabani yedegi".
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const config = require('./config');
const alerts = require('./alerts');

const DIR = process.env.DB_BACKUP_DIR || path.join(__dirname, '..', '..', '_db-yedek');
const DUMP = process.env.MYSQLDUMP || 'C:/xampp/mysql/bin/mysqldump.exe';
const KEEP_DAYS = 14;
const HOUR = 5;

function dumpOne(database, file) {
  return new Promise((resolve, reject) => {
    const args = ['-h', config.db.host, '-P', String(config.db.port), '-u', config.db.user,
      '--single-transaction', '--quick', '--routines', '--events', '--default-character-set=utf8mb4', database];
    const p = spawn(DUMP, args, { env: { ...process.env, MYSQL_PWD: config.db.password || '' }, windowsHide: true });
    const out = fs.createWriteStream(file);
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.pipe(zlib.createGzip({ level: 6 })).pipe(out);
    p.on('error', reject);
    p.on('close', (code) => {
      out.on('close', () => (code === 0 ? resolve(fs.statSync(file).size) : reject(new Error(err.trim() || `mysqldump cikis kodu ${code}`))));
    });
  });
}

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

async function run() {
  fs.mkdirSync(DIR, { recursive: true });
  const dbs = [config.gameDb, config.db.database].filter(Boolean);
  const done = [];
  for (const name of dbs) {
    const file = path.join(DIR, `${name}_${stamp()}.sql.gz`);
    try {
      done.push(`${name}: ${mb(await dumpOne(name, file))}`);
    } catch (e) {
      try { fs.unlinkSync(file); } catch { /* */ }
      console.error('[yedek] alinamadi', name, e.message);
      alerts.send(`backup:${name}`, `Gece yedeği alınamadı: ${name}`, `\`\`\`${e.message.slice(0, 1500)}\`\`\``);
    }
  }
  // Eski yedekleri sil.
  const old = Date.now() - KEEP_DAYS * 86400_000;
  for (const f of fs.readdirSync(DIR)) {
    if (!f.endsWith('.sql.gz')) continue;
    const full = path.join(DIR, f);
    if (fs.statSync(full).mtimeMs < old) fs.unlinkSync(full);
  }
  if (done.length) {
    const count = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql.gz')).length;
    console.log('[yedek] alindi', done.join(', '));
    alerts.send(`backup-ok:${stamp().slice(0, 10)}`, 'Gece yedeği alındı', `${done.join('\n')}\nKlasörde ${count} yedek dosyası var (son ${KEEP_DAYS} gün).`, 'ok');
  }
  return done;
}

function start() {
  const next = () => {
    const t = new Date();
    t.setHours(HOUR, 0, 0, 0);
    if (t <= new Date()) t.setDate(t.getDate() + 1);
    return t - Date.now();
  };
  const loop = () => setTimeout(() => { run().catch((e) => console.error('[yedek]', e)).finally(loop); }, next()).unref();
  loop();
  // Son 24 saatte yedek yoksa (bilgisayar 05:00'te kapaliydi vb.) acilistan 2 dk sonra bir tane al.
  try {
    const recent = fs.existsSync(DIR) && fs.readdirSync(DIR).some((f) => f.endsWith('.sql.gz') && Date.now() - fs.statSync(path.join(DIR, f)).mtimeMs < 86400_000);
    if (!recent) setTimeout(() => run().catch((e) => console.error('[yedek]', e)), 2 * 60_000).unref();
  } catch { /* */ }
}

module.exports = { start, run, DIR };
