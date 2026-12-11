// src/handlers/components.js
// Memuat handler tombol & modal dari:
//   src/components/buttons/*.js
//   src/components/modals/*.js
//
// Format tiap file:
//   module.exports = {
//     customId: 'id_tombol',            // atau array: ['id_a', 'id_b']
//     async execute(client, interaction) { ... },
//   };

const fs     = require('fs');
const path   = require('path');
const colors = require('colors');
const { Collection } = require('discord.js');

const BASE_DIR = path.join(__dirname, '../components');
const TYPES    = { buttons: 'buttons', modals: 'modals' };

function loadDir(type) {
  const map = new Collection();
  const dir = path.join(BASE_DIR, type);
  if (!fs.existsSync(dir)) return map;

  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const handler = require(path.join(dir, file));
    const ids     = [].concat(handler.customId || []);

    if (!ids.length || typeof handler.execute !== 'function') {
      console.log(colors.yellow(`[COMPONENTS] Skip ${type}/${file}: butuh customId + execute()`));
      continue;
    }

    for (const id of ids) {
      if (map.has(id)) console.log(colors.yellow(`[COMPONENTS] customId "${id}" dobel, ${type}/${file} menimpa yang lama`));
      map.set(id, handler);
    }
  }
  return map;
}

module.exports = (client) => {
  client.buttons = loadDir(TYPES.buttons);
  client.modals  = loadDir(TYPES.modals);
  console.log(colors.green(
    `[COMPONENTS] ${client.buttons.size} button & ${client.modals.size} modal handler dimuat.`
  ));
};
