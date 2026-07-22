const colors = require('colors');
const { getRedis, isReady, waitReady, KEYS } = require('./redisClient');
const { getStat, setStat, resetAllStats } = require('../database/db');

const STAT_KEYS = [
  'messages',
  'interactions',
  'buttons',
  'slashCommands',
  'prefixCommands',
  'autoFaqReplies',
  'errors',
];

const _bootTime = Date.now();
const _localBuf = {};
for (const key of STAT_KEYS) _localBuf[key] = 0;


async function _loadInitialValues() {
  const redisOk = await waitReady(5000);

  if (redisOk) {
    try {
      const pipe = getRedis().pipeline();
      for (const key of STAT_KEYS) pipe.get(KEYS.counter(key));
      const results = await pipe.exec();

      for (let i = 0; i < STAT_KEYS.length; i++) {
        const val = results[i][1];
        _localBuf[STAT_KEYS[i]] = val ? parseInt(val) : 0;
      }
      console.log(colors.cyan('[COUNTER] Nilai awal dimuat dari Redis.'));
      return;
    } catch (err) {
      console.log(colors.yellow(`[COUNTER] Gagal muat dari Redis: ${err.message} — fallback ke SQLite.`));
    }
  }

  for (const key of STAT_KEYS) {
    try { _localBuf[key] = getStat(key); } catch { _localBuf[key] = 0; }
  }
  console.log(colors.cyan('[COUNTER] Nilai awal dimuat dari SQLite (Redis tidak tersedia).'));
}

_loadInitialValues().catch(() => {});


async function _syncToSQLite() {
  if (!isReady()) return;

  try {
    const pipe = getRedis().pipeline();
    for (const key of STAT_KEYS) pipe.get(KEYS.counter(key));
    const results = await pipe.exec();

    for (let i = 0; i < STAT_KEYS.length; i++) {
      const val = results[i][1];
      if (val !== null) {
        const num = parseInt(val) || 0;
        _localBuf[STAT_KEYS[i]] = num;
        try { setStat(STAT_KEYS[i], num); } catch { /* silent */ }
      }
    }
  } catch (err) {
    console.log(colors.yellow(`[COUNTER] Sync ke SQLite gagal: ${err.message}`));
  }
}

const _syncTimer = setInterval(_syncToSQLite, 60 * 1000);
if (_syncTimer.unref) _syncTimer.unref();

async function _flushOnExit() { await _syncToSQLite().catch(() => {}); }
process.on('SIGINT',  async () => { await _flushOnExit(); process.exit(0); });
process.on('SIGTERM', async () => { await _flushOnExit(); process.exit(0); });


const counter = {
  increment(key) {
    if (!STAT_KEYS.includes(key)) return;
    _localBuf[key]++;

    if (isReady()) {
      getRedis().incr(KEYS.counter(key)).catch(err => {
        console.log(colors.yellow(`[COUNTER] Redis INCR gagal (${key}): ${err.message}`));
      });
    }
  },

  snapshot() {
    return { ..._localBuf, bootTime: _bootTime };
  },

  async snapshotAsync() {
    if (!isReady()) return this.snapshot();
    try {
      const pipe = getRedis().pipeline();
      for (const key of STAT_KEYS) pipe.get(KEYS.counter(key));
      const results = await pipe.exec();

      const snap = { bootTime: _bootTime };
      for (let i = 0; i < STAT_KEYS.length; i++) {
        const val = results[i][1];
        snap[STAT_KEYS[i]] = val ? parseInt(val) : _localBuf[STAT_KEYS[i]];
      }
      return snap;
    } catch {
      return this.snapshot();
    }
  },

  async reset(key) {
    if (!STAT_KEYS.includes(key)) return;
    _localBuf[key] = 0;
    try { setStat(key, 0); } catch { /* silent */ }
    if (isReady()) await getRedis().set(KEYS.counter(key), 0).catch(() => {});
  },

  async resetAll() {
    for (const key of STAT_KEYS) _localBuf[key] = 0;
    try { resetAllStats(); } catch { /* silent */ }
    if (isReady()) {
      const pipe = getRedis().pipeline();
      for (const key of STAT_KEYS) pipe.set(KEYS.counter(key), 0);
      await pipe.exec().catch(() => {});
    }
  },

  STAT_KEYS,
};

module.exports = counter;
