# IME Bot

Bot Discord untuk komunitas **IME Roleplay** (FiveM). Dibuat dengan Discord.js v14, pesan memakai Components V2, data disimpan di SQLite (Redis opsional untuk cache).

## Fitur

| Fitur | Isi |
|---|---|
| **Auto-spawn pesan** | Pesan statis (rules, FAQ, kamus, dll.) dikelola dari `src/messages/content.json`, otomatis dikirim atau diedit saat bot menyala. `/reload` memperbarui tanpa restart. |
| **FAQ** | Prefix command (`.mt`, `.donate`, dll.) + auto-reply berbasis kata kunci. Dikelola lewat `/prefix` atau panel web. |
| **Honeypot** | Channel jebakan untuk spam bot: DM, ban/softban, log, dan counter. Diatur lewat `/honeypot`. |
| **Announcement** | Jadwal pengumuman maintenance/restart otomatis, tombol Server Up, panel manual untuk staff. |
| **Server monitor** | Panel status server (CPU, RAM, disk, network) yang diperbarui berkala. `/serverup`, `/stats`. |
| **Developer tools** | `/dev info` dan `/dev cache` untuk diagnostik runtime (khusus developer di `config.json`). |

## Struktur

```
src/
├─ index.js              entry point (client + handler)
├─ zar.js                entry point sharding (ClusterManager)
├─ config/               config.json + index.js (gabungan config.json & .env)
├─ database/db.js        koneksi SQLite + tabel umum (spawned_messages, event_stats)
├─ handlers/             loader: event, slash command, components
├─ events/client/        event Discord (messageCreate, interactionCreate, ready, ...)
├─ components/           handler tombol & modal, satu file per customId
│  ├─ buttons/
│  └─ modals/
├─ features/             satu folder per fitur (lihat di bawah)
│  ├─ honeypot/          command, handler, cache, messages, repo
│  ├─ announcement/      command, announcer, schedule, messages, panel, helpers, repo
│  ├─ automod/           handler, repo
│  ├─ serverMonitor/     monitor, loop
│  ├─ faq/               prefixCommand, autoReply, command, help, schema, repo, ruleRepo, match, store, data/*.json
│  └─ dev/               command, info, cache, helpers
├─ slashCommands/admin/  command umum (say, reload, stats)
├─ messages/             content.json + genericBuilder (auto-spawn pesan)
└─ utils/                ui.js, spawnManager, redisClient, eventCounter
web/                     panel web prefix command (proses terpisah dari bot)
```

Aturan sederhananya: kode yang hanya dipakai satu fitur ada di `features/<fitur>/`. Kode yang dipakai banyak fitur ada di `utils/`.

## Setup

```bash
npm install
cp .env.example .env     # isi TOKEN dan CLIENTID
npm start                # atau: pm2 start src/zar.js --name imebot
```

Variabel `.env`:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `TOKEN` | ✅ | Token bot |
| `CLIENTID` | ✅ | Application ID (untuk daftar slash command) |
| `PREFIX` |  | Prefix command, default `.` |
| `REDIS_URL` / `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` |  | Cache Redis. Tanpa Redis bot memakai cache lokal. |
| `MONITOR_PING` |  | Isi `true` untuk menampilkan ping di panel monitor |

ID channel, role, dan developer ada di `src/config/config.json`.

## Cara menambah sesuatu

**Tombol atau modal baru.** customId berbentuk `nama:argumen` diarahkan ke handler `nama`. Buat file di `src/components/buttons/` (atau `modals/`):

```js
module.exports = {
  customId: 'nama_tombol',            // string, atau array untuk beberapa id
  async execute(client, interaction) { /* ... */ },
};
```

Handler dimuat otomatis, tidak perlu mengubah `interactionCreate.js`.

**Slash command untuk sebuah fitur.** Buat `src/features/<fitur>/command.js` yang meng-export `{ data, execute }`. Command umum yang tidak terikat fitur taruh di `src/slashCommands/<kategori>/`.

**Prefix command FAQ.** Pakai `/prefix add` atau panel web. Data disimpan di SQLite (`data/bot.db`) dan langsung berlaku tanpa restart. `data/commands.json` hanya diimpor sekali saat pertama jalan, jadi mengeditnya setelah itu tidak berpengaruh. Aturan auto reply juga diatur di panel; `data/autoReplies.json` hanya diimpor sekali.

**Fitur baru.** Buat folder `src/features/<fitur>/`. Kalau butuh tabel sendiri, buat `repo.js` yang memakai `db` dari `database/db.js` dan membuat tabelnya sendiri dengan `CREATE TABLE IF NOT EXISTS`.

**Helper pesan V2.** Gunakan `utils/ui.js`: `ui.message(text)`, `ui.ephemeral(text)`, dan `ui.respond(interaction, text)`.

## Panel web

Kelola prefix command dan aturan auto reply (dengan tes kalimat) lewat browser, plus riwayat perubahan yang bisa dipulihkan. Panel juga mengelola jadwal pengumuman dan pengaturan automod. Login memakai Discord, hanya untuk role di `web.adminRoleIds` (`config.json`) pada server `guildId`.

1. Discord Developer Portal → aplikasi bot → **OAuth2**: salin Client Secret, tambahkan redirect `https://imebot.masardee.com/callback`.
2. Isi `DISCORD_CLIENT_SECRET` dan `WEB_BASE_URL` di `.env`.
3. Jalankan:

```bash
npm install
pm2 restart imebot
pm2 start web/server.js --name imebot-web
```

4. Arahkan DNS `imebot.masardee.com` ke VPS, lalu pasang reverse proxy Nginx:

```nginx
server {
    listen 80;
    server_name imebot.masardee.com;

    location / {
        proxy_pass http://127.0.0.1:3080;
        proxy_set_header Host $host;
    }
}
```

5. Aktifkan HTTPS: `certbot --nginx -d imebot.masardee.com`.

Sesi login disimpan di memori, jadi setelah web di-restart admin perlu login lagi.

## Pesan auto-spawn (`content.json`)

Tiap key di `src/messages/content.json` adalah satu pesan. Saat bot menyala, pesan dikirim ke `channel`-nya. Kalau sudah pernah dikirim (tercatat di tabel `spawned_messages`), pesannya diedit.

```json
"peraturan": {
  "channel": "123456789012345678",
  "sections": [
    { "text": "## 📖 Peraturan Server\n1. Dilarang toxic" },
    { "separator": { "divider": true, "spacing": "Small" } },
    { "type": "media", "items": [{ "url": "assets/poster.png", "caption": "Poster" }] }
  ]
}
```

| Atribut | Hasil |
|---|---|
| `text` | Teks Markdown (`TextDisplay`) |
| `separator` | Garis pemisah |
| `type: "media"` | Galeri gambar. URL `assets/...` dilampirkan dari folder lokal. |
| `buttons` | Baris tombol. `customId` harus punya handler di `src/components/buttons/`. |

Kalau isi `content.json` diubah, jalankan `/reload message <key>` atau `/reload all`, tanpa restart.

## Lisensi

ISC
