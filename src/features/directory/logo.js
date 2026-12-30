// src/features/directory/logo.js
// Satu pesan memuat sampai 7 logo, jadi file asli yang besar akan ditolak Discord.

const sharp = require('sharp');
const { DirectoryError } = require('./repo');

const SIZE = 512;
const PNG  = '89504e470d0a1a0a';

/**
 * PNG dikecilkan ke maksimal 512 px. Logo yang tidak persegi diberi ruang transparan,
 * karena galeri Discord memotong gambar kalau ada lebih dari satu.
 * File selain PNG dikembalikan apa adanya untuk ditolak repo.
 */
async function shrinkLogo(buffer) {
  if (buffer.toString('hex', 0, 8) !== PNG) return buffer;
  try {
    const { width, height } = await sharp(buffer).metadata();
    const side = Math.min(SIZE, Math.max(width, height));
    return await sharp(buffer)
      .ensureAlpha()
      .resize(side, side, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9 })
      .toBuffer();
  } catch {
    throw new DirectoryError('Logo tidak bisa dibaca. Coba simpan ulang sebagai PNG.');
  }
}

module.exports = { shrinkLogo };
