// src/events/client/channelDelete.js

const { Events } = require('discord.js');
const { unsetHoneypotChannel, unsetLogChannel } = require('../../features/honeypot/repo');

module.exports = {
  name: Events.ChannelDelete,
  once: false,
  async execute(client, channel) {
    if (!channel.guild) return;
    try {
      unsetHoneypotChannel(channel.guild.id, channel.id);
      unsetLogChannel(channel.guild.id, channel.id);
    } catch (err) {
      console.error('[channelDelete] Error:', err);
    }
  },
};