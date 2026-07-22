// src/database/db.js
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, 'bot.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ========================= TABLE SETUP =========================

db.exec(`
  CREATE TABLE IF NOT EXISTS spawned_messages (
    key         TEXT PRIMARY KEY,
    channel_id  TEXT NOT NULL,
    message_id  TEXT NOT NULL,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS honeypot_config (
    guild_id              TEXT PRIMARY KEY,
    honeypot_channel_id   TEXT,
    honeypot_msg_id       TEXT,
    log_channel_id        TEXT,
    action                TEXT NOT NULL DEFAULT 'softban',
    excluded_roles        TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS honeypot_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    timestamp  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS honeypot_messages (
    guild_id         TEXT PRIMARY KEY,
    warning_message  TEXT,
    dm_message       TEXT,
    log_message      TEXT
  );

  CREATE TABLE IF NOT EXISTS event_stats (
    key        TEXT PRIMARY KEY,
    value      INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS announcement_schedules (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    type         TEXT NOT NULL CHECK(type IN ('maintenance','restart')),
    hour         INTEGER NOT NULL,
    minute       INTEGER NOT NULL,
    label        TEXT NOT NULL,
    estimasi     TEXT NOT NULL,
    active       INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS announcement_sent (
    key        TEXT PRIMARY KEY,
    sent_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

// Migrations: tambah kolom baru jika belum ada
try { db.exec(`ALTER TABLE honeypot_config ADD COLUMN excluded_roles TEXT NOT NULL DEFAULT '[]'`); } catch (_) {}

// ========================= SPAWNED MESSAGES =========================

function getMessage(key) {
  return db.prepare('SELECT * FROM spawned_messages WHERE key = ?').get(key) || null;
}

function upsertMessage(key, channelId, messageId) {
  db.prepare(`
    INSERT INTO spawned_messages (key, channel_id, message_id, updated_at)
    VALUES (?, ?, ?, datetime('now', 'localtime'))
    ON CONFLICT(key) DO UPDATE SET
      channel_id = excluded.channel_id,
      message_id = excluded.message_id,
      updated_at = excluded.updated_at
  `).run(key, channelId, messageId);
}

function deleteMessage(key) {
  db.prepare('DELETE FROM spawned_messages WHERE key = ?').run(key);
}

function getAllMessages() {
  return db.prepare('SELECT * FROM spawned_messages').all();
}

// ========================= HONEYPOT CONFIG =========================

function parseConfig(row) {
  if (!row) return null;
  return {
    guild_id: row.guild_id,
    honeypot_channel_id: row.honeypot_channel_id || null,
    honeypot_msg_id: row.honeypot_msg_id || null,
    log_channel_id: row.log_channel_id || null,
    action: ['softban', 'ban', 'disabled'].includes(row.action) ? row.action : 'softban',
    excluded_roles: JSON.parse(row.excluded_roles || '[]'),
  };
}

function getHoneypotConfig(guildId) {
  return parseConfig(db.prepare('SELECT * FROM honeypot_config WHERE guild_id = ?').get(guildId));
}

function setHoneypotConfig(config) {
  db.prepare(`
    INSERT INTO honeypot_config (guild_id, honeypot_channel_id, honeypot_msg_id, log_channel_id, action, excluded_roles)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      honeypot_channel_id = excluded.honeypot_channel_id,
      honeypot_msg_id     = excluded.honeypot_msg_id,
      log_channel_id      = excluded.log_channel_id,
      action              = excluded.action,
      excluded_roles      = excluded.excluded_roles
  `).run(
    config.guild_id,
    config.honeypot_channel_id,
    config.honeypot_msg_id,
    config.log_channel_id,
    config.action,
    JSON.stringify(config.excluded_roles || [])
  );
}

function updateHoneypotMsgId(guildId, msgId) {
  db.prepare(`UPDATE honeypot_config SET honeypot_msg_id = ? WHERE guild_id = ?`).run(msgId, guildId);
}

function unsetHoneypotChannel(guildId, channelId) {
  db.prepare(`UPDATE honeypot_config SET honeypot_channel_id = NULL, honeypot_msg_id = NULL WHERE guild_id = ? AND honeypot_channel_id = ?`).run(guildId, channelId);
}

function unsetLogChannel(guildId, channelId) {
  db.prepare(`UPDATE honeypot_config SET log_channel_id = NULL WHERE guild_id = ? AND log_channel_id = ?`).run(guildId, channelId);
}

function unsetHoneypotMsgId(guildId, messageId) {
  db.prepare(`UPDATE honeypot_config SET honeypot_msg_id = NULL WHERE guild_id = ? AND honeypot_msg_id = ?`).run(guildId, messageId);
}

function deleteHoneypotConfig(guildId) {
  db.prepare('DELETE FROM honeypot_config WHERE guild_id = ?').run(guildId);
}

// ========================= HONEYPOT EVENTS =========================

function logHoneypotEvent(guildId, userId) {
  db.prepare(`INSERT INTO honeypot_events (guild_id, user_id) VALUES (?, ?)`).run(guildId, userId);
}

function getModeratedCount(guildId) {
  const row = db.prepare('SELECT COUNT(*) as count FROM honeypot_events WHERE guild_id = ?').get(guildId);
  return row ? row.count : 0;
}

function getTotalModerated() {
  const row = db.prepare('SELECT MAX(id) as count FROM honeypot_events').get();
  return row ? (row.count || 0) : 0;
}

// ========================= HONEYPOT MESSAGES =========================

function getHoneypotMessages(guildId) {
  const row = db.prepare('SELECT * FROM honeypot_messages WHERE guild_id = ?').get(guildId);
  return {
    warning_message: row?.warning_message || null,
    dm_message: row?.dm_message || null,
    log_message: row?.log_message || null,
  };
}

function setHoneypotMessages(guildId, messages) {
  if (!messages.warning_message && !messages.dm_message && !messages.log_message) {
    db.prepare('DELETE FROM honeypot_messages WHERE guild_id = ?').run(guildId);
    return;
  }
  db.prepare(`
    INSERT INTO honeypot_messages (guild_id, warning_message, dm_message, log_message)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      warning_message = excluded.warning_message,
      dm_message      = excluded.dm_message,
      log_message     = excluded.log_message
  `).run(guildId, messages.warning_message || null, messages.dm_message || null, messages.log_message || null);
}

// ========================= EVENT STATS =========================

const _upsertStat = db.prepare(`
  INSERT INTO event_stats (key, value, updated_at)
  VALUES (?, ?, datetime('now', 'localtime'))
  ON CONFLICT(key) DO UPDATE SET
    value      = excluded.value,
    updated_at = excluded.updated_at
`);

function getStat(key) {
  const row = db.prepare('SELECT value FROM event_stats WHERE key = ?').get(key);
  return row?.value ?? 0;
}

function setStat(key, value) {
  _upsertStat.run(key, value);
}

function getAllStats() {
  return db.prepare('SELECT key, value FROM event_stats').all();
}

function resetStat(key) {
  _upsertStat.run(key, 0);
}

function resetAllStats() {
  db.prepare('UPDATE event_stats SET value = 0, updated_at = datetime(\'now\', \'localtime\')').run();
}

// ========================= ANNOUNCEMENT SCHEDULES =========================

function getSchedules(guildId) {
  return db.prepare(
    'SELECT * FROM announcement_schedules WHERE guild_id = ? ORDER BY hour, minute'
  ).all(guildId);
}

function getSchedule(id) {
  return db.prepare('SELECT * FROM announcement_schedules WHERE id = ?').get(id) || null;
}

function addSchedule(guildId, type, hour, minute, label, estimasi) {
  const result = db.prepare(`
    INSERT INTO announcement_schedules (guild_id, type, hour, minute, label, estimasi, active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(guildId, type, hour, minute, label, estimasi);
  return result.lastInsertRowid;
}

function setScheduleActive(id, active) {
  db.prepare('UPDATE announcement_schedules SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
}

function deleteSchedule(id) {
  db.prepare('DELETE FROM announcement_schedules WHERE id = ?').run(id);
}

// ========================= ANTI-DUPLICATE ANNOUNCEMENT =========================

/**
 * Cek apakah announcement sudah dikirim hari ini untuk schedule tertentu.
 * key format: "YYYY-MM-DD_scheduleId"
 */
function isAnnouncementSent(key) {
  const row = db.prepare('SELECT 1 FROM announcement_sent WHERE key = ?').get(key);
  return !!row;
}

function markAnnouncementSent(key) {
  db.prepare('INSERT OR IGNORE INTO announcement_sent (key) VALUES (?)').run(key);
}

/**
 * Hapus record lama (> 7 hari) — jalankan sekali sehari
 */
function cleanOldAnnouncementSent() {
  db.prepare(`
    DELETE FROM announcement_sent
    WHERE sent_at < datetime('now', '-7 days', 'localtime')
  `).run();
}

module.exports = {
  db,
  // spawned messages
  getMessage, upsertMessage, deleteMessage, getAllMessages,
  // honeypot config
  getHoneypotConfig, setHoneypotConfig, updateHoneypotMsgId,
  unsetHoneypotChannel, unsetLogChannel, unsetHoneypotMsgId, deleteHoneypotConfig,
  // honeypot events
  logHoneypotEvent, getModeratedCount, getTotalModerated,
  // honeypot messages
  getHoneypotMessages, setHoneypotMessages,
  // event stats
  getStat, setStat, getAllStats, resetStat, resetAllStats,
  // announcement schedules
  getSchedules, getSchedule, addSchedule, setScheduleActive, deleteSchedule,
  // anti-duplicate
  isAnnouncementSent, markAnnouncementSent, cleanOldAnnouncementSent,
};
