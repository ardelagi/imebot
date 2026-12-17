// src/features/announcement/cleanup.js
// Menghapus pesan panel lama dari Discord (panel announcement dan Server Up Control)
// yang sudah dipindah ke panel web. Aman dijalankan berulang; file ini boleh dihapus
// setelah dijalankan sekali di server.

const colors = require('colors');
const { getMessage, deleteMessage } = require('../../database/db');

const LEGACY_KEYS = ['announcement-panel', 'server-up-control'];
const GONE = new Set([10003, 10008]); // channel / pesan sudah tidak ada

async function removeLegacyMessages(client) {
  for (const key of LEGACY_KEYS) {
    const row = getMessage(key);
    if (!row) continue;

    try {
      const channel = await client.channels.fetch(row.channel_id);
      await channel.messages.delete(row.message_id);
      console.log(colors.green(`[CLEANUP] Pesan lama "${key}" dihapus.`));
    } catch (err) {
      if (!GONE.has(err.code)) {
        // Mis. izin kurang atau jaringan: baris dibiarkan supaya dicoba lagi saat restart.
        console.log(colors.yellow(`[CLEANUP] Gagal menghapus "${key}": ${err.message}`));
        continue;
      }
    }
    deleteMessage(key);
  }
}

module.exports = { removeLegacyMessages };
