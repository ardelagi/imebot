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

const ASSETS_DIR = path.join(__dirname, '../../../assets');


const EMOJI_WAKTU    = { id: '1488146979635859586', name: 'clock' };
const EMOJI_ESTIMASI = { id: '1488146985113354430', name: 'timer' };

const E_WAKTU    = `<:${EMOJI_WAKTU.name}:${EMOJI_WAKTU.id}>`;
const E_ESTIMASI = `<:${EMOJI_ESTIMASI.name}:${EMOJI_ESTIMASI.id}>`;


function buildMaintenanceMessage(schedule) {
  return [
    `# ANNOUNCEMENT MAINTENANCE`,
    ``,
    `Halo Warga IME Roleplay,`,
    ``,
    `Kami informasikan bahwa **server akan melakukan maintenance** / perbaikan sistem pada:`,
    ``,
    `${E_WAKTU} **Waktu:** \`${schedule.label}\``,
    `${E_ESTIMASI} **Estimasi:** \`${schedule.estimasi}\``,
    ``,
    `Selama proses maintenance berlangsung, server tidak dapat diakses sementara.`,
    ``,
    `Terima kasih atas pengertian dan kesabarannya.`,
    `Kami akan segera kembali dengan performa yang lebih baik!`,
    ``,
    `|| @everyone ||`,
  ].join('\n');
}

function buildRestartMessage(schedule) {
  return [
    `# ANNOUNCEMENT RESTART`,
    ``,
    `Halo Warga IME Roleplay,`,
    ``,
    `Kami informasikan bahwa **server akan melakukan restart** rutin pada:`,
    ``,
    `${E_WAKTU} **Waktu:** \`${schedule.label}\``,
    `${E_ESTIMASI} **Estimasi:** \`${schedule.estimasi}\``,
    ``,
    `Server akan kembali online dalam waktu singkat.`,
    ``,
    `Terima kasih atas pengertian dan kesabarannya!`,
    ``,
    `|| @everyone ||`,
  ].join('\n');
}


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


function getWIBNow() {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return {
    hour   : wib.getUTCHours(),
    minute : wib.getUTCMinutes(),
    dateStr: wib.toISOString().slice(0, 10),
  };
}

function getAnnounceTime(hour, minute) {
  let h = hour;
  let m = minute - 15;
  if (m < 0) { m += 60; h -= 1; }
  if (h < 0) h += 24;
  return { hour: h, minute: m };
}


async function checkAndAnnounce(client, channelId, staffThreadId, guildId) {
  const { hour, minute, dateStr } = getWIBNow();

  const schedules       = getSchedules(guildId);
  const activeSchedules = schedules.filter(s => s.active === 1);

  for (const schedule of activeSchedules) {
    const announce = getAnnounceTime(schedule.hour, schedule.minute);
    if (hour !== announce.hour || minute !== announce.minute) continue;

    const dupKey = `${dateStr}_${schedule.id}`;
    if (isAnnouncementSent(dupKey)) {
      console.log(colors.yellow(`[MAINTENANCE] Schedule #${schedule.id} sudah dikirim hari ini, skip.`));
      continue;
    }

    markAnnouncementSent(dupKey);

    try {
      const channel = await client.channels.fetch(channelId).catch(() => null);
      if (!channel?.isTextBased()) {
        console.log(colors.red(`[MAINTENANCE] Channel ${channelId} tidak valid.`));
        continue;
      }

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
      console.log(colors.yellow(`[MAINTENANCE] ✅ Pengumuman terkirim: ${schedule.type} ${schedule.label} (T-15min)`));

      if (schedule.type === 'maintenance') {
        await postOrUpdateServerUpControl(client, staffThreadId);
      }

    } catch (err) {
      console.log(colors.red(`[MAINTENANCE] ❌ Gagal kirim pengumuman: ${err.message}`));
    }
  }

  if (hour === 0 && minute === 0) {
    cleanOldAnnouncementSent();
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

  checkAndAnnounce(client, channelId, staffThreadId, guildId);
  _timer = setInterval(() => checkAndAnnounce(client, channelId, staffThreadId, guildId), 60 * 1000);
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
