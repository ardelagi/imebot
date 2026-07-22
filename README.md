# Discord.js v14 – Auto-Spawn Messages with SQLite

Bot Discord otomatis yang men-spawn atau mengedit pesan ke channel yang dikonfigurasi saat bot menyala. Tidak menggunakan slash command — konten pesan dikelola secara terpusat melalui `content.json` dan dirender sebagai _Discord Components V2_, disokong oleh database SQLite untuk pelacakan pesan.

---

## 📁 Struktur Project

```
📦 discord-bot
┣ 📂 assets
┃ ┗ 📸 [File Gambar Lokal]  # Gambar yang dipanggil di content.json
┣ 📂 data
┃ ┗ 📜 bot.db               # Database SQLite (auto-generated)
┣ 📂 src
┃ ┣ 📂 config
┃ ┃ ┗ 📜 config.json        # Konfigurasi: channel ID untuk panel khusus
┃ ┣ 📂 database
┃ ┃ ┗ 📜 db.js              # SQLite setup + helper functions
┃ ┣ 📂 events
┃ ┃ ┗ 📂 client
┃ ┃   ┣ 📜 interactionCreate.js  # Handler button
┃ ┃   ┗ 📜 ready.js              # Auto-spawn saat bot ready
┃ ┣ 📂 messages
┃ ┃ ┣ 📜 content.json       # Pusat konfigurasi seluruh isi pesan teks/media
┃ ┃ ┣ 📜 genericBuilder.js  # Parser otomatis content.json -> Components V2
┃ ┃ ┗ 📜 announcement-panel.js # Builder mandiri (Panel interaktif)
┃ ┣ 📂 utils
┃ ┃ ┗ 📜 spawnManager.js    # Logic spawn/edit message
┃ ┗ 📜 index.js
┣ 📜 .env
┗ 📜 package.json
```

---

## ⚙️ Konfigurasi

### 1. File `.env`
```env
TOKEN=BOT_TOKEN_KAMU_DISINI
```

### 2. Konfigurasi Konten Pesan (`src/messages/content.json`)
Sistem ini menggunakan satu file utama, `content.json`, untuk mengatur isi Markdown, gambar, garis batas, hingga ID Channel masing-masing pesan.
```json
{
  "faq": {
    "channel": "ID_CHANNEL_FAQ_DISINI",
    "sections": [
      {
        "text": "## ❓ FREQUENTLY ASKED QUESTIONS"
      }
    ]
  }
}
```

---

## 🚀 Cara Pakai

```bash
# Install dependencies
npm install

# Jalankan bot
npm start
```

---

## ⚡ Cara Kerja

1. Bot menyala → event `clientReady` terpicu di `ready.js`.
2. Bot membaca array `MESSAGE_REGISTRY`.
3. Menggunakan fungsi `buildFromContent("key")`, bot membaca `content.json` untuk mendapat susunan teks/gambar aslinya beserta ID Channel-nya.
4. Bot mengecek database SQLite:
   - **Message sudah ada?** → **EDIT** message yang sudah ada sebelumnya.
   - **Message belum ada / sudah dihapus / beda channel?** → **SPAWN** message baru dan simpan ID ke DB.
5. Semua message ID disimpan permanen di `data/bot.db` agar bisa diedit otomatis ketika ada pembaruan teks.

---

## ➕ Cara Cepat Menambah Pesan Baru

Dibandingkan versi lama yang mewajibkan pembuatan file Javascript custom, versi terbaru ini memanfaatkan sistem JSON Builder.

1. Buka `src/messages/content.json` dan tambahkan Objek baru.
   ```json
   "peraturan": {
     "channel": "123456789012345678",
     "sections": [
       { "text": "## 📖 Peraturan Server\n1. Dilarang Toxicity" }
     ]
   }
   ```
2. Daftarkan di `src/events/client/ready.js`:
   ```js
   const { buildFromContent, getChannelId } = require('../../messages/genericBuilder');

   const MESSAGE_REGISTRY = [
     { key: 'peraturan', channelId: getChannelId('peraturan'), builder: () => buildFromContent('peraturan') }
   ];
   ```
3. **Restart bot**. Pesan akan otomatis ter-spawn. 
   Baca detail konfigurasi JSON-nya di `DOCUMENTATION.md`.

---

## 🗄️ Database SQLite

Tabel `spawned_messages`:

| Kolom        | Tipe | Keterangan                     |
|-------------|------|--------------------------------|
| `key`        | TEXT | Identifier pesan (primary key) |
| `channel_id` | TEXT | ID channel Discord             |
| `message_id` | TEXT | ID message Discord             |
| `updated_at` | TEXT | Waktu terakhir diupdate        |

---

## ⚖️ License

ISC License – bebas digunakan dan dimodifikasi.
