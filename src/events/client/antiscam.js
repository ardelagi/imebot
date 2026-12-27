// Listener terpisah dari messageCreate.js supaya antiscam tidak terlewat
// ketika pesan sudah ditangani prefix command atau auto reply.
const { Events } = require('discord.js');
const colors = require('colors');
const { handleAntiscam } = require('../../features/antiscam/handler');

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(client, message) {
    try {
      await handleAntiscam(client, message);
    } catch (err) {
      console.log(colors.red(`[ANTISCAM] ${err.message}`));
    }
  },
};
