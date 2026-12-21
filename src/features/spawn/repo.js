// src/features/spawn/repo.js
// Pesan auto-spawn (rules, FAQ, kamus, dll.) disimpan di SQLite dan diedit lewat panel web.
// Web hanya menulis ke sini; bot yang menerapkannya ke Discord (lihat sync.js).
// Isi awal diimpor sekali dari src/messages/<folder>/*.json.

const fs   = require('fs');
const path = require('path');
const { db, getMessage } = require('../../database/db');

const MESSAGES_DIR = path.join(__dirname, '../../messages');
const ASSETS_DIR   = path.join(__dirname, '../../../assets');

const KEY_PATTERN   = /^[a-z0-9][a-z0-9-]{0,39}$/;
const GROUP_PATTERN = /^[a-z0-9][a-z0-9-]{0,29}$/;
const SNOWFLAKE     = /^\d{17,20}$/;
const RESERVED      = new Set(['server-monitor', 'announcement-panel', 'server-up-control']);

const MAX_TEXT       = 4000; // batas Discord untuk seluruh teks dalam satu pesan Components V2
const MAX_COMPONENTS = 40;
const MAX_SECTIONS   = 20;
const MAX_MEDIA      = 10;
const MAX_CAPTION    = 200;

const SEPARATORS = {
  none:          null,
  'line-small':  { divider: true,  spacing: 'Small' },
  'line-large':  { divider: true,  spacing: 'Large' },
  'space-small': { divider: false, spacing: 'Small' },
  'space-large': { divider: false, spacing: 'Large' },
};

db.exec(`
  CREATE TABLE IF NOT EXISTS spawn_entries (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    key             TEXT NOT NULL UNIQUE,
    grp             TEXT NOT NULL,
    channel         TEXT NOT NULL,
    data            TEXT NOT NULL,           -- JSON: { sections, buttons?, separator? }
    version         INTEGER NOT NULL DEFAULT 1,
    applied_version INTEGER NOT NULL DEFAULT 0,
    applied_at      TEXT,
    apply_error     TEXT,
    deleted         INTEGER NOT NULL DEFAULT 0,
    updated_by      TEXT,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS spawn_history (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    key        TEXT NOT NULL,
    action     TEXT NOT NULL,
    grp        TEXT,
    channel    TEXT,
    data       TEXT,  -- isi SEBELUM perubahan (kosong untuk "tambah")
    actor      TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS spawn_meta (key TEXT PRIMARY KEY);
`);

// ========================= IMPOR AWAL =========================

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (err) {
    console.error(`[SPAWN] Gagal membaca ${file}: ${err.message}`);
    return {};
  }
}

db.transaction(() => {
  if (db.prepare("SELECT 1 FROM spawn_meta WHERE key = 'seeded'").get()) return;
  const insert = db.prepare('INSERT OR IGNORE INTO spawn_entries (key, grp, channel, data) VALUES (?, ?, ?, ?)');

  const folders = fs.readdirSync(MESSAGES_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const folder of folders) {
    const files = fs.readdirSync(path.join(MESSAGES_DIR, folder)).filter((f) => f.endsWith('.json')).sort();
    // menu.json terakhir, supaya link ke pesan lain sudah ada saat menu dikirim.
    files.sort((a, b) => (a === 'menu.json') - (b === 'menu.json'));

    for (const file of files) {
      for (const [key, entry] of Object.entries(readJson(path.join(MESSAGES_DIR, folder, file)))) {
        const { channel, ...data } = entry;
        insert.run(key, folder, String(channel ?? ''), JSON.stringify(data));
      }
    }
  }
  db.prepare("INSERT INTO spawn_meta (key) VALUES ('seeded')").run();
}).immediate();

// ========================= BACA =========================

class SpawnError extends Error {}

const parse = (row) => row && ({
  id:             row.id,
  key:            row.key,
  group:          row.grp,
  channel:        row.channel,
  data:           JSON.parse(row.data),
  version:        row.version,
  appliedVersion: row.applied_version,
  appliedAt:      row.applied_at,
  applyError:     row.apply_error,
  deleted:        row.deleted === 1,
  updatedBy:      row.updated_by,
  updatedAt:      row.updated_at,
});

const list = () => db.prepare('SELECT * FROM spawn_entries ORDER BY id').all().map(parse);
const get  = (key) => parse(db.prepare('SELECT * FROM spawn_entries WHERE key = ?').get(key));

const groups = () => [...new Set(list().map((e) => e.group))].sort();

/** Id pesan di Discord (kalau sudah pernah terkirim). */
const messageId = (key) => getMessage(key)?.message_id ?? null;

/** Placeholder MSGID_<key> di teks yang pesan tujuannya belum terkirim. */
function pendingLinks(entry) {
  const text = (entry.data.sections ?? []).map((s) => s.text ?? '').join('\n');
  return [...new Set([...text.matchAll(/MSGID_([a-z0-9-]+)/g)].map((m) => m[1]))].filter((key) => !messageId(key));
}

function status(entry) {
  if (entry.applyError) return 'gagal';
  if (entry.version > entry.appliedVersion) return entry.deleted ? 'dihapus' : 'menunggu';
  return 'terkirim';
}

// ========================= FORM <-> DATA =========================

const toSepName = (sep) => (sep ? `${sep.divider ? 'line' : 'space'}-${String(sep.spacing).toLowerCase()}` : 'none');

/** Bagian tersimpan -> isian form. */
function toForm(sections = []) {
  return sections.map((s) => ({
    text:  s.text ?? '',
    sep:   toSepName(s.separator),
    media: (s.items ?? []).map((i) => (i.caption ? `${i.url} | ${i.caption}` : i.url)).join('\n'),
  }));
}

/** Body urlencoded (field berulang) -> isian form per bagian. */
function rawSections(body) {
  const list = (name) => [].concat(body[name] ?? []).map(String);
  const [text, sep, media] = [list('text'), list('sep'), list('media')];
  return text.map((t, i) => ({ text: t.replace(/\r\n?/g, '\n'), sep: sep[i] ?? 'none', media: (media[i] ?? '').replace(/\r\n?/g, '\n') }));
}

function parseMedia(line) {
  const [url, ...rest] = line.split(' | ');
  const item = { url: url.trim() };
  const caption = rest.join(' | ').trim();
  if (caption) item.caption = caption;
  return item;
}

function checkUrl(url) {
  if (url.length > 500) throw new SpawnError('Link gambar terlalu panjang.');
  if (url.startsWith('assets/')) {
    const name = url.slice('assets/'.length);
    if (!/^[\w.-]+$/.test(name) || name.startsWith('.') || !fs.existsSync(path.join(ASSETS_DIR, name))) {
      throw new SpawnError(`File gambar tidak ditemukan di folder assets: ${url.slice(0, 80)}`);
    }
  } else if (!/^https:\/\/\S+$/.test(url)) {
    throw new SpawnError(`Gambar harus berupa link https atau assets/nama-file: ${url.slice(0, 80)}`);
  }
}

/** Isian form -> bagian siap simpan. Bagian kosong dibuang. */
function buildSections(raw) {
  const sections = [];
  for (const row of raw) {
    const text  = row.text.trim();
    const lines = row.media.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!text && !lines.length) continue;
    if (!Object.hasOwn(SEPARATORS, row.sep)) throw new SpawnError('Pemisah tidak dikenal.');

    const section = {};
    if (text) section.text = text;
    if (lines.length) {
      if (lines.length > MAX_MEDIA) throw new SpawnError(`Satu bagian maksimal ${MAX_MEDIA} gambar.`);
      section.type  = 'media';
      section.items = lines.map(parseMedia);
      for (const item of section.items) {
        checkUrl(item.url);
        if (item.caption && item.caption.length > MAX_CAPTION) throw new SpawnError(`Keterangan gambar maksimal ${MAX_CAPTION} karakter.`);
      }
    }
    if (SEPARATORS[row.sep]) section.separator = { ...SEPARATORS[row.sep] };
    sections.push(section);
  }
  return sections;
}

// ========================= VALIDASI =========================

function componentCount(data) {
  const sections = data.sections ?? [];
  let n = 1; // container
  sections.forEach((s, i) => {
    if (s.text) n++;
    if (s.type === 'media' && s.items?.length) n++;
    if (i > 0 && sections[i - 1].separator) n++;
  });
  if (data.buttons?.length) n += 1 + data.buttons.length;
  return n;
}

function validate({ channel, group, data }) {
  if (!GROUP_PATTERN.test(group)) throw new SpawnError('Grup hanya boleh huruf kecil, angka, dan "-" (maksimal 30 karakter).');
  if (!SNOWFLAKE.test(channel)) throw new SpawnError('ID channel tidak valid.');
  if (!data.sections.length) throw new SpawnError('Isi minimal satu bagian (teks atau gambar).');
  if (data.sections.length > MAX_SECTIONS) throw new SpawnError(`Maksimal ${MAX_SECTIONS} bagian.`);

  const total = data.sections.reduce((sum, s) => sum + (s.text?.length ?? 0), 0);
  if (total > MAX_TEXT) throw new SpawnError(`Total teks ${total} karakter; batas Discord ${MAX_TEXT} per pesan. Pecah jadi pesan lain.`);
  if (componentCount(data) > MAX_COMPONENTS) throw new SpawnError(`Terlalu banyak komponen (maksimal ${MAX_COMPONENTS}). Kurangi bagian atau pemisah.`);
}

// ========================= TULIS (dari web) =========================

const record = (key, action, actor, before = null) =>
  db.prepare('INSERT INTO spawn_history (key, action, grp, channel, data, actor) VALUES (?, ?, ?, ?, ?, ?)')
    .run(key, action, before?.group ?? null, before?.channel ?? null, before ? JSON.stringify(before.data) : null, actor);

const create = db.transaction((key, { group, channel, sections }, actor) => {
  const name = String(key ?? '').trim();
  if (!KEY_PATTERN.test(name)) throw new SpawnError('Key hanya boleh huruf kecil, angka, dan "-" (maksimal 40 karakter).');
  if (RESERVED.has(name) || db.prepare('SELECT 1 FROM spawn_entries WHERE key = ?').get(name)) {
    throw new SpawnError(`Key "${name}" sudah dipakai.`);
  }
  const data = { sections };
  validate({ channel, group, data });
  db.prepare('INSERT INTO spawn_entries (key, grp, channel, data, updated_by) VALUES (?, ?, ?, ?, ?)')
    .run(name, group, channel, JSON.stringify(data), actor);
  record(name, 'tambah', actor);
  return name;
});

const update = db.transaction((key, { group, channel, sections }, actor) => {
  const before = get(key);
  if (!before || before.deleted) throw new SpawnError('Pesan tidak ditemukan.');

  const data = { ...before.data, sections }; // tombol/separator bawaan data awal ikut terjaga
  validate({ channel, group, data });
  if (group === before.group && channel === before.channel && JSON.stringify(data) === JSON.stringify(before.data)) return;

  db.prepare(`UPDATE spawn_entries SET grp = ?, channel = ?, data = ?, version = version + 1,
              apply_error = NULL, updated_by = ?, updated_at = datetime('now', 'localtime') WHERE key = ?`)
    .run(group, channel, JSON.stringify(data), actor, key);
  record(key, 'ubah', actor, before);
});

/** Tandai hapus; bot yang menghapus pesan di Discord lalu membuang barisnya. */
const remove = db.transaction((key, actor) => {
  const before = get(key);
  if (!before || before.deleted) throw new SpawnError('Pesan tidak ditemukan.');
  db.prepare(`UPDATE spawn_entries SET deleted = 1, version = version + 1, apply_error = NULL,
              updated_by = ?, updated_at = datetime('now', 'localtime') WHERE key = ?`).run(actor, key);
  record(key, 'hapus', actor, before);
});

const history = (key, limit = 100) => {
  const rows = key
    ? db.prepare('SELECT * FROM spawn_history WHERE key = ? ORDER BY id DESC LIMIT ?').all(key, limit)
    : db.prepare('SELECT * FROM spawn_history ORDER BY id DESC LIMIT ?').all(limit);
  return rows.map((r) => ({ ...r, data: r.data ? JSON.parse(r.data) : null }));
};

/** Kembalikan pesan ke isi sebelum perubahan pada entri riwayat tersebut. */
const restore = db.transaction((id, actor) => {
  const entry = db.prepare('SELECT * FROM spawn_history WHERE id = ?').get(id);
  if (!entry || !entry.data) throw new SpawnError('Versi ini tidak bisa dipulihkan.');

  const before = get(entry.key);
  db.prepare(`
    INSERT INTO spawn_entries (key, grp, channel, data, updated_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET grp = excluded.grp, channel = excluded.channel, data = excluded.data,
      deleted = 0, version = version + 1, apply_error = NULL, updated_by = excluded.updated_by,
      updated_at = datetime('now', 'localtime')
  `).run(entry.key, entry.grp, entry.channel, entry.data, actor);
  record(entry.key, 'pulihkan', actor, before);
  return entry.key;
});

/** Kirim ulang ke Discord tanpa mengubah isi (pengganti /reload). */
const requestApply = (key) =>
  db.prepare('UPDATE spawn_entries SET version = version + 1, apply_error = NULL WHERE key = ? AND deleted = 0').run(key).changes > 0;

const requestApplyAll = () =>
  db.prepare('UPDATE spawn_entries SET version = version + 1, apply_error = NULL WHERE deleted = 0').run().changes;

// ========================= BOT =========================

const pending = () => db.prepare('SELECT * FROM spawn_entries WHERE version > applied_version ORDER BY id').all().map(parse);

/** Catat hasil penerapan untuk versi yang diproses; edit yang masuk saat itu tetap menunggu. */
const markApplied = (key, version, error = null) =>
  db.prepare(`UPDATE spawn_entries SET applied_version = ?, apply_error = ?,
              applied_at = CASE WHEN ? IS NULL THEN datetime('now', 'localtime') ELSE applied_at END WHERE key = ?`)
    .run(version, error, error, key);

const purge = (key, version) =>
  db.prepare('DELETE FROM spawn_entries WHERE key = ? AND deleted = 1 AND version = ?').run(key, version);

/** Pesan yang memuat link ke `key` perlu dikirim ulang setelah id pesannya berubah. */
const touchDependents = (key) =>
  db.prepare(`UPDATE spawn_entries SET version = version + 1
              WHERE key != ? AND deleted = 0 AND instr(data, ?) > 0`).run(key, `MSGID_${key}`).changes;

module.exports = {
  SpawnError, SEPARATORS, MAX_TEXT, MAX_COMPONENTS, MAX_SECTIONS,
  list, get, groups, messageId, pendingLinks, status,
  toForm, rawSections, buildSections,
  create, update, remove, history, restore, requestApply, requestApplyAll,
  pending, markApplied, purge, touchDependents,
};
