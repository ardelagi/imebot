// src/features/faq/repo.js
// Penyimpanan prefix command (SQLite). Dipakai bot (.help, auto reply) dan panel web.
// Semua aturan validasi ada di sini supaya Discord dan web selalu sama.

const { db } = require('./schema');

const NAME_PATTERN    = /^[a-z0-9_-]{1,32}$/;
const MAX_DESCRIPTION = 100;
const MAX_RESPONSE    = 4000; // batas teks Components V2
const RESERVED        = new Set(['help', 'direktori', 'serverup']);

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

function record(name, action, actor, before = null) {
  db.prepare('INSERT INTO prefix_history (name, action, description, response, actor) VALUES (?, ?, ?, ?, ?)')
    .run(name, action, before?.description ?? null, before?.response ?? null, actor);
}

const create = db.transaction((name, { description, response }, actor) => {
  const key = String(name ?? '').trim().toLowerCase();
  if (!NAME_PATTERN.test(key)) {
    throw new CommandError('Nama hanya boleh huruf kecil, angka, "-" atau "_" (maksimal 32 karakter).');
  }
  if (RESERVED.has(key) || get(key)) throw new CommandError(`Command "${key}" sudah ada.`);
  const { desc, resp } = clean(description, response);
  db.prepare('INSERT INTO prefix_commands (name, description, response, updated_by) VALUES (?, ?, ?, ?)')
    .run(key, desc, resp, actor);
  record(key, 'tambah', actor);
  return key;
});

function write(name, desc, resp, actor) {
  db.prepare(`
    INSERT INTO prefix_commands (name, description, response, updated_by) VALUES (?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET
      description = excluded.description,
      response    = excluded.response,
      updated_by  = excluded.updated_by,
      updated_at  = datetime('now', 'localtime')
  `).run(name, desc, resp, actor);
}

const update = db.transaction((name, { description, response }, actor) => {
  assertEditable(name);
  const before = get(name);
  const { desc, resp } = clean(description, response);
  if (desc === before.description && resp === before.response) return;
  write(name, desc, resp, actor);
  record(name, 'ubah', actor, before);
});

/** Jumlah aturan auto reply yang memanggil command ini. */
function autoReplyUsage(name) {
  return db.prepare('SELECT COUNT(*) AS n FROM autoreply_rules WHERE command = ?').get(name).n;
}

const remove = db.transaction((name, actor) => {
  assertEditable(name);
  if (autoReplyUsage(name)) {
    throw new CommandError(`Command "${name}" masih dipakai auto reply. Hapus atau ubah dulu aturannya.`);
  }
  const before = get(name);
  db.prepare('DELETE FROM prefix_commands WHERE name = ?').run(name);
  record(name, 'hapus', actor, before);
});

/** Riwayat terbaru lebih dulu; bisa disaring per command. */
function history(name, limit = 100) {
  const where = name ? 'WHERE name = ?' : '';
  return db.prepare(`SELECT * FROM prefix_history ${where} ORDER BY id DESC LIMIT ?`)
    .all(...(name ? [name, limit] : [limit]));
}

/** Kembalikan command ke isi sebelum perubahan pada entri riwayat tersebut. */
const restore = db.transaction((id, actor) => {
  const entry = db.prepare('SELECT * FROM prefix_history WHERE id = ?').get(id);
  if (!entry || entry.response === null) throw new CommandError('Versi ini tidak bisa dipulihkan.');
  const before = get(entry.name);
  write(entry.name, entry.description, entry.response, actor);
  record(entry.name, 'pulihkan', actor, before);
  return entry.name;
});

module.exports = {
  getAll, get, create, update, remove, history, restore, autoReplyUsage,
  CommandError, RESERVED, MAX_DESCRIPTION, MAX_RESPONSE,
};
