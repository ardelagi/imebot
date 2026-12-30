// src/events/client/interactionCreate.js
// Router interaction. Logika tiap tombol/modal ada di src/components/,
// slash command di src/slashCommands/.

const ui      = require('../../utils/ui');
const counter = require('../../utils/eventCounter');

module.exports = {
  name: 'interactionCreate',
  once: false,
  async execute(client, interaction) {
    counter.increment('interactions');

    try {
      if (interaction.isAutocomplete()) {
        const command = client.slash.get(interaction.commandName);
        return await command?.autocomplete?.(client, interaction);
      }

      if (interaction.isChatInputCommand()) {
        counter.increment('slashCommands');
        const command = client.slash.get(interaction.commandName);
        if (!command) {
          console.warn(`[INTERACTION] Command /${interaction.commandName} tidak dikenal.`);
          return await interaction.reply(ui.ephemeral(
            `❌ Command \`/${interaction.commandName}\` sudah tidak tersedia. Restart aplikasi Discord kamu (Ctrl+R) untuk memperbarui daftar command.`
          ));
        }
        return await command.execute(client, interaction);
      }

      if (interaction.isButton() || interaction.isAnySelectMenu()) {
        if (interaction.isButton()) counter.increment('buttons');
        // customId tanpa handler (mis. tombol display saja) diabaikan.
        // "nama:argumen" diarahkan ke handler "nama".
        const button = client.buttons?.get(interaction.customId)
          ?? client.buttons?.get(interaction.customId.split(':')[0]);
        return await button?.execute(client, interaction);
      }

      if (interaction.isModalSubmit()) {
        const modal = client.modals?.get(interaction.customId)
          ?? client.modals?.get(interaction.customId.split(':')[0]);
        return await modal?.execute(client, interaction);
      }
    } catch (err) {
      counter.increment('errors');
      console.error('[INTERACTION ERROR]', err);
      // Discord menyimpan alasan penolakan jauh di dalam objek, yang tidak ikut tercetak di atas.
      if (err.rawError?.errors) console.error('[INTERACTION ERROR] Detail:', JSON.stringify(err.rawError.errors));

      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        interaction.reply(ui.ephemeral('❌ An error occurred while processing this interaction.')).catch(console.error);
      }
    }
  },
};
