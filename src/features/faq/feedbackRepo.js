// Log jawaban FAQ + feedback tombol. Dipakai bot dan panel web.

const { db } = require('./schema');

const KEEP_DAYS = 90;

db.exec(`
  CREATE TABLE IF NOT EXISTS faq_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    source     TEXT NOT NULL,  -- 'auto' | 'command'
    command    TEXT NOT NULL,
    keyword    TEXT,
    channel_id TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    content    TEXT,
    helpful    INTEGER,        -- NULL belum dinilai, 1 ya, 0 tidak
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`);

const purge = () => db.prepare("DELETE FROM faq_log WHERE created_at < datetime('now', 'localtime', ?)")
  .run(`-${KEEP_DAYS} days`);
purge();
setInterval(purge, 24 * 60 * 60 * 1000).unref();

function add({ source, command, keyword = null, channelId, userId, content = '' }) {
  return db.prepare('INSERT INTO faq_log (source, command, keyword, channel_id, user_id, content) VALUES (?, ?, ?, ?, ?, ?)')
    .run(source, command, keyword, channelId, userId, content.slice(0, 500)).lastInsertRowid;
}

const get    = (id) => db.prepare('SELECT * FROM faq_log WHERE id = ?').get(id);
const remove = (id) => db.prepare('DELETE FROM faq_log WHERE id = ?').run(id);
const rate   = (id, helpful) => db.prepare('UPDATE faq_log SET helpful = ? WHERE id = ?').run(helpful ? 1 : 0, id);

const COUNTS = 'COUNT(*) AS total, COALESCE(SUM(helpful = 1), 0) AS yes, COALESCE(SUM(helpful = 0), 0) AS no';

function summary() {
  return {
    days: KEEP_DAYS,
    commands: db.prepare(`SELECT source, command, ${COUNTS} FROM faq_log GROUP BY source, command ORDER BY no DESC, total DESC`).all(),
    keywords: db.prepare(`SELECT command, keyword, ${COUNTS} FROM faq_log WHERE source = 'auto' GROUP BY command, keyword ORDER BY no DESC, total DESC`).all(),
    unhelpful: db.prepare('SELECT * FROM faq_log WHERE helpful = 0 ORDER BY id DESC LIMIT 50').all(),
  };
}

module.exports = { add, get, remove, rate, summary };
