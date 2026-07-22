const {
  MessageFlags,
  TextDisplayBuilder,
  ContainerBuilder,
} = require('discord.js');

const path   = require('path');
const fs     = require('fs');
const colors = require('colors');

const COMMANDS_PATH = path.join(__dirname, '../data/commands.json');
const PREFIX        = process.env.PREFIX || '.';

// ========================= GUILD-SPECIFIC COMMAND FILES =========================
const GUILD_COMMAND_FILES = {
  '1388632396605292640': path.join(__dirname, '../data/finiac.json'),
};

// ========================= CACHE =========================

let _commandsCache = null;
let _cmdWatcher    = null;

const _guildCommandsCache = new Map();
const _guildWatchers      = new Map();

function _startCmdWatcher() {
  if (_cmdWatcher) return;
  try {
    _cmdWatcher = fs.watch(COMMANDS_PATH, { persistent: false }, (eventType) => {
      if (eventType === 'change') {
        _commandsCache = null;
        console.log('[prefixCommand] commands.json changed, cache invalidated.');
      }
    });
    if (_cmdWatcher.unref) _cmdWatcher.unref();
  } catch {
    _cmdWatcher = 'unsupported';
  }
}

function _startGuildWatcher(guildId, filePath) {
  if (_guildWatchers.has(guildId)) return;
  try {
    const w = fs.watch(filePath, { persistent: false }, (eventType) => {
      if (eventType === 'change') {
        _guildCommandsCache.delete(guildId);
        console.log(`[prefixCommand] ${path.basename(filePath)} changed, cache invalidated.`);
      }
    });
    if (w.unref) w.unref();
    _guildWatchers.set(guildId, w);
  } catch {
    _guildWatchers.set(guildId, null);
  }
}

function loadCommands() {
  if (_commandsCache !== null) return _commandsCache;
  try {
    const raw = fs.readFileSync(COMMANDS_PATH, 'utf-8');
    _commandsCache = JSON.parse(raw);
    _startCmdWatcher();
    return _commandsCache;
  } catch (err) {
    console.log(colors.red(`[PREFIX] Failed to load commands.json: ${err.message}`));
    return {};
  }
}

function loadGuildCommands(guildId) {
  if (_guildCommandsCache.has(guildId)) return _guildCommandsCache.get(guildId);
  const filePath = GUILD_COMMAND_FILES[guildId];
  if (!filePath) return null;
  try {
    const raw  = fs.readFileSync(filePath, 'utf-8');
    const data = JSON.parse(raw);
    _guildCommandsCache.set(guildId, data);
    _startGuildWatcher(guildId, filePath);
    return data;
  } catch (err) {
    console.log(colors.red(`[PREFIX] Failed to load guild commands (${guildId}): ${err.message}`));
    return null;
  }
}

function invalidateCommandsCache() {
  _commandsCache = null;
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
    const helpText = buildHelpText(globalCmds, guildCmds);
    await message.channel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [
        new ContainerBuilder().addTextDisplayComponents(
          new TextDisplayBuilder().setContent(helpText)
        ),
      ],
    });
    message.delete().catch(() => null);
    return true;
  }

  if (isGuildCmd) {
    const cmd = guildCmds[cmdName];
    if (!cmd || cmd.response === null) return false;

    const argsText     = args.join(' ');
    const responseText = cmd.response.replaceAll('{{args}}', argsText);

    try {
      await message.channel.send({
        flags: MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(responseText)
          ),
        ],
      });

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
    await message.reply({
      flags: MessageFlags.IsComponentsV2,
      components: [
        new ContainerBuilder().addTextDisplayComponents(
          new TextDisplayBuilder().setContent(responseText)
        ),
      ],
      allowedMentions: { repliedUser: false },
    });
    console.log(colors.cyan(
      `[PREFIX] ${message.author.tag} used ${PREFIX}${cmdName} in #${message.channel.name} (${message.guild?.name})`
    ));
  } catch (err) {
    console.log(colors.red(`[PREFIX] Failed to reply for command "${cmdName}": ${err.message}`));
  }

  return true;
}

// ========================= HELPERS =========================

function buildHelpText(globalCmds, guildCmds) {
  const prefix = process.env.PREFIX || '.';
  const lines  = [`**Daftar Prefix Command** (prefix: \`${prefix}\`)\n`];

  for (const [name, data] of Object.entries(globalCmds)) {
    const desc = data.description || 'Tidak ada deskripsi';
    lines.push(`\`${prefix}${name}\` — ${desc}`);
  }

  if (guildCmds && Object.keys(guildCmds).length > 0) {
    lines.push('\n**Command Server Ini**');
    for (const [name, data] of Object.entries(guildCmds)) {
      const desc = data.description || 'Tidak ada deskripsi';
      lines.push(`\`${prefix}${name}\` — ${desc}`);
    }
  }

  lines.push('-# Ada saran command baru? DM atau tag <@729602261508161636>');
  return lines.join('\n');
}

module.exports = { handlePrefixCommand, loadCommands, invalidateCommandsCache, COMMANDS_PATH, PREFIX };
