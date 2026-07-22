// src/slashCommands/admin/reload.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
} = require('discord.js');

const colors = require('colors');
const { spawnOrEdit } = require('../../utils/spawnManager');
const { buildFromContent, getAllKeys, getChannelId } = require('../../messages/genericBuilder');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('reload')
    .setDescription('Reload messages from content.json to Discord channels without restarting the bot')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub =>
      sub.setName('message')
        .setDescription('Reload a specific message')
        .addStringOption(opt =>
          opt.setName('key')
            .setDescription('Message key to reload (must match a key in content.json)')
            .setRequired(true)
            .setAutocomplete(true)
        )
    )
    .addSubcommand(sub =>
      sub.setName('all')
        .setDescription('Reload all messages at once')
    ),

  async autocomplete(client, interaction) {
    try {
      const focused = interaction.options.getFocused().toLowerCase();
      const keys = getAllKeys();
      const filtered = keys
        .filter(k => k.toLowerCase().includes(focused))
        .slice(0, 25)
        .map(k => ({ name: k, value: k }));
      await interaction.respond(filtered);
    } catch {
      await interaction.respond([]);
    }
  },

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'message') return handleReloadOne(client, interaction);
    if (sub === 'all')     return handleReloadAll(client, interaction);
  },
};

// ========================= /reload message =========================

async function handleReloadOne(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const key = interaction.options.getString('key');

  const keys = getAllKeys();
  if (!keys.includes(key)) {
    return replyError(interaction,
      `Key **${key}** not found in \`content.json\`.\n` +
      `Available keys: ${keys.map(k => `\`${k}\``).join(', ')}`
    );
  }

  let payload, channelId;
  try {
    payload   = buildFromContent(key);
    channelId = getChannelId(key);
  } catch (err) {
    return replyError(interaction, `Failed to build message **${key}**:\n\`${err.message}\``);
  }

  if (!channelId) {
    return replyError(interaction, `Channel ID for **${key}** is not set in \`content.json\`.`);
  }

  try {
    await spawnOrEdit(client, key, channelId, payload);
    console.log(colors.green(`[RELOAD] "${key}" reloaded by ${interaction.user.tag}`));

    return replySuccess(interaction,
      `**${key}** reloaded successfully to <#${channelId}>.`
    );
  } catch (err) {
    return replyError(interaction, `Failed to reload **${key}**:\n\`${err.message}\``);
  }
}

// ========================= /reload all =========================

async function handleReloadAll(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const keys = getAllKeys();
  if (keys.length === 0) {
    return replyError(interaction, '`content.json` is empty, nothing to reload.');
  }

  const results = [];

  for (const key of keys) {
    try {
      const channelId = getChannelId(key);
      const payload   = buildFromContent(key);

      if (!channelId) {
        results.push(`\`${key}\` — channel ID not set`);
        continue;
      }

      await spawnOrEdit(client, key, channelId, payload);
      results.push(`\`${key}\` → <#${channelId}>`);
      console.log(colors.green(`[RELOAD] "${key}" reloaded by ${interaction.user.tag}`));
    } catch (err) {
      results.push(`\`${key}\` — ${err.message}`);
      console.log(colors.red(`[RELOAD] Failed to reload "${key}": ${err.message}`));
    }
  }

  const allSuccess = results.every(r => r.startsWith('✅'));
  const summary = allSuccess
    ? `All **${keys.length}** messages reloaded successfully.`
    : `Reload complete with some errors (${keys.length} messages).`;

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**${summary}**`)
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(results.join('\n'))
    );

  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  });
}

// ========================= HELPERS =========================

function replySuccess(interaction, text) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(text)
    );
  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  });
}

function replyError(interaction, text) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${text}`)
    );
  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  });
}