// src/features/antiscam/handler.js
// Hubungkan detektor ke Discord: hapus pesan, tindak member, DM, dan log staff.

const { PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const colors = require('colors');
const ui     = require('../../utils/ui');
const repo   = require('./repo');
const { createDetector, describe } = require('./detector');

const detector  = createDetector();
const incidents = new Map(); // server:user -> { level, fingerprints, until }
const INCIDENT_MS = 60 * 1000;

setInterval(() => {
  const now = Date.now();
  detector.prune(now, 5 * 60 * 1000);
  for (const [id, incident] of incidents) if (incident.until < now) incidents.delete(id);
}, 60 * 1000).unref();

const warn = (text) => console.log(colors.yellow(`[ANTISCAM] ${text}`));

function isExempt(member, config) {
  return member.id === member.guild.ownerId
    || member.permissions.has(PermissionFlagsBits.ManageMessages)
    || member.roles.cache.some((role) => config.excludedRoles.includes(role.id));
}

async function remove(messages) {
  let removed = 0;
  await Promise.all(messages.map((m) => m.delete().then(() => removed++).catch((err) => {
    if (err.code !== 10008) warn(`Gagal hapus pesan: ${err.message}`); // 10008 = sudah terhapus
  })));
  return removed;
}

/** @returns {Promise<string>} hasil tindakan, untuk log */
async function punish(member, config, reason) {
  const audit = `Antiscam: ${reason}`;
  try {
    if (config.action === 'timeout') {
      if (!member.moderatable) return 'GAGAL timeout (cek izin Moderate Members dan urutan role bot)';
      await member.timeout(config.timeoutHours * 60 * 60 * 1000, audit);
      return `timeout ${config.timeoutHours} jam`;
    }

    if (!member.bannable) return `GAGAL ${config.action} (cek izin Ban Members dan urutan role bot)`;
    await member.ban({ reason: audit, deleteMessageSeconds: 60 * 60 });
    if (config.action === 'ban') return 'ban permanen';

    try {
      await member.guild.members.unban(member.id, audit);
    } catch (err) {
      return `ban berhasil, tapi GAGAL unban (${err.message}). Buka ban secara manual.`;
    }
    return 'softban (kick + hapus pesan)';
  } catch (err) {
    return `GAGAL ${config.action}: ${err.message}`;
  }
}

async function notify(member, config) {
  const what = { timeout: `diberi timeout ${config.timeoutHours} jam`, softban: 'dikeluarkan', ban: 'di-ban' }[config.action];
  await member.send(ui.message(
    `## Akunmu terdeteksi mengirim spam\nKamu **${what}** dari server **${member.guild.name}** karena mengirim pesan yang sama ke beberapa channel.\n`
    + 'Kalau bukan kamu yang mengirim, segera ganti password Discord. Kalau ini keliru, hubungi staff.'
  )).catch(() => warn(`DM ke ${member.id} gagal`));
}

async function report(client, config, { member, verdict, result, sample }) {
  console.log(colors.red(`[ANTISCAM] ${member.id}: ${verdict.reason} → ${result}`));
  if (!config.logChannelId) return;

  // Mention channel server lain tidak terbaca di server pusat, jadi pakai nama.
  const channels = [...new Set(verdict.matches.map((e) => `#${e.message.channel?.name ?? e.channelId}`))].join(' ');
  const quote = sample.content
    ? escapeMarkdown(sample.content.slice(0, 1000)).replace(/^/gm, '> ')
    : '> *(tanpa teks)*';
  const files = sample.attachments.size
    ? `\nLampiran: ${escapeMarkdown([...sample.attachments.values()].map((a) => a.name).join(', ').slice(0, 500))}`
    : '';

  try {
    const log = await client.channels.fetch(config.logChannelId, { allowUnknownGuild: true });
    await log.send(ui.message(
      `**Antiscam: ${verdict.reason}**\nServer: ${escapeMarkdown(member.guild.name)} (\`${member.guild.id}\`)\n<@${member.id}> (\`${member.id}\`) di ${channels}\nHasil: ${result}\n${quote}${files}`,
      { allowedMentions: { parse: [] } },
    ));
  } catch (err) {
    warn(`Gagal kirim log: ${err.message}`);
  }
}

async function handleAntiscam(client, message) {
  if (!message.guild) return;
  if (message.author.bot || message.webhookId || message.system) return;

  const config = repo.get(message.guild.id);
  if (!config.enabled || config.ignoredChannels.includes(message.channelId)) return;

  const member = message.member ?? await message.guild.members.fetch(message.author.id).catch(() => null);
  if (!member || isExempt(member, config)) return;

  const info = describe({
    content: message.content,
    attachments: [...message.attachments.values()],
    mentionsEveryone: message.mentions.everyone,
  }, { guildId: message.guild.id, allowedDomains: config.allowedDomains });

  // Semua langkah sampai incidents.set harus sinkron, supaya pesan yang datang
  // hampir bersamaan tidak menghukum member dua kali.
  const now      = Date.now();
  const key      = `${message.guild.id}:${member.id}`; // riwayat tiap server terpisah
  const incident = incidents.get(key);
  if (incident && incident.until > now && incident.level === 'action') {
    // Susulan dari ledakan yang sama: cukup dihapus.
    const followUp = incident.fingerprints.has(info.fingerprint) || info.files >= 4;
    if (config.mode === 'active' && followUp) await remove([message]);
    return;
  }

  const verdict = detector.track(
    key,
    { channelId: message.channelId, at: now, message, ...info },
    { windowMs: config.windowSeconds * 1000, minChannels: config.minChannels },
  );
  if (!verdict) return;
  if (verdict.level === 'alert' && incident && incident.until > now) return;

  incidents.set(key, {
    level: verdict.level,
    fingerprints: new Set(verdict.matches.map((e) => e.fingerprint).filter(Boolean)),
    until: now + INCIDENT_MS,
  });

  let result;
  if (verdict.level === 'alert') {
    result = 'belum ditindak, mohon dicek staff';
  } else if (config.mode === 'log') {
    detector.forget(key);
    result = `mode log: akan ${config.action}, tidak ada yang dihapus`;
  } else {
    detector.forget(key);
    if (config.sendDm) await notify(member, config);
    const removed = await remove(verdict.matches.map((e) => e.message));
    result = `${await punish(member, config, verdict.reason)}, ${removed} pesan dihapus oleh bot`;
  }

  await report(client, config, { member, verdict, result, sample: message });
}

module.exports = { handleAntiscam };
