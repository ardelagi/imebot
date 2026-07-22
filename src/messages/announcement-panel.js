const {
  MessageFlags,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ContainerBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require('discord.js');

/**
 * @returns {{ flags: number, components: Array }}
 */
function buildAnnouncementPanel() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '## 📢 Announcement Panel\n' +
        'Panel kontrol untuk mengirim pengumuman dan mengelola jadwal otomatis.\n' +
        '-# Hanya untuk staff yang berwenang.'
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '**Kirim Pengumuman Manual**\n' +
        'Kirim pengumuman maintenance atau restart sekarang ke channel announcement.\n' +
        '-# Untuk server up, gunakan `/serverup` (Administrator only).'
      )
    );

  const rowManual = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('panel_announce_maintenance')
      .setLabel('🔧 Kirim Maintenance')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('panel_announce_restart')
      .setLabel('🔄 Kirim Restart')
      .setStyle(ButtonStyle.Secondary)
  );

  const containerJadwal = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '**Kelola Jadwal Otomatis**\n' +
        'Tambah, aktifkan/nonaktifkan, atau hapus jadwal pengumuman otomatis.\n' +
        '-# Gunakan `/dev info` untuk melihat daftar jadwal yang aktif.'
      )
    );

  const rowJadwal = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('panel_schedule_add')
      .setLabel('➕ Tambah Jadwal')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('panel_schedule_toggle')
      .setLabel('🔁 Enable / Disable')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('panel_schedule_delete')
      .setLabel('🗑️ Hapus Jadwal')
      .setStyle(ButtonStyle.Danger)
  );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container, rowManual, containerJadwal, rowJadwal],
  };
}

module.exports = { buildAnnouncementPanel };
