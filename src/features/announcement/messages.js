// src/features/announcement/messages.js
// Teks pengumuman. Dipakai announcer (jadwal otomatis) dan panel web (kirim manual + preview).

const EMOJI_WAKTU    = { id: '1488146979635859586', name: 'clock' };
const EMOJI_ESTIMASI = { id: '1488146985113354430', name: 'timer' };

const E_WAKTU    = `<:${EMOJI_WAKTU.name}:${EMOJI_WAKTU.id}>`;
const E_ESTIMASI = `<:${EMOJI_ESTIMASI.name}:${EMOJI_ESTIMASI.id}>`;


function buildMaintenanceMessage(schedule) {
  return [
    `# ANNOUNCEMENT MAINTENANCE`,
    ``,
    `Halo Warga IME Roleplay,`,
    ``,
    `Kami informasikan bahwa **server akan melakukan maintenance** / perbaikan sistem pada:`,
    ``,
    `${E_WAKTU} **Waktu:** \`${schedule.label}\``,
    `${E_ESTIMASI} **Estimasi:** \`${schedule.estimasi}\``,
    ``,
    `Selama proses maintenance berlangsung, server tidak dapat diakses sementara.`,
    ``,
    `Terima kasih atas pengertian dan kesabarannya.`,
    `Kami akan segera kembali dengan performa yang lebih baik!`,
    ``,
    `|| @everyone ||`,
  ].join('\n');
}

function buildRestartMessage(schedule) {
  return [
    `# ANNOUNCEMENT RESTART`,
    ``,
    `Halo Warga IME Roleplay,`,
    ``,
    `Kami informasikan bahwa **server akan melakukan restart** rutin pada:`,
    ``,
    `${E_WAKTU} **Waktu:** \`${schedule.label}\``,
    `${E_ESTIMASI} **Estimasi:** \`${schedule.estimasi}\``,
    ``,
    `Server akan kembali online dalam waktu singkat.`,
    ``,
    `Terima kasih atas pengertian dan kesabarannya!`,
    ``,
    `|| @everyone ||`,
  ].join('\n');
}

function buildServerUpMessage() {
  return [
    `# SERVER UP`,
    ``,
    `Halo Warga IME Roleplay,`,
    ``,
    `**Server IME Roleplay kembali online!** 🎉`,
    ``,
    `Kalian sudah bisa masuk dan bermain kembali.`,
    ``,
    `Terima kasih atas kesabaran kalian selama maintenance berlangsung.`,
    ``,
    `|| @everyone ||`,
  ].join('\n');
}

/** Error yang pesannya aman ditampilkan ke admin. */
class AnnouncementError extends Error {}

const KINDS = {
  maintenance: { name: 'Maintenance', estimasi: '1–2 Jam',   gif: 'servermt.GIF', timed: true,  build: buildMaintenanceMessage },
  restart:     { name: 'Restart',     estimasi: '±10 Menit', gif: null,           timed: true,  build: buildRestartMessage },
  serverup:    { name: 'Server Up',   estimasi: null,        gif: 'serverup.GIF', timed: false, build: buildServerUpMessage },
};

/**
 * Susun pengumuman dari jenis + isian waktu/estimasi.
 * @returns {{ content: string, gif: string|null, name: string }}
 */
function compose(type, { label, estimasi } = {}) {
  const kind = Object.hasOwn(KINDS, type) ? KINDS[type] : null;
  if (!kind) throw new AnnouncementError('Jenis pengumuman tidak dikenal.');

  const schedule = { label: String(label ?? '').trim(), estimasi: String(estimasi ?? '').trim() };
  if (kind.timed) {
    if (!schedule.label || schedule.label.length > 30) throw new AnnouncementError('Waktu wajib diisi, maksimal 30 karakter.');
    if (!schedule.estimasi || schedule.estimasi.length > 20) throw new AnnouncementError('Estimasi wajib diisi, maksimal 20 karakter.');
  }
  return { content: kind.build(schedule), gif: kind.gif, name: kind.name };
}

module.exports = { buildMaintenanceMessage, buildRestartMessage, buildServerUpMessage, compose, AnnouncementError, KINDS };
