const colors = require('colors');
const path   = require('path');
const fs     = require('fs');
const { AttachmentBuilder } = require('discord.js');

const {
  getSchedules,
  isAnnouncementSent,
  markAnnouncementSent,
  cleanOldAnnouncementSent,
} = require('./repo');

const { compose } = require('./messages');
const { dueKey } = require('./schedule');

const ASSETS_DIR = path.join(__dirname, '../../../assets');


let _checking = false;

async function checkAndAnnounce(client, channelId, guildId) {
  if (_checking) return; // kiriman sebelumnya belum selesai
  _checking = true;

  try {
    for (const schedule of getSchedules(guildId)) {
      if (schedule.active !== 1) continue;

      const key = dueKey(schedule);
      if (!key || isAnnouncementSent(key)) continue;

      try {
        const channel = await client.channels.fetch(channelId);
        if (!channel?.isTextBased()) throw new Error(`Channel ${channelId} tidak valid.`);

        const { content, gif } = compose(schedule.type, schedule);
        const sendOptions = { content };
        if (gif) {
          const gifPath = path.join(ASSETS_DIR, gif);
          if (fs.existsSync(gifPath)) {
            sendOptions.files = [new AttachmentBuilder(gifPath, { name: gif })];
          } else {
            console.log(colors.yellow(`[MAINTENANCE] assets/${gif} tidak ditemukan, mengirim tanpa gambar.`));
          }
        }

        await channel.send(sendOptions);
        // Ditandai SETELAH berhasil; kalau gagal, dicoba lagi di putaran berikutnya.
        markAnnouncementSent(key);
        console.log(colors.yellow(`[MAINTENANCE] ✅ Pengumuman terkirim: ${schedule.type} ${schedule.label}`));
      } catch (err) {
        console.log(colors.red(`[MAINTENANCE] ❌ Gagal kirim pengumuman #${schedule.id}, akan dicoba lagi: ${err.message}`));
      }
    }

    cleanOldAnnouncementSent();
  } finally {
    _checking = false;
  }
}


let _timer = null;

/**
 * @param {import('discord.js').Client} client
 * @param {string} channelId
 * @param {string} guildId
 */
function startMaintenanceAnnouncer(client, channelId, guildId) {
  if (!channelId || channelId === 'CHANNEL_ID_DISINI') {
    console.log(colors.yellow('[MAINTENANCE] maintenanceChannelId belum diset → announcer tidak aktif.'));
    return;
  }
  if (!guildId) {
    console.log(colors.yellow('[MAINTENANCE] guildId diperlukan untuk dynamic schedules.'));
    return;
  }

  if (_timer) { clearInterval(_timer); _timer = null; }

  console.log(colors.cyan(`[MAINTENANCE] Announcer aktif → channel ${channelId}, guildId ${guildId}`));

  const tick = () => checkAndAnnounce(client, channelId, guildId)
    .catch((err) => console.log(colors.red(`[MAINTENANCE] ${err.message}`)));
  tick();
  _timer = setInterval(tick, 30 * 1000);
  if (_timer.unref) _timer.unref();
}

function stopMaintenanceAnnouncer() {
  if (_timer) {
    clearInterval(_timer);
    _timer = null;
    console.log(colors.yellow('[MAINTENANCE] Announcer dihentikan.'));
  }
}

module.exports = { startMaintenanceAnnouncer, stopMaintenanceAnnouncer };
