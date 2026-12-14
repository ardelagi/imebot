// src/features/faq/help.js
// Daftar command berhalaman, supaya tidak melewati batas 4.000 karakter Discord.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const ui = require('../../utils/ui');

const PER_PAGE = 15; // 15 baris terpanjang (nama 32 + deskripsi 100) masih jauh di bawah batas

function buildHelpPage(commands, prefix, page = 0) {
  const names = Object.keys(commands);
  const pages = Math.max(1, Math.ceil(names.length / PER_PAGE));
  const index = Math.min(Math.max(page, 0), pages - 1);

  const lines = [`**Daftar Prefix Command** (prefix: \`${prefix}\`)\n`];
  for (const name of names.slice(index * PER_PAGE, (index + 1) * PER_PAGE)) {
    lines.push(`\`${prefix}${name}\` — ${(commands[name].description || 'Tidak ada deskripsi').slice(0, 100)}`);
  }
  if (pages > 1) lines.push(`\n-# Halaman ${index + 1} dari ${pages}`);
  lines.push('-# Ada saran command baru? DM atau tag <@729602261508161636>');

  const components = [ui.text(lines.join('\n'))];
  if (pages > 1) {
    const button = (target, label) => new ButtonBuilder()
      .setCustomId(`help:${target}`)
      .setLabel(label)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(target < 0 || target >= pages);
    components.push(new ActionRowBuilder().addComponents(
      button(index - 1, 'Sebelumnya'),
      button(index + 1, 'Berikutnya'),
    ));
  }

  return { flags: MessageFlags.IsComponentsV2, components, allowedMentions: { parse: [] } };
}

module.exports = { buildHelpPage, PER_PAGE };
