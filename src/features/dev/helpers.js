// src/features/dev/helpers.js
// Helper format & akses untuk command /dev.

const { SeparatorBuilder, SeparatorSpacingSize } = require('discord.js');
const config = require('../../config');
const ui     = require('../../utils/ui');

function formatBytes(bytes) {
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
  if (bytes >= 1_048_576)     return `${(bytes / 1_048_576).toFixed(2)} MB`;
  if (bytes >= 1_024)         return `${(bytes / 1_024).toFixed(2)} KB`;
  return `${bytes} B`;
}

function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

function padStart(str, len) {
  return String(str).padStart(len);
}

function sep(divider = false) {
  return new SeparatorBuilder()
    .setDivider(divider)
    .setSpacing(SeparatorSpacingSize.Small);
}

async function devCheck(interaction) {
  const devList = config.developers ?? [];
  if (devList.includes(interaction.user.id)) return true;

  await ui.respond(interaction, '🚫 **Access denied.** This command is restricted to developers only.');
  return false;
}

module.exports = { formatBytes, formatUptime, padStart, sep, devCheck };
