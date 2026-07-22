const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
} = require('discord.js');

const fs      = require('fs');
const colors  = require('colors');
const { loadCommands, invalidateCommandsCache, COMMANDS_PATH, PREFIX } = require('../../handlers/prefixCommand');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('prefix')
    .setDescription('Kelola prefix commands (.command) yang bisa digunakan semua member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub =>
      sub.setName('list')
        .setDescription('Tampilkan semua prefix command yang terdaftar')
    )
    .addSubcommand(sub =>
      sub.setName('add')
        .setDescription('Tambah prefix command baru')
        .addStringOption(opt =>
          opt.setName('command').setDescription('Nama command (tanpa prefix, contoh: mt)').setRequired(true)
        )
        .addStringOption(opt =>
          opt.setName('response').setDescription('Teks balasan bot (support markdown). Gunakan \\n untuk baris baru.').setRequired(true)
        )
        .addStringOption(opt =>
          opt.setName('description').setDescription('Deskripsi singkat command (tampil di .help)').setRequired(false)
        )
    )
    .addSubcommand(sub =>
      sub.setName('edit')
        .setDescription('Edit response atau deskripsi command yang sudah ada')
        .addStringOption(opt =>
          opt.setName('command').setDescription('Nama command yang ingin diedit').setRequired(true).setAutocomplete(true)
        )
        .addStringOption(opt =>
          opt.setName('response').setDescription('Response baru (kosongkan untuk tidak mengubah)').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('description').setDescription('Deskripsi baru (kosongkan untuk tidak mengubah)').setRequired(false)
        )
    )
    .addSubcommand(sub =>
      sub.setName('delete')
        .setDescription('Hapus prefix command dari daftar')
        .addStringOption(opt =>
          opt.setName('command').setDescription('Nama command yang ingin dihapus').setRequired(true).setAutocomplete(true)
        )
    )
    .addSubcommand(sub =>
      sub.setName('view')
        .setDescription('Lihat detail response sebuah command')
        .addStringOption(opt =>
          opt.setName('command').setDescription('Nama command').setRequired(true).setAutocomplete(true)
        )
    ),

  async autocomplete(client, interaction) {
    try {
      const focused  = interaction.options.getFocused().toLowerCase();
      const commands = loadCommands();
      const filtered = Object.keys(commands)
        .filter(k => k.toLowerCase().includes(focused))
        .slice(0, 25)
        .map(k => ({ name: `${PREFIX}${k} — ${commands[k].description || ''}`, value: k }));
      await interaction.respond(filtered);
    } catch {
      await interaction.respond([]);
    }
  },

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'list')   return handleList(interaction);
    if (sub === 'add')    return handleAdd(interaction);
    if (sub === 'edit')   return handleEdit(interaction);
    if (sub === 'delete') return handleDelete(interaction);
    if (sub === 'view')   return handleView(interaction);
  },
};

// ========================= SAVE HELPER =========================

function saveCommands(data) {
  fs.writeFileSync(COMMANDS_PATH, JSON.stringify(data, null, 2), 'utf-8');
  invalidateCommandsCache();
}

function reply(interaction, text) {
  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [
      new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(text)),
    ],
  });
}

// ========================= /prefix list =========================

async function handleList(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const commands = loadCommands();
  const keys     = Object.keys(commands);

  if (keys.length === 0) {
    return reply(interaction, '📭 Belum ada prefix command yang terdaftar.\nGunakan `/prefix add` untuk menambahkan.');
  }

  const lines = [
    `📖 **Daftar Prefix Command** (prefix: \`${PREFIX}\`)\n`,
    ...keys.map(name => {
      const cmd  = commands[name];
      const desc = cmd.description || '*tidak ada deskripsi*';
      const tag  = cmd.response === null ? ' *(built-in)*' : '';
      return `\`${PREFIX}${name}\`${tag} — ${desc}`;
    }),
    `\n-# Total: **${keys.length}** command | Edit: \`/prefix add/edit/delete\``,
  ];

  return reply(interaction, lines.join('\n'));
}

// ========================= /prefix add =========================

async function handleAdd(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const name    = interaction.options.getString('command').toLowerCase().trim();
  const rawResp = interaction.options.getString('response');
  const desc    = interaction.options.getString('description') || 'Tidak ada deskripsi';

  if (!/^[a-z0-9\-_]+$/.test(name)) {
    return reply(interaction, `❌ Nama command **${name}** tidak valid.\nGunakan hanya huruf kecil, angka, \`-\`, atau \`_\`.`);
  }

  const commands = loadCommands();
  if (commands[name]) {
    return reply(interaction, `❌ Command \`${PREFIX}${name}\` sudah ada.\nGunakan \`/prefix edit\` untuk mengubahnya.`);
  }

  const response = rawResp.replaceAll('\\n', '\n');
  commands[name] = { description: desc, response };
  saveCommands(commands);

  console.log(colors.green(`[PREFIX] Command "${name}" added by ${interaction.user.tag}`));
  return reply(interaction,
    `✅ Command \`${PREFIX}${name}\` berhasil ditambahkan!\n\n**Deskripsi:** ${desc}\n**Preview response:**\n${response}`
  );
}

// ========================= /prefix edit =========================

async function handleEdit(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const name    = interaction.options.getString('command').toLowerCase().trim();
  const rawResp = interaction.options.getString('response');
  const desc    = interaction.options.getString('description');

  const commands = loadCommands();
  if (!commands[name]) {
    return reply(interaction, `❌ Command \`${PREFIX}${name}\` tidak ditemukan.`);
  }
  if (!rawResp && !desc) {
    return reply(interaction, `⚠️ Tidak ada perubahan yang diberikan.`);
  }

  if (rawResp) commands[name].response = rawResp.replaceAll('\\n', '\n');
  if (desc)    commands[name].description = desc;

  saveCommands(commands);

  console.log(colors.green(`[PREFIX] Command "${name}" edited by ${interaction.user.tag}`));
  const lines = [`✅ Command \`${PREFIX}${name}\` berhasil diupdate!`];
  if (rawResp) lines.push(`\n**Response baru:**\n${commands[name].response}`);
  if (desc)    lines.push(`**Deskripsi baru:** ${desc}`);
  return reply(interaction, lines.join('\n'));
}

// ========================= /prefix delete =========================

async function handleDelete(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const name     = interaction.options.getString('command').toLowerCase().trim();
  const commands = loadCommands();

  if (!commands[name]) {
    return reply(interaction, `❌ Command \`${PREFIX}${name}\` tidak ditemukan.`);
  }

  const deleted = commands[name];
  delete commands[name];
  saveCommands(commands);

  console.log(colors.yellow(`[PREFIX] Command "${name}" deleted by ${interaction.user.tag}`));
  return reply(interaction,
    `🗑️ Command \`${PREFIX}${name}\` berhasil dihapus.\n-# Deskripsi yang dihapus: ${deleted.description || '-'}`
  );
}

// ========================= /prefix view =========================

async function handleView(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const name     = interaction.options.getString('command').toLowerCase().trim();
  const commands = loadCommands();
  const cmd      = commands[name];

  if (!cmd) {
    return reply(interaction, `❌ Command \`${PREFIX}${name}\` tidak ditemukan.`);
  }

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Command:** \`${PREFIX}${name}\`\n**Deskripsi:** ${cmd.description || '-'}`
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Response:**\n${cmd.response === null ? '*(built-in)*' : cmd.response}`
      )
    );

  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  });
}
