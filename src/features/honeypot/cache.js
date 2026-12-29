const colors = require('colors');
const { getRedis, isReady, KEYS, TTL } = require('../../utils/redisClient');
const db = require('./repo');

const _localCache = new Map();
const LOCAL_TTL_MS = 60 * 1000;



/**
 * @param {string} guildId
 */
async function getCachedHoneypotConfig(guildId) {
  if (isReady()) {
    try {
      const raw = await getRedis().get(KEYS.honeypotConfig(guildId));
      if (raw !== null) {
        return raw === 'null' ? null : JSON.parse(raw);
      }
    } catch (err) {
      console.log(colors.yellow(`[HPCACHE] Redis GET gagal: ${err.message}`));
    }
  }

  const local = _localCache.get(guildId);
  if (local && Date.now() < local.expireAt) {
    return local.config;
  }

  const config = db.getHoneypotConfig(guildId);
  await _writeToCache(guildId, config);
  return config;
}


/**
 * @param {string} guildId
 */
async function invalidateHoneypotConfig(guildId) {
  _localCache.delete(guildId);

  if (isReady()) {
    try {
      await getRedis().del(KEYS.honeypotConfig(guildId));
    } catch (err) {
      console.log(colors.yellow(`[HPCACHE] Redis DEL gagal: ${err.message}`));
    }
  }
}


async function _writeToCache(guildId, config) {
  const value = config === null ? 'null' : JSON.stringify(config);

  _localCache.set(guildId, { config, expireAt: Date.now() + LOCAL_TTL_MS });

  if (isReady()) {
    try {
      await getRedis().set(KEYS.honeypotConfig(guildId), value, 'EX', TTL.honeypotConfig);
    } catch (err) {
      console.log(colors.yellow(`[HPCACHE] Redis SET gagal: ${err.message}`));
    }
  }
}

module.exports = { getCachedHoneypotConfig, invalidateHoneypotConfig };
