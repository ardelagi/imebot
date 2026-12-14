const colors = require('colors');
const path   = require('path');
const fs     = require('fs');
const {
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MessageFlags,
} = require('discord.js');

const { getMessage, upsertMessage } = require('../../database/db');
const {
  getSchedules,
  isAnnouncementSent,
  markAnnouncementSent,
  cleanOldAnnouncementSent,
} = require('./repo');

const { buildMaintenanceMessage, buildRestartMessage } = require('./messages');
const { dueKey } = require('./schedule');

const ASSETS_DIR = path.join(__dirname, '../../../assets');


const SERVER_UP_CONTROL_KEY = 'server-up-control';

function buildControlActivePayload() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 🟡 Server Up Control\n\n` +
        `Server sedang dalam proses maintenance.\n` +
        `Klik tombol di bawah ketika server sudah kembali online untuk mengirim pengumuman.`
      )
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('announce_server_up')
      .setLabel('📢 Announce Server Up')
      .setStyle(ButtonStyle.Success)
  );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container, row],
  };
}

function buildControlDonePayload() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## ✅ Server Up — Sudah Diumumkan\n\n` +
        `-# Pengumuman server up telah dikirim ke channel announcement.`
      )
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  };
}

async function postOrUpdateServerUpControl(client, staffThreadId) {
  if (!staffThreadId || staffThreadId === 'STAFF_THREAD_ID_DISINI') {
    console.log(colors.yellow('[MAINTENANCE] staffThreadId belum diset → server up control tidak aktif.'));
    return;
  }
  try {
    const channel = await client.channels.fetch(staffThreadId).catch(() => null);
    if (!channel?.isTextBased()) return;

    const payload  = buildControlActivePayload();
    const existing = getMessage(SERVER_UP_CONTROL_KEY);

    if (existing?.message_id) {
      try {
        const msg = await channel.messages.fetch(existing.message_id);
        await msg.edit(payload);
        console.log(colors.cyan('[MAINTENANCE] Server up control panel diperbarui.'));
        return;
      } catch {  }
    }

    const msg = await channel.send(payload);
    upsertMessage(SERVER_UP_CONTROL_KEY, staffThreadId, msg.id);
    console.log(colors.cyan(`[MAINTENANCE] Server up control panel dikirim. (ID: ${msg.id})`));
  } catch (err) {
    console.log(colors.red(`[MAINTENANCE] Gagal kirim server up control: ${err.message}`));
  }
}

async function markServerUpControlDone(client, staffThreadId) {
  if (!staffThreadId || staffThreadId === 'STAFF_THREAD_ID_DISINI') return;
  try {
    const channel = await client.channels.fetch(staffThreadId).catch(() => null);
    if (!channel?.isTextBased()) return;
    const existing = getMessage(SERVER_UP_CONTROL_KEY);
    if (!existing?.message_id) return;
    const msg = await channel.messages.fetch(existing.message_id).catch(() => null);
    if (msg) await msg.edit(buildControlDonePayload());
    console.log(colors.green('[MAINTENANCE] Control panel diupdate → server up sudah diumumkan.'));
  } catch (err) {
    console.log(colors.yellow(`[MAINTENANCE] Gagal update server up control: ${err.message}`));
  }
}


let _checking = false;

async function checkAndAnnounce(client, channelId, staffThreadId, guildId) {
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

        const sendOptions = {};
        if (schedule.type === 'maintenance') {
          sendOptions.content = buildMaintenanceMessage(schedule);
          const gifPath = path.join(ASSETS_DIR, 'servermt.GIF');
          if (fs.existsSync(gifPath)) {
            sendOptions.files = [new AttachmentBuilder(gifPath, { name: 'servermt.GIF' })];
          } else {
            console.log(colors.yellow('[MAINTENANCE] assets/servermt.GIF tidak ditemukan, mengirim tanpa gambar.'));
          }
        } else {
          sendOptions.content = buildRestartMessage(schedule);
        }

        await channel.send(sendOptions);
        // Ditandai SETELAH berhasil; kalau gagal, dicoba lagi di putaran berikutnya.
        markAnnouncementSent(key);
        console.log(colors.yellow(`[MAINTENANCE] ✅ Pengumuman terkirim: ${schedule.type} ${schedule.label}`));

        if (schedule.type === 'maintenance') {
          await postOrUpdateServerUpControl(client, staffThreadId);
        }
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
 * @param {string} [staffThreadId]     
 * @param {string} guildId             
 */
function startMaintenanceAnnouncer(client, channelId, staffThreadId = null, guildId) {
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
  if (staffThreadId) console.log(colors.cyan(`[MAINTENANCE] Staff panel → thread ${staffThreadId}`));

  const tick = () => checkAndAnnounce(client, channelId, staffThreadId, guildId)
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

module.exports = {
  startMaintenanceAnnouncer,
  stopMaintenanceAnnouncer,
  markServerUpControlDone,
  buildMaintenanceMessage,
  buildRestartMessage,
  SERVER_UP_CONTROL_KEY,
};
