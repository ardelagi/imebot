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

  CREATE TABLE IF NOT EXISTS event_stats (
    key        TEXT PRIMARY KEY,
    value      INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

`);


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

module.exports = {
  db,
  // spawned messages
  getMessage, upsertMessage, deleteMessage, getAllMessages,
  // event stats
  getStat, setStat, getAllStats, resetStat, resetAllStats,
};
