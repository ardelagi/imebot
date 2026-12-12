const { exec }  = require('child_process');
const osModule  = require('os');
const fs        = require('fs');
const util      = require('util');

const execAsync = util.promisify(exec);


function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes <= 0) return '0 B';
  const k     = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i     = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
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

function statusIcon(percent, warnAt = 50, critAt = 80) {
  if (percent >= critAt) return '🔴';
  if (percent >= warnAt) return '🟡';
  return '🟢';
}

function bar(percent, len = 12) {
  const clamped = Math.max(0, Math.min(100, percent));
  const filled  = Math.round((clamped / 100) * len);
  return '█'.repeat(filled) + '░'.repeat(len - filled);
}

async function tryExecAsync(cmd, fallback = 'N/A') {
  try {
    const { stdout } = await execAsync(cmd, { timeout: 4000 });
    return stdout.trim() || fallback;
  } catch {
    return fallback;
  }
}


let _staticCache = null;

async function getStaticValues() {
  if (_staticCache) return _staticCache;

  const [osRelease, kernel, netIface] = await Promise.all([
    tryExecAsync("lsb_release -d | awk -F'\\t' '{print $2}'", 'Unknown OS'),
    tryExecAsync('uname -r'),
    tryExecAsync("ip route | awk '/default/ {print $5; exit}'", 'eth0'),
  ]);

  _staticCache = {
    hostname : osModule.hostname(),
    osRelease,
    kernel,
    cpuModel : (osModule.cpus()[0]?.model?.trim()?.replace(/\s+/g, ' ') ?? 'N/A'),
    cpuCores : osModule.cpus().length,
    netIface : (netIface && netIface !== 'N/A' && netIface !== '') ? netIface : 'eth0',
  };

  return _staticCache;
}

let _prevCpuStat = null;

function readCpuStat() {
  try {
    const line  = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0];
    const parts = line.split(/\s+/).slice(1).map(Number);
    const idle  = parts[3] + (parts[4] || 0);
    const total = parts.reduce((a, b) => a + b, 0);
    return { idle, total };
  } catch {
    return null;
  }
}

function getCpuPercent() {
  const curr = readCpuStat();
  if (!curr || !_prevCpuStat) {
    _prevCpuStat = curr;
    return 0;
  }
  const dTotal = curr.total - _prevCpuStat.total;
  const dIdle  = curr.idle  - _prevCpuStat.idle;
  _prevCpuStat = curr;
  if (dTotal <= 0) return 0;
  return Math.max(0, Math.min(100, ((dTotal - dIdle) / dTotal) * 100));
}

_prevCpuStat = readCpuStat();

let _vnstatWarnLogged = false;

async function getNetworkStats(iface) {
  try {
    const { stdout } = await execAsync(`vnstat --json -i ${iface}`, { timeout: 5000 });
    if (!stdout.trim()) throw new Error('empty output');

    const data    = JSON.parse(stdout.trim());
    const traffic = data?.interfaces?.[0]?.traffic;

    if (!traffic) throw new Error('no traffic field');

    const t = traffic.total;
    if (t && typeof t.rx === 'number' && typeof t.tx === 'number') {
      return { rx: t.rx, tx: t.tx, source: 'vnstat (total)' };
    }

    const months = Array.isArray(traffic.month) ? traffic.month : [];
    if (months.length > 0) {
      const rx = months.reduce((sum, m) => sum + (typeof m.rx === 'number' ? m.rx : 0), 0);
      const tx = months.reduce((sum, m) => sum + (typeof m.tx === 'number' ? m.tx : 0), 0);
      if (rx > 0 || tx > 0) return { rx, tx, source: 'vnstat (sum months)' };
    }

    throw new Error('vnstat JSON kosong');
  } catch (err) {
    if (!_vnstatWarnLogged) {
      _vnstatWarnLogged = true;
      console.warn(`[MONITOR] vnstat gagal: ${err.message} — fallback ke /proc/net/dev`);
    }
  }

  try {
    const devRaw = fs.readFileSync('/proc/net/dev', 'utf8');
    const line   = devRaw.split('\n').find(l => l.trim().startsWith(iface + ':'));
    if (line) {
      const parts = line.trim().split(/\s+/);
      return { rx: parseInt(parts[1]) || 0, tx: parseInt(parts[9]) || 0, source: '/proc (since boot)' };
    }
  } catch {}

  return { rx: 0, tx: 0, source: 'unknown' };
}

async function getDiskStats() {
  try {
    const out = await tryExecAsync("df -B1 / | awk 'NR==2 {print $2, $3, $5}'", '');
    const parts = out.split(' ');
    return {
      diskTotal: parseInt(parts[0]) || 0,
      diskUsed:  parseInt(parts[1]) || 0,
      diskPct:   parseInt(parts[2]) || 0,
    };
  } catch {
    return { diskTotal: 0, diskUsed: 0, diskPct: 0 };
  }
}

const PING_ENABLED = process.env.MONITOR_PING === 'true';

async function getPing() {
  if (!PING_ENABLED) return 'disabled';
  try {
    const out   = await tryExecAsync('ping -c 1 -W 2 1.1.1.1 2>/dev/null | grep time=', '');
    const match = out.match(/time=([\d.]+)/);
    return match ? `${parseFloat(match[1]).toFixed(1)} ms` : 'Timeout';
  } catch {
    return 'N/A';
  }
}


/**
 * @returns {Promise<object>}
 */
async function collectStats() {
  const timestamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });

  const staticVals = await getStaticValues();
  const { hostname, osRelease, kernel, cpuModel, cpuCores, netIface } = staticVals;

  const [diskStats, netStats, pingMs] = await Promise.all([
    getDiskStats(),
    getNetworkStats(netIface),
    getPing(),
  ]);

  const { diskTotal, diskUsed, diskPct } = diskStats;

  const loadAvg    = osModule.loadavg().map(l => l.toFixed(2)).join('  ');
  const uptimeStr  = formatUptime(osModule.uptime());
  const cpuPercent = getCpuPercent();
  const cpuPct     = cpuPercent.toFixed(1);
  const cpuIcon    = statusIcon(cpuPercent);

  const memTotal = osModule.totalmem();
  const memFree  = osModule.freemem();
  const memUsed  = memTotal - memFree;
  const memPct   = (memUsed / memTotal) * 100;
  const memIcon  = statusIcon(memPct);

  const nodeMem    = process.memoryUsage();
  const nodeUptime = formatUptime(Math.floor(process.uptime()));
  const nodeVersion = process.version;

  const diskIcon    = statusIcon(diskPct);
  const isCritical  = cpuPercent >= 80 || memPct >= 80 || diskPct >= 80;
  const isWarning   = cpuPercent >= 50 || memPct >= 50 || diskPct >= 50;
  const overallIcon = isCritical ? '🔴 Critical' : isWarning ? '🟡 Warning' : '🟢 Healthy';

  return {
    timestamp,
    hostname, osRelease, kernel, uptimeStr,
    cpuModel, cpuCores, loadAvg, cpuPct, cpuIcon, cpuPercent,
    memTotal, memUsed, memFree, memPct, memIcon,
    diskTotal, diskUsed, diskPct, diskIcon,
    netIface, netStats,
    pingMs,
    nodeMem, nodeUptime, nodeVersion,
    overallIcon, isCritical, isWarning,
  };
}

module.exports = { collectStats, formatBytes, formatUptime, bar, statusIcon };
