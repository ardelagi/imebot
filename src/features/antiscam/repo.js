// src/features/antiscam/repo.js
// Pengaturan antiscam (satu baris JSON), diubah lewat panel web.

const { db } = require('../../database/db');

const SNOWFLAKE = /^\d{17,20}$/;
const MODES     = ['active', 'log'];
const ACTIONS   = ['timeout', 'softban', 'ban'];

const DEFAULTS = {
  enabled: true,
  mode: 'active',
  action: 'timeout',
  timeoutHours: 24,
  windowSeconds: 30,
  minChannels: 3,
  excludedRoles: [],
  ignoredChannels: [],
  allowedDomains: ['tenor.com', 'giphy.com'],
  logChannelId: '',
  sendDm: true,
};

class AntiscamError extends Error {}

// Saat pertama dibuat, bawa role pengecualian dan channel log dari honeypot lama.
function initialConfig() {
  const config = { ...DEFAULTS };
  const hasHoneypot = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'honeypot_config'").get();
  if (!hasHoneypot) return config;

  const old = db.prepare('SELECT * FROM honeypot_config LIMIT 1').get();
  if (!old) return config;
  try { config.excludedRoles = JSON.parse(old.excluded_roles || '[]'); } catch { /* pakai default */ }
  if (old.log_channel_id) config.logChannelId = old.log_channel_id;
  if (old.action === 'disabled') config.mode = 'log';
  return config;
}

db.exec('CREATE TABLE IF NOT EXISTS antiscam_config (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)');
db.prepare('INSERT OR IGNORE INTO antiscam_config (id, data) VALUES (1, ?)').run(JSON.stringify(initialConfig()));

function get() {
  return { ...DEFAULTS, ...JSON.parse(db.prepare('SELECT data FROM antiscam_config WHERE id = 1').get().data) };
}

const split = (value) => [...new Set(String(value ?? '').split(/[\s,]+/).filter(Boolean))];

function idList(value, label) {
  const ids = split(value);
  const bad = ids.find((id) => !SNOWFLAKE.test(id));
  if (bad) throw new AntiscamError(`ID ${label} tidak valid: ${bad.slice(0, 30)}`);
  return ids;
}

function integer(value, min, max, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new AntiscamError(`${label} harus ${min} sampai ${max}.`);
  return n;
}

/** Menerima isian mentah dari form web. */
function save(input) {
  if (!MODES.includes(input.mode)) throw new AntiscamError('Mode tidak valid.');
  if (!ACTIONS.includes(input.action)) throw new AntiscamError('Aksi tidak valid.');

  const logChannelId = String(input.logChannelId ?? '').trim();
  if (logChannelId && !SNOWFLAKE.test(logChannelId)) throw new AntiscamError('ID channel log tidak valid.');

  const allowedDomains = split(input.allowedDomains).map((d) => d.toLowerCase());
  const badDomain = allowedDomains.find((d) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d));
  if (badDomain) throw new AntiscamError(`Domain tidak valid: ${badDomain.slice(0, 50)} (tulis tanpa https://)`);

  const data = {
    enabled: Boolean(input.enabled),
    mode: input.mode,
    action: input.action,
    timeoutHours: integer(input.timeoutHours, 1, 672, 'Lama timeout (jam)'),
    windowSeconds: integer(input.windowSeconds, 10, 300, 'Jendela waktu (detik)'),
    minChannels: integer(input.minChannels, 2, 10, 'Jumlah channel'),
    excludedRoles: idList(input.excludedRoles, 'role'),
    ignoredChannels: idList(input.ignoredChannels, 'channel'),
    allowedDomains,
    logChannelId,
    sendDm: Boolean(input.sendDm),
  };
  db.prepare('UPDATE antiscam_config SET data = ? WHERE id = 1').run(JSON.stringify(data));
}

module.exports = { get, save, AntiscamError };
