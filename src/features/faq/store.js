// src/features/faq/store.js
// Cache file JSON dengan auto-invalidate saat file berubah di disk.
//
//   const store = createJsonStore(path, { label: 'commands.json', fallback: {} });
//   store.load();        // isi file (di-cache); fallback kalau gagal dibaca
//   store.invalidate();  // paksa baca ulang di load() berikutnya

const fs     = require('fs');
const path   = require('path');
const colors = require('colors');

function createJsonStore(filePath, { label = path.basename(filePath), fallback = null, transform = (d) => d } = {}) {
  let cached   = null;
  let watcher  = null;

  function startWatcher() {
    if (watcher) return;
    try {
      watcher = fs.watch(filePath, { persistent: false }, (eventType) => {
        if (eventType === 'change') {
          cached = null;
          console.log(`[faq] ${label} changed, cache invalidated.`);
        }
      });
      if (watcher.unref) watcher.unref();
    } catch {
      watcher = 'unsupported';
    }
  }

  function load() {
    if (cached !== null) return cached;
    try {
      cached = transform(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
      startWatcher();
      return cached;
    } catch (err) {
      console.log(colors.red(`[faq] Failed to load ${label}: ${err.message}`));
      return fallback;
    }
  }

  function invalidate() {
    cached = null;
  }

  return { load, invalidate, path: filePath };
}

module.exports = { createJsonStore };
