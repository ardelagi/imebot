// src/features/directory/panel.js
// Panel Direktori di Discord. Semua tombol, menu, dan form memakai customId "dir:<aksi>:<argumen>".

const fs   = require('fs');
const {
  MessageFlags, ContainerBuilder, TextDisplayBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ModalBuilder, LabelBuilder, TextInputBuilder, TextInputStyle, FileUploadBuilder,
} = require('discord.js');
const colors = require('colors');
const config = require('../../config');
const repo   = require('./repo');
const sync   = require('./sync');
const { addEntry } = require('./build');
const { shrinkLogo } = require('./logo');
const ui     = require('../../utils/ui');

const PAGE = 25; // batas pilihan per menu

const isAdmin = (i) => i.guildId === config.guildId
  && config.web.adminRoleIds.some((id) => i.member?.roles?.cache?.has(id));

// ========================= KOMPONEN =========================

const text = (content) => new TextDisplayBuilder().setContent(content);
const button = (id, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
const row = (...items) => new ActionRowBuilder().addComponents(...items);
const select = (id, placeholder, options) =>
  row(new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).addOptions(options));

// Flag V2 wajib ikut di setiap balasan: editReply setelah deferReply ditolak Discord tanpanya.
const view = (...components) => ({ flags: MessageFlags.IsComponentsV2, components, files: [], attachments: [], allowedMentions: { parse: [] } });

const sectionLabel = (category, section) => repo.CATEGORIES[category].sections[section];

/** Semua kategori/tingkatan sebagai pilihan menu (11 pilihan). */
const targets = (current) => Object.entries(repo.CATEGORIES).flatMap(([category, { label, sections }]) =>
  Object.entries(sections).map(([section, name]) => ({
    label: category === 'bisnis' ? label : `${label}: ${name}`,
    value: `${category}:${section}`,
    default: current === `${category}:${section}`,
  })));

function status(category) {
  const s = repo.state(category);
  if (!s.published) return '⚪ belum diterbitkan';
  if (s.apply_error) return `🔴 gagal: ${s.apply_error}`;
  return s.version > s.applied_version ? '🟡 sedang dikirim' : '🟢 terkirim';
}

/** Pesan panel yang menetap di channel admin. */
function mainPanel() {
  const lines = Object.entries(repo.CATEGORIES).map(([id, { label }]) => {
    const entries = repo.list(id);
    const off = entries.filter((e) => !e.active).length;
    return `**${label}** · ${entries.length - off} entri${off ? ` (${off} nonaktif)` : ''} · ${status(id)}`;
  });
  const container = new ContainerBuilder()
    .addTextDisplayComponents(text(`## Panel Direktori\n${lines.join('\n')}\n-# Tekan Segarkan untuk memperbarui status.`))
    .addActionRowComponents(row(
      button('dir:add', 'Tambah', ButtonStyle.Success),
      button('dir:manage', 'Kelola', ButtonStyle.Primary),
      button('dir:publish', 'Terbitkan / terapkan ulang'),
      button('dir:repost', 'Kirim ulang berurutan'),
      button('dir:refresh', 'Segarkan'),
    ));
  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { parse: [] } };
}

const categoryPicker = (action, question) => view(
  text(question),
  select(`dir:${action}`, 'Pilih kategori', Object.entries(repo.CATEGORIES).map(([value, { label }]) => ({ label, value }))),
);

const sectionPicker = () => view(
  text('Pilih kategori atau tingkatan yang mau dikelola.'),
  select('dir:section', 'Pilih kategori / tingkatan', targets()),
);

function entryPicker(target, page = 0) {
  const [category, section] = target.split(':');
  const entries = repo.list(category).filter((e) => e.section === section);
  const back = button('dir:manage', 'Kembali');
  if (!entries.length) return view(text(`Belum ada entri di **${sectionLabel(category, section)}**.`), row(back));

  const pages = Math.ceil(entries.length / PAGE);
  const current = Math.min(Math.max(page, 0), pages - 1);
  const options = entries.slice(current * PAGE, (current + 1) * PAGE)
    .map((e) => ({ label: e.name, value: String(e.id), ...(e.active ? {} : { description: 'nonaktif' }) }));
  const nav = pages > 1 ? [
    button(`dir:list:${target}:${current - 1}`, 'Sebelumnya', ButtonStyle.Secondary, current === 0),
    button(`dir:list:${target}:${current + 1}`, 'Berikutnya', ButtonStyle.Secondary, current === pages - 1),
  ] : [];
  return view(
    text(`**${sectionLabel(category, section)}** · ${entries.length} entri${pages > 1 ? ` · halaman ${current + 1}/${pages}` : ''}`),
    select('dir:pick', 'Pilih entri', options),
    row(back, ...nav),
  );
}

/** Kartu satu entri dengan semua tombol aksinya. */
function entryCard(id, note = '') {
  const e = repo.get(id);
  if (!e) return view(text('Entri sudah tidak ada.'), row(button('dir:manage', 'Kembali')));

  const info = [
    `### ${e.name}${e.active ? '' : ' (nonaktif)'}`,
    `${repo.CATEGORIES[e.category].label} · ${sectionLabel(e.category, e.section)}`,
    e.description && `Deskripsi: ${e.description}`,
    e.leader && `Pemimpin: ${e.leader}`,
    e.link && `Link: <${e.link}>`,
    `Rekrutmen: ${repo.RECRUITMENT[e.recruitment]}`,
  ].filter(Boolean).join('\n');

  const extras = repo.extraFiles(e);
  const logo = new ContainerBuilder();
  const files = [];
  addEntry(logo, files, e, repo.logoFile(e) ? info : `${info}\n-# Belum ada logo. Tekan Ubah untuk mengunggah.`);

  return {
    ...view(
      ...(note ? [text(note)] : []),
      logo,
      row(
        button(`dir:edit:${e.id}`, 'Ubah', ButtonStyle.Primary),
        button(`dir:recruit:${e.id}`, 'Ganti rekrutmen'),
        button(`dir:up:${e.id}`, 'Naik'),
        button(`dir:down:${e.id}`, 'Turun'),
        button(`dir:logos:${e.id}`, 'Tambah logo', ButtonStyle.Secondary, extras.length >= repo.MAX_EXTRA_LOGOS),
      ),
      select(`dir:move:${e.id}`, 'Pindah tingkatan', targets(`${e.category}:${e.section}`)),
      row(
        button(`dir:list:${e.category}:${e.section}:0`, 'Kembali'),
        e.active
          ? button(`dir:toggle:${e.id}`, 'Nonaktifkan', ButtonStyle.Danger)
          : button(`dir:toggle:${e.id}`, 'Aktifkan', ButtonStyle.Success),
        ...(e.active ? [] : [button(`dir:delete:${e.id}`, 'Hapus permanen', ButtonStyle.Danger)]),
        ...(extras.length ? [button(`dir:clearlogos:${e.id}`, 'Hapus logo tambahan')] : []),
      ),
    ),
    files,
  };
}

// ========================= FORM =========================

/** entry kosong = tambah baru di `target`. */
function form(entry, target) {
  const input = (id, label, max, { required = false, long = false } = {}) => {
    const field = new TextInputBuilder().setCustomId(id).setMaxLength(max).setRequired(required)
      .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short);
    if (entry?.[id]) field.setValue(entry[id]);
    return new LabelBuilder().setLabel(label).setTextInputComponent(field);
  };
  const needLogo = !entry || !repo.logoFile(entry);
  return new ModalBuilder()
    .setCustomId(entry ? `dir:save:${entry.id}` : `dir:create:${target}`)
    .setTitle(entry ? 'Ubah entri' : 'Tambah entri')
    .addLabelComponents(
      input('name', 'Nama', repo.MAX_NAME, { required: true }),
      new LabelBuilder()
        .setLabel('Logo utama')
        .setDescription(needLogo ? 'PNG, maksimal 10 MB' : 'Kosongkan kalau tidak diganti. PNG, maks. 10 MB')
        .setFileUploadComponent(new FileUploadBuilder().setCustomId('logo').setRequired(needLogo).setMaxValues(1)),
      input('description', 'Deskripsi (opsional)', repo.MAX_DESCRIPTION, { long: true }),
      input('leader', 'Pemimpin (opsional)', repo.MAX_LEADER),
      input('link', 'Link Discord (opsional)', repo.MAX_LINK),
    );
}

function logoForm(entry) {
  const free = repo.MAX_EXTRA_LOGOS - repo.extraFiles(entry).length;
  return new ModalBuilder().setCustomId(`dir:addlogo:${entry.id}`).setTitle('Tambah logo')
    .addLabelComponents(new LabelBuilder()
      .setLabel('Logo tambahan')
      .setDescription(`Bisa pilih sampai ${free} file PNG, maks. 10 MB per file`)
      .setFileUploadComponent(new FileUploadBuilder().setCustomId('logos').setRequired(true).setMaxValues(Math.max(free, 1))));
}

// ========================= AKSI =========================

const asInput = (e, changes) => ({ ...e, target: `${e.category}:${e.section}`, ...changes });

async function download(file) {
  if (!file) return undefined;
  if (file.size > repo.MAX_LOGO_BYTES) throw new repo.DirectoryError('Logo maksimal 10 MB.');
  const res = await fetch(file.url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new repo.DirectoryError('Gagal mengunduh logo. Coba lagi.');
  return shrinkLogo(Buffer.from(await res.arrayBuffer()));
}

/** Balasan ephemeral baru (dari panel) atau mengganti balasan yang sedang dibuka. */
const reply = (i, payload) => i.reply({ ...payload, flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2 });

async function submit(i) {
  const [, action, ...args] = i.customId.split(':');
  await i.deferReply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2 });
  try {
    if (action === 'addlogo') {
      const uploads = [];
      for (const file of i.fields.getUploadedFiles('logos').values()) uploads.push(await download(file));
      repo.addLogos(args[0], uploads, i.user.username);
      console.log(colors.cyan(`[DIREKTORI] ${i.user.username} menambah logo entri #${args[0]}`));
      return await i.editReply(entryCard(args[0], '✅ Logo ditambahkan.'));
    }
    const before = action === 'save' ? repo.get(args[0]) : null;
    if (action === 'save' && !before) throw new repo.DirectoryError('Entri sudah tidak ada.');
    const fields = Object.fromEntries(['name', 'description', 'leader', 'link'].map((id) => [id, i.fields.getTextInputValue(id)]));
    const upload = await download(i.fields.getUploadedFiles('logo')?.first());
    const input = before ? asInput(before, fields) : { ...fields, target: args.join(':'), recruitment: '' };
    const saved = repo.save(before?.id, input, upload, i.user.username);
    console.log(colors.cyan(`[DIREKTORI] ${i.user.username} menyimpan "${saved.name}"`));
    const entry = repo.list(saved.category).find((e) => e.name === saved.name);
    await i.editReply(entryCard(entry.id, '✅ Disimpan.'));
  } catch (err) {
    if (!(err instanceof repo.DirectoryError)) throw err;
    await i.editReply(view(text(`❌ ${err.message}`)));
  }
}

async function handle(client, i) {
  if (!isAdmin(i)) return i.reply(ui.ephemeral('❌ Panel ini hanya untuk admin.'));
  if (i.isModalSubmit()) return submit(i);

  const [, action, ...args] = i.customId.split(':');
  const value = i.isStringSelectMenu() ? i.values[0] : null;
  const actor = i.user.username;

  switch (action) {
    // Tombol di panel utama: balasannya hanya terlihat oleh admin yang menekan.
    case 'add':
      if (value) return i.showModal(form(null, value));
      return reply(i, view(text('Mau ditambahkan ke mana?'), select('dir:add', 'Pilih kategori / tingkatan', targets())));
    case 'manage':
      // Tombol "Kembali" memperbarui balasan yang ada; tombol di panel utama membuka balasan baru.
      return i.message.flags.has(MessageFlags.Ephemeral) ? i.update(sectionPicker()) : reply(i, sectionPicker());
    case 'refresh':
      return i.update(mainPanel());
    case 'publish':
    case 'repost': {
      if (!value) {
        return reply(i, categoryPicker(action, action === 'publish'
          ? 'Kirim atau perbarui daftar ke channelnya.'
          : 'Semua pesan daftar di channel itu dihapus lalu dikirim ulang.'));
      }
      await i.deferUpdate();
      repo.publish(value, action === 'repost');
      console.log(colors.cyan(`[DIREKTORI] ${actor} ${action} "${value}"`));
      await sync.applyPending(client);
      return i.editReply(view(text(`**${repo.CATEGORIES[value].label}**: ${status(value)}`)));
    }

    case 'section': return i.update(entryPicker(value));
    case 'list':    return i.update(entryPicker(`${args[0]}:${args[1]}`, Number(args[2])));
    case 'pick':    return i.update(entryCard(value));
  }

  // Sisanya aksi pada satu entri.
  const entry = repo.get(args[0]);
  if (!entry) return i.update(entryCard(args[0]));
  if (action === 'edit') return i.showModal(form(entry));
  if (action === 'logos') return i.showModal(logoForm(entry));

  try {
    if (action === 'up' || action === 'down') repo.move(entry.id, action === 'up' ? -1 : 1);
    else if (action === 'toggle') repo.toggle(entry.id, actor);
    else if (action === 'clearlogos') repo.clearLogos(entry.id, actor);
    else if (action === 'recruit') {
      const order = Object.keys(repo.RECRUITMENT);
      const next = order[(order.indexOf(entry.recruitment) + 1) % order.length];
      repo.save(entry.id, asInput(entry, { recruitment: next }), undefined, actor);
    } else if (action === 'move') repo.save(entry.id, asInput(entry, { target: value }), undefined, actor);
    else if (action === 'delete') {
      return i.update(view(
        text(`Hapus permanen **${entry.name}**? Tidak bisa dipulihkan.`),
        row(button(`dir:destroy:${entry.id}`, 'Ya, hapus', ButtonStyle.Danger), button(`dir:list:${entry.category}:${entry.section}:0`, 'Batal')),
      ));
    } else if (action === 'destroy') {
      repo.remove(entry.id);
      console.log(colors.cyan(`[DIREKTORI] ${actor} menghapus permanen "${entry.name}"`));
      return i.update(entryPicker(`${entry.category}:${entry.section}`));
    } else return;
  } catch (err) {
    if (!(err instanceof repo.DirectoryError)) throw err;
    return i.update(entryCard(entry.id, `❌ ${err.message}`));
  }
  console.log(colors.cyan(`[DIREKTORI] ${actor} ${action} "${entry.name}"`));
  const moved = ['up', 'down'].includes(action) ? '✅ Urutan diperbarui.' : '✅ Disimpan.';
  return i.update(entryCard(entry.id, moved));
}

/** ".direktori": pasang panel di channel ini. */
async function postPanel(message) {
  if (message.content.trim().toLowerCase() !== `${config.env.prefix}direktori`) return false;
  if (!isAdmin(message)) return false;
  await message.channel.send(mainPanel());
  message.delete().catch(() => null);
  return true;
}

module.exports = { handle, postPanel, mainPanel, entryCard, entryPicker, form };
