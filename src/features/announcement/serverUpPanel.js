// src/features/announcement/serverUpPanel.js
// Tombol pengumuman Server Up di Discord. ".serverup" memasang panelnya. customId "serverup:<aksi>".

const fs   = require('fs');
const path = require('path');
const { MessageFlags, ContainerBuilder, TextDisplayBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const colors = require('colors');
const config = require('../../config');
const ui     = require('../../utils/ui');
const { compose } = require('./messages');

const ASSETS_DIR  = path.join(__dirname, '../../../assets');
const COOLDOWN_MS = 60 * 1000; // cegah pengumuman dobel
let lastSent = 0;

const isAdmin = (i) => i.guildId === config.guildId
  && config.web.adminRoleIds.some((id) => i.member?.roles?.cache?.has(id));

const target = () => config.announcement.serverUp;

function payload(content, ...buttons) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
  if (buttons.length) container.addActionRowComponents(new ActionRowBuilder().addComponents(...buttons));
  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { parse: [] } };
}

const button = (id, label, style) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

const note = () => `Tujuan: <#${target().channelId}>\nPing @everyone: ${target().pingEveryone ? '**aktif**' : 'mati (mode uji)'}`;

const panel = () => payload(`## Pengumuman Server Up\n${note()}`, button('serverup:ask', 'Umumkan Server Up', ButtonStyle.Success));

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
  if (!isAdmin(i)) return i.reply(ui.ephemeral('❌ Panel ini hanya untuk admin.'));
  const action = i.customId.split(':')[1];

  if (action === 'ask') {
    const confirm = payload(`Kirim pengumuman **Server Up** sekarang?\n${note()}`,
      button('serverup:send', 'Ya, kirim', ButtonStyle.Success),
      button('serverup:cancel', 'Batal', ButtonStyle.Secondary));
    return i.reply({ ...confirm, flags: confirm.flags | MessageFlags.Ephemeral });
  }
  if (action === 'cancel') return i.update(payload('Dibatalkan.'));
  if (action !== 'send') return;

  const wait = Math.ceil((lastSent + COOLDOWN_MS - Date.now()) / 1000);
  if (wait > 0) return i.update(payload(`⏳ Server Up baru saja dikirim. Coba lagi dalam ${wait} detik.`));

  lastSent = Date.now();
  await i.deferUpdate();
  try {
    await send(client);
  } catch (err) {
    lastSent = 0;
    console.log(colors.red(`[SERVER UP] Gagal kirim: ${err.message}`));
    return i.editReply(payload(`❌ Gagal mengirim: ${err.message}`));
  }
  console.log(colors.yellow(`[SERVER UP] Dikirim oleh ${i.user.username}`));
  return i.editReply(payload(`✅ Server Up terkirim ke <#${target().channelId}>.`));
}

async function postPanel(message) {
  if (message.content.trim().toLowerCase() !== `${config.env.prefix}serverup`) return false;
  if (!isAdmin(message)) return false;
  await message.channel.send(panel());
  message.delete().catch(() => null);
  return true;
}

module.exports = { handle, postPanel };
