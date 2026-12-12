// src/features/dev/cache.js — /dev cache

const {
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
} = require('discord.js');

const colors = require('colors');
const { formatBytes, padStart, sep, devCheck } = require('./helpers');

async function handleCache(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!await devCheck(interaction)) return;

  console.log(colors.magenta(`[DEV] /dev cache — ${interaction.user.tag} (${interaction.user.id})`));

  const { ChannelType } = require('discord.js');

  const guilds   = client.guilds.cache.size;
  const users    = client.users.cache.size;
  const channels = client.channels.cache.size;
  const emojis   = client.emojis.cache.size;

  let members  = 0;
  let roles    = 0;
  let messages = 0;
  let vcActive = 0;

  for (const guild of client.guilds.cache.values()) {
    members  += guild.members.cache.size;
    roles    += guild.roles.cache.size;
    vcActive += guild.channels.cache.filter(
      ch => ch.isVoiceBased?.() && ch.members?.size > 0
    ).size;
  }

  for (const channel of client.channels.cache.values()) {
    if (channel.isTextBased?.() && channel.messages) {
      messages += channel.messages.cache.size;
    }
  }

  const chText  = client.channels.cache.filter(c => c.type === ChannelType.GuildText).size;
  const chVoice = client.channels.cache.filter(c => c.type === ChannelType.GuildVoice).size;
  const chForum = client.channels.cache.filter(c => c.type === ChannelType.GuildForum).size;
  const chCat   = client.channels.cache.filter(c => c.type === ChannelType.GuildCategory).size;

  const mem = process.memoryUsage();
  const W   = 7;
  const timestamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 📦 Cache Stats\n` +
        `-# Snapshot at ${timestamp} WIB`
      )
    )
    .addSeparatorComponents(sep(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Discord objects**\n` +
        '```\n' +
        `Guilds    : ${padStart(guilds,   W)}\n` +
        `Users     : ${padStart(users,    W)}\n` +
        `Members   : ${padStart(members,  W)}\n` +
        `Roles     : ${padStart(roles,    W)}\n` +
        `Emojis    : ${padStart(emojis,   W)}\n` +
        `Messages  : ${padStart(messages, W)}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Channels — total ${channels}**\n` +
        '```\n' +
        `Text      : ${padStart(chText,   W)}\n` +
        `Voice     : ${padStart(chVoice,  W)}  (${vcActive} aktif)\n` +
        `Forum     : ${padStart(chForum,  W)}\n` +
        `Category  : ${padStart(chCat,    W)}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Memory saat ini**\n` +
        '```\n' +
        `Heap Used  : ${formatBytes(mem.heapUsed)}\n` +
        `Heap Total : ${formatBytes(mem.heapTotal)}\n` +
        `RSS        : ${formatBytes(mem.rss)}\n` +
        '```' +
        `\n-# Untuk breakdown lengkap gunakan \`/dev info\``
      )
    );

  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  });
}

module.exports = { handleCache };
