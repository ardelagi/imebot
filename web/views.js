// web/views.js
// HTML dirender di server. Semua data lewat esc().

const esc = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function layout(body, { user, csrf } = {}) {
  const account = user ? `
    <form method="post" action="/logout" class="account">
      <input type="hidden" name="_csrf" value="${esc(csrf)}">
      <span>${esc(user)}</span>
      <button class="ghost">Keluar</button>
    </form>` : '';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>IME Bot Panel</title>
  <link rel="stylesheet" href="/style.css">
  <script src="/panel.js" defer></script>
</head>
<body>
  <header>
    <a href="/" class="brand">IME Bot Panel</a>
    ${user ? '<nav><a href="/">Command</a><a href="/autoreply">Auto reply</a><a href="/announce">Kirim pengumuman</a><a href="/schedules">Jadwal</a><a href="/automod">Automod</a><a href="/history">Riwayat</a></nav>' : ''}
    ${account}
  </header>
  <main>${body}</main>
</body>
</html>`;
}

const alert = (error, notice) =>
  error ? `<p class="alert error" role="alert">${esc(error)}</p>`
  : notice ? `<p class="alert ok" role="status">${esc(notice)}</p>`
  : '';

function login(error) {
  return layout(`
    <section class="login">
      <h1>Panel prefix command</h1>
      <p>Hanya admin IME Roleplay.</p>
      ${alert(error)}
      <a class="button" href="/login">Login dengan Discord</a>
    </section>`);
}

function list({ commands, prefix, user, csrf, error, notice }) {
  const rows = Object.entries(commands).map(([name, cmd]) => {
    const builtIn = cmd.response === null;
    const actions = builtIn ? '<span class="muted">bawaan</span>' : `
      <a class="button ghost" href="/edit/${encodeURIComponent(name)}">Edit</a>
      <a class="button ghost" href="/history?name=${encodeURIComponent(name)}">Riwayat</a>
      <form method="post" action="/delete/${encodeURIComponent(name)}" data-confirm="Hapus ${esc(prefix + name)}?">
        <input type="hidden" name="_csrf" value="${esc(csrf)}">
        <button class="danger">Hapus</button>
      </form>`;
    const meta = cmd.updatedBy ? `<small class="muted">diubah ${esc(cmd.updatedBy)}, ${esc(cmd.updatedAt)}</small>` : '';

    return `
      <li data-search="${esc(`${name} ${cmd.description}`.toLowerCase())}">
        <div><code>${esc(prefix + name)}</code><span>${esc(cmd.description)}</span>${meta}</div>
        <div class="actions">${actions}</div>
      </li>`;
  }).join('');

  return layout(`
    <div class="toolbar">
      <h1>Prefix command <small class="muted">${Object.keys(commands).length}</small></h1>
      <a class="button" href="/new">Tambah command</a>
    </div>
    ${alert(error, notice)}
    <input type="search" id="search" placeholder="Cari nama atau deskripsi" aria-label="Cari command">
    <ul class="commands">${rows}</ul>`, { user, csrf });
}

function form({ command, isNew, usage, prefix, user, csrf, error }) {
  const action = isNew ? '/new' : `/edit/${encodeURIComponent(command.name)}`;
  const nameField = isNew
    ? `<label>Nama (tanpa "${esc(prefix)}")
         <input name="name" value="${esc(command.name)}" required maxlength="32" pattern="[A-Za-z0-9_\\-]+">
       </label>`
    : '';

  return layout(`
    <h1>${isNew ? 'Tambah command' : `Edit <code>${esc(prefix + command.name)}</code>`}</h1>
    ${alert(error)}
    ${usage ? `<p class="alert warn">Command ini dipakai ${usage} aturan auto reply. Perubahan response ikut terkirim di sana.</p>` : ''}
    <form method="post" action="${action}" class="editor">
      <input type="hidden" name="_csrf" value="${esc(csrf)}">
      ${nameField}
      <label>Deskripsi (tampil di ${esc(prefix)}help)
        <input name="description" value="${esc(command.description)}" maxlength="100">
      </label>
      <div class="split">
        <label>Response (markdown)
          <textarea name="response" id="response" rows="18" required maxlength="4000">
${esc(command.response)}</textarea>
          <small class="muted"><span id="count">0</span> / 4000. <code>{{args}}</code> diganti teks setelah command.</small>
        </label>
        <div>
          <span>Preview (perkiraan)</span>
          <div id="preview" class="preview"></div>
        </div>
      </div>
      <div class="actions">
        <button>Simpan</button>
        <a class="button ghost" href="/">Batal</a>
      </div>
    </form>`, { user, csrf });
}

function history({ entries, filter, prefix, user, csrf, error, notice }) {
  const rows = entries.map((entry) => {
    const before = entry.response === null ? '' : `
      <details>
        <summary>Isi sebelum perubahan ini</summary>
        <p class="muted">${esc(entry.description)}</p>
        <pre>${esc(entry.response)}</pre>
      </details>
      <form method="post" action="/restore/${entry.id}" data-confirm="Pulihkan ${esc(prefix + entry.name)} ke versi ini?">
        <input type="hidden" name="_csrf" value="${esc(csrf)}">
        <button class="ghost">Pulihkan versi ini</button>
      </form>`;
    return `
      <li class="block">
        <div><code>${esc(prefix + entry.name)}</code> ${esc(entry.action)}
          <span class="muted">oleh ${esc(entry.actor)}, ${esc(entry.created_at)}</span></div>
        ${before}
      </li>`;
  }).join('');

  return layout(`
    <h1>Riwayat ${filter ? `<code>${esc(prefix + filter)}</code> <a href="/history"><small>semua</small></a>` : ''}</h1>
    ${alert(error, notice)}
    ${rows ? `<ul class="commands">${rows}</ul>` : '<p class="muted">Belum ada perubahan.</p>'}`, { user, csrf });
}

function rules({ rules, names, text, channel, test, prefix, user, csrf, notice }) {
  const label = (id) => (names[id] ? `#${names[id]}` : id);
  const channelIds = [...new Set(rules.flatMap((r) => r.channels))];

  let result = '';
  if (test) {
    result = test.found
      ? `<p class="alert ok" role="status">Terpicu: <code>${esc(prefix + test.found.rule.command)}</code> karena keyword "${esc(test.found.keyword)}".</p>`
      : '<p class="alert warn" role="status">Tidak ada aturan yang terpicu di channel ini.</p>';
  }

  const rows = rules.map((rule) => `
    <li>
      <div>
        <code>${esc(prefix + rule.command)}</code>
        <span>${esc(rule.channels.map(label).join(', '))}</span>
        <small class="muted">${rule.keywords.length} keyword, cooldown ${Math.round(rule.cooldown / 1000)} detik:
          ${esc(rule.keywords.slice(0, 6).join(', '))}${rule.keywords.length > 6 ? ', …' : ''}</small>
      </div>
      <div class="actions">
        <a class="button ghost" href="/autoreply/edit/${rule.id}">Edit</a>
        <form method="post" action="/autoreply/delete/${rule.id}" data-confirm="Hapus aturan ${esc(prefix + rule.command)}?">
          <input type="hidden" name="_csrf" value="${esc(csrf)}">
          <button class="danger">Hapus</button>
        </form>
      </div>
    </li>`).join('');

  const options = channelIds.map((id) =>
    `<option value="${esc(id)}"${id === channel ? ' selected' : ''}>${esc(label(id))}</option>`).join('');

  return layout(`
    <div class="toolbar">
      <h1>Auto reply</h1>
      <a class="button" href="/autoreply/new">Tambah aturan</a>
    </div>
    ${alert(null, notice)}
    <form method="get" action="/autoreply" class="test">
      <input name="q" value="${esc(text)}" required placeholder="Tes kalimat, misal: servernya offline ya?" aria-label="Kalimat tes">
      <select name="channel" aria-label="Channel">${options}</select>
      <button>Tes</button>
    </form>
    ${result}
    ${rows ? `<ul class="commands">${rows}</ul>` : '<p class="muted">Belum ada aturan.</p>'}
    <p class="muted">Kalau beberapa aturan cocok, yang paling atas dipakai. Cooldown berlaku per channel.</p>`, { user, csrf });
}

function ruleForm({ rule, commands, action, prefix, user, csrf, error }) {
  const options = commands.map((name) =>
    `<option value="${esc(name)}"${name === rule.command ? ' selected' : ''}>${esc(prefix + name)}</option>`).join('');

  return layout(`
    <h1>${action.endsWith('/new') ? 'Tambah' : 'Edit'} aturan auto reply</h1>
    ${alert(error)}
    <form method="post" action="${esc(action)}">
      <input type="hidden" name="_csrf" value="${esc(csrf)}">
      <label>Command yang dikirim <select name="command" required>${options}</select></label>
      <label>ID channel (satu per baris)
        <textarea name="channels" rows="4" required>
${esc(rule.channels)}</textarea></label>
      <label>Keyword (satu per baris)
        <textarea name="keywords" rows="14" required>
${esc(rule.keywords)}</textarea>
        <small class="muted">Semua kata dalam satu baris harus ada di pesan, urutannya bebas.</small></label>
      <label>Cooldown (detik) <input type="number" name="cooldown" min="0" max="86400" value="${esc(rule.cooldown)}" required></label>
      <div class="actions">
        <button>Simpan</button>
        <a class="button ghost" href="/autoreply">Batal</a>
      </div>
    </form>`, { user, csrf });
}

function schedules({ schedules, form, user, csrf, error, notice }) {
  const pad = (n) => String(n).padStart(2, '0');
  const token = `<input type="hidden" name="_csrf" value="${esc(csrf)}">`;

  const rows = schedules.map((s) => `
    <li class="block">
      <div>
        <code>${pad(s.hour)}:${pad(s.minute)} WIB</code> ${esc(s.type)}
        <span class="muted">${esc(s.label)}, estimasi ${esc(s.estimasi)}, ${s.active === 1 ? 'aktif' : 'nonaktif'}</span>
      </div>
      <details><summary>Preview pesan</summary><pre>${esc(s.preview)}</pre></details>
      <div class="actions">
        <form method="post" action="/schedules/${s.id}/toggle">${token}<button class="ghost">${s.active === 1 ? 'Nonaktifkan' : 'Aktifkan'}</button></form>
        <form method="post" action="/schedules/${s.id}/delete" data-confirm="Hapus jadwal ${pad(s.hour)}:${pad(s.minute)}?">${token}<button class="danger">Hapus</button></form>
      </div>
    </li>`).join('');

  const type = (value) => `<option value="${value}"${form.type === value ? ' selected' : ''}>${value}</option>`;

  return layout(`
    <h1>Jadwal pengumuman</h1>
    <p class="muted">Dikirim tiap hari, 15 menit sebelum jamnya, dengan @everyone. Jadwal yang ditambah atau
      diaktifkan di dalam rentang 15 menit itu langsung terkirim.</p>
    ${alert(error, notice)}
    ${rows ? `<ul class="commands">${rows}</ul>` : '<p class="muted">Belum ada jadwal.</p>'}
    <h2>Tambah jadwal</h2>
    <form method="post" action="/schedules">
      ${token}
      <label>Type <select name="type">${type('maintenance')}${type('restart')}</select></label>
      <label>Jam (0–23, WIB) <input type="number" name="hour" min="0" max="23" value="${esc(form.hour)}" required></label>
      <label>Menit <input type="number" name="minute" min="0" max="59" value="${esc(form.minute)}" required></label>
      <label>Label di pengumuman <input name="label" maxlength="30" value="${esc(form.label)}" placeholder="18.00 WIB" required></label>
      <label>Estimasi durasi <input name="estimasi" maxlength="20" value="${esc(form.estimasi)}" placeholder="1–2 Jam" required></label>
      <button>Tambah jadwal</button>
    </form>`, { user, csrf });
}

function automod({ config, channelNames, roleNames, user, csrf, error, notice }) {
  const known = (value, names, mark) => {
    const found = String(value ?? '').split(/[\s,]+/).filter((id) => names[id]).map((id) => mark + names[id]);
    return found.length ? `<small class="muted">${esc(found.join(', '))}</small>` : '';
  };
  const check = (name, label) =>
    `<label class="check"><input type="checkbox" name="${name}" value="1"${config[name] ? ' checked' : ''}> ${label}</label>`;

  return layout(`
    <h1>Automod</h1>
    ${alert(error, notice)}
    <form method="post" action="/automod">
      <input type="hidden" name="_csrf" value="${esc(csrf)}">
      ${check('enabled', 'Automod aktif')}
      <label>ID channel yang dijaga (satu per baris)
        <textarea name="channels" rows="3">
${esc(config.channels)}</textarea>${known(config.channels, channelNames, '#')}</label>
      <label>ID role yang dikecualikan (satu per baris)
        <textarea name="excludedRoles" rows="6">
${esc(config.excludedRoles)}</textarea>${known(config.excludedRoles, roleNames, '@')}</label>
      ${check('blockHeading', 'Hapus pesan yang diawali tanda #')}
      <label>Hapus pesan dengan huruf kapital berurutan sebanyak (0 = mati)
        <input type="number" name="capsLimit" min="0" max="100" value="${esc(config.capsLimit)}" required></label>
      <label>Peringatan ke member (kosongkan untuk mematikan)
        <input name="warning" maxlength="300" value="${esc(config.warning)}">
        <small class="muted"><code>{user}</code> dan <code>{reason}</code> diganti otomatis. Terhapus setelah 10 detik.</small></label>
      <label>ID channel log staff (opsional)
        <input name="logChannelId" value="${esc(config.logChannelId)}">${known(config.logChannelId, channelNames, '#')}</label>
      <button>Simpan</button>
    </form>`, { user, csrf });
}

function announce({ form, kinds, preview, user, csrf, error, notice }) {
  const options = Object.entries(kinds).map(([value, kind]) =>
    `<option value="${esc(value)}"${form.type === value ? ' selected' : ''}>${esc(kind.name)}</option>`).join('');
  const timed = kinds[form.type].timed;

  return layout(`
    <h1>Kirim pengumuman</h1>
    <p class="muted">Dikirim sekarang ke channel pengumuman dengan @everyone. Pengumuman terjadwal ada di halaman Jadwal.</p>
    ${alert(error, notice)}
    <form method="post" action="/announce">
      <input type="hidden" name="_csrf" value="${esc(csrf)}">
      <label>Jenis <select name="type">${options}</select></label>
      ${timed ? `
      <label>Waktu yang tampil di pengumuman <input name="label" maxlength="30" value="${esc(form.label)}" required></label>
      <label>Estimasi <input name="estimasi" maxlength="20" value="${esc(form.estimasi)}" required></label>` : ''}
      <div class="actions">
        <button formmethod="get" formaction="/announce" class="ghost">Preview</button>
        <button data-confirm="Kirim pengumuman ${esc(kinds[form.type].name)} ke semua member sekarang?">Kirim sekarang</button>
      </div>
    </form>
    ${preview ? `<h2>Preview</h2><pre>${esc(preview)}</pre>` : ''}`, { user, csrf });
}

module.exports = { login, list, form, history, rules, ruleForm, schedules, automod, announce };
