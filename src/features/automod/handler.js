// src/features/automod/handler.js
const { escapeMarkdown } = require('discord.js');
const colors = require('colors');
const ui     = require('../../utils/ui');
const repo   = require('./repo');

const WARNING_TTL_MS = 10 * 1000;
const _warnedAt = new Map(); // satu peringatan per user per 10 detik

/** @returns {string|null} alasan pelanggaran */
function checkViolation(content, config) {
  const text = content ?? '';
  if (config.blockHeading && text.trimStart().startsWith('#')) return 'diawali tanda # (teks judul)';
  if (config.capsLimit && new RegExp(`[A-Z]{${config.capsLimit},}`).test(text)) return 'memakai huruf kapital berlebihan';
  return null;
}

async function handleAutomod(client, message) {
  if (message.author.bot || !message.guild) return;

  const config = repo.get();
  if (!config.enabled || !config.channels.includes(message.channelId)) return;
  if (message.member?.roles.cache.some((role) => config.excludedRoles.includes(role.id))) return;

  const reason = checkViolation(message.content, config);
  if (!reason) return;

  try {
    await message.delete();
  } catch (err) {
    console.log(colors.red(`[AUTOMOD] Gagal menghapus pesan: ${err.message}`));
    return;
  }

  const userId = message.author.id;
  if (config.warning && Date.now() - (_warnedAt.get(userId) ?? 0) >= WARNING_TTL_MS) {
    _warnedAt.set(userId, Date.now());
    const text = config.warning.replaceAll('{user}', `<@${userId}>`).replaceAll('{reason}', reason);
    await message.channel
      .send(ui.message(text, { allowedMentions: { users: [userId] } }))
      .then((sent) => setTimeout(() => sent.delete().catch(() => null), WARNING_TTL_MS).unref())
      .catch((err) => console.log(colors.red(`[AUTOMOD] Gagal kirim peringatan: ${err.message}`)));
  }

  if (config.logChannelId) {
    const quote = escapeMarkdown(message.content.slice(0, 1000)).replace(/^/gm, '> ');
    try {
      const log = await client.channels.fetch(config.logChannelId);
      await log.send(ui.message(
        `**Automod: pesan dihapus**\n<@${userId}> di <#${message.channelId}>\nAlasan: ${reason}\n${quote}`,
        { allowedMentions: { parse: [] } },
      ));
    } catch (err) {
      console.log(colors.red(`[AUTOMOD] Gagal kirim log: ${err.message}`));
    }
  }
}

module.exports = { handleAutomod, checkViolation };
