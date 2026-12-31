// src/features/announcement/serverUpPanel.js
// Tombol pengumuman Server Up di Discord. ".serverup" memasang panelnya. customId "serverup:<aksi>".

const fs   = require('fs');
const path = require('path');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const colors = require('colors');
const config = require('../../config');
const ui     = require('../../utils/ui');
const { compose } = require('./messages');
const { getMessage } = require('../../database/db');
const { spawnOrEdit } = require('../../utils/spawnManager');

const ASSETS_DIR  = path.join(__dirname, '../../../assets');
const COOLDOWN_MS = 60 * 1000; // cegah pengumuman dobel
let lastSent = 0;

const target = () => config.announcement.serverUp;

const isDeveloper = (i) => i.guildId === config.guildId && Boolean(i.member?.roles?.cache?.has(target().roleId));

/** Hanya tombol, tanpa teks dan embed. */
const panel = () => ({
  components: [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('serverup:send').setLabel('UP').setStyle(ButtonStyle.Success))],
});

async function send(client) {
  const channel = await client.channels.fetch(target().channelId);
  if (!channel?.isTextBased()) throw new Error('Channel tujuan bukan text channel.');

  const { content, gif } = compose('serverup');
  const file = gif && path.join(ASSETS_DIR, gif);
  await channel.send({
    content,
    files: file && fs.existsSync(file) ? [{ attachment: file, name: gif }] : [],
    allowedMentions: { parse: target().pingEveryone ? ['everyone'] : [] },
  });
}

async function handle(client, i) {
  if (!isDeveloper(i)) return i.reply(ui.ephemeral('❌ Tombol ini hanya untuk developer.'));
  if (i.customId !== 'serverup:send') return i.reply(ui.ephemeral('Panel lama. Hapus lalu pasang ulang dengan `.serverup`.'));

  const wait = Math.ceil((lastSent + COOLDOWN_MS - Date.now()) / 1000);
  if (wait > 0) return i.reply(ui.ephemeral(`⏳ Server Up baru saja dikirim. Coba lagi dalam ${wait} detik.`));

  lastSent = Date.now();
  await i.deferUpdate(); // tidak ada balasan kalau berhasil; pengumumannya sendiri sudah terlihat
  try {
    await send(client);
  } catch (err) {
    lastSent = 0;
    console.log(colors.red(`[SERVER UP] Gagal kirim: ${err.message}`));
    return i.followUp(ui.ephemeral(`❌ Gagal mengirim: ${err.message}`));
  }
  console.log(colors.yellow(`[SERVER UP] Dikirim oleh ${i.user.username}`));
}

async function postPanel(message) {
  if (message.content.trim().toLowerCase() !== `${config.env.prefix}serverup`) return false;
  if (!isDeveloper(message)) return false;
  await message.channel.send(panel());
  message.delete().catch(() => null);
  return true;
}

/** Saat bot menyala: pasang tombol di panelChannelId kalau belum ada di sana. */
async function ensurePanel(client) {
  const channelId = target().panelChannelId;
  if (!channelId) return;
  try {
    const row = getMessage('server-up-button');
    if (row?.channel_id === channelId) {
      const channel = await client.channels.fetch(channelId);
      // Sudah ada: biarkan. Mengedit pesan di thread yang diarsipkan akan gagal dan memicu kiriman dobel.
      if (await channel.messages.fetch(row.message_id).catch(() => null)) return;
    }
    await spawnOrEdit(client, 'server-up-button', channelId, panel());
  } catch (err) {
    console.log(colors.red(`[SERVER UP] Gagal memasang tombol: ${err.message}`));
  }
}

module.exports = { handle, postPanel, ensurePanel };
