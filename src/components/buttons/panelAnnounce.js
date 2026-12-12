// Tombol panel announcement: kirim pengumuman Maintenance / Restart manual.

const { MessageFlags } = require('discord.js');
const { getAnnouncementChannel, assetFiles, nowWibLabel } = require('../../features/announcement/helpers');

const VARIANTS = {
  panel_announce_maintenance: {
    name:     'Maintenance',
    estimasi: '1–2 Jam',
    gif:      'servermt.GIF',
    build:    (s) => require('../../features/announcement/announcer').buildMaintenanceMessage(s),
  },
  panel_announce_restart: {
    name:     'Restart',
    estimasi: '±10 Menit',
    gif:      null,
    build:    (s) => require('../../features/announcement/announcer').buildRestartMessage(s),
  },
};

module.exports = {
  customId: Object.keys(VARIANTS),

  async execute(client, interaction) {
    const variant = VARIANTS[interaction.customId];
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const channel  = await getAnnouncementChannel(client);
      const schedule = { label: nowWibLabel(), estimasi: variant.estimasi };

      await channel.send({
        content: variant.build(schedule),
        files:   variant.gif ? assetFiles(variant.gif) : [],
      });
      console.log(`[PANEL] ${variant.name} manual oleh ${interaction.user.tag}`);

      return interaction.editReply({
        content: `✅ Pengumuman **${variant.name}** berhasil dikirim ke <#${channel.id}>.`,
      });
    } catch (err) {
      return interaction.editReply({ content: `❌ Gagal: ${err.message}` });
    }
  },
};
