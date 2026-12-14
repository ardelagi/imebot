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
  <header><a href="/" class="brand">IME Bot Panel</a>${account}</header>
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

module.exports = { login, list, form };
