const { Events } = require('discord.js');

// ========================= CONSTANTS =========================

const AUTOMOD_CHANNEL_ID = '1370450287193620560';

const EXCLUDED_ROLES = new Set([
  '1363634593743376668',
  '1357424329280847992',
  '1394913507870244875',
  '1357420021646889171',
  '1381094853626171472',
]);

const CAPS_REGEX = /[A-Z]{10,}/;

// ========================= HELPERS =========================

function isExcluded(member) {
  if (!member) return false;
  return member.roles.cache.some(role => EXCLUDED_ROLES.has(role.id));
}

function checkViolation(content) {
  if (!content || content.trim().length === 0) {
    return { violated: false, reason: null };
  }

  if (content.trimStart().startsWith('#')) {
    return { violated: true, reason: 'starts_with_hash' };
  }

  if (CAPS_REGEX.test(content)) {
    return { violated: true, reason: 'consecutive_caps' };
  }

  return { violated: false, reason: null };
}

// ========================= EVENT =========================

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(client, message) {
    try {
      if (message.author.bot) return;
      if (message.channelId !== AUTOMOD_CHANNEL_ID) return;
      if (!message.guild) return;
      if (isExcluded(message.member)) return;

      const { violated } = checkViolation(message.content);
      if (!violated) return;

      await message.delete().catch(() => null);

    } catch {
    }
  },
};
