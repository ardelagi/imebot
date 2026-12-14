// src/features/faq/schema.js
// Tabel FAQ + impor data awal. Tiap langkah hanya jalan sekali (ditandai di prefix_meta),
// jadi data yang sudah diubah atau dihapus tidak muncul lagi saat restart.

const fs   = require('fs');
const path = require('path');
const { db } = require('../../database/db');

const readData = (file) => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', file), 'utf-8'));

db.exec(`
  CREATE TABLE IF NOT EXISTS prefix_commands (
    name        TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    response    TEXT,
    updated_by  TEXT,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS prefix_history (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    action      TEXT NOT NULL,
    description TEXT,  -- isi SEBELUM perubahan (kosong untuk "tambah")
    response    TEXT,
    actor       TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS autoreply_rules (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    command  TEXT NOT NULL,
    channels TEXT NOT NULL, -- JSON array
    keywords TEXT NOT NULL, -- JSON array
    cooldown INTEGER NOT NULL -- milidetik
  );
  CREATE TABLE IF NOT EXISTS prefix_meta (key TEXT PRIMARY KEY);
`);

function once(key, work) {
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM prefix_meta WHERE key = ?').get(key)) return;
    work();
    db.prepare('INSERT INTO prefix_meta (key) VALUES (?)').run(key);
  }).immediate();
}

once('seeded', () => {
  const insert = db.prepare('INSERT OR IGNORE INTO prefix_commands (name, description, response) VALUES (?, ?, ?)');
  for (const [name, cmd] of Object.entries(readData('commands.json'))) {
    insert.run(name, cmd.description || 'Tidak ada deskripsi', cmd.response ?? null);
  }
});

once('seeded_autoreply', () => {
  const insert = db.prepare('INSERT INTO autoreply_rules (command, channels, keywords, cooldown) VALUES (?, ?, ?, ?)');
  for (const rule of readData('autoReplies.json').autoReplies ?? []) {
    insert.run(
      rule.command,
      JSON.stringify(rule.channels ?? []),
      JSON.stringify(rule.keywords ?? []),
      Number.isFinite(rule.cooldown) ? rule.cooldown : 30000,
    );
  }
});

// Hanya mengisi deskripsi yang masih kosong; commands.json sengaja tidak diubah
// supaya git pull di server tidak bentrok.
once('descriptions_v1', () => {
  const fill = db.prepare("UPDATE prefix_commands SET description = ? WHERE name = ? AND description = 'Tidak ada deskripsi'");
  fill.run('Link Discord untuk refund', 'refund');
  fill.run('Link Discord Luxury', 'luxury');
  fill.run('Link Discord FiniAC', 'finiac');
});

module.exports = { db };
