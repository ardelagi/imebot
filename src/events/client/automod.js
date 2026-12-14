const { Events } = require('discord.js');
const colors = require('colors');
const { handleAutomod } = require('../../features/automod/handler');

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(client, message) {
    try {
      await handleAutomod(client, message);
    } catch (err) {
      console.log(colors.red(`[AUTOMOD] ${err.message}`));
    }
  },
};
