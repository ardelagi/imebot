// src/features/antiscam/repo.js
// Pengaturan antiscam per server, diubah lewat panel web.
// antiscam_config (satu baris) = server pusat versi lama + channel log pusat.
// antiscam_guild = pengaturan tiap server.

const { db } = require('../../database/db');
const { guildId: HOME_GUILD } = require('../../config/config.json');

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

const hasHoneypot = () =>
  Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'honeypot_config'").get());

/** Role pengecualian, channel log, dan mode dari honeypot lama milik server tersebut. */
function fromHoneypot(guildId) {
  const old = hasHoneypot() && db.prepare('SELECT * FROM honeypot_config WHERE guild_id = ?').get(guildId);
  if (!old) return null;
  const config = { ...DEFAULTS };
  try { config.excludedRoles = JSON.parse(old.excluded_roles || '[]'); } catch { /* pakai default */ }
  if (old.log_channel_id) config.logChannelId = old.log_channel_id;
  if (old.action === 'disabled') config.mode = 'log';
  return config;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS antiscam_config (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS antiscam_guild (guild_id TEXT PRIMARY KEY, data TEXT NOT NULL);
`);
db.prepare('INSERT OR IGNORE INTO antiscam_config (id, data) VALUES (1, ?)')
  .run(JSON.stringify(fromHoneypot(HOME_GUILD) ?? DEFAULTS));

const central = () => ({ ...DEFAULTS, ...JSON.parse(db.prepare('SELECT data FROM antiscam_config WHERE id = 1').get().data) });

/**
 * Pengaturan satu server. Server yang belum pernah disimpan: pusat memakai
 * pengaturan lama, bekas pemakai honeypot langsung aktif, sisanya log saja.
 * logChannelId selalu channel log pusat.
 */
function get(guildId = HOME_GUILD) {
  const { logChannelId, ...home } = central();
  const row = db.prepare('SELECT data FROM antiscam_guild WHERE guild_id = ?').get(guildId);
  let config;
  if (row) config = JSON.parse(row.data);
  else if (guildId === HOME_GUILD) config = home;
  else config = fromHoneypot(guildId) ?? { ...DEFAULTS, mode: 'log' };
  return { ...DEFAULTS, ...config, logChannelId };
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

/** Menerima isian mentah dari form web. Channel log hanya diubah dari server pusat. */
function save(input, guildId = HOME_GUILD) {
  if (!SNOWFLAKE.test(guildId)) throw new AntiscamError('ID server tidak valid.');
  if (!MODES.includes(input.mode)) throw new AntiscamError('Mode tidak valid.');
  if (!ACTIONS.includes(input.action)) throw new AntiscamError('Aksi tidak valid.');

  const logChannelId = guildId === HOME_GUILD ? String(input.logChannelId ?? '').trim() : '';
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
    sendDm: Boolean(input.sendDm),
  };
  db.prepare('INSERT INTO antiscam_guild (guild_id, data) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET data = excluded.data')
    .run(guildId, JSON.stringify(data));
  if (guildId === HOME_GUILD) {
    db.prepare('UPDATE antiscam_config SET data = ? WHERE id = 1').run(JSON.stringify({ ...central(), logChannelId }));
  }
}

module.exports = { get, save, AntiscamError };
