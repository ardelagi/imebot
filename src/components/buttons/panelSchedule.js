// Tombol panel jadwal: membuka modal tambah / toggle / hapus jadwal.
// Submit modal-nya ditangani di components/modals/schedule.js

const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');

function input(id, label, placeholder, maxLength) {
  return new ActionRowBuilder().addComponents(
    new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setPlaceholder(placeholder)
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(maxLength)
  );
}

const MODALS = {
  panel_schedule_add: () => new ModalBuilder()
    .setCustomId('modal_schedule_add')
    .setTitle('Tambah Jadwal Announcement')
    .addComponents(
      input('schedule_type',     'Type: maintenance / restart',               'maintenance', 11),
      input('schedule_hour',     'Jam (0–23, WIB)',                           '18',          2),
      input('schedule_minute',   'Menit (0–59)',                              '0',           2),
      input('schedule_label',    'Label tampil di announcement (18.00 WIB)',  '18.00 WIB',   30),
      input('schedule_estimasi', 'Estimasi durasi (1–2 Jam)',                 '1–2 Jam',     20),
    ),

  panel_schedule_toggle: () => new ModalBuilder()
    .setCustomId('modal_schedule_toggle')
    .setTitle('Enable / Disable Jadwal')
    .addComponents(input('schedule_id', 'ID jadwal (lihat nomor # di panel)', '1', 5)),

  panel_schedule_delete: () => new ModalBuilder()
    .setCustomId('modal_schedule_delete')
    .setTitle('Hapus Jadwal')
    .addComponents(input('schedule_id', 'ID jadwal yang ingin dihapus', '1', 5)),
};

module.exports = {
  customId: Object.keys(MODALS),

  async execute(client, interaction) {
    await interaction.showModal(MODALS[interaction.customId]());
  },
};
