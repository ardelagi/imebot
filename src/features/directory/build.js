// src/features/directory/build.js
// Entri direktori -> daftar pesan Components V2, berurutan dari atas ke bawah.

const path   = require('path');
const crypto = require('crypto');
const {
  MessageFlags, ContainerBuilder, TextDisplayBuilder, SectionBuilder, ThumbnailBuilder,
  SeparatorBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const repo = require('./repo');

// 7 entri = paling banyak 37 komponen (batas 40).
const PER_MESSAGE = 7;
const MAX_FILES   = 10; // batas lampiran Discord; logo tambahan ikut dihitung
const MAX_CHARS   = 3800; // batas Discord 4000, sisakan untuk judul

const text = (content) => new TextDisplayBuilder().setContent(content);

function entryText(e) {
  const lines = [`### ${e.name}`];
  if (e.description) lines.push(e.description);
  const info = [];
  if (e.leader) info.push(`Pemimpin: ${e.leader}`);
  if (e.recruitment) info.push(`Rekrutmen: ${e.recruitment === 'buka' ? '🟢 Buka' : '🔴 Tutup'}`);
  if (e.link) info.push(`[Discord](<${e.link}>)`);
  if (info.length) lines.push(`-# ${info.join(' · ')}`);
  return lines.join('\n');
}

function chunk(entries) {
  const chunks = [];
  let size = 0;
  let files = 0;
  for (const entry of entries) {
    const length = entryText(entry).length;
    const logos = (repo.logoFile(entry) ? 1 : 0) + repo.extraFiles(entry).length;
    const last = chunks.at(-1);
    if (!last || last.length >= PER_MESSAGE || size + length > MAX_CHARS || files + logos > MAX_FILES) {
      chunks.push([entry]);
      size = length;
      files = logos;
    } else {
      last.push(entry);
      size += length;
      files += logos;
    }
  }
  return chunks;
}

/** @param {ContainerBuilder} container, @param {object[]} files lampiran, @param {string[]} parts untuk hash */
function payload(key, container, files = []) {
  const hash = crypto.createHash('sha1')
    .update(JSON.stringify([container.toJSON(), files.map((f) => f.attachment)])).digest('hex');
  return {
    key, hash,
    message: { flags: MessageFlags.IsComponentsV2, components: [container], files, allowedMentions: { parse: [] } },
  };
}

/** Tambahkan satu entri (teks, logo utama, logo tambahan) beserta lampirannya. */
function addEntry(container, files, entry, body) {
  const attach = (file) => {
    // Awalan id mencegah dua lampiran bernama sama.
    const name = `${entry.id}-${path.basename(file).replace(/[^\w.-]/g, '-')}`;
    files.push({ attachment: file, name });
    return `attachment://${name}`;
  };

  const main = repo.logoFile(entry);
  if (main) {
    container.addSectionComponents(new SectionBuilder()
      .addTextDisplayComponents(text(body))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(attach(main)).setDescription(`Logo ${entry.name}`)));
  } else { // Section wajib punya thumbnail; tanpa logo tampil sebagai teks biasa.
    container.addTextDisplayComponents(text(body));
  }

  const extras = repo.extraFiles(entry);
  if (extras.length) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      extras.map((file) => new MediaGalleryItemBuilder().setURL(attach(file)).setDescription(`Logo ${entry.name}`))));
  }
}

function entryPage(key, heading, entries) {
  const container = new ContainerBuilder().addTextDisplayComponents(text(heading));
  const files = [];
  for (const entry of entries) {
    container.addSeparatorComponents(new SeparatorBuilder());
    addEntry(container, files, entry, entryText(entry));
  }
  return payload(key, container, files);
}

/** Bagan hierarki gang. links: { section: url } untuk tombol loncat (kosong sebelum pesannya terkirim). */
function indexPage(entries, links) {
  const sections = Object.entries(repo.CATEGORIES.gang.sections);
  const count = (section) => entries.filter((e) => e.section === section).length;
  const chart = sections.map(([id, label], i) => `**${i + 1}. ${label}** · ${count(id)}`).join('\n-# ▼\n');

  const container = new ContainerBuilder()
    .addTextDisplayComponents(text(`# ${repo.CATEGORIES.gang.title}\nHierarki dari yang tertinggi:\n\n${chart}`));

  const buttons = sections.filter(([id]) => links[id])
    .map(([id, label]) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(links[id]));
  for (let i = 0; i < buttons.length; i += 5) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(buttons.slice(i, i + 5)));
  }
  return payload('dir:gang:index', container);
}

/** @returns {Array<{key: string, hash: string, message: object, section?: string}>} */
function buildPages(category, links = {}) {
  const { title, sections } = repo.CATEGORIES[category];
  const entries = repo.list(category).filter((e) => e.active);
  if (!entries.length) return [];

  const pages = category === 'gang' ? [indexPage(entries, links)] : [];
  for (const [section, label] of Object.entries(sections)) {
    chunk(entries.filter((e) => e.section === section)).forEach((group, i) => {
      const name = category === 'bisnis' ? title : label;
      const heading = `## ${name}${i ? ' (lanjutan)' : ''}`;
      pages.push({ ...entryPage(`dir:${category}:${section}:${i + 1}`, heading, group), section });
    });
  }
  return pages;
}

module.exports = { buildPages, indexPage, addEntry, PER_MESSAGE };
