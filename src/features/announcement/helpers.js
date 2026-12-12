// src/features/announcement/helpers.js
// Helper bersama untuk tombol pengumuman (server up / maintenance / restart).

const fs   = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const config = require('../../config');

const ASSETS_DIR = path.join(__dirname, '../../../assets');

/** ID channel announcement dari config.json (atau null). */
function getAnnouncementChannelId() {
  return config?.announcement?.maintenanceChannelId || null;
}

/**
 * Ambil channel announcement. Melempar Error dengan pesan yang siap
 * ditampilkan ke user kalau belum diset / tidak ditemukan.
 */
async function getAnnouncementChannel(client) {
  const channelId = getAnnouncementChannelId();
  if (!channelId) throw new Error('`maintenanceChannelId` belum diset di `config.json`.');

  const channel =
    client.channels.cache.get(channelId) ||
    await client.channels.fetch(channelId).catch(() => null);

  if (!channel?.isTextBased()) {
    throw new Error('Channel announcement tidak ditemukan atau bukan text channel.');
  }
  return channel;
}

/** Lampiran GIF dari folder assets, atau [] kalau file tidak ada. */
function assetFiles(fileName) {
  const filePath = path.join(ASSETS_DIR, fileName);
  if (fs.existsSync(filePath)) return [new AttachmentBuilder(filePath, { name: fileName })];
  console.warn(`[ANNOUNCEMENT] assets/${fileName} tidak ditemukan, kirim tanpa gambar.`);
  return [];
}

/** Label waktu sekarang dalam WIB, mis. "20:15 WIB (manual)". */
function nowWibLabel() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} WIB (manual)`;
}

module.exports = { getAnnouncementChannel, getAnnouncementChannelId, assetFiles, nowWibLabel };
