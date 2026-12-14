// src/features/announcement/messages.js
// Teks pengumuman. Dipakai announcer dan preview di panel web.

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

module.exports = { buildMaintenanceMessage, buildRestartMessage };
