// src/events/client/ready.js

const { ActivityType } = require('discord.js');
const colors = require('colors');
const { spawnOrEdit } = require('../../utils/spawnManager');
const {
  buildFromContent,
  getKeysByFolder,
  getFolders,
  getChannelId,
  isMenuKey,
  getPendingMenuLinks,
} = require('../../messages/genericBuilder');
const { buildAnnouncementPanel }    = require('../../features/announcement/panel');
const { startMonitorLoop }          = require('../../features/serverMonitor/loop');
const { startMaintenanceAnnouncer } = require('../../features/announcement/announcer');
const { waitReady: waitRedis }      = require('../../utils/redisClient');
const config = require('../../config/config.json');

const MESSAGE_REGISTRY = [
  {
    key      : 'announcement-panel',
    channelId: config?.announcement?.panelChannelId,
    builder  : buildAnnouncementPanel,
  },
];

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

    const folders = getFolders();
    console.log(colors.cyan(`\n[AUTO-SPAWN] Ditemukan ${folders.length} folder: ${folders.join(', ')}`));

    let totalSpawned = 0;
    let totalSkipped = 0;

    for (const folder of folders) {
      const allFolderKeys = getKeysByFolder(folder);
      const contentKeys   = allFolderKeys.filter(k => !isMenuKey(k));
      const menuKeys      = allFolderKeys.filter(k =>  isMenuKey(k));
      const orderedKeys   = [...contentKeys, ...menuKeys];

      console.log(colors.cyan(
        `\n[AUTO-SPAWN] Folder "${folder}" — ${contentKeys.length} konten, ${menuKeys.length} menu`
      ));

      for (const key of orderedKeys) {
        try {
          const channelId = getChannelId(key);
          const payload   = buildFromContent(key);
          await spawnOrEdit(client, key, channelId, payload);
          totalSpawned++;
        } catch (err) {
          console.log(colors.red(`[AUTO-SPAWN] Gagal "${key}": ${err.message}`));
          totalSkipped++;
        }
      }

      const pending = getPendingMenuLinks(folder);
      if (pending.length > 0) {
        console.log(colors.yellow(
          `[AUTO-SPAWN] ⚠️  Folder "${folder}": placeholder belum terganti → ${pending.join(', ')}\n` +
          `            Normal jika pertama kali jalan. Restart sekali lagi untuk mengisi.`
        ));
      }
    }

    console.log(colors.cyan(`\n[AUTO-SPAWN] Selesai. (${totalSpawned} berhasil, ${totalSkipped} gagal)`));

    console.log(colors.cyan('\n[REGISTRY] Starting registry spawn/edit process...'));

    for (const entry of MESSAGE_REGISTRY) {
      const { key, channelId, builder } = entry;
      try {
        if (!channelId || channelId === 'STAFF_THREAD_ID_DISINI') {
          console.log(colors.yellow(`[REGISTRY] Channel ID untuk "${key}" belum diset. Skipping.`));
          continue;
        }
        const payload = builder();
        await spawnOrEdit(client, key, channelId, payload);
      } catch (err) {
        console.log(colors.red(`[REGISTRY] Gagal "${key}": ${err.message}`));
      }
    }

    console.log(colors.cyan(`[REGISTRY] Done. (${MESSAGE_REGISTRY.length} messages processed)\n`));

    const monitorChannelId = config?.monitor?.channelId;
    if (monitorChannelId && monitorChannelId !== 'CHANNEL_ID_DISINI') {
      startMonitorLoop(client, monitorChannelId);
    } else {
      console.log(colors.yellow('[MONITOR] channelId belum diset → monitor tidak aktif.'));
    }

    const maintenanceChannelId = config?.announcement?.maintenanceChannelId;
    const staffThreadId        = config?.announcement?.staffThreadId ?? null;

    if (maintenanceChannelId && maintenanceChannelId !== 'CHANNEL_ID_DISINI') {
      let guildId = config?.guildId ?? null;
      if (!guildId) guildId = client.guilds.cache.first()?.id ?? null;

      if (!guildId) {
        console.log(colors.yellow('[MAINTENANCE] Tidak bisa tentukan guildId → announcer tidak aktif.'));
      } else {
        startMaintenanceAnnouncer(client, maintenanceChannelId, staffThreadId, guildId);
      }
    } else {
      console.log(colors.yellow('[MAINTENANCE] maintenanceChannelId belum diset → announcer tidak aktif.'));
    }
  },
};
