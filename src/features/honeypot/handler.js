// src/features/honeypot/handler.js
// Dipanggil dari messageCreate untuk setiap pesan guild.
// Kalau pesan masuk ke channel honeypot: DM user, ban/softban, update pesan
// peringatan, dan kirim log.

const { EmbedBuilder, PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const colors = require('colors');

const { logHoneypotEvent, getModeratedCount, getHoneypotMessages } = require('./repo');
const { getCachedHoneypotConfig } = require('./cache');
const {
  buildHoneypotWarning,
  buildHoneypotDM,
  DEFAULT_LOG_MSG,
  ACTION_TEXT,
  EMOJI_DISPLAY,
} = require('./messages');
const { guildId: CENTRAL_GUILD } = require('../../config/config.json');

const HONEY_EMOJI = 'ban:1469458907087900931';
const inProgress = new Set(); // server:user yang sedang ditindak

async function handleHoneypot(client, message) {
  const guildId   = message.guild.id;
  const channelId = message.channel.id;

  const config = await getCachedHoneypotConfig(guildId);
  if (!config || !config.honeypot_channel_id) return;
  if (channelId !== config.honeypot_channel_id) return;

  const userId = message.author.id;

  const member      = message.member ?? await message.guild.members.fetch(userId).catch(() => null);
  const memberRoles = member?.roles.cache.map(r => r.id) || [];
  const isStaff     = Boolean(member?.permissions.has(PermissionFlagsBits.ManageMessages));
  const isExcluded  = isStaff || memberRoles.some(id => config.excluded_roles.includes(id));

  if (isExcluded) {
    console.log(colors.yellow(`[HONEYPOT] User ${userId} is staff or has an excluded role. Skipping.`));
    const logCh = await resolveLogChannel(client, config, message.guild.id);
    if (logCh) {
      logCh.send({
        embeds: [
          new EmbedBuilder()
            .setColor(0x95a5a6)
            .setTitle(`${EMOJI_DISPLAY} Honeypot — Skipped (Excluded Role)`)
            .addFields(
              { name: 'User',    value: `<@${userId}> (\`${userId}\`)`, inline: true },
              { name: 'Channel', value: `<#${channelId}>`,              inline: true },
              { name: 'Server',  value: escapeMarkdown(message.guild.name), inline: true }
            )
            .setFooter({ text: 'No action taken (staff / excluded role)' })
            .setTimestamp(),
        ],
        allowedMentions: { parse: [] },
      }).catch(() => null);
    }
    return;
  }

  console.log(colors.red(`[HONEYPOT] User ${userId} triggered honeypot in channel ${channelId}!`));

  message.react(HONEY_EMOJI).catch(() => null);

  if (config.action === 'disabled') {
    console.log(colors.yellow(`[HONEYPOT] Action disabled, logging only.`));
    return await sendLog(client, config, message, userId, false, false, 'disabled');
  }

  // Pesan susulan saat user sedang ditindak cukup dihapus.
  const key = `${guildId}:${userId}`;
  if (inProgress.has(key)) return void message.delete().catch(() => null);
  inProgress.add(key);
  try {
    await punish(client, config, message, userId);
  } finally {
    inProgress.delete(key);
  }
}

async function punish(client, config, message, userId) {
  const guildId   = message.guild.id;
  const channelId = message.channel.id;

  const customMessages = getHoneypotMessages(guildId);
  const isOwner        = message.guild.ownerId === userId;

  try {
    const link = config.honeypot_msg_id
      ? `https://discord.com/channels/${guildId}/${channelId}/${config.honeypot_msg_id}`
      : `https://discord.com/channels/${guildId}/${channelId}`;

    const guildInvite = message.guild.vanityURLCode
      ? `https://discord.gg/${message.guild.vanityURLCode}`
      : null;

    const dmPayload = buildHoneypotDM(
      config.action,
      message.guild.name,
      guildInvite,
      link,
      customMessages?.dm_message
    );

    const dmChannel = await message.author.createDM();
    await dmChannel.send(dmPayload);
  } catch (dmErr) {
    console.log(colors.yellow(`[HONEYPOT] Failed to send DM to ${userId}: ${dmErr.message}`));
  }

  let failed = false;
  let unbanFailed = null;
  if (!isOwner) {
    try {
      if (config.action === 'ban') {
        await message.guild.members.ban(userId, {
          deleteMessageSeconds: 3600,
          reason: 'Triggered honeypot → ban',
        });
      } else if (config.action === 'softban') {
        await message.guild.members.ban(userId, {
          deleteMessageSeconds: 3600,
          reason: 'Triggered honeypot → softban',
        });
        try {
          await message.guild.bans.remove(userId, 'Triggered honeypot → softban');
        } catch (unbanErr) {
          unbanFailed = unbanErr.message;
        }
      }

      logHoneypotEvent(guildId, userId);
    } catch (banErr) {
      console.log(colors.red(`[HONEYPOT] Failed to ${config.action} user ${userId}: ${banErr.message}`));
      failed = true;
    }
  }

  if (config.honeypot_msg_id && !failed) {
    try {
      const count = getModeratedCount(guildId);
      const ch    = client.channels.cache.get(channelId);
      if (ch) {
        const warnMsg = await ch.messages.fetch(config.honeypot_msg_id).catch(() => null);
        if (warnMsg) {
          await warnMsg.edit(
            buildHoneypotWarning(count, config.action, customMessages?.warning_message)
          );
        }
      }
    } catch (_) {}
  }

  // ban/softban sudah menghapus pesannya; kalau gagal, jangan biarkan link scam tertinggal.
  if (failed) await message.delete().catch(() => null);

  await sendLog(client, config, message, userId, isOwner, failed, config.action, customMessages?.log_message, unbanFailed);
}

// ========================= HELPER =========================

/**
 * Semua server melapor ke log channel server pusat. Kalau pusat belum
 * mengaturnya, pakai log channel (atau channel honeypot) server itu sendiri.
 */
async function resolveLogChannel(client, config, guildId) {
  const central = guildId === CENTRAL_GUILD ? config : await getCachedHoneypotConfig(CENTRAL_GUILD);
  const id = central?.log_channel_id || config.log_channel_id || config.honeypot_channel_id;
  return client.channels.fetch(id, { allowUnknownGuild: true }).catch(() => null);
}

async function sendLog(client, config, message, userId, isOwner, failed, action, customLogMsg = null, unbanFailed = null) {
  const channelId = config.honeypot_channel_id;
  const logCh     = await resolveLogChannel(client, config, message.guild.id);
  if (!logCh) return;

  const { past: actionText } = ACTION_TEXT[action] || ACTION_TEXT.softban;
  const messageContent       = message.content?.trim() || null;
  const attachmentUrls       = message.attachments.map(a => a.url);

  const buildFields = () => {
    const fields = [
      { name: 'User',            value: `<@${userId}> (\`${userId}\`)`, inline: true },
      { name: 'Channel',         value: `<#${channelId}>`,              inline: true },
      { name: 'Message Content', value: messageContent ? (messageContent.length > 1024 ? messageContent.slice(0, 1024) + '…' : messageContent) : '*No text content*' },
    ];
    fields.push({ name: 'Server', value: `${escapeMarkdown(message.guild.name)} (\`${message.guild.id}\`)` });
    if (unbanFailed) {
      fields.push({ name: '⚠️ Unban gagal', value: `User masih ter-ban, buka manual. ${unbanFailed}`.slice(0, 1024) });
    }
    if (attachmentUrls.length > 0) {
      fields.push({
        name : `Attachments (${attachmentUrls.length})`,
        value: attachmentUrls.map((u, i) => `[Attachment ${i + 1}](${u})`).join('\n'),
      });
    }
    return fields;
  };

  let embed;

  if (action === 'disabled') {
    embed = new EmbedBuilder()
      .setColor(0x3498db)
      .setTitle(`${EMOJI_DISPLAY} Honeypot — Triggered (Disabled Mode)`)
      .setDescription(`User <@${userId}> mengirim pesan di honeypot channel, tapi action sedang **disabled**.`)
      .addFields(buildFields())
      .setFooter({ text: 'Mode: Disabled' })
      .setTimestamp();
  } else if (isOwner) {
    embed = new EmbedBuilder()
      .setColor(0x95a5a6)
      .setTitle(`${EMOJI_DISPLAY} Honeypot — Server Owner (No Action Taken)`)
      .setDescription(`User <@${userId}> adalah **server owner**, tidak bisa di-${actionText}.`)
      .addFields(buildFields())
      .setFooter({ text: 'No action taken (server owner)' })
      .setTimestamp();
  } else if (failed) {
    embed = new EmbedBuilder()
      .setColor(0xe74c3c)
      .setTitle(`${EMOJI_DISPLAY} Honeypot — Action FAILED`)
      .setDescription(`Bot **gagal** melakukan ${actionText} ke <@${userId}>. Cek permission bot.`)
      .addFields(buildFields())
      .setFooter({ text: `Action failed: ${actionText}` })
      .setTimestamp();
  } else {
    const description = (customLogMsg || DEFAULT_LOG_MSG)
      .replaceAll('{{user:ping}}',              `<@${userId}>`)
      .replaceAll('{{action:text}}',            actionText)
      .replaceAll('{{honeypot:channel:ping}}',  `<#${channelId}>`);

    embed = new EmbedBuilder()
      .setColor(action === 'ban' ? 0xe74c3c : 0xf39c12)
      .setTitle(`${EMOJI_DISPLAY} Honeypot — ${action === 'ban' ? 'User Banned' : 'User Kicked'}`)
      .setDescription(description)
      .addFields(buildFields())
      .setFooter({ text: `Action: ${actionText}` })
      .setTimestamp();
  }

  await logCh.send({
    embeds: [embed],
    allowedMentions: { parse: [] },
  }).catch(err => {
    console.log(colors.red(`[HONEYPOT] Gagal kirim log: ${err.message}`));
  });
}

module.exports = { handleHoneypot };
