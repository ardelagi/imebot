const { getMessage, upsertMessage, deleteMessage } = require('../database/db');
const { applyMenuLink } = require('../messages/genericBuilder');
const colors = require('colors');

/**
 * @param {import('discord.js').Client} client
 * @param {string} key       - Identifier unik pesan (contoh: 'faq-starterpack')
 * @param {string} channelId - Target channel ID
 * @param {object} payload   - Message payload ({ flags, components, files?, ... })
 */
async function spawnOrEdit(client, key, channelId, payload) {
  const label = `[SPAWN:${key.toUpperCase()}]`;

  if (!channelId || channelId === 'CHANNEL_ID_DISINI') {
    console.log(colors.yellow(`${label} Channel ID tidak dikonfigurasi. Skipping.`));
    return;
  }

  let channel;
  try {
    channel = await client.channels.fetch(channelId);
  } catch {
    console.log(colors.red(`${label} Gagal fetch channel ${channelId}.`));
    return;
  }

  if (!channel?.isTextBased()) {
    console.log(colors.red(`${label} Channel ${channelId} bukan text channel atau tidak ditemukan.`));
    return;
  }

  const existing = getMessage(key);

  if (existing?.message_id) {
    const channelChanged = existing.channel_id !== channelId;

    if (channelChanged) {
      console.log(colors.yellow(`${label} Channel berubah (${existing.channel_id} → ${channelId}). Menghapus pesan lama...`));
      await _deleteOldMessage(client, existing.channel_id, existing.message_id, label);
      deleteMessage(key);
    } else {
      try {
        const msg = await channel.messages.fetch(existing.message_id);
        await msg.edit(payload);
        console.log(colors.blue(`${label} Pesan di-edit. (ID: ${msg.id})`));
        applyMenuLink(key, msg.id);
        return;
      } catch {
        console.log(colors.yellow(`${label} Pesan lama tidak ditemukan. Spawn ulang...`));
        deleteMessage(key);
      }
    }
  }

  try {
    const msg = await channel.send(payload);
    upsertMessage(key, channelId, msg.id);
    console.log(colors.green(`${label} Pesan baru di-spawn. (ID: ${msg.id})`));

    applyMenuLink(key, msg.id);

  } catch (err) {
    console.log(colors.red(`${label} Gagal spawn pesan: ${err.message}`));
  }
}

/**
 * @param {import('discord.js').Client} client
 * @param {string} oldChannelId
 * @param {string} oldMessageId
 * @param {string} label - Prefix log
 */
async function _deleteOldMessage(client, oldChannelId, oldMessageId, label) {
  try {
    const oldChannel = await client.channels.fetch(oldChannelId).catch(() => null);
    if (!oldChannel) {
      console.log(colors.yellow(`${label} Channel lama (${oldChannelId}) tidak ditemukan. Skip delete.`));
      return;
    }
    const oldMsg = await oldChannel.messages.fetch(oldMessageId).catch(() => null);
    if (!oldMsg) {
      console.log(colors.yellow(`${label} Pesan lama (${oldMessageId}) sudah tidak ada.`));
      return;
    }
    await oldMsg.delete();
    console.log(colors.green(`${label} Pesan lama dihapus. (ID: ${oldMessageId})`));
  } catch (err) {
    console.log(colors.yellow(`${label} Gagal hapus pesan lama: ${err.message}`));
  }
}

module.exports = { spawnOrEdit };
