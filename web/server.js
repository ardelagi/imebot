// web/server.js
// Panel web prefix command. Jalankan terpisah dari bot: npm run web
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });

const config = require('../src/config');
config.validateEnv(['TOKEN', 'CLIENTID', 'DISCORD_CLIENT_SECRET', 'WEB_BASE_URL']);

const { createApp } = require('./app');

const port = Number(process.env.WEB_PORT) || 3080;
const host = process.env.WEB_HOST || '127.0.0.1'; // akses publik lewat reverse proxy

createApp({
  repo:         require('../src/features/faq/repo'),
  rules:        require('../src/features/faq/ruleRepo'),
  schedules:     require('../src/features/announcement/repo'),
  announcements: require('../src/features/announcement/messages'),
  automod:       require('../src/features/automod/repo'),
  spawn:         require('../src/features/spawn/repo'),
  directory:     require('../src/features/directory/repo'),
  feedback:      require('../src/features/faq/feedbackRepo'),
  baseUrl:      process.env.WEB_BASE_URL.replace(/\/+$/, ''),
  clientId:     config.env.clientId,
  clientSecret: process.env.DISCORD_CLIENT_SECRET,
  botToken:     config.env.token,
  guildId:      config.guildId,
  announceChannelId: config.announcement?.maintenanceChannelId,
  adminRoleIds: config.web.adminRoleIds,
  prefix:       config.env.prefix,
}).listen(port, host, (err) => {
  if (err) throw err;
  console.log(`[WEB] Panel berjalan di http://${host}:${port}`);
});
