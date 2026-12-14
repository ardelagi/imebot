// src/features/faq/repo.js
// Penyimpanan prefix command (SQLite). Dipakai bot (/prefix, .help, auto reply) dan panel web.
// Semua aturan validasi ada di sini supaya Discord dan web selalu sama.

const fs   = require('fs');
const path = require('path');
const { db } = require('../../database/db');

const SEED_FILE       = path.join(__dirname, 'data/commands.json');
const AUTOREPLY_FILE  = path.join(__dirname, 'data/autoReplies.json');
const NAME_PATTERN    = /^[a-z0-9_-]{1,32}$/;
const MAX_DESCRIPTION = 100;
const MAX_RESPONSE    = 4000; // batas teks Components V2
const RESERVED        = new Set(['help']);

db.exec(`
  CREATE TABLE IF NOT EXISTS prefix_commands (
    name        TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    response    TEXT,
    updated_by  TEXT,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS prefix_meta (key TEXT PRIMARY KEY);
`);

// Impor commands.json sekali saja. Penanda di prefix_meta mencegah
// command yang sudah dihapus muncul lagi saat restart.
db.transaction(() => {
  if (db.prepare("SELECT 1 FROM prefix_meta WHERE key = 'seeded'").get()) return;
  const seed   = JSON.parse(fs.readFileSync(SEED_FILE, 'utf-8'));
  const insert = db.prepare('INSERT OR IGNORE INTO prefix_commands (name, description, response) VALUES (?, ?, ?)');
  for (const [name, cmd] of Object.entries(seed)) {
    insert.run(name, cmd.description || 'Tidak ada deskripsi', cmd.response ?? null);
  }
  db.prepare("INSERT INTO prefix_meta (key) VALUES ('seeded')").run();
}).immediate();

/** Error yang pesannya aman ditampilkan ke admin. */
class CommandError extends Error {}

/** @returns {Record<string, {description: string, response: string|null, updatedBy: string|null, updatedAt: string}>} */
function getAll() {
  const all = Object.create(null); // ".constructor" dkk. tidak boleh dianggap command
  const rows = db.prepare('SELECT * FROM prefix_commands ORDER BY rowid').all();
  for (const row of rows) {
    all[row.name] = {
      description: row.description,
      response:    row.response,
      updatedBy:   row.updated_by,
      updatedAt:   row.updated_at,
    };
  }
  return all;
}

function get(name) {
  return getAll()[name] ?? null;
}

function clean(description, response) {
  const desc = String(description ?? '').replace(/\s+/g, ' ').trim() || 'Tidak ada deskripsi';
  const resp = String(response ?? '').replace(/\r\n?/g, '\n').trim();
  if (desc.length > MAX_DESCRIPTION) throw new CommandError(`Deskripsi maksimal ${MAX_DESCRIPTION} karakter.`);
  if (!resp) throw new CommandError('Response tidak boleh kosong.');
  if (resp.length > MAX_RESPONSE) throw new CommandError(`Response maksimal ${MAX_RESPONSE} karakter.`);
  return { desc, resp };
}

function assertEditable(name) {
  if (RESERVED.has(name)) throw new CommandError(`Command "${name}" adalah bawaan bot dan tidak bisa diubah.`);
  if (!get(name)) throw new CommandError(`Command "${name}" tidak ditemukan.`);
}

function create(name, { description, response }, actor) {
  const key = String(name ?? '').trim().toLowerCase();
  if (!NAME_PATTERN.test(key)) {
    throw new CommandError('Nama hanya boleh huruf kecil, angka, "-" atau "_" (maksimal 32 karakter).');
  }
  if (RESERVED.has(key) || get(key)) throw new CommandError(`Command "${key}" sudah ada.`);
  const { desc, resp } = clean(description, response);
  db.prepare('INSERT INTO prefix_commands (name, description, response, updated_by) VALUES (?, ?, ?, ?)')
    .run(key, desc, resp, actor);
  return key;
}

function update(name, { description, response }, actor) {
  assertEditable(name);
  const { desc, resp } = clean(description, response);
  db.prepare(`
    UPDATE prefix_commands
    SET description = ?, response = ?, updated_by = ?, updated_at = datetime('now', 'localtime')
    WHERE name = ?
  `).run(desc, resp, actor, name);
}

/** Jumlah aturan auto reply yang memanggil command ini. */
function autoReplyUsage(name) {
  try {
    const { autoReplies = [] } = JSON.parse(fs.readFileSync(AUTOREPLY_FILE, 'utf-8'));
    return autoReplies.filter((rule) => rule.command === name).length;
  } catch {
    return 0;
  }
}

function remove(name) {
  assertEditable(name);
  if (autoReplyUsage(name)) {
    throw new CommandError(`Command "${name}" masih dipakai auto reply. Hapus dulu aturannya di autoReplies.json.`);
  }
  db.prepare('DELETE FROM prefix_commands WHERE name = ?').run(name);
}

module.exports = {
  getAll, get, create, update, remove, autoReplyUsage,
  CommandError, RESERVED, MAX_DESCRIPTION, MAX_RESPONSE,
};
