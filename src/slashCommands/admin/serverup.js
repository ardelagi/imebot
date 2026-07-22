// src/slashCommands/admin/serverup.js

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  AttachmentBuilder,
} = require('discord.js');

const path   = require('path');
const fs     = require('fs');
const colors = require('colors');
const config = require('../../config/config.json');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('serverup')
    .setDescription('Kirim pengumuman server kembali online ke channel announcement')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(client, interaction) {
    if (interaction.guildId !== config.guildId) {
      return interaction.reply({
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '🚫 Command ini hanya bisa digunakan di server yang terdaftar.'
            )
          ),
        ],
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const announcementChannelId = config?.announcement?.maintenanceChannelId;
    const staffThreadId         = config?.announcement?.staffThreadId ?? null;

    if (!announcementChannelId) {
      return interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '❌ `maintenanceChannelId` belum diset di `config.json`.'
            )
          ),
        ],
      });
    }

    try {
      const announcementChannel =
        client.channels.cache.get(announcementChannelId) ||
        await client.channels.fetch(announcementChannelId).catch(() => null);

      if (!announcementChannel?.isTextBased()) {
        return interaction.editReply({
          flags: MessageFlags.IsComponentsV2,
          components: [
            new ContainerBuilder().addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                '❌ Channel announcement tidak ditemukan atau bukan text channel.'
              )
            ),
          ],
        });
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
      console.log(colors.green(`[SERVER UP] Diumumkan oleh ${interaction.user.tag} (${interaction.user.id})`));

      // Update control panel di staff thread jika ada
      const { markServerUpControlDone } = require('../../utils/maintenanceAnnouncer');
      await markServerUpControlDone(client, staffThreadId);

      return interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `✅ Pengumuman **Server Up** berhasil dikirim ke <#${announcementChannelId}>.`
            )
          ),
        ],
      });

    } catch (err) {
      console.error(colors.red(`[SERVER UP] Error: ${err.message}`));
      return interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `❌ Gagal kirim pengumuman: \`${err.message}\``
            )
          ),
        ],
      });
    }
  },
};
