// src/features/announcement/schedule.js
// Perhitungan waktu pengumuman (WIB = UTC+7, tanpa DST).

const WIB_MS  = 7 * 60 * 60 * 1000;
const DAY_MS  = 24 * 60 * 60 * 1000;
const LEAD_MS = 15 * 60 * 1000;

/**
 * Pengumuman boleh dikirim sejak 15 menit sebelum jadwal sampai tepat sebelum jadwalnya.
 * Rentang ini membuat kiriman yang gagal dicoba lagi, dan bot yang baru menyala
 * masih bisa menyusul.
 *
 * @returns {string|null} kunci anti-duplikat "YYYY-MM-DD_id" (tanggal WIB waktu kirim),
 *                        atau null kalau sekarang bukan waktunya.
 */
function dueKey(schedule, now = Date.now()) {
  const wibNow   = now + WIB_MS;
  const midnight = Math.floor(wibNow / DAY_MS) * DAY_MS;

  // Besok ikut dicek: jadwal 00.05 diumumkan pukul 23.50 hari sebelumnya.
  for (const day of [midnight, midnight + DAY_MS]) {
    const eventAt    = day + (schedule.hour * 60 + schedule.minute) * 60 * 1000;
    const announceAt = eventAt - LEAD_MS;
    if (wibNow >= announceAt && wibNow < eventAt) {
      return `${new Date(announceAt).toISOString().slice(0, 10)}_${schedule.id}`;
    }
  }
  return null;
}

module.exports = { dueKey };
