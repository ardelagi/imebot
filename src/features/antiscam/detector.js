// src/features/antiscam/detector.js
// Deteksi spam lintas channel. Logika murni (tanpa Discord API) supaya mudah diuji.
// Ide dasarnya dari shatindle/discord-scam-terminator (MIT), ditulis ulang untuk imebot.

const BURST_WINDOW_MS  = 10 * 1000; // ledakan gambar: 4+ lampiran di 2+ channel
const BURST_IMAGES     = 4;
const MIN_TEXT_LENGTH  = 40;        // teks pendek tanpa link/lampiran ("halo") diabaikan
const HISTORY_LIMIT    = 20;        // per user

const URL_PATTERN = /(?:https?:\/\/|\bdiscord\.gg\/)[^\s<>)\]|]+/gi;

const normalize = (text) => String(text ?? '')
  .normalize('NFKC')
  .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

/** True kalau link ke domain yang diizinkan atau ke pesan di server sendiri. */
function isSafeLink(raw, { guildId, allowedDomains }) {
  let url;
  try {
    url = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  if (allowedDomains.some((domain) => host === domain || host.endsWith(`.${domain}`))) return true;
  return /^(?:(?:ptb|canary)\.)?discord\.com$/.test(host) && url.pathname.startsWith(`/channels/${guildId}/`);
}

const hasExternalLink = (content, options) =>
  (String(content ?? '').match(URL_PATTERN) ?? []).some((raw) => !isSafeLink(raw, options));

/**
 * Ubah pesan jadi sidik jari. `fingerprint` null = tidak layak dibandingkan.
 * Nama file tidak dipakai karena bot scam mudah menggantinya.
 */
function describe({ content, attachments = [], mentionsEveryone = false }, options) {
  const text     = normalize(content);
  const files    = attachments.map((a) => `${a.size}:${a.width ?? 0}x${a.height ?? 0}`).sort();
  const link     = hasExternalLink(content, options);
  const mention  = mentionsEveryone || /@(everyone|here)\b/.test(text);
  // Link aman (GIF, link server sendiri) tidak dihitung sebagai panjang teks.
  const prose    = String(content ?? '').replace(URL_PATTERN, (raw) => (isSafeLink(raw, options) ? '' : raw));
  const eligible = files.length > 0 || link || mention || normalize(prose).length >= MIN_TEXT_LENGTH;

  return {
    fingerprint: eligible ? `${text}|${files.join(',')}` : null,
    files: files.length,
    risky: link || mention,
  };
}

function createDetector() {
  const history = new Map(); // userId -> entry[]

  /**
   * @param {string} userId
   * @param {object} entry { channelId, at, fingerprint, files, risky, ...bebas }
   * @param {{windowMs:number, minChannels:number}} options
   * @returns {null | {level:'alert'|'action', reason:string, matches:object[]}}
   */
  function track(userId, entry, { windowMs, minChannels }) {
    const keep = Math.max(windowMs, BURST_WINDOW_MS);
    const list = (history.get(userId) ?? []).filter((e) => entry.at - e.at <= keep);
    list.push(entry);
    if (list.length > HISTORY_LIMIT) list.shift();
    history.set(userId, list);

    const channels = (items) => new Set(items.map((e) => e.channelId)).size;

    if (entry.files >= BURST_IMAGES) {
      const burst = list.filter((e) => e.files >= BURST_IMAGES && entry.at - e.at <= BURST_WINDOW_MS);
      if (channels(burst) >= 2) {
        return { level: 'action', reason: `${BURST_IMAGES}+ lampiran di ${channels(burst)} channel`, matches: burst };
      }
    }

    if (!entry.fingerprint) return null;

    const same  = list.filter((e) => e.fingerprint === entry.fingerprint && entry.at - e.at <= windowMs);
    const count = channels(same);
    if (count >= minChannels) return { level: 'action', reason: `pesan sama di ${count} channel`, matches: same };
    if (count >= 2 && entry.risky) {
      return { level: 'alert', reason: `pesan berisi link/mention sama di ${count} channel`, matches: same };
    }
    return null;
  }

  const forget = (userId) => history.delete(userId);

  function prune(now, maxAgeMs) {
    for (const [userId, list] of history) {
      if (now - list[list.length - 1].at > maxAgeMs) history.delete(userId);
    }
  }

  return { track, forget, prune };
}

module.exports = { createDetector, describe, hasExternalLink };
