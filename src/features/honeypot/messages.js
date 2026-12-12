const {
  MessageFlags,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ContainerBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require('discord.js');

const EMOJI_ID   = '1469458907087900931';
const EMOJI_NAME = 'ban';

const EMOJI_DISPLAY = `<:${EMOJI_NAME}:${EMOJI_ID}>`;

const EMOJI_OBJ = { id: EMOJI_ID, name: EMOJI_NAME };

const ACTION_TEXT = {
  ban:      { inline: 'banned otomatis',       past: 'di banned',  label: 'Bans count' },
  softban:  { inline: 'kicked otomatis',        past: 'di kick',    label: 'Bans count' },
  disabled: { inline: 'terdeteksi (disabled)', past: 'terdeteksi', label: 'Deteksi'     },
};

const DEFAULT_WARNING_MSG =
  '# JANGAN MENGIRIM PESAN DI CHANNEL INI\n' +
  '-# DO NOT SEND MESSAGES IN THIS CHANNEL\n\n' +
  '**Channel ini khusus untuk mendeteksi spam & phishing, setiap pesan yang dikirim di sini akan mengakibatkan {{action:text}}.**\n\n' +
  '-# This channel is strictly for spam & phishing detection, any messages sent here will result in an immediate ban\n\n' +
  '-# stay safe and read the rules';

const DEFAULT_DM_MSG =
  '## Kamu telah di {{action:text}} otomatis\n\n' +
  'Kamu telah **{{action:text}}** dari server **{{server:name}}** ' +
  'karena mengirim pesan di channel [terlarang]({{honeypot:channel:link}}).\n\n' +
  'Jika kamu merasa ini adalah kesalahan, silakan hubungi staff server.\n' +
  '-# This is an automated action. If you believe this was a mistake, please contact the server staff.';

const DEFAULT_LOG_MSG =
  'User {{user:ping}} {{action:text}}';

/**
 * @param {number} count
 * @param {'ban'|'softban'|'disabled'} action
 * @param {string|null} customText
 */
function buildHoneypotWarning(count = 0, action = 'softban', customText = null) {
  const { inline: actionText, label } = ACTION_TEXT[action] || ACTION_TEXT.softban;

  const text = (customText || DEFAULT_WARNING_MSG)
    .replaceAll('{{action:text}}', actionText);

  const countBtn = new ButtonBuilder()
    .setCustomId('honeypot_count')
    .setLabel(`${label}: ${count.toLocaleString('id-ID')}`)
    .setEmoji(EMOJI_OBJ)
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(true);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(text)
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(countBtn)
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  };
}

/**
 * @param {'ban'|'softban'|'disabled'} action
 * @param {string} guildName
 * @param {string|null} guildInvite
 * @param {string} link
 * @param {string|null} customText
 */
function buildHoneypotDM(action, guildName, guildInvite, link, customText = null) {
  const { past: actionText } = ACTION_TEXT[action] || ACTION_TEXT.softban;
  const guildFormatted = guildInvite ? `[${guildName}](${guildInvite})` : guildName;

  const text = (customText || DEFAULT_DM_MSG)
    .replaceAll('{{action:text}}', actionText)
    .replaceAll('{{server:name}}', guildFormatted)
    .replaceAll('{{honeypot:channel:link}}', link);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(text)
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  };
}

module.exports = {
  buildHoneypotWarning,
  buildHoneypotDM,
  DEFAULT_WARNING_MSG,
  DEFAULT_DM_MSG,
  DEFAULT_LOG_MSG,
  ACTION_TEXT,
  EMOJI_DISPLAY,
  EMOJI_OBJ,
};