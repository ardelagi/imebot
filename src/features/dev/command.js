// src/features/dev/command.js
// Developer-only command — /dev info | cache
// Logika tiap subcommand ada di info.js dan cache.js

const { SlashCommandBuilder } = require('discord.js');
const { handleInfo }  = require('./info');
const { handleCache } = require('./cache');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dev')
    .setDescription('Developer only — bot diagnostics & runtime information')

    .addSubcommand(sub =>
      sub.setName('info')
        .setDescription('Runtime info lengkap: memory, network, database, process, dll.')
    )

    .addSubcommand(sub =>
      sub.setName('cache')
        .setDescription('Discord.js cache stats: guilds, members, channels, roles, dll.')
    ),

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'info')  return handleInfo(client, interaction);
    if (sub === 'cache') return handleCache(client, interaction);
  },
};
