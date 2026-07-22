const {
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
} = require('discord.js');

const colors = require('colors');
const { collectStats, formatBytes, bar } = require('./serverMonitor');
const { getMessage, upsertMessage, deleteMessage } = require('../database/db');

const MONITOR_KEY     = 'server-monitor';
const UPDATE_INTERVAL = 20 * 1000;

function sep(divider = false) {
  return new SeparatorBuilder()
    .setDivider(divider)
    .setSpacing(SeparatorSpacingSize.Small);
}


function buildPayload(stats) {
  const {
    timestamp, hostname, osRelease, kernel, uptimeStr,
    cpuModel, cpuCores, loadAvg, cpuPct, cpuIcon, cpuPercent,
    memTotal, memUsed, memFree, memPct, memIcon,
    diskTotal, diskUsed, diskPct, diskIcon,
    netIface, netStats,
    pingMs,
    nodeMem, nodeUptime, nodeVersion,
    overallIcon,
  } = stats;

  const netSource = netStats.source?.includes('vnstat') ? 'vnstat' : '/proc (since boot)';

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 🖥️ Server Status\n` +
        `-# ${overallIcon}  ·  **${hostname}**  ·  Updated: ${timestamp} WIB`
      )
    )
    .addSeparatorComponents(sep(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**📋 System**\n` +
        `\`\`\`\n` +
        `OS       : ${osRelease}\n` +
        `Kernel   : ${kernel}\n` +
        `Uptime   : ${uptimeStr}\n` +
        `\`\`\``
      )
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**${cpuIcon} CPU**\n` +
        `\`\`\`\n` +
        `Model    : ${cpuModel}\n` +
        `Cores    : ${cpuCores}\n` +
        `Usage    : ${String(cpuPct).padStart(5)}%  [${bar(parseFloat(cpuPct))}]\n` +
        `Load Avg : ${loadAvg}  (1m / 5m / 15m)\n` +
        `\`\`\``
      )
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**${memIcon} Memory**\n` +
        `\`\`\`\n` +
        `Used     : ${formatBytes(memUsed)} / ${formatBytes(memTotal)}\n` +
        `Usage    : ${String(memPct.toFixed(1)).padStart(5)}%  [${bar(memPct)}]\n` +
        `Free     : ${formatBytes(memFree)}\n` +
        `\`\`\``
      )
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**${diskIcon} Disk (/)**\n` +
        `\`\`\`\n` +
        `Used     : ${formatBytes(diskUsed)} / ${formatBytes(diskTotal)}\n` +
        `Usage    : ${String(diskPct).padStart(5)}%  [${bar(diskPct)}]\n` +
        `Free     : ${formatBytes(diskTotal - diskUsed)}\n` +
        `\`\`\``
      )
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**📡 Network — \`${netIface}\`**\n` +
        `\`\`\`\n` +
        `Total In : ${formatBytes(netStats.rx)}\n` +
        `Total Out: ${formatBytes(netStats.tx)}\n` +
        `Ping     : ${pingMs}\n` +
        `Source   : ${netSource}\n` +
        `\`\`\``
      )
    )
    .addSeparatorComponents(sep(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**⚙️ Node.js**\n` +
        `\`\`\`\n` +
        `Version  : ${nodeVersion}\n` +
        `Uptime   : ${nodeUptime}\n` +
        `Heap     : ${formatBytes(nodeMem.heapUsed)} / ${formatBytes(nodeMem.heapTotal)}\n` +
        `RSS      : ${formatBytes(nodeMem.rss)}\n` +
        `\`\`\`\n` +
        `-# 🔄 Auto-refresh every 20sec`
      )
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  };
}

let _running = false;

async function spawnOrEditMonitor(client, channelId) {
  if (_running) return;
  _running = true;

  const label = '[MONITOR]';

  try {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased()) {
      console.log(colors.red(`${label} Channel ${channelId} tidak valid.`));
      return;
    }

    const stats   = await collectStats();
    const payload = buildPayload(stats);
    const existing = getMessage(MONITOR_KEY);

    if (existing?.message_id) {
      try {
        const msg = await channel.messages.fetch(existing.message_id);
        await msg.edit(payload);
        return;
      } catch {
        deleteMessage(MONITOR_KEY);
        console.log(colors.yellow(`${label} Pesan lama tidak ditemukan, spawn ulang...`));
      }
    }

    const msg = await channel.send(payload);
    upsertMessage(MONITOR_KEY, channelId, msg.id);
    console.log(colors.green(`${label} Pesan baru di-spawn. (ID: ${msg.id})`));

  } catch (err) {
    console.log(colors.red(`${label} Error: ${err.message}`));
  } finally {
    _running = false;
  }
}


let _loopTimer = null;

function startMonitorLoop(client, channelId) {
  if (!channelId || channelId === 'CHANNEL_ID_DISINI') {
    console.log(colors.yellow('[MONITOR] CHANNEL_ID belum dikonfigurasi. Loop tidak dimulai.'));
    return;
  }

  if (_loopTimer) {
    clearInterval(_loopTimer);
    _loopTimer = null;
  }

  console.log(colors.cyan(`[MONITOR] Loop dimulai → channel ${channelId}, interval 20s`));

  spawnOrEditMonitor(client, channelId);
  _loopTimer = setInterval(() => spawnOrEditMonitor(client, channelId), UPDATE_INTERVAL);
  if (_loopTimer.unref) _loopTimer.unref();
}

function stopMonitorLoop() {
  if (_loopTimer) {
    clearInterval(_loopTimer);
    _loopTimer = null;
    console.log(colors.yellow('[MONITOR] Loop dihentikan.'));
  }
}

module.exports = { startMonitorLoop, stopMonitorLoop, MONITOR_KEY };
