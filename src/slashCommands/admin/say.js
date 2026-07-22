// src/slashCommands/admin/say.js

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');

const colors = require('colors');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('say')
    .setDescription('Kirim pesan atas nama bot di channel ini')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(opt =>
      opt.setName('text')
        .setDescription('Isi pesan yang akan dikirim (support markdown)')
        .setRequired(true)
        .setMaxLength(2000)
    )
    .addStringOption(opt =>
      opt.setName('message_id')
        .setDescription('ID pesan member yang ingin di-reply (opsional)')
        .setRequired(false)
    ),

  async execute(client, interaction) {
    const text      = interaction.options.getString('text');
    const messageId = interaction.options.getString('message_id');
    const channel   = interaction.channel;

    const payload = { content: text };

    try {
      if (messageId) {
        const targetMsg = await channel.messages.fetch(messageId).catch(() => null);

        if (!targetMsg) {
          await interaction.reply({
            flags: MessageFlags.Ephemeral,
            content: `❌ Pesan dengan ID \`${messageId}\` tidak ditemukan.\n-# Pastikan Message ID benar dan ada di channel ini.`,
          });
          return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await interaction.deleteReply();
        await targetMsg.reply(payload);

        console.log(colors.cyan(
          `[SAY] ${interaction.user.tag} replied to ${targetMsg.author.tag} ` +
          `in #${channel.name}: ${text.slice(0, 60)}${text.length > 60 ? '…' : ''}`
        ));
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.deleteReply();
      await channel.send(payload);

      console.log(colors.cyan(
        `[SAY] ${interaction.user.tag} → #${channel.name}: ` +
        `${text.slice(0, 80)}${text.length > 80 ? '…' : ''}`
      ));

    } catch (err) {
      console.error(colors.red(`[SAY] Failed: ${err.message}`));
    }
  },
};
