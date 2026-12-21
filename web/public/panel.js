// Konfirmasi hapus, pencarian, dan preview markdown sederhana.
for (const form of document.querySelectorAll('form[data-confirm]')) {
  form.addEventListener('submit', (e) => { if (!confirm(form.dataset.confirm)) e.preventDefault(); });
}

for (const button of document.querySelectorAll('button[data-confirm]')) {
  button.addEventListener('click', (e) => { if (!confirm(button.dataset.confirm)) e.preventDefault(); });
}

// Preview memakai GET: token CSRF tidak perlu ikut ke URL.
for (const button of document.querySelectorAll('button[formmethod="get"]')) {
  button.addEventListener('click', () => button.form.querySelector('[name=_csrf]')?.setAttribute('disabled', ''));
}

document.getElementById('search')?.addEventListener('input', (e) => {
  const term = e.target.value.toLowerCase();
  for (const row of document.querySelectorAll('[data-search]')) row.hidden = !row.dataset.search.includes(term);
});

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Teks di-escape dulu, baru diberi tag, jadi input tidak bisa menyisipkan HTML.
const inline = (s) => s.split(/(`[^`]+`)/).map((part) =>
  part.length > 2 && part.startsWith('`') && part.endsWith('`')
    ? `<code>${part.slice(1, -1)}</code>`
    : part
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
).join('');

const render = (text) => escapeHtml(text).split('\n').map((line) => {
  let m;
  if ((m = line.match(/^(#{1,3}) (.*)/))) return `<div class="h${m[1].length}">${inline(m[2])}</div>`;
  if ((m = line.match(/^-# (.*)/)))       return `<div class="sub">${inline(m[1])}</div>`;
  if ((m = line.match(/^\s*- (.*)/)))     return `<div class="li">${inline(m[1])}</div>`;
  return `<div>${inline(line) || '<br>'}</div>`;
}).join('');
window.renderMarkdown = render;

const response = document.getElementById('response');
if (response) {
  const update = () => {
    document.getElementById('count').textContent = response.value.length;
    document.getElementById('preview').innerHTML = render(response.value);
  };
  response.addEventListener('input', update);
  update();
}
