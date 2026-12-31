// src/events/client/ready.js

const { ActivityType } = require('discord.js');
const colors = require('colors');
const { startSpawnSync }  = require('../../features/spawn/sync');
const { startDirectorySync } = require('../../features/directory/sync');
const { startMonitorLoop }          = require('../../features/serverMonitor/loop');
const { startMaintenanceAnnouncer } = require('../../features/announcement/announcer');
const { removeLegacyMessages }      = require('../../features/announcement/cleanup');
const { waitReady: waitRedis }      = require('../../utils/redisClient');
const { ensurePanel }  = require('../../features/announcement/serverUpPanel');
const config = require('../../config/config.json');

module.exports = {
  name: 'clientReady',
  once: true,
  async execute(client) {
    const tag = client.user.tag;

    const boxTitle   = 'BOT READY';
    const boxMessage = `Logged in as ${tag}`;
    const maxLength  = Math.max(boxTitle.length, boxMessage.length) + 4;
    console.log(colors.green(`╔${'─'.repeat(maxLength)}╗`));
    console.log(colors.green(`║ ${boxTitle.padEnd(maxLength - 2)} ║`));
    console.log(colors.green(`╠${'─'.repeat(maxLength)}╣`));
    console.log(colors.green(`║ ${boxMessage.padEnd(maxLength - 2)} ║`));
    console.log(colors.green(`╚${'─'.repeat(maxLength)}╝`));

    client.user.setPresence({
      status    : 'online',
      activities: [{ name: 'IME Roleplay', type: ActivityType.Watching }],
    });

    await waitRedis(5000);

    await startSpawnSync(client);
    await startDirectorySync(client);

    await removeLegacyMessages(client);
    await ensurePanel(client);

    const monitorChannelId = config?.monitor?.channelId;
    if (monitorChannelId && monitorChannelId !== 'CHANNEL_ID_DISINI') {
      startMonitorLoop(client, monitorChannelId);
    } else {
      console.log(colors.yellow('[MONITOR] channelId belum diset → monitor tidak aktif.'));
    }

    const maintenanceChannelId = config?.announcement?.maintenanceChannelId;

    if (maintenanceChannelId && maintenanceChannelId !== 'CHANNEL_ID_DISINI') {
      let guildId = config?.guildId ?? null;
      if (!guildId) guildId = client.guilds.cache.first()?.id ?? null;

      if (!guildId) {
        console.log(colors.yellow('[MAINTENANCE] Tidak bisa tentukan guildId → announcer tidak aktif.'));
      } else {
        startMaintenanceAnnouncer(client, maintenanceChannelId, guildId);
      }
    } else {
      console.log(colors.yellow('[MAINTENANCE] maintenanceChannelId belum diset → announcer tidak aktif.'));
    }
  },
};
