// src/features/announcement/repo.js
// Skema + query jadwal announcement dan anti-duplikat.
// Koneksi SQLite tetap dimiliki database/db.js.

const { db } = require('../../database/db');

db.exec(`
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

/** Error yang pesannya aman ditampilkan ke user. */
class ScheduleError extends Error {}

/** Validasi bersama untuk modal Discord dan form web. */
function createSchedule(guildId, input) {
  const text     = (value) => String(value ?? '').trim();
  const type     = text(input.type).toLowerCase();
  const hour     = text(input.hour);
  const minute   = text(input.minute);
  const label    = text(input.label);
  const estimasi = text(input.estimasi);
  const within   = (value, max) => /^\d{1,2}$/.test(value) && Number(value) <= max;

  if (!['maintenance', 'restart'].includes(type)) throw new ScheduleError('Type harus maintenance atau restart.');
  if (!within(hour, 23)) throw new ScheduleError('Jam harus angka 0–23.');
  if (!within(minute, 59)) throw new ScheduleError('Menit harus angka 0–59.');
  if (!label || label.length > 30) throw new ScheduleError('Label wajib diisi, maksimal 30 karakter.');
  if (!estimasi || estimasi.length > 20) throw new ScheduleError('Estimasi wajib diisi, maksimal 20 karakter.');

  const id = addSchedule(guildId, type, Number(hour), Number(minute), label, estimasi);
  return getSchedule(id);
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
  ScheduleError, createSchedule, getSchedules, getSchedule, addSchedule, setScheduleActive, deleteSchedule, isAnnouncementSent, markAnnouncementSent, cleanOldAnnouncementSent,
};
