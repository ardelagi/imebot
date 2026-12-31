// src/events/client/messageCreate.js

const { Events } = require('discord.js');
const colors = require('colors');

const { handlePrefixCommand } = require('../../features/faq/prefixCommand');
const { handleAutoFaqReply } = require('../../features/faq/autoReply');
const { postPanel } = require('../../features/directory/panel');
const serverUp = require('../../features/announcement/serverUpPanel');
const counter = require('../../utils/eventCounter');

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(client, message) {
    try {
      if (message.author.bot) return;
      if (!message.guild) return;

      counter.increment('messages');

      if (await postPanel(message)) return;
      if (await serverUp.postPanel(message)) return;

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
      }

    } catch (err) {
      counter.increment('errors');
      console.error(colors.red('[MESSAGE ERROR]'), err);
    }
  },
};
