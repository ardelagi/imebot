const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
  TextDisplayBuilder,
  ContainerBuilder,
} = require('discord.js');

const {
  getHoneypotConfig,
  setHoneypotConfig,
  getModeratedCount,
  getHoneypotMessages,
  updateHoneypotMsgId,
  deleteHoneypotConfig,
} = require('../../database/db');

const { buildHoneypotWarning } = require('../../messages/honeypot');

const { invalidateHoneypotConfig } = require('../../utils/honeypotCache');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('honeypot')
    .setDescription('Configure the honeypot system to catch spam bots')
    .setDefaultMemberPermissions(
      PermissionFlagsBits.ManageGuild |
      PermissionFlagsBits.BanMembers  |
      PermissionFlagsBits.ManageChannels
    )
    .addSubcommand(sub =>
      sub.setName('setup')
        .setDescription('Set up the honeypot channel and configuration')
        .addChannelOption(opt =>
          opt.setName('channel').setDescription('Channel to use as honeypot (spam bot trap)').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
        .addStringOption(opt =>
          opt.setName('action').setDescription('Action to take against users who message in the honeypot').setRequired(true)
            .addChoices(
              { name: '🔨 Softban (kick + delete messages)', value: 'softban' },
              { name: '⛔ Permanent ban',                   value: 'ban'     },
              { name: '🔕 Disabled (log only, no action)',  value: 'disabled'}
            )
        )
        .addChannelOption(opt =>
          opt.setName('log_channel').setDescription('Channel untuk log honeypot events (opsional)').addChannelTypes(ChannelType.GuildText, ChannelType.PublicThread, ChannelType.PrivateThread).setRequired(false)
        )
        .addRoleOption(opt => opt.setName('excluded_role_1').setDescription('Role excluded from honeypot action').setRequired(false))
        .addRoleOption(opt => opt.setName('excluded_role_2').setDescription('Second excluded role').setRequired(false))
        .addRoleOption(opt => opt.setName('excluded_role_3').setDescription('Third excluded role').setRequired(false))
    )
    .addSubcommand(sub => sub.setName('status').setDescription('View current honeypot configuration'))
    .addSubcommand(sub => sub.setName('disable').setDescription('Disable the honeypot for this server')),

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'setup')   return handleSetup(client, interaction);
    if (sub === 'status')  return handleStatus(client, interaction);
    if (sub === 'disable') return handleDisable(client, interaction);
  },
};

// ========================= /honeypot setup =========================

async function handleSetup(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const honeypotChannel = interaction.options.getChannel('channel');
  const action          = interaction.options.getString('action');
  const logChannel      = interaction.options.getChannel('log_channel');

  const excludedRoles = [
    interaction.options.getRole('excluded_role_1'),
    interaction.options.getRole('excluded_role_2'),
    interaction.options.getRole('excluded_role_3'),
  ].filter(Boolean).map(r => r.id);

  const guildId    = interaction.guildId;
  const prevConfig = getHoneypotConfig(guildId);
  const botMember  = interaction.guild.members.me;

  const hpPerms = honeypotChannel.permissionsFor(botMember);
  if (!hpPerms.has(['SendMessages', 'ViewChannel', 'ManageMessages'])) {
    return interaction.editReply({
      content: `❌ Bot tidak punya permission yang cukup di <#${honeypotChannel.id}>.\nDibutuhkan: **Send Messages**, **View Channel**, **Manage Messages**.`,
    });
  }

  if (logChannel) {
    const logPerms = logChannel.permissionsFor(botMember);
    if (!logPerms.has(['SendMessages', 'ViewChannel'])) {
      return interaction.editReply({ content: `❌ Bot tidak bisa kirim pesan ke <#${logChannel.id}>.` });
    }
  }

  if (['ban', 'softban'].includes(action) && !botMember.permissions.has('BanMembers')) {
    return interaction.editReply({ content: `❌ Bot tidak punya permission **Ban Members** untuk action **${action}**.` });
  }

  const channelChanged = prevConfig?.honeypot_channel_id !== honeypotChannel.id;
  let honeypotMsgId    = prevConfig?.honeypot_msg_id || null;

  try {
    const customMessages = getHoneypotMessages(guildId);
    const count          = getModeratedCount(guildId);
    const payload        = buildHoneypotWarning(count, action, customMessages?.warning_message);

    if (!channelChanged && honeypotMsgId) {
      try {
        const existing = await honeypotChannel.messages.fetch(honeypotMsgId);
        await existing.edit(payload);
      } catch {
        const msg = await honeypotChannel.send(payload);
        honeypotMsgId = msg.id;
      }
    } else {
      if (prevConfig?.honeypot_msg_id && prevConfig?.honeypot_channel_id) {
        try {
          const oldCh = await client.channels.fetch(prevConfig.honeypot_channel_id).catch(() => null);
          if (oldCh) {
            const oldMsg = await oldCh.messages.fetch(prevConfig.honeypot_msg_id).catch(() => null);
            if (oldMsg) await oldMsg.delete().catch(() => null);
          }
        } catch (_) {}
      }
      const msg = await honeypotChannel.send(payload);
      honeypotMsgId = msg.id;
    }
  } catch (err) {
    return interaction.editReply({ content: `❌ Gagal kirim pesan ke <#${honeypotChannel.id}>.\n\`${err.message}\`` });
  }

  setHoneypotConfig({
    guild_id           : guildId,
    honeypot_channel_id: honeypotChannel.id,
    honeypot_msg_id    : honeypotMsgId,
    log_channel_id     : logChannel?.id || null,
    action,
    excluded_roles     : excludedRoles,
  });

  await invalidateHoneypotConfig(guildId);

  if (logChannel && logChannel.id !== prevConfig?.log_channel_id) {
    await logChannel.send({
      content: `<:honeypot:1469458907087900931> Honeypot aktif di <#${honeypotChannel.id}>! Channel ini akan menerima log setiap honeypot event.`,
    }).catch(() => null);
  }

  const actionLabels = {
    ban:      '⛔ Permanent ban',
    softban:  '🔨 Softban (kick)',
    disabled: '🔕 Disabled (log only)',
  };

  return interaction.editReply({
    content: [
      '✅ **Honeypot berhasil dikonfigurasi!**',
      `- Channel: <#${honeypotChannel.id}>`,
      `- Action: ${actionLabels[action]}`,
      `- Log Channel: ${logChannel ? `<#${logChannel.id}>` : '*(Not set)*'}`,
      excludedRoles.length > 0 ? `- Excluded roles: ${excludedRoles.map(id => `<@&${id}>`).join(', ')}` : '',
    ].filter(Boolean).join('\n'),
  });
}

// ========================= /honeypot status =========================

async function handleStatus(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = getHoneypotConfig(interaction.guildId);
  if (!config || !config.honeypot_channel_id) {
    return interaction.editReply({ content: '❌ Honeypot belum dikonfigurasi. Gunakan `/honeypot setup`.' });
  }

  const count        = getModeratedCount(interaction.guildId);
  const actionLabels = { ban: '⛔ Permanent ban', softban: '🔨 Softban (kick)', disabled: '🔕 Disabled' };

  return interaction.editReply({
    content: [
      '<:honeypot:1469458907087900931> **Honeypot Status**',
      `- Channel: <#${config.honeypot_channel_id}>`,
      `- Action: ${actionLabels[config.action] || config.action}`,
      `- Log Channel: ${config.log_channel_id ? `<#${config.log_channel_id}>` : '*(Not set)*'}`,
      config.excluded_roles.length > 0 ? `- Excluded roles: ${config.excluded_roles.map(id => `<@&${id}>`).join(', ')}` : '',
      `- Total moderated: **${count.toLocaleString('en-US')}** users`,
    ].filter(Boolean).join('\n'),
  });
}

// ========================= /honeypot disable =========================

async function handleDisable(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = getHoneypotConfig(interaction.guildId);
  if (!config) {
    return interaction.editReply({ content: '❌ Honeypot tidak aktif di server ini.' });
  }

  if (config.honeypot_channel_id && config.honeypot_msg_id) {
    try {
      const ch = await client.channels.fetch(config.honeypot_channel_id).catch(() => null);
      if (ch) {
        const msg = await ch.messages.fetch(config.honeypot_msg_id).catch(() => null);
        if (msg) await msg.delete().catch(() => null);
      }
    } catch (_) {}
  }

  deleteHoneypotConfig(interaction.guildId);

  await invalidateHoneypotConfig(interaction.guildId);

  return interaction.editReply({ content: '✅ Honeypot dinonaktifkan dan konfigurasi dihapus.' });
}
