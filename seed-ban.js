// scripts/seed-count.js
const db = require('./src/database/db').db;

const GUILD_ID = '1357345255728480356';
const TARGET_COUNT = 97;

const insert = db.prepare(`
  INSERT INTO honeypot_events (guild_id, user_id, timestamp)
  VALUES (?, ?, datetime('now', 'localtime'))
`);

const insertMany = db.transaction((count) => {
  for (let i = 0; i < count; i++) {
    insert.run(GUILD_ID, `fake_user_${i}`);
  }
});

const before = db.prepare('SELECT COUNT(*) as c FROM honeypot_events WHERE guild_id = ?').get(GUILD_ID);
console.log(`Before: ${before.c}`);

insertMany(TARGET_COUNT);

const after = db.prepare('SELECT COUNT(*) as c FROM honeypot_events WHERE guild_id = ?').get(GUILD_ID);
console.log(`After: ${after.c}`);
