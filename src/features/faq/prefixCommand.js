const path   = require('path');
const colors = require('colors');
const ui     = require('../../utils/ui');
const { env } = require('../../config');
const { createJsonStore } = require('./store');
const repo = require('./repo');
const { buildHelpPage } = require('./help');

const PREFIX = env.prefix;

// ========================= DATA =========================

// Command khusus satu server.
// Format: '<guildId>': path.join(__dirname, 'data/<file>.json'),
const GUILD_COMMAND_FILES = {};

const _guildStores = new Map();

function loadCommands() {
  return repo.getAll();
}

function loadGuildCommands(guildId) {
  const filePath = GUILD_COMMAND_FILES[guildId];
  if (!filePath) return null;

  if (!_guildStores.has(guildId)) {
    _guildStores.set(guildId, createJsonStore(filePath, {
      label: path.basename(filePath),
      fallback: null,
    }));
  }
  return _guildStores.get(guildId).load();
}

// ========================= EXECUTOR =========================

async function handlePrefixCommand(message) {
  if (!message.content.startsWith(PREFIX)) return false;

  const args    = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const cmdName = args.shift().toLowerCase();

  if (!cmdName) return false;

  const guildId      = message.guild?.id;
  const guildCmds    = guildId ? loadGuildCommands(guildId) : null;
  const globalCmds   = loadCommands();


  const isGuildCmd = guildCmds && Object.prototype.hasOwnProperty.call(guildCmds, cmdName);

  if (cmdName === 'help') {
    await message.channel.send(buildHelpPage({ ...globalCmds, ...guildCmds }, PREFIX));
    message.delete().catch(() => null);
    return true;
  }

  if (isGuildCmd) {
    const cmd = guildCmds[cmdName];
    if (!cmd || cmd.response === null) return false;

    const argsText     = args.join(' ');
    const responseText = cmd.response.replaceAll('{{args}}', argsText);

    try {
      await message.channel.send(ui.message(responseText));

      message.delete().catch(() => null);

      console.log(colors.cyan(
        `[PREFIX:GUILD] ${message.author.tag} used ${PREFIX}${cmdName} in #${message.channel.name} (${message.guild?.name})`
      ));
    } catch (err) {
      console.log(colors.red(`[PREFIX] Failed to send guild command "${cmdName}": ${err.message}`));
    }

    return true;
  }

  const cmd = globalCmds[cmdName];
  if (!cmd) return false;
  if (cmd.response === null) return false;

  const argsText     = args.join(' ');
  const responseText = cmd.response.replaceAll('{{args}}', argsText);

  try {
    await message.reply(ui.message(responseText, { allowedMentions: { repliedUser: false } }));
    console.log(colors.cyan(
      `[PREFIX] ${message.author.tag} used ${PREFIX}${cmdName} in #${message.channel.name} (${message.guild?.name})`
    ));
  } catch (err) {
    console.log(colors.red(`[PREFIX] Failed to reply for command "${cmdName}": ${err.message}`));
  }

  return true;
}

module.exports = { handlePrefixCommand, loadCommands, PREFIX };
