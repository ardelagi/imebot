// Tombol feedback jawaban FAQ. customId: faqfb:<logId>:<yes|no>

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const ui = require('../../utils/ui');
const config = require('../../config/config.json');
const log = require('../../features/faq/feedbackRepo');

module.exports = {
  customId: 'faqfb',
  async execute(client, interaction) {
    const [, id, answer] = interaction.customId.split(':');
    const helpful = answer === 'yes';
    const entry = log.get(Number(id));

    // Hanya penilaian dari penanya yang dihitung.
    const isAsker = entry?.user_id === interaction.user.id;
    if (isAsker) log.rate(entry.id, helpful);

    if (helpful) {
      return interaction.reply(ui.ephemeral(isAsker
        ? '✅ Terima kasih atas feedback-nya!'
        : 'Hanya penanya yang bisa menilai jawaban ini.'));
    }

    const channelId = config.ticket.channelId;
    const payload = ui.ephemeral(`Belum terbantu? Silakan open ticket support di <#${channelId}>.`);
    payload.components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel('Open Ticket Support')
        .setURL(`https://discord.com/channels/${config.guildId}/${channelId}`),
    ));
    return interaction.reply(payload);
  },
};
