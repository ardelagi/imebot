// src/features/directory/repo.js
// Direktori instansi, bisnis, dan gang. Panel Discord (panel.js) menulis ke sini; sync.js menerapkannya.

const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');
const { db } = require('../../database/db');
const config = require('../../config');
const faq    = require('../faq/repo');

const ROOT       = path.join(__dirname, '../../..');
const ASSETS_DIR = path.join(ROOT, 'assets');
const LOGO_DIR   = path.join(ROOT, 'data/logos');

const CATEGORIES = {
  instansi: {
    label: 'Instansi', title: 'Daftar Instansi',
    sections: { kepolisian: 'Kepolisian', pemerintahan: 'Pemerintahan & Hukum', medis: 'Medis', lainnya: 'Lainnya' },
  },
  bisnis: { label: 'Bisnis', title: 'Daftar Bisnis', sections: { bisnis: 'Bisnis' } },
  gang: {
    label: 'Gang', title: 'Daftar Gang',
    // Urutan = hierarki, dari yang tertinggi.
    sections: {
      'high-table': 'High Table', mafia: 'Mafia', 'crime-syndicate': 'Crime Syndicate',
      official: 'Official Gang', unofficial: 'Unofficial Gang', family: 'Family',
    },
  },
};

const RECRUITMENT = { '': 'Tidak ditampilkan', buka: 'Buka', tutup: 'Tutup' };

const MAX_NAME = 80;
const MAX_DESCRIPTION = 200;
const MAX_LEADER = 60;
const MAX_LINK = 200;
const MAX_EXTRA_LOGOS = 3;
const MAX_LOGO_BYTES = 10 * 1024 * 1024; // unggahan; disimpan setelah dikecilkan (logo.js)

const SEED = {
  instansi: {
    kepolisian: ['Los Santos Police Department', 'San Andreas State Police', 'Sheriff Los Santos County', 'San Andreas Park Ranger'],
    pemerintahan: ['San Andreas Government', 'Department of Justice', 'Department of Corrections'],
    medis: ['IME Medical Center', 'Roxwood Hospital'],
    lainnya: ['Altion', 'Imedia'],
  },
  bisnis: { bisnis: ['IME Customs and Repair', 'Up N Atom', 'Kerta Garage', 'Queen Beach', 'Burgenk969 Resto'] },
};

db.exec(`
  CREATE TABLE IF NOT EXISTS directory_entries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    category    TEXT NOT NULL,
    section     TEXT NOT NULL,
    name        TEXT NOT NULL,
    logo        TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    leader      TEXT NOT NULL DEFAULT '',
    link        TEXT NOT NULL DEFAULT '',
    recruitment TEXT NOT NULL DEFAULT '',
    position    INTEGER NOT NULL,
    active      INTEGER NOT NULL DEFAULT 1,
    updated_by  TEXT,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS directory_state (
    category        TEXT PRIMARY KEY,
    published       INTEGER NOT NULL DEFAULT 0,
    version         INTEGER NOT NULL DEFAULT 1,
    applied_version INTEGER NOT NULL DEFAULT 0,
    force           INTEGER NOT NULL DEFAULT 0,
    apply_error     TEXT
  );
  CREATE TABLE IF NOT EXISTS directory_pages (key TEXT PRIMARY KEY, hash TEXT NOT NULL);
`);

// Kolom menyusul untuk database yang sudah berjalan.
if (!db.prepare('PRAGMA table_info(directory_entries)').all().some((c) => c.name === 'extra_logos')) {
  db.exec("ALTER TABLE directory_entries ADD COLUMN extra_logos TEXT NOT NULL DEFAULT '[]'");
}

db.transaction(() => {
  // Baris state sekaligus penanda bahwa isi awal sudah pernah dimasukkan.
  if (db.prepare('SELECT 1 FROM directory_state').get()) return;
  const addState = db.prepare('INSERT INTO directory_state (category) VALUES (?)');
  Object.keys(CATEGORIES).forEach((c) => addState.run(c));

  const add = db.prepare('INSERT INTO directory_entries (category, section, name, position) VALUES (?, ?, ?, ?)');
  let position = 0;
  for (const [category, sections] of Object.entries(SEED)) {
    for (const [section, names] of Object.entries(sections)) {
      for (const name of names) add.run(category, section, name, ++position);
    }
  }

  for (const [category, { label }] of Object.entries(CATEGORIES)) {
    const channel = config.directory.channels[category];
    try {
      faq.create(category, { description: `Daftar ${label.toLowerCase()} IME Roleplay`, response: `Daftar ${label.toLowerCase()} IME Roleplay ada di <#${channel}>.` }, 'sistem');
    } catch (err) {
      if (!(err instanceof faq.CommandError)) throw err; // command sudah dibuat admin: biarkan
    }
  }
}).immediate();

class DirectoryError extends Error {}

// ========================= BACA =========================

const list = (category) => db.prepare('SELECT * FROM directory_entries WHERE category = ? ORDER BY position, id').all(category);
const get = (id) => db.prepare('SELECT * FROM directory_entries WHERE id = ?').get(Number(id)) ?? null;
const state = (category) => db.prepare('SELECT * FROM directory_state WHERE category = ?').get(category);

const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'logo';

function findFile(value) {
  const [folder, name] = value.split('/');
  const file = path.join(folder === 'logos' ? LOGO_DIR : ASSETS_DIR, path.basename(name));
  return fs.existsSync(file) ? file : null;
}

/** File logo utama: pilihan admin, atau assets/<kategori>-<nama>.png kalau ada. */
const logoFile = (entry) => findFile(entry.logo || `assets/${entry.category}-${slug(entry.name)}.png`);

const extraFiles = (entry) => JSON.parse(entry.extra_logos || '[]').map(findFile).filter(Boolean);

// ========================= LOGO =========================

function checkPng(buffer) {
  if (buffer.length > MAX_LOGO_BYTES) throw new DirectoryError('Logo maksimal 10 MB.');
  if (buffer.length < 24 || buffer.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new DirectoryError('Logo harus file PNG.');
}

/** @returns {string} nilai kolom logo */
function storeLogo({ category, name }, upload) {
  checkPng(upload);
  fs.mkdirSync(LOGO_DIR, { recursive: true });
  // Nama unik supaya file lama tidak tertimpa dan perubahan logo terdeteksi.
  const file = `${category}-${slug(name).slice(0, 40)}-${crypto.randomBytes(4).toString('hex')}.png`;
  fs.writeFileSync(path.join(LOGO_DIR, file), upload);
  return `logos/${file}`;
}

// ========================= TULIS =========================

const bump = (category) => db.prepare('UPDATE directory_state SET version = version + 1, apply_error = NULL WHERE category = ?').run(category);
const nextPosition = () => db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM directory_entries').get().n;

function clean(input) {
  const line = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const [category, section] = String(input.target ?? '').split(':');
  if (!Object.hasOwn(CATEGORIES, category) || !Object.hasOwn(CATEGORIES[category].sections, section ?? '')) {
    throw new DirectoryError('Pilih kategori atau tingkatan.');
  }
  const data = {
    category, section,
    name: line(input.name), description: line(input.description), leader: line(input.leader),
    link: line(input.link), recruitment: line(input.recruitment),
  };
  if (!data.name) throw new DirectoryError('Nama wajib diisi.');
  if (data.name.length > MAX_NAME) throw new DirectoryError(`Nama maksimal ${MAX_NAME} karakter.`);
  if (data.description.length > MAX_DESCRIPTION) throw new DirectoryError(`Deskripsi maksimal ${MAX_DESCRIPTION} karakter.`);
  if (data.leader.length > MAX_LEADER) throw new DirectoryError(`Pemimpin maksimal ${MAX_LEADER} karakter.`);
  if (data.link && (data.link.length > MAX_LINK || !/^https:\/\/(discord\.gg|discord\.com)\/[\w/-]+$/.test(data.link))) {
    throw new DirectoryError('Link harus https://discord.gg/... atau https://discord.com/...');
  }
  if (!Object.hasOwn(RECRUITMENT, data.recruitment)) throw new DirectoryError('Status rekrutmen tidak dikenal.');
  return data;
}

/** Tambah (id kosong) atau ubah entri. */
const save = db.transaction((id, input, upload, actor) => {
  const before = id ? get(id) : null;
  if (id && !before) throw new DirectoryError('Entri tidak ditemukan.');
  const data = clean(input);
  const duplicate = list(data.category).find((e) => e.id !== before?.id && e.name.toLowerCase() === data.name.toLowerCase());
  if (duplicate) throw new DirectoryError(`"${duplicate.name}" sudah ada${duplicate.active ? '' : ' (nonaktif, aktifkan lagi saja)'}.`);

  data.logo = upload?.length ? storeLogo(data, upload) : before?.logo ?? '';
  if (!logoFile(data)) throw new DirectoryError('Logo wajib: unggah PNG persegi.');

  const moved = !before || before.category !== data.category || before.section !== data.section;
  const row = { ...data, actor, position: moved ? nextPosition() : before.position };
  if (before) {
    db.prepare(`UPDATE directory_entries SET category = @category, section = @section, name = @name, logo = @logo,
      description = @description, leader = @leader, link = @link, recruitment = @recruitment, position = @position,
      updated_by = @actor, updated_at = datetime('now', 'localtime') WHERE id = @id`).run({ ...row, id: before.id });
    if (before.category !== data.category) bump(before.category);
  } else {
    db.prepare(`INSERT INTO directory_entries (category, section, name, logo, description, leader, link, recruitment, position, updated_by)
      VALUES (@category, @section, @name, @logo, @description, @leader, @link, @recruitment, @position, @actor)`).run(row);
  }
  bump(data.category);
  return data;
});

const setExtras = (entry, values, actor) => {
  db.prepare("UPDATE directory_entries SET extra_logos = ?, updated_by = ?, updated_at = datetime('now', 'localtime') WHERE id = ?")
    .run(JSON.stringify(values), actor, entry.id);
  bump(entry.category);
};

const addLogos = db.transaction((id, uploads, actor) => {
  const entry = get(id);
  if (!entry) throw new DirectoryError('Entri tidak ditemukan.');
  if (!logoFile(entry)) throw new DirectoryError('Isi logo utama dulu lewat tombol Ubah.');
  const current = JSON.parse(entry.extra_logos);
  if (current.length + uploads.length > MAX_EXTRA_LOGOS) {
    throw new DirectoryError(`Logo tambahan maksimal ${MAX_EXTRA_LOGOS} (sekarang ${current.length}).`);
  }
  uploads.forEach(checkPng); // semua dicek dulu supaya tidak ada yang tersimpan separuh
  setExtras(entry, [...current, ...uploads.map((u) => storeLogo(entry, u))], actor);
});

const clearLogos = db.transaction((id, actor) => {
  const entry = get(id);
  if (entry) setExtras(entry, [], actor);
});

const toggle = db.transaction((id, actor) => {
  const entry = get(id);
  if (!entry) return;
  db.prepare("UPDATE directory_entries SET active = 1 - active, updated_by = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(actor, entry.id);
  bump(entry.category);
});

/** Hapus permanen, hanya untuk entri yang sudah nonaktif. */
const remove = db.transaction((id) => {
  const entry = get(id);
  if (entry && !entry.active) db.prepare('DELETE FROM directory_entries WHERE id = ?').run(entry.id);
});

/** Tukar urutan dengan tetangga di bagian yang sama. step: -1 naik, 1 turun. */
const move = db.transaction((id, step) => {
  const entry = get(id);
  if (!entry) return;
  const rows = list(entry.category).filter((e) => e.section === entry.section);
  const other = rows[rows.findIndex((e) => e.id === entry.id) + Math.sign(step)];
  if (!other) return;
  const set = db.prepare('UPDATE directory_entries SET position = ? WHERE id = ?');
  set.run(other.position, entry.id);
  set.run(entry.position, other.id);
  bump(entry.category);
});

/** Terbitkan atau kirim ulang. force = hapus lalu kirim semua pesan berurutan. */
const publish = (category, force = false) =>
  db.prepare('UPDATE directory_state SET published = 1, version = version + 1, apply_error = NULL, force = MAX(force, ?) WHERE category = ?')
    .run(force ? 1 : 0, category);

// ========================= BOT =========================

const pending = () => db.prepare('SELECT * FROM directory_state WHERE published = 1 AND version > applied_version').all();

const markApplied = (category, version, error = null) =>
  db.prepare('UPDATE directory_state SET applied_version = ?, apply_error = ?, force = CASE WHEN ? IS NULL THEN 0 ELSE force END WHERE category = ?')
    .run(version, error, error, category);

const pageKeys = (category) =>
  db.prepare('SELECT key FROM spawned_messages WHERE key LIKE ?').all(`dir:${category}:%`).map((r) => r.key);
const pageHash = (key) => db.prepare('SELECT hash FROM directory_pages WHERE key = ?').get(key)?.hash;
const setPageHash = (key, hash) =>
  db.prepare('INSERT INTO directory_pages (key, hash) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET hash = excluded.hash').run(key, hash);

module.exports = {
  DirectoryError, CATEGORIES, RECRUITMENT, MAX_NAME, MAX_DESCRIPTION, MAX_LEADER, MAX_LINK, MAX_LOGO_BYTES, MAX_EXTRA_LOGOS, LOGO_DIR,
  list, get, state, logoFile, extraFiles, addLogos, clearLogos, save, toggle, remove, move, publish,
  pending, markApplied, pageKeys, pageHash, setPageHash,
};
