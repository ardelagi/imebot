// src/features/spawn/build.js
// Data pesan -> payload Discord (Components V2).

const path = require('path');
const fs   = require('fs');
const {
  MessageFlags, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, ContainerBuilder,
  ButtonBuilder, ButtonStyle, ActionRowBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const { getMessage } = require('../../database/db');

const ROOT = path.join(__dirname, '../../..');

const BUTTON_STYLES = {
  Primary: ButtonStyle.Primary, Secondary: ButtonStyle.Secondary, Success: ButtonStyle.Success,
  Danger: ButtonStyle.Danger, Link: ButtonStyle.Link,
};
const SPACING = { Small: SeparatorSpacingSize.Small, Large: SeparatorSpacingSize.Large };

const separator = (sep) =>
  new SeparatorBuilder().setDivider(sep.divider ?? true).setSpacing(SPACING[sep.spacing] ?? SeparatorSpacingSize.Small);

/** MSGID_<key> -> id pesan yang sudah terkirim. Yang belum ada dibiarkan, diisi saat pesan itu terkirim. */
const resolveLinks = (text) => text.replace(/MSGID_([a-z0-9-]+)/g, (match, key) => getMessage(key)?.message_id ?? match);

/** @param {{ data: object }} entry @returns {{ flags: number, components: Array, files: Array }} */
function buildPayload(entry) {
  const { sections = [], buttons = [], separator: tail } = entry.data;
  const container = new ContainerBuilder();
  const files = [];

  sections.forEach((section, i) => {
    if (i > 0 && sections[i - 1].separator) container.addSeparatorComponents(separator(sections[i - 1].separator));
    if (section.text) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(resolveLinks(section.text)));

    if (section.type === 'media' && section.items?.length) {
      const gallery = new MediaGalleryBuilder();
      for (const item of section.items) {
        let url = item.url;
        if (url.startsWith('assets/')) {
          const name = path.basename(url);
          const file = path.join(ROOT, 'assets', name);
          if (!fs.existsSync(file)) throw new Error(`File assets/${name} tidak ditemukan.`);
          files.push({ attachment: file, name });
          url = `attachment://${name}`;
        }
        const galleryItem = new MediaGalleryItemBuilder().setURL(url);
        if (item.caption) galleryItem.setDescription(item.caption);
        gallery.addItems(galleryItem);
      }
      container.addMediaGalleryComponents(gallery);
    }
  });

  if (tail && buttons.length) container.addSeparatorComponents(separator(tail));

  const components = [container];
  if (buttons.length) {
    const row = new ActionRowBuilder();
    for (const btn of buttons) {
      const button = new ButtonBuilder().setLabel(btn.label).setStyle(BUTTON_STYLES[btn.style] ?? ButtonStyle.Secondary);
      if (btn.style === 'Link' && btn.url) button.setURL(btn.url); else button.setCustomId(btn.customId);
      if (btn.emoji) button.setEmoji({ name: btn.emoji });
      if (btn.disabled) button.setDisabled(true);
      row.addComponents(button);
    }
    components.push(row);
  }

  return { flags: MessageFlags.IsComponentsV2, components, files };
}

module.exports = { buildPayload };
