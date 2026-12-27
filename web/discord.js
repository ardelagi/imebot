// web/discord.js
// Panggilan ke Discord API: login OAuth2 dan cek role admin.
const API = 'https://discord.com/api/v10';

const fs   = require('fs');
const path = require('path');

const ASSETS_DIR = path.join(__dirname, '../assets');

function createDiscord({ clientId, clientSecret, botToken, guildId, adminRoleIds, redirectUri, fetch = globalThis.fetch }) {
  async function request(url, options, timeout = 10_000) {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
    if (!res.ok) {
      const err = new Error(`Discord API ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  const cache = new Map();

  /** { id: nama } untuk tampilan. Kalau gagal, panel cukup menampilkan ID. */
  async function names(resource, id = guildId) {
    const key = `${id}/${resource}`;
    const hit = cache.get(key);
    if (hit?.expires > Date.now()) return hit.names;
    try {
      const list = await request(`${API}/guilds/${id}/${resource}`, {
        headers: { Authorization: `Bot ${botToken}` },
      });
      const result = Object.fromEntries(list.map((item) => [item.id, item.name]));
      cache.set(key, { names: result, expires: Date.now() + 5 * 60_000 });
      return result;
    } catch (err) {
      console.error(`[WEB] Gagal mengambil daftar ${resource}:`, err.message);
      return hit?.names ?? {};
    }
  }

  return {
    channelNames: (id) => names('channels', id),

    /** { id: nama } semua server yang dimasuki bot. */
    async guildNames() {
      try {
        const list = await request(`${API}/users/@me/guilds`, { headers: { Authorization: `Bot ${botToken}` } });
        return Object.fromEntries(list.map((g) => [g.id, g.name]));
      } catch (err) {
        console.error('[WEB] Gagal mengambil daftar server:', err.message);
        return {};
      }
    },

    /** Kirim pesan (opsional dengan GIF dari folder assets) sebagai bot. */
    async sendMessage(channelId, { content, gif }) {
      const form = new FormData();
      form.append('payload_json', JSON.stringify({ content, allowed_mentions: { parse: ['everyone'] } }));

      const file = gif && path.join(ASSETS_DIR, gif);
      if (file && fs.existsSync(file)) {
        form.append('files[0]', new Blob([fs.readFileSync(file)]), gif);
      } else if (gif) {
        console.warn(`[WEB] assets/${gif} tidak ditemukan, kirim tanpa gambar.`);
      }

      return request(`${API}/channels/${channelId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bot ${botToken}` },
        body: form,
      }, 60_000);
    },
    roleNames:    (id) => names('roles', id),

    authorizeUrl(state) {
      const query = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'identify',
        state,
      });
      return `https://discord.com/oauth2/authorize?${query}`;
    },

    /** Tukar kode OAuth2 dengan data user yang login. */
    async fetchUser(code) {
      const token = await request(`${API}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
        }),
      });
      return request(`${API}/users/@me`, { headers: { Authorization: `Bearer ${token.access_token}` } });
    },

    /** Role diambil memakai bot token, jadi selalu sesuai kondisi server saat ini. */
    async isAdmin(userId) {
      try {
        const member = await request(`${API}/guilds/${guildId}/members/${userId}`, {
          headers: { Authorization: `Bot ${botToken}` },
        });
        return member.roles.some((id) => adminRoleIds.includes(id));
      } catch (err) {
        if (err.status === 404) return false; // bukan member server
        throw err;
      }
    },
  };
}

module.exports = { createDiscord };
