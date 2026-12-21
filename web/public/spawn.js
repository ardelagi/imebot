// Editor pesan: tambah/hapus/geser bagian, preview, dan penghitung karakter.
const sections = document.getElementById('sections');
const template = document.getElementById('section-template');
const total = document.getElementById('total');

function refresh(section) {
  const text = section.querySelector('[name=text]').value;
  section.querySelector('[data-count]').textContent = text.length;
  section.querySelector('[data-preview]').innerHTML = window.renderMarkdown(text);
}

function refreshAll() {
  let sum = 0;
  for (const section of sections.children) {
    refresh(section);
    sum += section.querySelector('[name=text]').value.length;
  }
  total.textContent = sum;
  total.style.color = sum > 4000 ? 'var(--danger)' : '';
}

sections.addEventListener('input', refreshAll);
sections.addEventListener('click', (e) => {
  const section = e.target.closest('.section');
  if (!section) return;
  if (e.target.matches('[data-remove]') && sections.children.length > 1) section.remove();
  else if (e.target.matches('[data-move]')) {
    const step = Number(e.target.dataset.move);
    const other = step < 0 ? section.previousElementSibling : section.nextElementSibling;
    if (other) step < 0 ? sections.insertBefore(section, other) : sections.insertBefore(other, section);
  } else return;
  refreshAll();
});

document.getElementById('add-section').addEventListener('click', () => {
  sections.append(template.content.cloneNode(true));
  refreshAll();
});

refreshAll();
