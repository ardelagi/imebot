// src/features/automod/repo.js
// Pengaturan automod (satu baris JSON), diubah lewat panel web.

const { db } = require('../../database/db');

const SNOWFLAKE = /^\d{17,20}$/;

// Nilai awal = perilaku automod lama, ditambah peringatan singkat.
const DEFAULTS = {
  enabled: true,
  channels: ['1370450287193620560'],
  excludedRoles: [
    '1363634593743376668',
    '1357424329280847992',
    '1394913507870244875',
    '1357420021646889171',
    '1381094853626171472',
  ],
  blockHeading: true,
  capsLimit: 10, // 0 = mati
  warning: '{user}, pesanmu dihapus karena {reason}.',
  logChannelId: '',
};

db.exec('CREATE TABLE IF NOT EXISTS automod_config (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)');
db.prepare('INSERT OR IGNORE INTO automod_config (id, data) VALUES (1, ?)').run(JSON.stringify(DEFAULTS));

class AutomodError extends Error {}

function get() {
  return { ...DEFAULTS, ...JSON.parse(db.prepare('SELECT data FROM automod_config WHERE id = 1').get().data) };
}

function idList(value, label) {
  const ids = [...new Set(String(value ?? '').split(/[\s,]+/).filter(Boolean))];
  const bad = ids.find((id) => !SNOWFLAKE.test(id));
  if (bad) throw new AutomodError(`ID ${label} tidak valid: ${bad.slice(0, 30)}`);
  return ids;
}

/** Menerima isian mentah dari form web. */
function save(input) {
  const channels      = idList(input.channels, 'channel');
  const excludedRoles = idList(input.excludedRoles, 'role');
  const logChannelId  = String(input.logChannelId ?? '').trim();
  const warning       = String(input.warning ?? '').trim();
  const capsLimit     = Number(input.capsLimit);
  const enabled       = Boolean(input.enabled);

  if (enabled && !channels.length) throw new AutomodError('Isi minimal satu ID channel, atau matikan automod.');
  if (logChannelId && !SNOWFLAKE.test(logChannelId)) throw new AutomodError('ID channel log tidak valid.');
  if (warning.length > 300) throw new AutomodError('Teks peringatan maksimal 300 karakter.');
  if (!Number.isInteger(capsLimit) || (capsLimit !== 0 && (capsLimit < 5 || capsLimit > 100))) {
    throw new AutomodError('Batas huruf kapital harus 0 (mati) atau 5 sampai 100.');
  }

  const data = {
    enabled, channels, excludedRoles, logChannelId, warning, capsLimit,
    blockHeading: Boolean(input.blockHeading),
  };
  db.prepare('UPDATE automod_config SET data = ? WHERE id = 1').run(JSON.stringify(data));
}

module.exports = { get, save, AutomodError };
