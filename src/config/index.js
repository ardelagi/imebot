// src/config/index.js
// Satu pintu untuk konfigurasi: config.json + environment variable.
// Pakai: const config = require('../config');

require('dotenv').config({ quiet: true });
const file = require('./config.json');

const env = {
  token:    process.env.TOKEN,
  clientId: process.env.CLIENTID,
  prefix:   process.env.PREFIX || '.',
};

/**
 * Pastikan env wajib terisi. Dipanggil sekali saat bot start
 * supaya error-nya jelas, bukan crash di tengah jalan.
 */
function validateEnv(required = ['TOKEN', 'CLIENTID']) {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    console.error(`[CONFIG] Env wajib belum diisi di .env: ${missing.join(', ')}`);
    process.exit(1);
  }
}

module.exports = { ...file, env, validateEnv };
