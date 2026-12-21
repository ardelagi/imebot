// src/features/spawn/sync.js
// Menerapkan pesan auto-spawn ke Discord. Saat bot menyala semua pesan dikirim/diedit
// (seperti sebelumnya); setelah itu perubahan dari panel web diterapkan otomatis.

const colors = require('colors');
const repo   = require('./repo');
const { buildPayload } = require('./build');
const { spawnOrEdit }  = require('../../utils/spawnManager');
const { getMessage, deleteMessage } = require('../../database/db');

const POLL_MS = 5 * 1000;
const GONE    = new Set([10003, 10008]); // channel / pesan sudah tidak ada

let _busy  = false;
let _timer = null;

async function deleteFromDiscord(client, key) {
  const row = getMessage(key);
  if (!row) return;
  try {
    const channel = await client.channels.fetch(row.channel_id);
    await channel.messages.delete(row.message_id);
  } catch (err) {
    if (!GONE.has(err.code)) throw err;
  }
  deleteMessage(key);
}

async function applyEntry(client, entry) {
  if (entry.deleted) {
    await deleteFromDiscord(client, entry.key);
    repo.purge(entry.key, entry.version);
    return;
  }

  const before = repo.messageId(entry.key);
  await spawnOrEdit(client, entry.key, entry.channel, buildPayload(entry));

  // Id baru (pesan baru terkirim): menu yang menautkannya perlu diperbarui.
  if (repo.messageId(entry.key) !== before) repo.touchDependents(entry.key);
}

/** @returns {{ ok: number, failed: number }} */
async function applyAll(client, entries) {
  const result = { ok: 0, failed: 0 };
  for (const entry of entries) {
    try {
      await applyEntry(client, entry);
      repo.markApplied(entry.key, entry.version, null);
      result.ok++;
    } catch (err) {
      // Tidak dicoba ulang otomatis supaya tidak membanjiri Discord; tombol "Terapkan ulang" di web.
      repo.markApplied(entry.key, entry.version, err.message.slice(0, 300));
      console.log(colors.red(`[AUTO-SPAWN] Gagal "${entry.key}": ${err.message}`));
      result.failed++;
    }
  }
  return result;
}

async function run(client, pick) {
  if (_busy) return null;
  _busy = true;
  try {
    return await applyAll(client, pick());
  } catch (err) {
    console.log(colors.red(`[AUTO-SPAWN] ${err.message}`));
    return null;
  } finally {
    _busy = false;
  }
}

async function startSpawnSync(client) {
  const entries = repo.list();
  console.log(colors.cyan(`\n[AUTO-SPAWN] ${entries.length} pesan dari database.`));

  const boot = await run(client, () => entries);
  if (boot) console.log(colors.cyan(`[AUTO-SPAWN] Selesai. (${boot.ok} berhasil, ${boot.failed} gagal)`));

  if (_timer) clearInterval(_timer);
  _timer = setInterval(async () => {
    const pending = repo.pending();
    if (!pending.length) return;
    const done = await run(client, () => pending);
    if (done) console.log(colors.cyan(`[AUTO-SPAWN] Perubahan dari web diterapkan. (${done.ok} berhasil, ${done.failed} gagal)`));
  }, POLL_MS);
  if (_timer.unref) _timer.unref();
}

module.exports = { startSpawnSync, applyAll };
