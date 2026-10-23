// Yetkili islem kaydi + Discord kanal bildirimleri. Ikisi de istegi bekletmez;
// hata olursa sadece loga yazilir.
const config = require('./config');
const db = require('./db');
const discord = require('./discord');

function audit(user, action, targetType, targetId, targetName, detail = null) {
  db.q(
    'INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, target_name, detail) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [user.id, user.name, action, targetType, targetId == null ? null : String(targetId), targetName ? String(targetName).slice(0, 200) : null, detail ? String(detail).slice(0, 2000) : null],
  ).catch((e) => console.warn('[audit]', e.message));
}

// kind: 'tickets' | 'applications' -> .env'deki NOTIFY_*_CHANNEL
function notify(kind, { title, description, url }) {
  const channel = config.notify[kind];
  if (!channel) return;
  const link = url ? `${config.baseUrl}${url}` : null;
  discord.api(`/channels/${channel}/messages`, {
    method: 'POST',
    body: {
      embeds: [{ title, description: String(description).slice(0, 3900), color: 0xec1a8c, url: link || undefined, timestamp: new Date().toISOString() }],
      // Link dugmesi sadece https adreste calisir (Discord localhost kabul etmez).
      components: link && link.startsWith('https://')
        ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Panelde aç', url: link }] }] : undefined,
      allowed_mentions: { parse: [] },
    },
  }).catch((e) => console.warn('[notify]', kind, e.message));
}

module.exports = { audit, notify };
