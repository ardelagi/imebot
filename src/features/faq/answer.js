// Kirim jawaban FAQ: catat ke log dan pasang tombol feedback.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const ui = require('../../utils/ui');
const config = require('../../config/config.json');
const log = require('./feedbackRepo');

const button = (id, label, style) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

/**
 * @param {(payload: object) => Promise<any>} send  cara mengirim (reply / channel.send)
 * @param {{source: string, command: string, keyword?: string}} info
 */
async function sendAnswer(message, response, info, send) {
  const payload = ui.message(response, { allowedMentions: { parse: [], repliedUser: false } });
  let logId = null;

  // Channel tiket hanya ada di server utama.
  if (message.guild.id === config.guildId) {
    try {
      logId = log.add({ ...info, channelId: message.channel.id, userId: message.author.id, content: message.content });
      payload.components.push(new ActionRowBuilder().addComponents(
        button(`faqfb:${logId}:yes`, 'Membantu', ButtonStyle.Success),
        button(`faqfb:${logId}:no`, 'Tidak membantu', ButtonStyle.Secondary),
      ));
    } catch (err) {
      console.error('[FAQ LOG]', err.message); // jawaban tetap dikirim
    }
  }

  try {
    return await send(payload);
  } catch (err) {
    if (logId) log.remove(logId);
    throw err;
  }
}

module.exports = { sendAnswer };
