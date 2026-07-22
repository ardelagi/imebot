const Redis  = require('ioredis');
const colors = require('colors');

function buildRedisConfig() {
  if (process.env.REDIS_URL) return process.env.REDIS_URL;
  return {
    host    : process.env.REDIS_HOST     || '127.0.0.1',
    port    : parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    db      : parseInt(process.env.REDIS_DB)   || 0,
  };
}


let _client  = null;
let _isReady = false;

let _readyResolve = null;
let _readyReject  = null;
const _readyPromise = new Promise((res, rej) => {
  _readyResolve = res;
  _readyReject  = rej;
});

function getRedis() {
  if (_client) return _client;

  _client = new Redis(buildRedisConfig(), {
    retryStrategy(times) {
      if (times > 10) {
        console.log(colors.red('[REDIS] Terlalu banyak retry. Cek koneksi Redis.'));
        _readyReject?.(new Error('Max retries exceeded'));
        _readyReject = null;
        return null;
      }
      return Math.min(times * 200, 3000);
    },
    enableOfflineQueue : true,
    connectTimeout     : 10_000,
    connectionName     : `imebot-${process.pid}`,
    lazyConnect        : false,
  });

  _client.on('ready', () => {
    _isReady = true;
    console.log(colors.green('[REDIS] Client siap.'));
    _readyResolve?.();
    _readyResolve = null;
  });

  _client.on('connect', () => {
    console.log(colors.cyan('[REDIS] Terhubung ke Redis server.'));
  });

  _client.on('error', (err) => {
    if (err.code !== 'ECONNREFUSED') {
      console.log(colors.red(`[REDIS] Error: ${err.message}`));
    }
  });

  _client.on('close', () => {
    _isReady = false;
  });

  _client.on('reconnecting', () => {
    console.log(colors.yellow('[REDIS] Mencoba reconnect...'));
  });

  return _client;
}

getRedis();


function isReady() {
  return _isReady && _client?.status === 'ready';
}

/**
 * @param {number} timeoutMs
 * @returns {Promise<boolean>} true jika berhasil, false jika timeout/error
 */
async function waitReady(timeoutMs = 5000) {
  if (_isReady) return true;

  const timeout = new Promise((_, rej) =>
    setTimeout(() => rej(new Error('timeout')), timeoutMs)
  );

  try {
    await Promise.race([_readyPromise, timeout]);
    return true;
  } catch {
    console.log(colors.yellow(`[REDIS] Tidak bisa connect dalam ${timeoutMs}ms — lanjut dengan fallback.`));
    return false;
  }
}

async function closeRedis() {
  if (_client) {
    await _client.quit().catch(() => _client.disconnect());
    _client  = null;
    _isReady = false;
    console.log(colors.yellow('[REDIS] Koneksi ditutup.'));
  }
}

process.on('SIGINT',  async () => { await closeRedis(); process.exit(0); });
process.on('SIGTERM', async () => { await closeRedis(); process.exit(0); });


const KEYS = {
  apiStats     : 'api:stats',
  apiMembers   : 'api:members',
  apiChannels  : 'api:channels',
  apiLastUpdate: 'api:last_update',
  apiSecurity  : 'api:security:total',

  honeypotConfig: (guildId) => `honeypot:config:${guildId}`,
  counter       : (key)     => `counter:${key}`,
};

const TTL = {
  apiCache      : 5 * 60,
  honeypotConfig: 10 * 60,
  apiSecurity   : 60,
};

module.exports = { getRedis, isReady, waitReady, closeRedis, KEYS, TTL };
