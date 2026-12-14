// src/features/faq/ruleRepo.js
// Aturan auto reply (SQLite). Perubahan dari panel langsung dipakai bot.

const { db } = require('./schema');
const commands = require('./repo');
const { normalizeText } = require('./match');

const { CommandError } = commands;
const SNOWFLAKE = /^\d{17,20}$/;

const parse = (row) => ({
  id:       row.id,
  command:  row.command,
  channels: JSON.parse(row.channels),
  keywords: JSON.parse(row.keywords),
  cooldown: row.cooldown,
});

function getAll() {
  return db.prepare('SELECT * FROM autoreply_rules ORDER BY id').all().map(parse);
}

function get(id) {
  const row = db.prepare('SELECT * FROM autoreply_rules WHERE id = ?').get(id);
  return row ? parse(row) : null;
}

/** Input mentah dari form: channel & keyword dipisah baris, cooldown dalam detik. */
function clean({ command, channels, keywords, cooldown }) {
  const target = commands.get(String(command ?? ''));
  if (!target?.response) throw new CommandError('Pilih command yang punya response.');

  const ids = [...new Set(String(channels ?? '').split(/[\s,]+/).filter(Boolean))];
  if (!ids.length) throw new CommandError('Isi minimal satu ID channel.');
  const badId = ids.find((id) => !SNOWFLAKE.test(id));
  if (badId) throw new CommandError(`ID channel tidak valid: ${badId}`);

  const words = [...new Set(String(keywords ?? '').split('\n').map((k) => k.trim()).filter(Boolean))];
  if (!words.length) throw new CommandError('Isi minimal satu keyword.');
  const badWord = words.find((k) => !normalizeText(k) || k.length > 100);
  if (badWord) throw new CommandError(`Keyword tidak valid: ${badWord.slice(0, 100)} (harus berisi huruf/angka, maksimal 100 karakter).`);

  const seconds = Number(cooldown);
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86400) {
    throw new CommandError('Cooldown harus 0 sampai 86400 detik.');
  }

  return [String(command), JSON.stringify(ids), JSON.stringify(words), seconds * 1000];
}

function create(input) {
  db.prepare('INSERT INTO autoreply_rules (command, channels, keywords, cooldown) VALUES (?, ?, ?, ?)')
    .run(...clean(input));
}

function update(id, input) {
  if (!get(id)) throw new CommandError('Aturan tidak ditemukan.');
  db.prepare('UPDATE autoreply_rules SET command = ?, channels = ?, keywords = ?, cooldown = ? WHERE id = ?')
    .run(...clean(input), id);
}

function remove(id) {
  db.prepare('DELETE FROM autoreply_rules WHERE id = ?').run(id);
}

module.exports = { getAll, get, create, update, remove };
