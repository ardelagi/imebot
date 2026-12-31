// Tombol panel Server Up. customId serverup:<aksi>
const { handle } = require('../../features/announcement/serverUpPanel');

module.exports = { customId: 'serverup', execute: handle };
