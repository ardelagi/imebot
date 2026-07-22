// src/events/client/messageCreate.js

const { Events, EmbedBuilder, MessageFlags } = require('discord.js');
const colors = require('colors');

const {
  logHoneypotEvent,
  getModeratedCount,
  getHoneypotMessages,
} = require('../../database/db');

const {
  buildHoneypotWarning,
  buildHoneypotDM,
  DEFAULT_LOG_MSG,
  ACTION_TEXT,
  EMOJI_DISPLAY,
} = require('../../messages/honeypot');

const { handlePrefixCommand } = require('../../handlers/prefixCommand');
const { handleAutoFaqReply } = require('../../utils/autoFaqReply');
const counter = require('../../utils/eventCounter');

const { getCachedHoneypotConfig } = require('../../utils/honeypotCache');

const HONEY_EMOJI = 'ban:1469458907087900931';

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(client, message) {
    try {
      if (message.author.bot) return;
      if (!message.guild) return;

      counter.increment('messages');

      // ====== PREFIX COMMANDS ======
      const handled = await handlePrefixCommand(message);
      if (handled) {
        counter.increment('prefixCommands');
        return;
      }

      // ====== SMART AUTO FAQ REPLY ======
      const autoReplied = await handleAutoFaqReply(message);
      if (autoReplied) {
        counter.increment('autoFaqReplies');
        return;
      }

      // ====== HONEYPOT ======
      const guildId   = message.guild.id;
      const channelId = message.channel.id;

      const config = await getCachedHoneypotConfig(guildId);
      if (!config || !config.honeypot_channel_id) return;
      if (channelId !== config.honeypot_channel_id) return;

      const userId = message.author.id;

      const memberRoles = message.member?.roles.cache.map(r => r.id) || [];
      const isExcluded  = config.excluded_roles.length > 0 &&
        memberRoles.some(id => config.excluded_roles.includes(id));

      if (isExcluded) {
        console.log(colors.yellow(`[HONEYPOT] User ${userId} has an excluded role. Skipping.`));
        if (config.log_channel_id) {
          const logCh = client.channels.cache.get(config.log_channel_id);
          logCh?.send({
            embeds: [
              new EmbedBuilder()
                .setColor(0x95a5a6)
                .setTitle(`${EMOJI_DISPLAY} Honeypot — Skipped (Excluded Role)`)
                .addFields(
                  { name: 'User',    value: `<@${userId}> (\`${userId}\`)`, inline: true },
                  { name: 'Channel', value: `<#${channelId}>`,              inline: true }
                )
                .setFooter({ text: 'No action taken (excluded role)' })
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
              reason: 'Triggered honeypot → softban 1/4',
            });
            await new Promise(res => setTimeout(res, 5000));
            await message.guild.bans.remove(userId, 'Triggered honeypot → softban 2/4').catch(() => null);
            await new Promise(res => setTimeout(res, 500));
            await message.guild.members.ban(userId, {
              deleteMessageSeconds: 3600,
              reason: 'Triggered honeypot → softban 3/4',
            }).catch(() => null);
            await new Promise(res => setTimeout(res, 5000));
            await message.guild.bans.remove(userId, 'Triggered honeypot → softban 4/4').catch(() => null);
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

      await sendLog(client, config, message, userId, isOwner, failed, config.action, customMessages?.log_message);

    } catch (err) {
      counter.increment('errors');
      console.error(colors.red('[MESSAGE ERROR]'), err);
    }
  },
};

// ========================= HELPER =========================

async function sendLog(client, config, message, userId, isOwner, failed, action, customLogMsg = null) {
  const channelId    = config.honeypot_channel_id;
  const logChannelId = config.log_channel_id || channelId;
  const logCh        = client.channels.cache.get(logChannelId);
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
