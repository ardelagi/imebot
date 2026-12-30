// src/features/directory/logo.js
// Satu pesan memuat sampai 7 logo, jadi file asli yang besar akan ditolak Discord.

const sharp = require('sharp');
const { DirectoryError } = require('./repo');

const SIZE = 512;
const PNG  = '89504e470d0a1a0a';

/** PNG dikecilkan ke maksimal 512 px; file lain dikembalikan apa adanya untuk ditolak repo. */
async function shrinkLogo(buffer) {
  if (buffer.toString('hex', 0, 8) !== PNG) return buffer;
  try {
    return await sharp(buffer)
      .resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true }) // rasio tetap
      .png({ compressionLevel: 9 })
      .toBuffer();
  } catch {
    throw new DirectoryError('Logo tidak bisa dibaca. Coba simpan ulang sebagai PNG.');
  }
}

module.exports = { shrinkLogo };
