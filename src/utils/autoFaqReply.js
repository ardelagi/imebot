const path   = require('path');
const fs     = require('fs');
const colors = require('colors');

const {
  MessageFlags,
  TextDisplayBuilder,
  ContainerBuilder,
} = require('discord.js');

const { loadCommands, PREFIX } = require('../handlers/prefixCommand');

const CONFIG_PATH = path.join(__dirname, '../data/autoReplies.json');


let _configCache = null;
let _configWatcher = null;

function _startConfigWatcher() {
  if (_configWatcher) return;
  try {
    _configWatcher = fs.watch(CONFIG_PATH, { persistent: false }, (eventType) => {
      if (eventType === 'change') {
        _configCache = null;
        console.log('[autoFaqReply] autoReplies.json changed, cache invalidated.');
      }
    });
    if (_configWatcher.unref) _configWatcher.unref();
  } catch {
    _configWatcher = 'unsupported';
  }
}

/**
 * @returns {Array<object>} daftar rule auto reply
 */
function loadAutoReplyConfig() {
  if (_configCache !== null) return _configCache;
  try {
    const raw    = fs.readFileSync(CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    _configCache = Array.isArray(parsed.autoReplies) ? parsed.autoReplies : [];
    _startConfigWatcher();
    return _configCache;
  } catch (err) {
    console.log(colors.red(`[autoFaqReply] Failed to load autoReplies.json: ${err.message}`));
    return [];
  }
}

/**
 * @param {string} text
 * @returns {string}
 */
function normalizeText(text) {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {string} content
 * @param {string} token
 * @returns {boolean}
 */
function containsWord(content, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex   = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`);
  return regex.test(content);
}

/**
 * @param {string} normalizedContent
 * @param {string} keyword
 * @returns {boolean}
 */
function matchesKeyword(normalizedContent, keyword) {
  const tokens = normalizeText(keyword).split(' ').filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every((token) => containsWord(normalizedContent, token));
}


const _lastReplyAt = new Map();

function isOnCooldown(channelId, cooldownMs) {
  const last = _lastReplyAt.get(channelId);
  if (!last) return false;
  return (Date.now() - last) < cooldownMs;
}

function markReplied(channelId) {
  _lastReplyAt.set(channelId, Date.now());
}


/**
 * @param {import('discord.js').Message} message
 * @returns {Promise<boolean>} true jika auto reply terkirim
 */
async function handleAutoFaqReply(message) {
  if (message.author.bot) return false;

  const rawContent = message.content || '';
  if (rawContent.startsWith(PREFIX)) return false;

  const trimmed = rawContent.trim();
  if (!trimmed) return false;

  const channelId = message.channel.id;
  const rules      = loadAutoReplyConfig();
  if (rules.length === 0) return false;

  const normalizedContent = normalizeText(trimmed);

  for (const rule of rules) {
    if (!Array.isArray(rule.channels) || !rule.channels.includes(channelId)) continue;
    if (!Array.isArray(rule.keywords) || rule.keywords.length === 0) continue;

    const matched = rule.keywords.some((kw) => matchesKeyword(normalizedContent, kw));
    if (!matched) continue;

    const cooldownMs = Number.isFinite(rule.cooldown) ? rule.cooldown : 30000;
    if (isOnCooldown(channelId, cooldownMs)) {
      return false;
    }

    const commands = loadCommands();
    const cmd       = commands[rule.command];

    if (!cmd || !cmd.response) {
      console.log(colors.yellow(
        `[autoFaqReply] Command "${rule.command}" tidak ditemukan / tidak punya response di commands.json.`
      ));
      return false;
    }

    try {
      await message.reply({
        flags: MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(cmd.response)
          ),
        ],
        allowedMentions: { repliedUser: false },
      });

      markReplied(channelId);

      console.log(colors.cyan(
        `[AUTO-FAQ] Auto-replied ".${rule.command}" to ${message.author.tag} in #${message.channel.name}`
      ));
    } catch (err) {
      console.log(colors.red(`[autoFaqReply] Failed to send auto reply: ${err.message}`));
      return false;
    }

    return true;
  }

  return false;
}

module.exports = {
  handleAutoFaqReply,
  loadAutoReplyConfig,
  normalizeText,
};
