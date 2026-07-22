// src/slashCommands/admin/dev.js
// Developer-only command — /dev info | cache

const {
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
} = require('discord.js');

const os     = require('os');
const fs     = require('fs');
const path   = require('path');
const colors = require('colors');
const config = require('../../config/config.json');

// ========================= HELPERS =========================

function formatBytes(bytes) {
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
  if (bytes >= 1_048_576)     return `${(bytes / 1_048_576).toFixed(2)} MB`;
  if (bytes >= 1_024)         return `${(bytes / 1_024).toFixed(2)} KB`;
  return `${bytes} B`;
}

function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

function padStart(str, len) {
  return String(str).padStart(len);
}

function sep(divider = false) {
  return new SeparatorBuilder()
    .setDivider(divider)
    .setSpacing(SeparatorSpacingSize.Small);
}

async function devCheck(interaction) {
  const devList = config.developers ?? [];
  if (devList.includes(interaction.user.id)) return true;

  await interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [
      new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          '🚫 **Access denied.** This command is restricted to developers only.'
        )
      ),
    ],
  });
  return false;
}

// ========================= COMMAND =========================

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dev')
    .setDescription('Developer only — bot diagnostics & runtime information')

    .addSubcommand(sub =>
      sub.setName('info')
        .setDescription('Runtime info lengkap: memory, network, database, process, dll.')
    )

    .addSubcommand(sub =>
      sub.setName('cache')
        .setDescription('Discord.js cache stats: guilds, members, channels, roles, dll.')
    ),

  async execute(client, interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'info')  return handleInfo(client, interaction);
    if (sub === 'cache') return handleCache(client, interaction);
  },
};

// ========================= /dev info =========================

async function handleInfo(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!await devCheck(interaction)) return;

  console.log(colors.magenta(`[DEV] /dev info — ${interaction.user.tag} (${interaction.user.id})`));

  // ── Runtime ────────────────────────────────────────────────
  const mem         = process.memoryUsage();
  const nodeVersion = process.version;
  const djsVersion  = require('discord.js').version;
  const uptime      = formatUptime(process.uptime());
  const hostname    = os.hostname();
  const platform    = `${os.type()} ${os.arch()}`;
  const cpuModel    = os.cpus()[0]?.model ?? 'Unknown';
  const totalMem    = formatBytes(os.totalmem());
  const freeMem     = formatBytes(os.freemem());

  // ── Shard / server ─────────────────────────────────────────
  const shardCount = client.shard?.count ?? 1;
  const shardId    = interaction.guild?.shardId ?? 0;

  let serverCount;
  if (client.shard) {
    try {
      const res = await client.shard.fetchClientValues('guilds.cache.size');
      serverCount = res.reduce((a, v) => a + v, 0);
    } catch { serverCount = client.guilds.cache.size; }
  } else {
    serverCount = client.guilds.cache.size;
  }

  let memberCount;
  if (client.shard) {
    try {
      const res = await client.shard.broadcastEval(c =>
        c.guilds.cache.reduce((a, g) => a + g.memberCount, 0)
      );
      memberCount = res.reduce((a, v) => a + v, 0).toLocaleString('id-ID');
    } catch { memberCount = '—'; }
  } else {
    memberCount = client.guilds.cache
      .reduce((a, g) => a + g.memberCount, 0)
      .toLocaleString('id-ID');
  }

  const serversPerShard = serverCount > 0
    ? Math.round(serverCount / shardCount).toLocaleString('id-ID')
    : '0';

  // ── Network ────────────────────────────────────────────────
  const wsPing = client.ws.ping;

  let restLatency = '—';
  try {
    const before = Date.now();
    await client.rest.get('/gateway');
    restLatency = `${Date.now() - before}ms`;
  } catch { restLatency = 'error'; }

  const wsStatus = {
    0: 'READY', 1: 'CONNECTING', 2: 'RECONNECTING', 3: 'IDLE',
    4: 'NEARLY', 5: 'DISCONNECTED', 6: 'WAITING_FOR_GUILDS',
    7: 'IDENTIFYING', 8: 'RESUMING',
  };
  const wsState = wsStatus[client.ws.status] ?? `UNKNOWN (${client.ws.status})`;

  // ── Dependencies ───────────────────────────────────────────
  function getRuntimeVersion(pkgName) {
    try {
      const p = path.join(__dirname, '../../../node_modules', pkgName, 'package.json');
      return JSON.parse(fs.readFileSync(p, 'utf-8')).version ?? '?';
    } catch { return '?'; }
  }

  let pkgDeps = {};
  try {
    const pkgPath = path.join(__dirname, '../../../package.json');
    pkgDeps = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).dependencies ?? {};
  } catch {}

  const depKeys = ['discord.js', 'better-sqlite3', 'express', 'discord-hybrid-sharding', 'dotenv'];
  const depLines = depKeys
    .filter(k => k in pkgDeps)
    .map(k => `${k.padEnd(24)}: v${getRuntimeVersion(k)}`);

  // ── Process ────────────────────────────────────────────────
  const pid          = process.pid;
  const clusterId    = client.cluster?.id ?? '—';
  const clusterCount = client.cluster?.count ?? '—';
  const nodeEnv      = process.env.NODE_ENV ?? 'development';
  const apiPort      = process.env.API_PORT ?? '3000';
  const argvFlags    = process.execArgv.length > 0 ? process.execArgv.join(' ') : '(none)';

  // ── Database ───────────────────────────────────────────────
  let dbSize = '—';
  let dbRows = {};
  try {
    const dbPath = path.join(__dirname, '../../../data/bot.db');
    dbSize = formatBytes(fs.statSync(dbPath).size);
    const { db } = require('../../database/db');
    const tables = ['spawned_messages', 'honeypot_config', 'honeypot_events', 'honeypot_messages', 'event_stats'];
    for (const t of tables) {
      try {
        dbRows[t] = db.prepare(`SELECT COUNT(*) as c FROM ${t}`).get()?.c ?? 0;
      } catch { dbRows[t] = '—'; }
    }
  } catch {}

  // ── API Server ─────────────────────────────────────────────
  let apiStatus = '—';
  try {
    const http = require('http');
    apiStatus = await new Promise((resolve) => {
      const req = http.get(`http://127.0.0.1:${apiPort}/api/stats`, (res) => {
        resolve(`UP (HTTP ${res.statusCode})`);
        res.resume();
      });
      req.on('error', () => resolve('DOWN'));
      req.setTimeout(1500, () => { req.destroy(); resolve('TIMEOUT'); });
    });
  } catch { apiStatus = 'DOWN'; }

  // ── Event Stats ────────────────────────────────────────────
  const counter = require('../../utils/eventCounter');
  const snap    = counter.snapshot();

  const uptimeSec = (Date.now() - snap.bootTime) / 1000;
  const msgRate   = uptimeSec > 0
    ? ((snap.messages / uptimeSec) * 60).toFixed(1)
    : '0.0';
  const cmdRate   = uptimeSec > 0
    ? (((snap.slashCommands + snap.prefixCommands) / uptimeSec) * 60).toFixed(1)
    : '0.0';

  const totalCmds = snap.slashCommands + snap.prefixCommands;

  const timestamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
  const W = 10;

  const container = new ContainerBuilder()

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 🤖 Dev Info\n` +
        `-# Requested by <@${interaction.user.id}> · ${timestamp} WIB`
      )
    )
    .addSeparatorComponents(sep(true))

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**⚙️ Runtime**\n` +
        '```\n' +
        `Node.js   : ${nodeVersion}\n` +
        `Discord.js: v${djsVersion}\n` +
        `Platform  : ${platform}\n` +
        `Hostname  : ${hostname}\n` +
        `Uptime    : ${uptime}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**🧠 Memory**\n` +
        '```\n' +
        `RSS          : ${formatBytes(mem.rss)}\n` +
        `Heap Total   : ${formatBytes(mem.heapTotal)}\n` +
        `Heap Used    : ${formatBytes(mem.heapUsed)}\n` +
        `External     : ${formatBytes(mem.external)}\n` +
        `System Total : ${totalMem}\n` +
        `System Free  : ${freeMem}\n` +
        `CPU          : ${cpuModel}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**📊 Bot Stats**\n` +
        '```\n' +
        `Servers       : ${serverCount.toLocaleString('id-ID')}\n` +
        `Members       : ${memberCount}\n` +
        `Shards        : ${shardCount}\n` +
        `Servers/Shard : ${serversPerShard}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**🌐 Network**\n` +
        '```\n' +
        `WS Ping      : ${wsPing >= 0 ? `${wsPing}ms` : '—'}\n` +
        `REST Latency : ${restLatency}\n` +
        `WS Status    : ${wsState}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**🗄️ Database**\n` +
        '```\n' +
        `File size          : ${dbSize}\n` +
        `spawned_messages   : ${padStart(dbRows['spawned_messages']  ?? '—', W)} rows\n` +
        `honeypot_config    : ${padStart(dbRows['honeypot_config']   ?? '—', W)} rows\n` +
        `honeypot_events    : ${padStart(dbRows['honeypot_events']   ?? '—', W)} rows\n` +
        `honeypot_messages  : ${padStart(dbRows['honeypot_messages'] ?? '—', W)} rows\n` +
        `event_stats        : ${padStart(dbRows['event_stats']       ?? '—', W)} rows\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**🚀 API Server**\n` +
        '```\n' +
        `Status : ${apiStatus}\n` +
        `Port   : ${apiPort}\n` +
        `URL    : http://127.0.0.1:${apiPort}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**📦 Dependencies**\n` +
        '```\n' +
        (depLines.length > 0 ? depLines.join('\n') : '(tidak ada)') +
        '\n```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**🔧 Process**\n` +
        '```\n' +
        `PID           : ${pid}\n` +
        `Cluster ID    : ${clusterId}\n` +
        `Cluster Count : ${clusterCount}\n` +
        `NODE_ENV      : ${nodeEnv}\n` +
        `API_PORT      : ${apiPort}\n` +
        `Exec flags    : ${argvFlags}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**📡 Event Stats**\n` +
        '```\n' +
        `Messages         : ${padStart(snap.messages.toLocaleString('id-ID'),      W)}  (${msgRate}/mnt)\n` +
        `Interactions     : ${padStart(snap.interactions.toLocaleString('id-ID'),  W)}\n` +
        `  Slash commands : ${padStart(snap.slashCommands.toLocaleString('id-ID'), W)}\n` +
        `  Prefix commands: ${padStart(snap.prefixCommands.toLocaleString('id-ID'),W)}\n` +
        `  Buttons        : ${padStart(snap.buttons.toLocaleString('id-ID'),       W)}\n` +
        `Total commands   : ${padStart(totalCmds.toLocaleString('id-ID'),          W)}  (${cmdRate}/mnt)\n` +
        `Errors           : ${padStart(snap.errors.toLocaleString('id-ID'),        W)}\n` +
        '```' +
        `\n-# Data kumulatif tersimpan di DB — tidak reset saat bot restart`
      )
    )
    .addSeparatorComponents(sep())

    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**📍 Context**\n` +
        '```\n' +
        `Bot ID   : ${client.user?.id ?? '—'}\n` +
        `User ID  : ${interaction.user.id}\n` +
        `Guild ID : ${interaction.guild?.id ?? 'DM'}\n` +
        `Shard ID : ${shardId}\n` +
        '```'
      )
    );

  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  });
}

// ========================= /dev cache =========================

async function handleCache(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!await devCheck(interaction)) return;

  console.log(colors.magenta(`[DEV] /dev cache — ${interaction.user.tag} (${interaction.user.id})`));

  const { ChannelType } = require('discord.js');

  const guilds   = client.guilds.cache.size;
  const users    = client.users.cache.size;
  const channels = client.channels.cache.size;
  const emojis   = client.emojis.cache.size;

  let members  = 0;
  let roles    = 0;
  let messages = 0;
  let vcActive = 0;

  for (const guild of client.guilds.cache.values()) {
    members  += guild.members.cache.size;
    roles    += guild.roles.cache.size;
    vcActive += guild.channels.cache.filter(
      ch => ch.isVoiceBased?.() && ch.members?.size > 0
    ).size;
  }

  for (const channel of client.channels.cache.values()) {
    if (channel.isTextBased?.() && channel.messages) {
      messages += channel.messages.cache.size;
    }
  }

  const chText  = client.channels.cache.filter(c => c.type === ChannelType.GuildText).size;
  const chVoice = client.channels.cache.filter(c => c.type === ChannelType.GuildVoice).size;
  const chForum = client.channels.cache.filter(c => c.type === ChannelType.GuildForum).size;
  const chCat   = client.channels.cache.filter(c => c.type === ChannelType.GuildCategory).size;

  const mem = process.memoryUsage();
  const W   = 7;
  const timestamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 📦 Cache Stats\n` +
        `-# Snapshot at ${timestamp} WIB`
      )
    )
    .addSeparatorComponents(sep(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Discord objects**\n` +
        '```\n' +
        `Guilds    : ${padStart(guilds,   W)}\n` +
        `Users     : ${padStart(users,    W)}\n` +
        `Members   : ${padStart(members,  W)}\n` +
        `Roles     : ${padStart(roles,    W)}\n` +
        `Emojis    : ${padStart(emojis,   W)}\n` +
        `Messages  : ${padStart(messages, W)}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Channels — total ${channels}**\n` +
        '```\n' +
        `Text      : ${padStart(chText,   W)}\n` +
        `Voice     : ${padStart(chVoice,  W)}  (${vcActive} aktif)\n` +
        `Forum     : ${padStart(chForum,  W)}\n` +
        `Category  : ${padStart(chCat,    W)}\n` +
        '```'
      )
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Memory saat ini**\n` +
        '```\n' +
        `Heap Used  : ${formatBytes(mem.heapUsed)}\n` +
        `Heap Total : ${formatBytes(mem.heapTotal)}\n` +
        `RSS        : ${formatBytes(mem.rss)}\n` +
        '```' +
        `\n-# Untuk breakdown lengkap gunakan \`/dev info\``
      )
    );

  return interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  });
}
