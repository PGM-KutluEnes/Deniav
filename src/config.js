// .env okunup tek yerde toplanir. Eksik zorunlu deger varsa site yine acilir,
// ama /auth/login hangi degerin eksik oldugunu soyler.
const path = require('path');

try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch { /* .env yoksa ortam degiskenleri */ }

const env = (k, d = '') => (process.env[k] ?? d).trim();
const ids = (k) => env(k).split(',').map((s) => s.trim()).filter(Boolean);
const flag = (k, d = '0') => env(k, d) === '1';

const config = {
  port: Number(env('PORT', '3090')),
  host: env('HOST', '0.0.0.0'),
  baseUrl: env('BASE_URL', 'http://localhost:3090').replace(/\/+$/, ''),
  cookieSecure: flag('COOKIE_SECURE'),
  sessionSecret: env('SESSION_SECRET'),

  fivemConnect: env('FIVEM_CONNECT'),
  discordInvite: env('DISCORD_INVITE', 'https://discord.gg/deniav'),
  fivemStatusUrl: env('FIVEM_STATUS_URL').replace(/\/+$/, ''),

  db: {
    host: env('DB_HOST', '127.0.0.1'),
    port: Number(env('DB_PORT', '3306')),
    user: env('DB_USER', 'root'),
    password: env('DB_PASSWORD'),
    database: env('DB_NAME', 'deniav_web'),
  },

  discord: {
    clientId: env('DISCORD_CLIENT_ID'),
    clientSecret: env('DISCORD_CLIENT_SECRET'),
    botToken: env('DISCORD_BOT_TOKEN'),
    guildId: env('DISCORD_GUILD_ID'),
  },

  roles: {
    whitelist: ids('ROLE_WHITELIST'),
    staffFloor: env('ROLE_STAFF_FLOOR'),
    teamFloor: env('ROLE_TEAM_FLOOR'),
    blacklist: ids('ROLE_BLACKLIST'),
    admin: ids('ROLE_ADMIN'),
    support: ids('ROLE_SUPPORT'),
    // Oyuncular sekmesi: .env'de yok, Yetkiler sayfasindan secilir (varsayilan yonetim rolleri).
    players: ids('ROLE_PLAYERS'),
    // Mulakata alinan oyuncuya verilen rol; mulakat odasina sadece bu rol girer.
    interview: env('ROLE_INTERVIEW'),
    // Koruma botunun girise verdigi "Kayitsiz Uye"; whitelist onaylaninca alinir.
    unregistered: ids('ROLE_UNREGISTERED'),
    review: { whitelist: ids('ROLE_WHITELIST_REVIEW'), lspd: ids('ROLE_LSPD_REVIEW'), bcso: ids('ROLE_BCSO_REVIEW'), ems: ids('ROLE_EMS_REVIEW') },
    member: { whitelist: ids('ROLE_WHITELIST')[0] || '', lspd: env('ROLE_LSPD_MEMBER'), bcso: env('ROLE_BCSO_MEMBER'), ems: env('ROLE_EMS_MEMBER') },
  },
  grantRoleOnApprove: flag('GRANT_ROLE_ON_APPROVE'),
  dmOnDecision: flag('DM_ON_DECISION', '1'),
  // Retten sonra yeniden basvuru beklemesi (saat) ve bir birimde en fazla kac ret; sonrasi yonetici izniyle.
  reapplyHours: Number(env('REAPPLY_HOURS', '12')),
  maxRejects: Number(env('MAX_REJECTS', '3')),
  updatesWebhook: env('UPDATES_WEBHOOK_URL'),
  notify: { tickets: env('NOTIFY_TICKET_CHANNEL'), applications: env('NOTIFY_APP_CHANNEL') },
  gameDb: env('GAME_DB_NAME'),
  weblinkKey: env('WEBLINK_KEY'),
  alertChannel: env('ALERT_CHANNEL'),
  updatesEditors: ids('UPDATES_EDITORS'),
  owners: ids('OWNER_IDS'),
  devLogin: flag('DEV_LOGIN'),
  devLoginId: env('DEV_LOGIN_ID'),
};

config.redirectUri = `${config.baseUrl}/auth/callback`;

config.missingOAuth = () =>
  ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID', 'SESSION_SECRET']
    .filter((k) => !env(k));

module.exports = config;
