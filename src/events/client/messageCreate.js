// src/events/client/messageCreate.js

const { Events } = require('discord.js');
const colors = require('colors');

const { handlePrefixCommand } = require('../../features/faq/prefixCommand');
const { handleAutoFaqReply } = require('../../features/faq/autoReply');
const counter = require('../../utils/eventCounter');

const { handleHoneypot } = require('../../features/honeypot/handler');

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(client, message) {
    try {
      if (message.author.bot) return;
      if (!message.guild) return;

      counter.increment('messages');

      // ====== PREFIX COMMANDS ======
      const handled = await handlePrefixCommand(message);
      if (handled) {
        counter.increment('prefixCommands');
        return;
      }

      // ====== SMART AUTO FAQ REPLY ======
      const autoReplied = await handleAutoFaqReply(message);
      if (autoReplied) {
        counter.increment('autoFaqReplies');
        return;
      }

      // ====== HONEYPOT ======
      await handleHoneypot(client, message);

    } catch (err) {
      counter.increment('errors');
      console.error(colors.red('[MESSAGE ERROR]'), err);
    }
  },
};
