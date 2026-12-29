// src/events/client/messageDelete.js

const { Events } = require('discord.js');
const { unsetHoneypotMsgId } = require('../../features/honeypot/repo');

module.exports = {
  name: Events.MessageDelete,
  once: false,
  async execute(client, message) {
    if (!message.guild) return;
    try {
      unsetHoneypotMsgId(message.guild.id, message.id);
    } catch (err) {
      console.error('[messageDelete] Error:', err);
    }
  },
};