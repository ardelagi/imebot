# 📖 Panduan Membuat Pesan Auto-Spawn Baru

Panduan ini mengatur standar cara menambahkan pesan bacaan statis atau informasi dinamis yang akan otomatis di-spawn dan diedit ke channel Discord saat bot menyala, menggunakan **Components V2** via iterasi `content.json`.

---

## 📋 Alur Kerja Sistem

Aplikasi ini menggunakan skema pelacakan SQLite. Ketika bot baru direstart:
1. `ready.js` membaca `MESSAGE_REGISTRY`.
2. Generator `genericBuilder.js` menterjemahkan data dari `content.json` ke dalam format *Components V2*.
3. Sistem mendeteksi `data/bot.db`:
    * Pesan dengan Key A sudah ada di DB ──► Eksekusi **EDIT** (*Silently updated* tanpa ping ualng).
    * Pesan dengan Key A belum ada ──► Eksekusi **SPAWN** (*Kirim sebagai pesan baru* dan catat ID-nya).

---

## 🚀 Langkah Menambah Pesan Standar (Via JSON)

Dibanding membuat file Javascript kompleks per bacaan, disarankan mengatur isi pesan di `src/messages/content.json` agar lebih bersih dan rapi.

### Langkah 1 — Daftarkan Konten di `content.json`
Buka `src/messages/content.json` dan buat Key Objek baru (contohnya `"aturan_baru"`):

```json
{
  "aturan_baru": {
    "channel": "ID_CHANNEL_DISINI",
    "sections": [
      {
        "text": "## 📜 Aturan Utama\nJangan resek di dalam server, patuhi admin!"
      },
      {
        "separator": { "divider": true, "spacing": "Small" }
      },
      {
        "type": "media",
        "items": [
          { "url": "assets/poster.png", "caption": "Poster Aturan" }
        ]
      }
    ]
  }
}
```

* **`channel`**: ID Channel tempat pesan ini dikirim.
* **`sections.text`**: Konten Markdown teks pesan. 
* **`sections.separator`**: Objek garis batas (Divider).
* **`sections.type="media"`**: Konfigurasi peletakan gambar. Masukkan link awalan `assets/` untuk menarik file lokal di dalam project ke galeri bot.

### Langkah 2 — Daftarkan ke `ready.js`
1. Buka file `src/events/client/ready.js`.
2. Masukkan Key JSON tadi ke dalam target rentang `MESSAGE_REGISTRY` menggunakan fungsi `buildFromContent`.

```javascript
const { buildFromContent, getChannelId } = require('../../messages/genericBuilder');

const MESSAGE_REGISTRY = [
  { key: 'faq', channelId: getChannelId('faq'), builder: () => buildFromContent('faq') },
  // Tambahkan baris ini di bagian bawah:
  { key: 'aturan_baru', channelId: getChannelId('aturan_baru'), builder: () => buildFromContent('aturan_baru') }
];
```

### Langkah 3 — Restart Bot
```bash
npm start
```
Bot akan secara instan membaca perubahan JSON, menerjemahkannya ke Components, dan mendistribusikannya ke Channel! 

*(Tips: Jika suatu saat kamu ingin mengganti isi pesan teksnya, cukup ubah teksnya di `content.json` lalu restart kembali botnya. Pesannya di Discord akan berubah seketika tanpa perlu menghapus manual)*

---

## 🛠️ Pesan Lanjutan / Panel Kustom (Hardcoded JS)

Jika JSON dinilai kurang leluasa (contoh: Butuh Panel Tombol Interaktif kompleks, looping realtime, Dropdown Select), kamu masih bisa membuat custom builder berbasis script.

### 1. Buat File Builder
Buat file `src/messages/tiket-panel.js`:
```js
const { MessageFlags, TextDisplayBuilder, ContainerBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } = require('discord.js');

function buildTiket() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('## 🎫 Buka Tiket Bantuan'));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('btn_open_ticket').setLabel('Buka Tiket').setStyle(ButtonStyle.Primary)
  );

  return { flags: MessageFlags.IsComponentsV2, components: [container, row] };
}
module.exports = { buildTiket };
```

### 2. Registrasi di `ready.js`
Atur ID Channel langsung di file `ready.js` secara mandiri:
```javascript
const { buildTiket } = require('../../messages/tiket-panel');

const MESSAGE_REGISTRY = [
  { key: 'panel-tiket', channelId: '123456789012345678', builder: buildTiket }
]
```

### 3. Hendel Aksinya
Gunakan `src/events/client/interactionCreate.js` untuk mengeksekusi `customId` spesifik jika panelnya di-klik oleh Player. 

---

## 🧩 Referensi Elemen JSON & Components V2

Pada V2, komponen Discord berjalan di dalam _ContainerBuilder_ sebagai kanvas utama alih-alih `embeds`.

| Atribut JSON      | Penjelasan Component V2                       | Tampilan UI                              |
|-------------------|-----------------------------------------------|------------------------------------------|
| `"text"`          | `TextDisplayBuilder`                          | Teks statis standard (Markdown)          |
| `"separator"`     | `SeparatorBuilder`                            | Garis batas / Divider bawah teks         |
| `"media"`         | `MediaGalleryBuilder`                         | Galeri Carousel dari gambar/gif tertentu |
| `"buttons"`       | `ButtonBuilder` + `ActionRowBuilder`          | Barisan tombol Call-to-action            |

**Catatan Khusus Gambar**:
Fungsi Generic JSON milik bot ini telah dirombak untuk mendukung otomatisasi attachment file lokal jika file terhubung lewat direktori _assets_. Cukup ketik `"url": "assets/namafile.png"` di blok objek media dalam file `content.json` dan bot otomatis menanganinya lewat HTTP attachment Discord.
