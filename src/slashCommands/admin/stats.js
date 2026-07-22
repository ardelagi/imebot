// src/slashCommands/admin/stats.js

const {
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
} = require('discord.js');

const colors = require('colors');
const { collectStats, formatBytes } = require('../../utils/serverMonitor');
const { getModeratedCount }         = require('../../database/db');
const { getHoneypotConfig }         = require('../../database/db');
const counter                       = require('../../utils/eventCounter');

// ========================= CONSTANTS =========================

const CIVILIAN_ROLE_ID = '1357363174361268284';
const COOLDOWN_MS      = 30 * 1000;

// ========================= COOLDOWN =========================

/** @type {Map<string, number>} userId → timestamp last used */
const _cooldowns = new Map();

function getCooldownRemaining(userId) {
  const last = _cooldowns.get(userId);
  if (!last) return 0;
  const remaining = COOLDOWN_MS - (Date.now() - last);
  return remaining > 0 ? remaining : 0;
}

function setCooldown(userId) {
  _cooldowns.set(userId, Date.now());
  setTimeout(() => _cooldowns.delete(userId), COOLDOWN_MS);
}

// ========================= HELPERS =========================

function formatUptime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

function sep(divider = false) {
  return new SeparatorBuilder()
    .setDivider(divider)
    .setSpacing(SeparatorSpacingSize.Small);
}

// ========================= COMMAND =========================

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Show bot, server, activity, security, and system statistics'),

  async execute(client, interaction) {
    const remaining = getCooldownRemaining(interaction.user.id);
    if (remaining > 0) {
      return interaction.reply({
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `⏳ Please wait **${Math.ceil(remaining / 1000)}s** before using this command again.`
            )
          ),
        ],
      });
    }

    await interaction.deferReply();
    setCooldown(interaction.user.id);

    console.log(colors.cyan(`[STATS] /stats used by ${interaction.user.tag} (${interaction.user.id})`));

    const guild = interaction.guild;

    const uptime  = formatUptime(client.uptime ?? 0);
    const wsPing  = client.ws.ping >= 0 ? `${client.ws.ping}ms` : '—';
    const djsVer  = require('discord.js').version;
    const prefix  = process.env.PREFIX || '.';

    const totalMembers   = guild.memberCount;
    const onlineMembers  = guild.members.cache.filter(
      m => m.presence?.status && m.presence.status !== 'offline'
    ).size;
    const civilianRole   = guild.roles.cache.get(CIVILIAN_ROLE_ID);
    const civilianCount  = civilianRole?.members.size ?? 0;

    const snap        = counter.snapshot();
    const totalCmds   = snap.slashCommands + snap.prefixCommands;
    const uptimeSec   = (Date.now() - snap.bootTime) / 1000;
    const msgRate     = uptimeSec > 0
      ? ((snap.messages / uptimeSec) * 60).toFixed(1)
      : '0.0';

    const honeypotConfig  = getHoneypotConfig(guild.id);
    const caughtCount     = getModeratedCount(guild.id);
    const honeypotAction  = honeypotConfig
      ? { ban: 'Permanent Ban', softban: 'Softban', disabled: 'Log Only' }[honeypotConfig.action] ?? '—'
      : 'Not configured';
    const honeypotStatus  = honeypotConfig?.honeypot_channel_id ? '🟢 Active' : '🔴 Inactive';

    let sysText = '```\nUnavailable\n```';
    try {
      const sys = await collectStats();
      sysText =
        '```\n' +
        `CPU  : ${String(sys.cpuPct).padStart(5)}%  ${sys.cpuIcon}\n` +
        `RAM  : ${String(sys.memPct.toFixed(1)).padStart(5)}%  ${sys.memIcon}\n` +
        `Disk : ${String(sys.diskPct).padStart(5)}%  ${sys.diskIcon}\n` +
        '```';
    } catch { /* silent fallback */ }

    const timestamp = new Date().toLocaleString('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour12  : false,
    });

    const container = new ContainerBuilder()

      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## 📊 Statistics\n` +
          `-# ${guild.name}  ·  ${timestamp} WIB`
        )
      )
      .addSeparatorComponents(sep(true))

      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**🤖 Bot**\n` +
          '```\n' +
          `Uptime     : ${uptime}\n` +
          `WS Ping    : ${wsPing}\n` +
          `Prefix     : ${prefix}\n` +
          `Discord.js : v${djsVer}\n` +
          '```'
        )
      )
      .addSeparatorComponents(sep())

      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**👥 Server**\n` +
          '```\n' +
          `Total Members  : ${totalMembers.toLocaleString('en-US')}\n` +
          `Online         : ${onlineMembers.toLocaleString('en-US')}\n` +
          `Role Civilian  : ${civilianCount.toLocaleString('en-US')}\n` +
          '```'
        )
      )
      .addSeparatorComponents(sep())

      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**📢 Activity** *(since last restart)*\n` +
          '```\n' +
          `Messages       : ${snap.messages.toLocaleString('en-US')}  (${msgRate}/min)\n` +
          `Commands Used  : ${totalCmds.toLocaleString('en-US')}\n` +
          `Buttons Clicked: ${snap.buttons.toLocaleString('en-US')}\n` +
          '```'
        )
      )
      .addSeparatorComponents(sep())

      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**🛡️ Security**\n` +
          '```\n' +
          `Honeypot       : ${honeypotStatus}\n` +
          `Spam Bots Caught: ${caughtCount.toLocaleString('en-US')}\n` +
          `Action         : ${honeypotAction}\n` +
          '```'
        )
      )
      .addSeparatorComponents(sep())

      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**🖥️ System**\n` +
          sysText +
          `-# Full details: \`/dev info\``
        )
      );

    return interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: [container],
    });
  },
};
