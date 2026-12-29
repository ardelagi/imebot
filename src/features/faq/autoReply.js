const colors = require('colors');

const { loadCommands, PREFIX } = require('./prefixCommand');
const rules                    = require('./ruleRepo');
const { findRule }             = require('./match');
const { sendAnswer }           = require('./answer');

const _lastReplyAt = new Map();

function isOnCooldown(channelId, cooldownMs) {
  const last = _lastReplyAt.get(channelId);
  if (!last) return false;
  return (Date.now() - last) < cooldownMs;
}

function markReplied(channelId) {
  _lastReplyAt.set(channelId, Date.now());
}


/**
 * @param {import('discord.js').Message} message
 * @returns {Promise<boolean>} true jika auto reply terkirim
 */
async function handleAutoFaqReply(message) {
  if (message.author.bot) return false;

  const rawContent = message.content || '';
  if (rawContent.startsWith(PREFIX)) return false;

  const trimmed = rawContent.trim();
  if (!trimmed) return false;

  const channelId = message.channel.id;
  const found     = findRule(rules.getAll(), trimmed, channelId);
  if (!found) return false;

  const { rule, keyword } = found;
  if (isOnCooldown(channelId, rule.cooldown)) return false;

  const cmd = loadCommands()[rule.command];
  if (!cmd || !cmd.response) {
    console.log(colors.yellow(
      `[autoFaqReply] Command "${rule.command}" tidak ditemukan / tidak punya response.`
    ));
    return false;
  }

  try {
    await sendAnswer(message, cmd.response, { source: 'auto', command: rule.command, keyword },
      (payload) => message.reply(payload));
    markReplied(channelId);
    console.log(colors.cyan(
      `[AUTO-FAQ] Auto-replied ".${rule.command}" to ${message.author.tag} in #${message.channel.name}`
    ));
  } catch (err) {
    console.log(colors.red(`[autoFaqReply] Failed to send auto reply: ${err.message}`));
    return false;
  }

  return true;
}

module.exports = { handleAutoFaqReply };
