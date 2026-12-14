// src/features/faq/match.js
// Pencocokan kata kunci auto reply. Dipakai bot dan kotak tes di panel web,
// jadi hasil tes selalu sama dengan perilaku bot.

/** @param {string} text */
function normalizeText(text) {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsWord(content, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(content);
}

/** Semua kata dalam keyword harus ada di pesan (urutan bebas). */
function matchesKeyword(normalizedContent, keyword) {
  const tokens = normalizeText(keyword).split(' ').filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => containsWord(normalizedContent, token));
}

/** Aturan pertama yang aktif di channel tersebut dan cocok dengan pesan. */
function findRule(rules, text, channelId) {
  const content = normalizeText(text);
  for (const rule of rules) {
    if (!rule.channels.includes(channelId)) continue;
    const keyword = rule.keywords.find((kw) => matchesKeyword(content, kw));
    if (keyword !== undefined) return { rule, keyword };
  }
  return null;
}

module.exports = { normalizeText, matchesKeyword, findRule };
