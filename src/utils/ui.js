// src/utils/ui.js
// Helper kecil untuk pesan Components V2 supaya tidak menulis
// ContainerBuilder + TextDisplayBuilder berulang-ulang.

const { MessageFlags, ContainerBuilder, TextDisplayBuilder } = require('discord.js');

/** Container berisi satu blok teks. */
function text(content) {
  return new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(content)
  );
}

/** Payload pesan V2 biasa: channel.send(ui.message('...')) */
function message(content, extra = {}) {
  return { flags: MessageFlags.IsComponentsV2, components: [text(content)], ...extra };
}

/** Payload pesan V2 ephemeral: interaction.reply(ui.ephemeral('...')) */
function ephemeral(content, extra = {}) {
  return {
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    components: [text(content)],
    ...extra,
  };
}

/**
 * Balas interaction dengan aman: otomatis pakai editReply / followUp
 * kalau interaction sudah di-defer atau sudah dibalas.
 */
async function respond(interaction, content, { ephemeral: isEphemeral = true } = {}) {
  if (interaction.deferred) {
    return interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [text(content)] });
  }
  const payload = isEphemeral ? ephemeral(content) : message(content);
  return interaction.replied ? interaction.followUp(payload) : interaction.reply(payload);
}

module.exports = { text, message, ephemeral, respond };
