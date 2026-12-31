# IME Bot

Bot Discord untuk komunitas **IME Roleplay** (FiveM). Dibuat dengan Discord.js v14, pesan memakai Components V2, data disimpan di SQLite (Redis opsional untuk cache).

## Fitur

| Fitur | Isi |
|---|---|
| **Auto-spawn pesan** | Pesan statis (rules, FAQ, kamus, dll.) diedit dari panel web (menu **Pesan**) dan disimpan di SQLite. Perubahan otomatis diterapkan bot dalam beberapa detik, tanpa restart. |
| **FAQ** | Prefix command (`.mt`, `.donate`, dll.) + auto-reply berbasis kata kunci. Dikelola lewat panel web. |
| **Feedback FAQ** | Jawaban command dan auto reply diberi tombol *Membantu / Tidak membantu*; yang tidak terbantu diarahkan ke channel tiket (`ticket.channelId`). Statistik ada di panel web menu **Feedback**, log disimpan 90 hari. Hanya di server `guildId`. |
| **Direktori** | Daftar instansi, bisnis, dan gang dengan logo. Dikelola lewat panel tombol di Discord. |
| **Honeypot** | Channel jebakan untuk spam bot: DM, ban/softban, log, dan counter. Diatur per server lewat `/honeypot`; semua log masuk ke `log_channel` yang di-set di server pusat (`guildId`). Staff (Manage Messages) dan role pengecualian tidak ditindak. |
| **Announcement** | Jadwal pengumuman maintenance/restart otomatis. Kirim manual (maintenance, restart, server up) dan atur jadwal lewat panel web. |
| **Server monitor** | Panel status server (CPU, RAM, disk, network) yang diperbarui berkala. |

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
│  ├─ announcement/      announcer, schedule, messages, cleanup, repo
│  ├─ automod/           handler, repo
│  ├─ serverMonitor/     monitor, loop
│  └─ faq/               prefixCommand, autoReply, help, schema, repo, ruleRepo, match, store, data/*.json
├─ slashCommands/admin/  command umum (say, honeypot)
├─ messages/             isi awal auto-spawn (JSON per folder, hanya dibaca sekali)
└─ utils/                ui.js, spawnManager, redisClient, eventCounter
web/                     panel web (proses terpisah dari bot)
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

**Prefix command FAQ.** Kelola lewat panel web. Data disimpan di SQLite (`data/bot.db`) dan langsung berlaku tanpa restart. `data/commands.json` hanya diimpor sekali saat pertama jalan, jadi mengeditnya setelah itu tidak berpengaruh. Aturan auto reply juga diatur di panel; `data/autoReplies.json` hanya diimpor sekali.

**Fitur baru.** Buat folder `src/features/<fitur>/`. Kalau butuh tabel sendiri, buat `repo.js` yang memakai `db` dari `database/db.js` dan membuat tabelnya sendiri dengan `CREATE TABLE IF NOT EXISTS`.

**Helper pesan V2.** Gunakan `utils/ui.js`: `ui.message(text)`, `ui.ephemeral(text)`, dan `ui.respond(interaction, text)`.

## Panel web

Kelola prefix command, kirim pengumuman manual, dan aturan auto reply (dengan tes kalimat) lewat browser, plus riwayat perubahan yang bisa dipulihkan. Panel juga mengelola jadwal pengumuman dan pengaturan automod. Login memakai Discord, hanya untuk role di `web.adminRoleIds` (`config.json`) pada server `guildId`.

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

## Pesan auto-spawn

Pesan statis (rules, FAQ, kamus, keybind, dll.) dikelola dari panel web di menu **Pesan**: tambah, edit, hapus, geser urutan bagian, preview, riwayat, dan pulihkan. Bot memeriksa perubahan tiap ±5 detik lalu mengirim atau mengedit pesan di Discord. Tidak ada `/reload` dan tidak perlu restart.

- Satu pesan = satu `key`, satu channel, dan beberapa bagian: teks Markdown, galeri gambar (`assets/nama.png` atau link https), dan pemisah.
- Status tiap pesan tampil di daftar: Terkirim, Menunggu bot, atau Gagal (beserta alasannya). Pesan yang gagal tidak dicoba ulang otomatis; pakai tombol **Terapkan ulang**.
- Menghapus pesan di panel juga menghapusnya dari Discord.
- Link ke pesan lain: tulis `MSGID_<key>` di bagian ID pesan. Diisi otomatis setelah pesan itu terkirim, dan pesan yang memuatnya ikut diperbarui.
- Folder `src/messages/<folder>/*.json` hanya dipakai sebagai isi awal, diimpor **sekali** saat database pertama dibuat. Mengubah file itu setelahnya tidak berpengaruh.
- Batas Discord: total teks 4000 karakter dan 40 komponen per pesan. Panel menolak kalau terlampaui.

## Panel Server Up

- Bot memasang tombol **UP** sendiri di `announcement.serverUp.panelChannelId` saat menyala (`.serverup` memasang tombol tambahan di channel mana pun). Sekali tekan, pengumuman Server Up langsung terkirim tanpa konfirmasi (jeda 60 detik).
- Hanya role di `announcement.serverUp.roleId` yang bisa memasang dan menekannya.
- Channel tujuan dan ping `@everyone` diatur di `announcement.serverUp` (`config.json`).

## Direktori

- Ketik `.direktori` di channel admin untuk memasang panel. Hanya role di `web.adminRoleIds` yang bisa memakainya.
- Channel tujuan tiap kategori diatur di `config.json` (`directory.channels`).
- Tidak ada yang dikirim sebelum admin menekan **Terbitkan**. Setelah itu perubahan diterapkan otomatis.
- Logo: PNG bebas rasio, maksimal 10 MB, otomatis dikecilkan (maksimal 512×512, sisi yang kurang dibuat transparan). Tiap entri bisa punya 3 logo tambahan. Diunggah lewat form panel (disimpan di `data/logos/`, sertakan folder ini saat backup).
- Bot membagi maksimal 7 entri per pesan. Kalau urutan tidak bisa dijaga dengan mengedit, semua pesan di channel itu dihapus lalu dikirim ulang.
- Command `.instansi`, `.bisnis`, `.gang` dibuat sekali dan bisa diubah di panel web menu Command.

## Lisensi

ISC
