// Tiny DOM helpers. Text is always inserted via textContent, never innerHTML,
// so imported scripts, plans and file names cannot inject markup.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

export function toast(message, kind = 'info', ms = 3500) {
  const host = document.getElementById('toasts');
  const t = h('div', { class: 'toast ' + kind, role: 'status', text: message });
  host.append(t);
  setTimeout(() => t.remove(), ms);
}

function dialog(build) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'dlg' });
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    build(dlg, done);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export const confirmDialog = (title, body, okLabel = 'Confirm', danger = false) =>
  dialog((dlg, done) => dlg.append(
    h('h3', { text: title }),
    h('p', { text: body }),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => done(false), text: 'Cancel' }),
      h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => done(true), text: okLabel }),
    ),
  )).then((v) => v === true);

export const promptDialog = (title, value = '', okLabel = 'Save') =>
  dialog((dlg, done) => {
    const input = h('input', { type: 'text', value, maxlength: 80, class: 'input' });
    dlg.append(
      h('h3', { text: title }),
      input,
      h('div', { class: 'row end' },
        h('button', { class: 'btn ghost', onclick: () => done(null), text: 'Cancel' }),
        h('button', { class: 'btn primary', onclick: () => done(input.value.trim() || null), text: okLabel }),
      ),
    );
    setTimeout(() => input.focus(), 50);
  });

export function download(filename, data, mime = 'application/json') {
  const blob = data instanceof Blob ? data : new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const pickFile = (accept) => new Promise((resolve) => {
  const input = h('input', { type: 'file', accept });
  input.addEventListener('change', () => resolve(input.files[0] || null));
  input.addEventListener('cancel', () => resolve(null));
  input.click();
});

export const readText = (file) => file.text();

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export const field = (label, control, hint) =>
  h('label', { class: 'field' }, h('span', { class: 'lbl', text: label }), control, hint ? h('small', { class: 'hint', text: hint }) : null);

export const select = (options, value, onchange) => {
  const el = h('select', { class: 'input' }, options.map((o) => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: String(v), selected: String(v) === String(value) }, l);
  }));
  el.addEventListener('change', () => onchange(el.value));
  return el;
};
