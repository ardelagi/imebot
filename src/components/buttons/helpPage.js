// Tombol halaman .help / "/prefix list". customId: help:<halaman>
const { loadCommands, PREFIX } = require('../../features/faq/prefixCommand');
const { buildHelpPage } = require('../../features/faq/help');

module.exports = {
  customId: 'help',
  async execute(client, interaction) {
    const page = Number(interaction.customId.split(':')[1]) || 0;
    await interaction.update(buildHelpPage(loadCommands(), PREFIX, page));
  },
};
