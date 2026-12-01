// Shared UI helpers: modal, toasts, pills, file handling, view state.
import { html, raw, esc, fmtShort } from './util.js';
import { STAGES } from './schema.js';
import { store } from './store.js';

export const app = { render() {} }; // main.js plugs the real re-render in here
export const actions = {}; // data-act name -> handler(el, event)
export const ui = { camp: {}, month: '', batchMode: {}, content: '' }; // remembered view state (memory only)

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const stagePill = (stage) => {
  const s = STAGES[stage] || STAGES.new;
  return html`<span class="pill" style="background:${s.bg};color:${s.fg}">${s.label}</span>`;
};
export const dueLabel = (l) => {
  if (l.stage === 'due') return l.daysOver <= 0 ? 'Due today' : `${l.daysOver} ${l.daysOver === 1 ? 'day' : 'days'} overdue`;
  if (l.stage === 'responded') return 'Call back';
  if (l.next) return fmtShort(l.next);
  return l.stage === 'new' ? 'Not mailed' : '–';
};
export const dot = (color) => html`<span class="dot" style="background:${color}"></span>`;
export const mapsUrl = (l) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([l.name, l.address].filter(Boolean).join(', '));
export const campName = (key) => ((store.t.Campaigns || []).find((c) => c.key === key) || {}).name || key;

// ---------- toasts ----------
export function friendly(msg) {
  if (msg === 'AUTH_NEEDED') {
    const b = $('#banner');
    if (b) b.hidden = false;
    return 'Your Google sign-in expired. Tap Reconnect at the top of the page, then try again.';
  }
  return msg;
}
export function toast(msg, kind = '') {
  const box = $('#toasts');
  if (!box) return;
  msg = friendly(msg);
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 8000 : 3500);
}

// A confirmation with a button (used for "Undo"). Stays up for 15 seconds.
export function toastAction(msg, label, onClick) {
  const box = $('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ok';
  el.style.cssText = 'display:flex;gap:12px;align-items:center';
  const span = document.createElement('span');
  span.style.flex = '1';
  span.textContent = msg;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn small';
  b.textContent = label;
  b.onclick = async () => {
    b.disabled = true;
    try { await onClick(); } catch (e) { toast(e.message, 'err'); }
    el.remove();
  };
  el.append(span, b);
  box.appendChild(el);
  setTimeout(() => el.remove(), 15000);
}

// ---------- modal ----------
export function closeModal() {
  const d = $('#modal');
  if (d && d.open) d.close();
}
export function openModal({ title, body, submit = 'Save', wide = false, onSubmit, noCancel = false }) {
  const d = $('#modal');
  d.className = wide ? 'wide' : '';
  d.innerHTML = String(html`
    <form method="dialog" class="modal-form" novalidate>
      <header><h3>${title}</h3><button type="button" class="x" data-close aria-label="Close">×</button></header>
      <div class="modal-body">${body}</div>
      <p class="form-error" hidden></p>
      <footer>
        ${noCancel ? '' : html`<button type="button" class="btn" data-close>Cancel</button>`}
        ${onSubmit ? html`<button type="submit" class="btn primary">${submit}</button>` : ''}
      </footer>
    </form>`);
  const form = $('form', d);
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => d.close()));
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!onSubmit) return d.close();
    const btn = $('button[type=submit]', form);
    const err = $('.form-error', form);
    err.hidden = true;
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = 'Saving…';
    try {
      const keep = await onSubmit(new FormData(form), form);
      if (keep !== false) d.close();
    } catch (ex) {
      err.textContent = friendly((ex && ex.message) || String(ex));
      err.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  };
  if (!d.open) d.showModal();
  const first = $('input:not([type=hidden]):not([type=checkbox]), select, textarea', form);
  if (first && !/Mobi|Android/i.test(navigator.userAgent)) first.focus();
  return d;
}
export function confirmBox(message, ok = 'OK') {
  return new Promise((res) => {
    let result = false;
    const d = openModal({ title: 'Please confirm', body: html`<p>${message}</p>`, submit: ok, onSubmit: () => { result = true; } });
    d.addEventListener('close', () => res(result), { once: true });
  });
}
export const field = (label, input, hint = '') => html`<label class="field"><span>${label}</span>${input}${hint ? html`<small>${hint}</small>` : ''}</label>`;
export const optionList = (items, selected) => items.map((o) => { const v = typeof o === 'string' ? o : o.v; const l = typeof o === 'string' ? o : o.l; return html`<option value="${v}" ${v === selected ? raw('selected') : ''}>${l}</option>`; });

// ---------- files (flyer copies) ----------
export async function prepFile(file, max = 1600) {
  if (!file || !file.size) return null;
  if (!/^image\//.test(file.type) || /gif|svg/.test(file.type)) return { blob: file, name: file.name };
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return { blob, name: file.name.replace(/\.[^.]+$/, '') + '.jpg' };
  } catch {
    return { blob: file, name: file.name };
  }
}

const urlCache = new Map();
export async function fileUrl(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await store.backend.fetchFileBlob(id);
  const u = { url: URL.createObjectURL(blob), type: blob.type };
  urlCache.set(id, u);
  return u;
}
export const thumb = (fileId, name = '') => html`<button type="button" class="thumb" data-act="openFile" data-file="${fileId}" title="${name}"><img data-file-img="${fileId}" alt="Copy of what was sent: ${name}"><span class="thumb-name">${name}</span></button>`;
export async function hydrateFiles(root = document) {
  for (const img of $$('img[data-file-img]', root)) {
    if (img.dataset.done) continue;
    img.dataset.done = '1';
    fileUrl(img.dataset.fileImg)
      .then((u) => {
        if (/^image\//.test(u.type)) img.src = u.url;
        else img.replaceWith(Object.assign(document.createElement('span'), { className: 'thumb-doc', textContent: /pdf/.test(u.type) ? 'PDF' : 'FILE' }));
      })
      .catch(() => img.replaceWith(Object.assign(document.createElement('span'), { className: 'thumb-doc', textContent: '?' })));
  }
}
actions.openFile = async (el) => {
  const w = window.open('', '_blank');
  try {
    const u = await fileUrl(el.dataset.file);
    if (w) w.location = u.url;
  } catch (e) {
    if (w) w.close();
    toast(e.message, 'err');
  }
};

// Printable address list / envelope labels
export function printAddresses(leads, title = 'Addresses') {
  let area = $('#printArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'printArea';
    document.body.appendChild(area);
  }
  area.innerHTML = String(html`<h2>${title} (${leads.length})</h2><div class="labels">${leads.map((l) => html`<div class="label"><strong>${l.name}</strong><br>${l.address || ''}</div>`)}</div>`);
  document.body.classList.add('printing');
  window.print();
  setTimeout(() => document.body.classList.remove('printing'), 500);
}
