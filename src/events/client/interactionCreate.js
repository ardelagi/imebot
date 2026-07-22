// src/events/client/interactionCreate.js
const {
  MessageFlags,
  TextDisplayBuilder,
  ContainerBuilder,
  AttachmentBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
} = require('discord.js');

const path = require('path');
const fs   = require('fs');

const counter = require('../../utils/eventCounter');

module.exports = {
  name: 'interactionCreate',
  once: false,
  async execute(client, interaction) {
    counter.increment('interactions');

    try {

      // ====== AUTOCOMPLETE ======
      if (interaction.isAutocomplete()) {
        const command = client.slash.get(interaction.commandName);
        if (!command?.autocomplete) return;
        await command.autocomplete(client, interaction);
        return;
      }

      // ====== SLASH COMMANDS ======
      if (interaction.isChatInputCommand()) {
        counter.increment('slashCommands');
        const command = client.slash.get(interaction.commandName);
        if (!command) return;
        await command.execute(client, interaction);
        return;
      }

      // ====== BUTTON INTERACTIONS ======
      if (interaction.isButton()) {
        counter.increment('buttons');
        await handleButton(client, interaction);
        return;
      }

      // ====== MODAL SUBMIT ======
      if (interaction.isModalSubmit()) {
        await handleModalSubmit(client, interaction);
        return;
      }

    } catch (err) {
      counter.increment('errors');
      console.error('[INTERACTION ERROR]', err);

      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        const errorBlock = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('❌ An error occurred while processing this interaction.')
          );

        interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [errorBlock],
        }).catch(console.error);
      }
    }
  },
};

// ========================= BUTTON HANDLER =========================
async function handleButton(client, interaction) {
  const { customId } = interaction;

  switch (customId) {

    // ─── ROLE CIVILIAN BUTTON ─────────────────────────────────────
    case 'take_role_civilian': {
      const CIVILIAN_ROLE_ID = '1357363174361268284';
      const member = interaction.member;

      if (member.roles.cache.has(CIVILIAN_ROLE_ID)) {
        const msg = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('Kamu sudah memiliki role **Civilian**.')
          );
        return interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [msg],
        });
      }

      try {
        await member.roles.add(CIVILIAN_ROLE_ID, 'Self-assigned via button');
        const msg = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('Role **Civilian** berhasil ditambahkan, selamat bermain di IME Roleplay!')
          );
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [msg],
        });
      } catch (err) {
        console.error('[ROLE CIVILIAN] Failed to assign role:', err);
        const msg = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('Gagal menambahkan role. Hubungi staff untuk bantuan.')
          );
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [msg],
        });
      }
      break;
    }

    // ─── ANNOUNCE SERVER UP ───────────────────────────────────────
    case 'announce_server_up': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const config               = require('../../config/config.json');
      const announcementChannelId = config?.announcement?.maintenanceChannelId;
      const staffThreadId         = config?.announcement?.staffThreadId;

      if (!announcementChannelId) {
        const msg = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('❌ `maintenanceChannelId` belum diset di `config.json`.')
          );
        return interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [msg] });
      }

      try {
        const announcementChannel =
          client.channels.cache.get(announcementChannelId) ||
          await client.channels.fetch(announcementChannelId).catch(() => null);

        if (!announcementChannel?.isTextBased()) {
          const msg = new ContainerBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent('❌ Channel announcement tidak ditemukan atau bukan text channel.')
            );
          return interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [msg] });
        }

        const sendOptions = {
          content: [
            `# SERVER UP`,
            ``,
            `Halo Warga IME Roleplay,`,
            ``,
            `**Server IME Roleplay kembali online!** 🎉`,
            ``,
            `Kalian sudah bisa masuk dan bermain kembali.`,
            ``,
            `Terima kasih atas kesabaran kalian selama maintenance berlangsung.`,
            ``,
            `|| @everyone ||`,
          ].join('\n'),
        };

        const gifPath = path.join(__dirname, '../../../assets/serverup.GIF');
        if (fs.existsSync(gifPath)) {
          sendOptions.files = [new AttachmentBuilder(gifPath, { name: 'serverup.GIF' })];
        } else {
          console.warn('[SERVER UP] assets/serverup.GIF tidak ditemukan, mengirim tanpa gambar.');
        }

        await announcementChannel.send(sendOptions);
        console.log(`[SERVER UP] Diumumkan oleh ${interaction.user.tag} (${interaction.user.id})`);

        const { markServerUpControlDone } = require('../../utils/maintenanceAnnouncer');
        await markServerUpControlDone(client, staffThreadId);

        const successMsg = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `✅ Pengumuman **Server Up** berhasil dikirim ke <#${announcementChannelId}>.`
            )
          );
        return interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [successMsg] });

      } catch (err) {
        console.error('[SERVER UP] Error:', err);
        const errMsg = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`❌ Gagal kirim pengumuman: \`${err.message}\``)
          );
        return interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [errMsg] });
      }
    }

    // ─── PANEL: KIRIM MAINTENANCE MANUAL ─────────────────────────
    case 'panel_announce_maintenance': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const config                = require('../../config/config.json');
      const announcementChannelId = config?.announcement?.maintenanceChannelId;

      if (!announcementChannelId) {
        return interaction.editReply({ content: '❌ `maintenanceChannelId` belum diset di `config.json`.' });
      }

      try {
        const announcementChannel =
          client.channels.cache.get(announcementChannelId) ||
          await client.channels.fetch(announcementChannelId).catch(() => null);

        if (!announcementChannel?.isTextBased()) {
          return interaction.editReply({ content: '❌ Channel announcement tidak ditemukan.' });
        }

        const { buildMaintenanceMessage } = require('../../utils/maintenanceAnnouncer');

        const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
        const pad = n => String(n).padStart(2, '0');
        const dummySchedule = {
          label    : `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} WIB (manual)`,
          estimasi : '1–2 Jam',
        };

        const sendOptions = { content: buildMaintenanceMessage(dummySchedule) };
        const gifPath = path.join(__dirname, '../../../assets/servermt.GIF');
        if (fs.existsSync(gifPath)) {
          sendOptions.files = [new AttachmentBuilder(gifPath, { name: 'servermt.GIF' })];
        }

        await announcementChannel.send(sendOptions);
        console.log(`[PANEL] Maintenance manual oleh ${interaction.user.tag}`);

        return interaction.editReply({
          content: `✅ Pengumuman **Maintenance** berhasil dikirim ke <#${announcementChannelId}>.`,
        });
      } catch (err) {
        return interaction.editReply({ content: `❌ Gagal: \`${err.message}\`` });
      }
    }

    // ─── PANEL: KIRIM RESTART MANUAL ─────────────────────────────
    case 'panel_announce_restart': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const config                = require('../../config/config.json');
      const announcementChannelId = config?.announcement?.maintenanceChannelId;

      if (!announcementChannelId) {
        return interaction.editReply({ content: '❌ `maintenanceChannelId` belum diset di `config.json`.' });
      }

      try {
        const announcementChannel =
          client.channels.cache.get(announcementChannelId) ||
          await client.channels.fetch(announcementChannelId).catch(() => null);

        if (!announcementChannel?.isTextBased()) {
          return interaction.editReply({ content: '❌ Channel announcement tidak ditemukan.' });
        }

        const { buildRestartMessage } = require('../../utils/maintenanceAnnouncer');

        const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
        const pad = n => String(n).padStart(2, '0');
        const dummySchedule = {
          label    : `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} WIB (manual)`,
          estimasi : '±10 Menit',
        };

        await announcementChannel.send({
          content: buildRestartMessage(dummySchedule),
        });

        console.log(`[PANEL] Restart manual oleh ${interaction.user.tag}`);

        return interaction.editReply({
          content: `✅ Pengumuman **Restart** berhasil dikirim ke <#${announcementChannelId}>.`,
        });
      } catch (err) {
        return interaction.editReply({ content: `❌ Gagal: \`${err.message}\`` });
      }
    }

    // ─── PANEL: TAMBAH JADWAL (buka modal) ───────────────────────
    case 'panel_schedule_add': {
      const modal = new ModalBuilder()
        .setCustomId('modal_schedule_add')
        .setTitle('Tambah Jadwal Announcement');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('schedule_type')
            .setLabel('Type: maintenance / restart')
            .setPlaceholder('maintenance')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(11)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('schedule_hour')
            .setLabel('Jam (0–23, WIB)')
            .setPlaceholder('18')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(2)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('schedule_minute')
            .setLabel('Menit (0–59)')
            .setPlaceholder('0')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(2)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('schedule_label')
            .setLabel('Label tampil di announcement (18.00 WIB)')
            .setPlaceholder('18.00 WIB')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(30)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('schedule_estimasi')
            .setLabel('Estimasi durasi (1–2 Jam)')
            .setPlaceholder('1–2 Jam')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(20)
        ),
      );

      await interaction.showModal(modal);
      break;
    }

    // ─── PANEL: ENABLE/DISABLE JADWAL (buka modal) ───────────────
    case 'panel_schedule_toggle': {
      const modal = new ModalBuilder()
        .setCustomId('modal_schedule_toggle')
        .setTitle('Enable / Disable Jadwal');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('schedule_id')
            .setLabel('ID jadwal (lihat nomor # di panel)')
            .setPlaceholder('1')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(5)
        )
      );

      await interaction.showModal(modal);
      break;
    }

    // ─── PANEL: HAPUS JADWAL (buka modal) ────────────────────────
    case 'panel_schedule_delete': {
      const modal = new ModalBuilder()
        .setCustomId('modal_schedule_delete')
        .setTitle('Hapus Jadwal');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('schedule_id')
            .setLabel('ID jadwal yang ingin dihapus')
            .setPlaceholder('1')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(5)
        )
      );

      await interaction.showModal(modal);
      break;
    }

    // ─── HONEYPOT BUTTONS ─────────────────────────────────────────
    case 'honeypot_count':
      break;

    default:
      break;
  }
}

// ========================= MODAL HANDLER =========================
async function handleModalSubmit(client, interaction) {
  const { customId } = interaction;
  const guildId      = interaction.guildId;

  const {
    addSchedule, setScheduleActive, deleteSchedule, getSchedule,
  } = require('../../database/db');

  // ─── TAMBAH JADWAL ────────────────────────────────────────────
  if (customId === 'modal_schedule_add') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const type     = interaction.fields.getTextInputValue('schedule_type').toLowerCase().trim();
    const hour     = parseInt(interaction.fields.getTextInputValue('schedule_hour'));
    const minute   = parseInt(interaction.fields.getTextInputValue('schedule_minute'));
    const label    = interaction.fields.getTextInputValue('schedule_label').trim();
    const estimasi = interaction.fields.getTextInputValue('schedule_estimasi').trim();

    if (!['maintenance', 'restart'].includes(type)) {
      return interaction.editReply({ content: '❌ Type harus `maintenance` atau `restart`.' });
    }
    if (isNaN(hour) || hour < 0 || hour > 23) {
      return interaction.editReply({ content: '❌ Jam harus angka 0–23.' });
    }
    if (isNaN(minute) || minute < 0 || minute > 59) {
      return interaction.editReply({ content: '❌ Menit harus angka 0–59.' });
    }

    const newId = addSchedule(guildId, type, hour, minute, label, estimasi);
    console.log(`[PANEL] Jadwal #${newId} ditambahkan oleh ${interaction.user.tag}: ${type} ${hour}:${minute}`);

    const pad = n => String(n).padStart(2, '0');
    return interaction.editReply({
      content:
        `✅ Jadwal **#${newId}** ditambahkan!\n` +
        `- Type: \`${type}\`\n` +
        `- Waktu: \`${pad(hour)}:${pad(minute)} WIB\`\n` +
        `- Label: \`${label}\`\n` +
        `- Estimasi: \`${estimasi}\`\n` +
        `-# Announcement akan dikirim otomatis 15 menit sebelum waktu tersebut.`,
    });
  }

  // ─── TOGGLE JADWAL ────────────────────────────────────────────
  if (customId === 'modal_schedule_toggle') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const id = parseInt(interaction.fields.getTextInputValue('schedule_id'));
    if (isNaN(id)) return interaction.editReply({ content: '❌ ID tidak valid.' });

    const schedule = getSchedule(id);
    if (!schedule || schedule.guild_id !== guildId) {
      return interaction.editReply({ content: `❌ Jadwal **#${id}** tidak ditemukan.` });
    }

    const newActive = schedule.active === 1 ? 0 : 1;
    setScheduleActive(id, newActive === 1);
    console.log(`[PANEL] Jadwal #${id} di-${newActive ? 'enable' : 'disable'} oleh ${interaction.user.tag}`);

    const statusText = newActive ? '🟢 **Diaktifkan**' : '🔴 **Dinonaktifkan**';
    return interaction.editReply({
      content:
        `${statusText} — Jadwal **#${id}** (\`${schedule.type}\` ${schedule.label})\n` +
        (newActive === 0
          ? '-# Jadwal ini tidak akan mengirim announcement sampai diaktifkan kembali.'
          : '-# Jadwal ini akan mengirim announcement otomatis kembali.'),
    });
  }

  // ─── HAPUS JADWAL ─────────────────────────────────────────────
  if (customId === 'modal_schedule_delete') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const id = parseInt(interaction.fields.getTextInputValue('schedule_id'));
    if (isNaN(id)) return interaction.editReply({ content: '❌ ID tidak valid.' });

    const schedule = getSchedule(id);
    if (!schedule || schedule.guild_id !== guildId) {
      return interaction.editReply({ content: `❌ Jadwal **#${id}** tidak ditemukan.` });
    }

    deleteSchedule(id);
    console.log(`[PANEL] Jadwal #${id} dihapus oleh ${interaction.user.tag}`);

    return interaction.editReply({
      content: `🗑️ Jadwal **#${id}** (\`${schedule.type}\` ${schedule.label}) berhasil dihapus.`,
    });
  }
}
