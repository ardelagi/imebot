// Tombol "Server Up" di thread staff (dikirim oleh maintenanceAnnouncer).

const { MessageFlags } = require('discord.js');
const ui     = require('../../utils/ui');
const config = require('../../config');
const { getAnnouncementChannel, assetFiles } = require('../../features/announcement/helpers');

const SERVER_UP_TEXT = [
  '# SERVER UP',
  '',
  'Halo Warga IME Roleplay,',
  '',
  '**Server IME Roleplay kembali online!** 🎉',
  '',
  'Kalian sudah bisa masuk dan bermain kembali.',
  '',
  'Terima kasih atas kesabaran kalian selama maintenance berlangsung.',
  '',
  '|| @everyone ||',
].join('\n');

module.exports = {
  customId: 'announce_server_up',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const channel = await getAnnouncementChannel(client);
      await channel.send({ content: SERVER_UP_TEXT, files: assetFiles('serverup.GIF') });
      console.log(`[SERVER UP] Diumumkan oleh ${interaction.user.tag} (${interaction.user.id})`);

      const { markServerUpControlDone } = require('../../features/announcement/announcer');
      await markServerUpControlDone(client, config?.announcement?.staffThreadId);

      return ui.respond(interaction, `✅ Pengumuman **Server Up** berhasil dikirim ke <#${channel.id}>.`);
    } catch (err) {
      console.error('[SERVER UP] Error:', err);
      return ui.respond(interaction, `❌ Gagal kirim pengumuman: ${err.message}`);
    }
  },
};
