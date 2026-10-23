// Sistem bildirimleri: site hatalari, coken botlar (PM2), oyun sunucusu / DeniaV-weblink, gece yedegi.
// Discord'da ALERT_CHANNEL kanalina bot ile yazilir. Ayni bildirim 10 dk icinde tekrar gonderilmez.
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const config = require('./config');
const discord = require('./discord');

const COLOR = { err: 0xff4d5e, warn: 0xffb547, ok: 0x3ddc97, info: 0x6aa4ff };
const last = new Map();

async function send(key, title, detail = '', level = 'err') {
  if (!config.alertChannel) return;
  if (Date.now() - (last.get(key) || 0) < 10 * 60_000) return;
  last.set(key, Date.now());
  try {
    await discord.api(`/channels/${config.alertChannel}/messages`, {
      method: 'POST',
      body: { embeds: [{ title: title.slice(0, 250), description: String(detail).slice(0, 3500) || undefined, color: COLOR[level], timestamp: new Date().toISOString() }] },
    });
  } catch (e) {
    console.warn('[bildirim] gonderilemedi', e.message);
  }
}

// ── site: cokme. Windows'ta PM2 normal yeniden baslatmada sinyal yollamadigi icin tersinden:
// site cokerken hatayi dosyaya yazar, PM2 yeniden acinca o dosya varsa bildirilir.
const CRASH = path.join(__dirname, '..', 'data', '.cokme');
function bootCheck() {
  if (fs.existsSync(CRASH)) {
    const why = fs.readFileSync(CRASH, 'utf8');
    try { fs.unlinkSync(CRASH); } catch { /* */ }
    send('site-crash', 'Site çöktü ve yeniden açıldı', '```' + why.slice(0, 1500) + '```');
  }
  process.on('uncaughtException', (e) => {
    console.error('[hata] cokme', e);
    try { fs.writeFileSync(CRASH, String(e?.stack || e)); } catch { /* */ }
    process.exit(1);
  });
  process.on('unhandledRejection', (e) => {
    console.error('[hata] yakalanmamis', e);
    send(`rej:${String(e?.message || e).slice(0, 80)}`, 'Sitede yakalanmamış hata', `\`\`\`${String(e?.stack || e).slice(0, 1500)}\`\`\``);
  });
}

// ── PM2: botlar calisiyor mu ──
// Iki kontrol ust uste "online" degilse ya da 10 dk icinde 3+ kez yeniden basladiysa bildirir; duzelince haber verir.
const procs = new Map();
function checkPm2() {
  exec('pm2 jlist', { windowsHide: true, timeout: 20_000, maxBuffer: 20 * 1024 * 1024 }, (err, out) => {
    if (err) return;
    let list;
    try { list = JSON.parse(out.slice(out.indexOf('['))); } catch { return; }
    for (const p of list) {
      const name = p.name;
      const st = p.pm2_env?.status;
      const restarts = p.pm2_env?.restart_time || 0;
      const s = procs.get(name) || { bad: 0, down: false, hist: [] };
      s.bad = st === 'online' ? 0 : s.bad + 1;
      if (s.last != null && restarts > s.last) s.hist.push(...Array(restarts - s.last).fill(Date.now()));
      s.hist = s.hist.filter((t) => Date.now() - t < 10 * 60_000);
      s.last = restarts;
      if (s.bad >= 2 && !s.down) {
        s.down = true;
        send(`pm2:${name}`, `Çalışmıyor: ${name}`, `PM2 durumu: **${st}**. Bakmak için: \`pm2 logs ${name}\``);
      } else if (s.bad === 0 && s.down) {
        s.down = false;
        send(`pm2up:${name}`, `Yeniden çalışıyor: ${name}`, '', 'ok');
      }
      if (s.hist.length >= 3) {
        send(`loop:${name}`, `Sürekli çöküyor: ${name}`, `Son 10 dakikada ${s.hist.length} kez yeniden başladı. Bakmak için: \`pm2 logs ${name}\``);
        s.hist = [];
      }
      procs.set(name, s);
    }
  });
}

// ── oyun sunucusu ve DeniaV-weblink ──
let gameBad = 0;
let gameDown = false;
let weblinkDown = false;
async function checkGame() {
  if (!config.fivemStatusUrl) return;
  let up = false;
  try {
    const r = await fetch(`${config.fivemStatusUrl}/dynamic.json`, { signal: AbortSignal.timeout(4000) });
    up = r.ok;
  } catch { /* kapali */ }
  gameBad = up ? 0 : gameBad + 1;
  if (gameBad >= 3 && !gameDown) {
    gameDown = true;
    send('game-down', 'Oyun sunucusu yanıt vermiyor', '3 dakikadır FiveM sunucusuna ulaşılamıyor. txAdmin\'den kontrol et.');
  } else if (up && gameDown) {
    gameDown = false;
    send('game-up', 'Oyun sunucusu yeniden açık', '', 'ok');
  }
  // Sunucu acikken 5 dk konum gelmiyorsa DeniaV-weblink durmus demektir.
  const live = require('./live').positions();
  const stale = up && live.stale && Date.now() - (live.at || 0) > 5 * 60_000;
  if (stale && !weblinkDown) {
    weblinkDown = true;
    send('weblink', 'DeniaV-weblink konum göndermiyor', 'Oyun sunucusu açık ama 5 dakikadır canlı harita için konum gelmiyor. txAdmin konsolunda: `restart DeniaV-weblink`', 'warn');
  } else if (!live.stale && weblinkDown) {
    weblinkDown = false;
    send('weblink-up', 'DeniaV-weblink yeniden konum gönderiyor', '', 'ok');
  }
}

function start() {
  bootCheck();
  setInterval(checkPm2, 60_000).unref();
  setInterval(checkGame, 60_000).unref();
  setTimeout(checkPm2, 15_000).unref();
}

module.exports = { send, start };
