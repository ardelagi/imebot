// src/features/directory/sync.js
// Menerapkan direktori ke Discord, memakai penyimpanan id pesan milik auto-spawn.
// Discord tidak bisa menyisipkan pesan di tengah, jadi kalau urutan tidak bisa dijaga
// dengan mengedit, semua pesan di channel itu dikirim ulang.

const colors = require('colors');
const config = require('../../config');
const repo   = require('./repo');
const { buildPages, indexPage } = require('./build');
const { spawnOrEdit } = require('../../utils/spawnManager');
const { getMessage, deleteMessage } = require('../../database/db');

const POLL_MS = 5 * 1000;
const GONE    = new Set([10003, 10008]); // channel / pesan sudah tidak ada

/** Pesan lama, atau null kalau memang sudah tidak ada. Error lain (jaringan, izin) dilempar. */
async function fetchMessage(client, row) {
  try {
    const channel = await client.channels.fetch(row.channel_id);
    return await channel.messages.fetch(row.message_id);
  } catch (err) {
    if (GONE.has(err.code)) return null;
    throw err;
  }
}

async function removePage(client, key) {
  const row = getMessage(key);
  if (!row) return;
  const message = await fetchMessage(client, row);
  if (message) await message.delete();
  deleteMessage(key);
}

/** Bisa diedit di tempat? Pesan yang ada harus berurutan, dan pesan baru hanya boleh di paling bawah. */
function inOrder(pages, existing, channelId) {
  let previous = 0n;
  let missing = false;
  for (const page of pages) {
    const found = existing.get(page.key);
    if (!found) { missing = true; continue; }
    if (missing || found.channelId !== channelId || BigInt(found.id) < previous) return false;
    previous = BigInt(found.id);
  }
  return true;
}

async function applyCategory(client, category, force = false) {
  const channelId = config.directory.channels[category];
  const links = () => {
    const result = {};
    for (const page of buildPages(category)) {
      const row = page.section && getMessage(page.key);
      if (row) result[page.section] ??= `https://discord.com/channels/${config.guildId}/${row.channel_id}/${row.message_id}`;
    }
    return result;
  };
  const pages = buildPages(category, links());
  const wanted = new Set(pages.map((p) => p.key));

  for (const key of repo.pageKeys(category)) {
    if (!wanted.has(key)) await removePage(client, key);
  }

  const existing = new Map();
  for (const page of pages) {
    const row = getMessage(page.key);
    if (!row) continue;
    const message = await fetchMessage(client, row);
    if (message) existing.set(page.key, message);
    else deleteMessage(page.key);
  }

  if (force || !inOrder(pages, existing, channelId)) {
    for (const key of repo.pageKeys(category)) await removePage(client, key);
    existing.clear();
  }

  const put = async (page) => {
    const message = existing.get(page.key);
    if (!message) await spawnOrEdit(client, page.key, channelId, page.message);
    else if (repo.pageHash(page.key) !== page.hash) await message.edit({ ...page.message, attachments: [] });
    repo.setPageHash(page.key, page.hash);
  };
  for (const page of pages) await put(page);

  // Tombol loncat baru bisa dibuat setelah semua pesan punya id.
  if (category === 'gang' && pages.length) {
    const index = indexPage(repo.list('gang').filter((e) => e.active), links());
    existing.set(index.key, await fetchMessage(client, getMessage(index.key)));
    await put(index);
  }
}

let _busy = false;

async function applyPending(client) {
  if (_busy) return;
  _busy = true;
  try {
    for (const row of repo.pending()) {
      try {
        await applyCategory(client, row.category, row.force === 1);
        repo.markApplied(row.category, row.version, null);
        console.log(colors.cyan(`[DIREKTORI] "${row.category}" diperbarui.`));
      } catch (err) {
        // Tidak dicoba ulang otomatis; tombol "Terapkan ulang" di panel web.
        repo.markApplied(row.category, row.version, err.message.slice(0, 300));
        console.log(colors.red(`[DIREKTORI] Gagal "${row.category}": ${err.message}`));
      }
    }
  } catch (err) {
    console.log(colors.red(`[DIREKTORI] ${err.message}`));
  } finally {
    _busy = false;
  }
}

let _timer = null;

async function startDirectorySync(client) {
  await applyPending(client);
  if (_timer) clearInterval(_timer);
  _timer = setInterval(() => applyPending(client), POLL_MS);
  _timer.unref?.();
}

module.exports = { startDirectorySync, applyCategory, applyPending };
