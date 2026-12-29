// src/features/honeypot/repo.js
// Skema + query database khusus honeypot.
// Koneksi SQLite tetap dimiliki database/db.js.

const { db } = require('../../database/db');

db.exec(`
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
`);

// Migrations: tambah kolom baru jika belum ada
try { db.exec(`ALTER TABLE honeypot_config ADD COLUMN excluded_roles TEXT NOT NULL DEFAULT '[]'`); } catch (_) {}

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

module.exports = {
  getHoneypotConfig, setHoneypotConfig, updateHoneypotMsgId, unsetHoneypotChannel, unsetLogChannel, unsetHoneypotMsgId, deleteHoneypotConfig, logHoneypotEvent, getModeratedCount, getTotalModerated, getHoneypotMessages, setHoneypotMessages,
};
