// Listener terpisah dari messageCreate.js supaya honeypot tidak terlewat
// ketika pesan sudah ditangani prefix command atau auto reply.
const { Events } = require('discord.js');
const colors = require('colors');
const { handleHoneypot } = require('../../features/honeypot/handler');

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(client, message) {
    try {
      if (message.author.bot || message.webhookId || message.system || !message.guild) return;
      await handleHoneypot(client, message);
    } catch (err) {
      console.log(colors.red(`[HONEYPOT] ${err.message}`));
    }
  },
};
