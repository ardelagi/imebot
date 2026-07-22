const {
  MessageFlags,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ContainerBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
} = require('discord.js');

const path = require('path');
const fs   = require('fs');

// ========================= CONSTANTS =========================

const MESSAGES_DIR = path.join(__dirname);

const BUTTON_STYLES = {
  Primary  : ButtonStyle.Primary,
  Secondary: ButtonStyle.Secondary,
  Success  : ButtonStyle.Success,
  Danger   : ButtonStyle.Danger,
  Link     : ButtonStyle.Link,
};

const SEPARATOR_SPACING = {
  Small: SeparatorSpacingSize.Small,
  Large: SeparatorSpacingSize.Large,
};

// ========================= MULTI-FILE CACHE =========================

const _fileCache  = new Map(); 
const _keyIndex   = new Map();
let   _discovered = false;

function _discoverFiles() {
  if (_discovered) return;
  _discovered = true;

  const entries = fs.readdirSync(MESSAGES_DIR, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const folderPath = path.join(MESSAGES_DIR, entry.name);

    let jsonFiles;
    try {
      jsonFiles = fs.readdirSync(folderPath).filter(f => f.endsWith('.json'));
    } catch {
      continue;
    }

    for (const file of jsonFiles) {
      const filePath = path.join(folderPath, file);
      _loadFile(filePath);
    }
  }
}

function _loadFile(filePath) {
  try {
    const raw  = fs.readFileSync(filePath, 'utf-8');
    const data = JSON.parse(raw);
    _fileCache.set(filePath, data);

    for (const key of Object.keys(data)) {
      _keyIndex.set(key, filePath);
    }

    _watchFile(filePath);
  } catch (err) {
    console.error(`[genericBuilder] Gagal load ${filePath}: ${err.message}`);
  }
}

const _watchers = new Map();
function _watchFile(filePath) {
  if (_watchers.has(filePath)) return;
  try {
    const w = fs.watch(filePath, { persistent: false }, (eventType) => {
      if (eventType === 'change') {
        console.log(`[genericBuilder] ${path.basename(filePath)} changed, reloading...`);
        const old = _fileCache.get(filePath);
        if (old) {
          for (const key of Object.keys(old)) {
            _keyIndex.delete(key);
          }
        }
        _loadFile(filePath);
      }
    });
    if (w.unref) w.unref();
    _watchers.set(filePath, w);
  } catch {
    _watchers.set(filePath, null);
  }
}

function invalidateCache(key) {
  const filePath = _keyIndex.get(key);
  if (!filePath) return;
  const old = _fileCache.get(filePath);
  if (old) {
    for (const k of Object.keys(old)) _keyIndex.delete(k);
  }
  _loadFile(filePath);
}

function invalidateAll() {
  _fileCache.clear();
  _keyIndex.clear();
  _discovered = false;
  _discoverFiles();
}

function _getEntry(key) {
  if (!_discovered) _discoverFiles();
  const filePath = _keyIndex.get(key);
  if (!filePath) return null;
  const data = _fileCache.get(filePath);
  return data?.[key] ?? null;
}


/**
 * @param {string} key
 */
function _getMenuFilesForKey(key) {
  const contentFilePath = _keyIndex.get(key);
  if (!contentFilePath) return [];
  const folder    = path.dirname(contentFilePath);
  const menuPath  = path.join(folder, 'menu.json');
  return fs.existsSync(menuPath) ? [menuPath] : [];
}

/**
 * @param {string} key
 * @param {string} messageId
 */
function applyMenuLink(key, messageId) {
  const menuFiles = _getMenuFilesForKey(key);
  for (const menuPath of menuFiles) {
    try {
      const raw     = fs.readFileSync(menuPath, 'utf-8');
      const updated = raw.replaceAll(`MSGID_${key}`, messageId);
      if (updated === raw) continue;

      fs.writeFileSync(menuPath, updated, 'utf-8');
      console.log(`[genericBuilder] Menu link updated: MSGID_${key} → ${messageId} di ${path.basename(menuPath)}`);

      const old = _fileCache.get(menuPath);
      if (old) {
        for (const k of Object.keys(old)) _keyIndex.delete(k);
      }
      _loadFile(menuPath);
    } catch (err) {
      console.error(`[genericBuilder] Gagal update menu ${menuPath}: ${err.message}`);
    }
  }
}

/**
 * @param {string} folderName
 * @returns {string[]} Array placeholder yang belum terganti
 */
function getPendingMenuLinks(folderName) {
  const menuPath = path.join(MESSAGES_DIR, folderName, 'menu.json');
  if (!fs.existsSync(menuPath)) return [];
  try {
    const raw     = fs.readFileSync(menuPath, 'utf-8');
    const matches = [...raw.matchAll(/MSGID_[\w-]+/g)].map(m => m[0]);
    return [...new Set(matches)];
  } catch {
    return [];
  }
}

// ========================= MAIN BUILDER =========================

/**
 * @param {string} key
 * @returns {{ flags: number, components: Array, files?: Array }}
 */
function buildFromContent(key) {
  const entry = _getEntry(key);
  if (!entry) {
    throw new Error(`[genericBuilder] Key "${key}" tidak ditemukan di semua file JSON.`);
  }

  const container = new ContainerBuilder();
  const files     = [];
  const sections  = entry.sections || [];

  for (let i = 0; i < sections.length; i++) {
    const section  = sections[i];
    const prevSep  = sections[i - 1]?.separator;

    if (i > 0 && prevSep) {
      container.addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(prevSep.divider ?? true)
          .setSpacing(SEPARATOR_SPACING[prevSep.spacing] ?? SeparatorSpacingSize.Small)
      );
    }

    if (section.text) {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(section.text)
      );
    }

    if (section.type === 'media' && Array.isArray(section.items) && section.items.length > 0) {
      const gallery = new MediaGalleryBuilder();
      for (const item of section.items) {
        let finalUrl = item.url;
        if (finalUrl?.startsWith('assets/')) {
          const fileName = path.basename(finalUrl);
          files.push({ attachment: path.resolve(process.cwd(), finalUrl), name: fileName });
          finalUrl = `attachment://${fileName}`;
        }
        const galleryItem = new MediaGalleryItemBuilder().setURL(finalUrl);
        if (item.caption) galleryItem.setDescription(item.caption);
        gallery.addItems(galleryItem);
      }
      container.addMediaGalleryComponents(gallery);
    }
  }

  if (entry.separator && entry.buttons?.length > 0) {
    container.addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(entry.separator.divider ?? true)
        .setSpacing(SEPARATOR_SPACING[entry.separator.spacing] ?? SeparatorSpacingSize.Small)
    );
  }

  const components = [container];

  if (entry.buttons?.length > 0) {
    const row = new ActionRowBuilder();
    for (const btn of entry.buttons) {
      const button = new ButtonBuilder()
        .setLabel(btn.label)
        .setStyle(BUTTON_STYLES[btn.style] ?? ButtonStyle.Secondary);

      if (btn.style === 'Link' && btn.url) {
        button.setURL(btn.url);
      } else {
        button.setCustomId(btn.customId);
      }

      if (btn.emoji)    button.setEmoji({ name: btn.emoji });
      if (btn.disabled) button.setDisabled(true);

      row.addComponents(button);
    }
    components.push(row);
  }

  return { flags: MessageFlags.IsComponentsV2, components, files };
}

// ========================= REGISTRY HELPERS =========================

/**
 * @returns {string[]}
 */
function getAllKeys() {
  if (!_discovered) _discoverFiles();
  return [..._keyIndex.keys()];
}

/**
 * @param {string} key
 * @returns {string|null}
 */
function getChannelId(key) {
  const entry = _getEntry(key);
  return entry?.channel ?? null;
}

/**
 * @param {string} folderName
 * @returns {string[]}
 */
function getKeysByFolder(folderName) {
  if (!_discovered) _discoverFiles();
  const folderPath = path.join(MESSAGES_DIR, folderName);
  const result     = [];
  for (const [key, filePath] of _keyIndex.entries()) {
    if (filePath.startsWith(folderPath + path.sep)) {
      result.push(key);
    }
  }
  return result;
}

/**
 * @returns {string[]}
 */
function getFolders() {
  if (!_discovered) _discoverFiles();
  const folders = new Set();
  for (const filePath of _keyIndex.values()) {
    const rel = path.relative(MESSAGES_DIR, path.dirname(filePath));
    if (rel) folders.add(rel);
  }
  return [...folders];
}

/**
 * @param {string} key
 * @returns {boolean}
 */
function isMenuKey(key) {
  if (!_discovered) _discoverFiles();
  const filePath = _keyIndex.get(key);
  if (!filePath) return false;
  return path.basename(filePath) === 'menu.json';
}

module.exports = {
  buildFromContent,
  getAllKeys,
  getChannelId,
  getKeysByFolder,
  getFolders,
  isMenuKey,
  applyMenuLink,
  getPendingMenuLinks,
  invalidateCache,
  invalidateAll,
};
