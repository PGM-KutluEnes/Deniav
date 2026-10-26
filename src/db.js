// Veritabani: oyunun MariaDB'sinde ayri bir "deniav_web" veritabani.
// Tablolar acilista yoksa olusturulur; elle SQL calistirmaya gerek yok.
const mysql = require('mysql2/promise');
const config = require('./config');

let pool;
let gamePool;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    discord_id VARCHAR(25) PRIMARY KEY,
    username VARCHAR(64) NOT NULL,
    display_name VARCHAR(64) NULL,
    avatar VARCHAR(80) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id CHAR(64) PRIMARY KEY,
    discord_id VARCHAR(25) NOT NULL,
    access JSON NOT NULL,
    access_at DATETIME NOT NULL,
    expires_at DATETIME NOT NULL,
    INDEX (discord_id), INDEX (expires_at)
  )`,
  `CREATE TABLE IF NOT EXISTS applications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    dept VARCHAR(16) NOT NULL,
    discord_id VARCHAR(25) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'pending',
    answers JSON NOT NULL,
    reason TEXT NULL,
    reviewer_id VARCHAR(25) NULL,
    reviewer_name VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (dept, status), INDEX (discord_id)
  )`,
  `CREATE TABLE IF NOT EXISTS application_events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    application_id INT NOT NULL,
    actor_id VARCHAR(25) NOT NULL,
    actor_name VARCHAR(64) NOT NULL,
    action VARCHAR(16) NOT NULL,
    note TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (application_id)
  )`,
  `CREATE TABLE IF NOT EXISTS tickets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    discord_id VARCHAR(25) NOT NULL,
    category VARCHAR(24) NOT NULL,
    subject VARCHAR(120) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'waiting',
    assignee_id VARCHAR(25) NULL,
    assignee_name VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (discord_id), INDEX (status)
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    ticket_id INT NOT NULL,
    author_id VARCHAR(25) NOT NULL,
    author_name VARCHAR(64) NOT NULL,
    author_avatar VARCHAR(80) NULL,
    is_staff TINYINT NOT NULL DEFAULT 0,
    internal TINYINT NOT NULL DEFAULT 0,
    body TEXT NOT NULL,
    image VARCHAR(80) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (ticket_id)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    actor_id VARCHAR(25) NOT NULL,
    actor_name VARCHAR(64) NOT NULL,
    action VARCHAR(32) NOT NULL,
    target_type VARCHAR(16) NOT NULL,
    target_id VARCHAR(25) NULL,
    target_name VARCHAR(200) NULL,
    detail TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (created_at), INDEX (actor_id)
  )`,
  `CREATE TABLE IF NOT EXISTS rule_categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    sort INT NOT NULL DEFAULT 0,
    updated_by VARCHAR(64) NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS rule_sections (
    id INT AUTO_INCREMENT PRIMARY KEY,
    category_id INT NOT NULL,
    title VARCHAR(160) NOT NULL,
    body TEXT NOT NULL,
    sort INT NOT NULL DEFAULT 0,
    INDEX (category_id)
  )`,
  `CREATE TABLE IF NOT EXISTS panel_access (
    discord_id VARCHAR(25) PRIMARY KEY,
    allowed TINYINT NOT NULL,
    updated_by VARCHAR(64) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  // Hangi Discord rolleri hangi sekmeyi gorur (whitelist/lspd/bcso/ems/destek); satir yoksa .env.
  `CREATE TABLE IF NOT EXISTS panel_tab_roles (
    tab VARCHAR(16) PRIMARY KEY,
    roles JSON NOT NULL,
    updated_by VARCHAR(64) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  // Kisi bazinda sekme istisnasi (sekme ekraninda role tiklayip kisiyi acma/kapatma); satir yoksa rolune gore.
  `CREATE TABLE IF NOT EXISTS panel_dept_access (
    discord_id VARCHAR(25) NOT NULL,
    dept VARCHAR(16) NOT NULL,
    allowed TINYINT NOT NULL,
    updated_by VARCHAR(64) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (discord_id, dept)
  )`,
  // Ekonomi ozeti icin saatlik para kaydi (src/economy.js, 14 gun).
  `CREATE TABLE IF NOT EXISTS economy_snapshots (
    id INT AUTO_INCREMENT PRIMARY KEY,
    citizenid VARCHAR(16) NOT NULL,
    cash BIGINT NOT NULL,
    bank BIGINT NOT NULL,
    taken_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (citizenid, taken_at), INDEX (taken_at)
  )`,
  // Ret siniri dolan oyuncuya yoneticinin verdigi ek hak; her satir bir basvuru hakki.
  `CREATE TABLE IF NOT EXISTS apply_chances (
    id INT AUTO_INCREMENT PRIMARY KEY,
    discord_id VARCHAR(25) NOT NULL,
    dept VARCHAR(16) NOT NULL,
    granted_by VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (discord_id, dept)
  )`,
  // Tek satirlik site ayarlari (or. loadscreen: giris ekrani). value JSON.
  `CREATE TABLE IF NOT EXISTS site_settings (
    name VARCHAR(32) PRIMARY KEY,
    value JSON NOT NULL,
    updated_by VARCHAR(64) NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS updates (
    id INT AUTO_INCREMENT PRIMARY KEY,
    body TEXT NOT NULL,
    single TINYINT NOT NULL DEFAULT 0,
    popup TINYINT NOT NULL DEFAULT 0,
    image VARCHAR(80) NULL,
    date DATE NOT NULL,
    author_id VARCHAR(25) NOT NULL,
    author_name VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
];

async function init() {
  const { database, ...conn } = config.db;
  const boot = await mysql.createConnection({ ...conn, charset: 'utf8mb4' });
  await boot.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await boot.end();

  pool = mysql.createPool({
    ...config.db,
    charset: 'utf8mb4',
    connectionLimit: 8,
    dateStrings: false,
    timezone: 'Z',
    supportBigNumbers: true,
  });
  // Butun zamanlar UTC tutulur; tarayici yerel saate cevirir.
  pool.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
  for (const sql of SCHEMA) await pool.query(sql);
  // 19.10.2026: dept 8 karakterdi, "whitelist" kesilip "whitelis" yaziliyordu.
  await pool.query('ALTER TABLE applications MODIFY dept VARCHAR(16) NOT NULL');
  // 27.10.2026: yetkili "duzenleme iste" deyince oyuncu duzeltip tekrar gonderir; kac kez oldugu.
  await pool.query('ALTER TABLE applications ADD COLUMN IF NOT EXISTS revisions INT NOT NULL DEFAULT 0');
  await pool.query("UPDATE applications SET dept = 'whitelist' WHERE dept = 'whitelis'");  await pool.query('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
  // Acilista herkesin yetkisi bir sonraki istekte bottan yeniden okunur.
  await pool.query("UPDATE sessions SET access_at = '2000-01-01'");

  // Oyunun veritabani: karakterler. Discord <-> license eslesmesini DeniaV-weblink resource'u yazar.
  if (config.gameDb) {
    gamePool = mysql.createPool({ ...config.db, database: config.gameDb, charset: 'utf8mb4', connectionLimit: 3, timezone: 'Z' });
    await gamePool.query(`CREATE TABLE IF NOT EXISTS deniav_discord_links (
      license VARCHAR(80) PRIMARY KEY,
      discord_id VARCHAR(25) NOT NULL,
      name VARCHAR(64) NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX (discord_id)
    )`);
  }
}

const q = async (sql, params) => (await pool.query(sql, params))[0];
const one = async (sql, params) => (await q(sql, params))[0] || null;

const gq = async (sql, params) => (gamePool ? (await gamePool.query(sql, params))[0] : []);

module.exports = { init, q, one, gq, pool: () => pool };
