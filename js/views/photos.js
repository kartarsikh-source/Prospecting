// Photo library: upload pictures into categories. Drafts on the Social posts page can use them.
import { html, raw, num, fmtShort } from '../util.js';
import { store, livePhotos, addPhotoCategory, renamePhotoCategory, hidePhotoCategory, addPhoto, updatePhoto } from '../store.js';
import { actions, app, toast, confirmBox, openModal, field, optionList, thumb } from '../ui.js';

const SOURCES = [{ v: '', l: 'Work it out from the file name' }, { v: 'My own photo', l: 'My own photo' }, { v: 'Unsplash', l: 'Unsplash' }, { v: 'Pexels', l: 'Pexels' }, { v: 'Other (free to use)', l: 'Other (free to use)' }];
export const sourceFrom = (name) => (/unsplash/i.test(name) ? 'Unsplash' : /pexels/i.test(name) ? 'Pexels' : '');
let chosenCat = '';
let progress = '';

// Shrinks to 2000 px and saves a fresh JPEG. A fresh copy also drops the camera details, including GPS location.
async function prepPhoto(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error(file.name + ' could not be opened. Use a JPG or PNG.'); }
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  return { blob, name: file.name.replace(/\.[^.]+$/, '') + '.jpg', width: c.width, height: c.height };
}

const status = (p) => (p.usable === 'no' ? html`<span class="pill amber">Do not use</span>` : p.usable === 'yes' ? html`<span class="pill" style="background:#DDF3E4;color:#14663A">Ready</span>` : html`<span class="pill gray">Not checked yet</span>`);

function photoCard(p) {
  return html`
  <div class="ph">
    ${thumb(p.file_id, p.file_name)}
    ${status(p)}
    <small class="muted">${p.description || p.source || ''}${p.width && p.height > p.width ? ' · tall photo, will be cropped' : ''}</small>
    ${p.note ? html`<small class="muted">${p.note}</small>` : ''}
    <small class="muted">${num(p.times_used) ? 'Last used ' + fmtShort(p.last_used) : 'Not used yet'}</small>
    <div class="btn-row">
      <button class="btn small" data-act="togglePhoto" data-id="${p.id}">${p.usable === 'no' ? 'Allow' : 'Do not use'}</button>
      <button class="btn small ghost danger" data-act="removePhoto" data-id="${p.id}">Remove</button>
    </div>
  </div>`;
}

const STYLE = html`<style>.ph-grid{display:flex;flex-wrap:wrap;gap:14px}.ph{display:flex;flex-direction:column;gap:4px;align-items:flex-start;width:200px}.ph .thumb{width:200px}.ph .thumb img{width:186px;height:124px}.ph .thumb-name{max-width:186px}</style>`;

export function render() {
  const cats = store.t.PhotoCategories || [];
  const shown = cats.filter((c) => !c.hidden);
  const hidden = cats.filter((c) => c.hidden);
  if (!shown.some((c) => c.id === chosenCat)) chosenCat = shown[0]?.id || '';
  const photos = livePhotos();
  return html`${STYLE}
  <div class="page-head"><div><h1>Photo library</h1><p class="muted">Upload photos you took or are free to use. Claude tags new ones when you ask for drafts.</p></div>
    <div class="btn-row"><button class="btn" data-act="newCategory">+ New category</button></div></div>
  ${store.backend.kind === 'demo' ? html`<p class="note-box">Demo mode: photos are only kept until you reload.</p>` : ''}
  <section class="card">
    <h3>Add photos</h3>
    ${field('1. Category', html`<select id="phCat">${optionList(shown.map((c) => ({ v: c.id, l: c.name })), chosenCat)}</select>`)}
    ${field('2. Where they came from', html`<select id="phSource">${optionList(SOURCES, '')}</select>`)}
    ${field('3. Photos (you can pick several)', html`<input type="file" id="phFiles" accept="image/*" multiple>`, 'No faces, licence plates, house numbers, listing photos or other brokerage signs.')}
    <div class="btn-row"><button class="btn primary big" data-act="uploadPhotos">Upload</button><span id="phProgress" class="muted" role="status">${progress}</span></div>
  </section>
  ${shown.map((c) => {
    const list = photos.filter((p) => p.category_id === c.id);
    return html`
    <section class="card">
      <div class="card-head"><h3>${c.name} (${list.length})</h3>
        <div class="btn-row"><button class="btn small ghost" data-act="renameCategory" data-id="${c.id}">Rename</button><button class="btn small ghost" data-act="hideCategory" data-id="${c.id}">Hide</button></div></div>
      ${list.length ? html`<div class="ph-grid">${list.map(photoCard)}</div>` : html`<p class="empty">No photos yet.</p>`}
    </section>`;
  })}
  ${hidden.length ? html`<section class="card"><h3>Hidden categories</h3>${hidden.map((c) => html`<div class="row slim"><span class="row-main">${c.name}</span><button class="btn small" data-act="showCategory" data-id="${c.id}">Show again</button></div>`)}</section>` : ''}`;
}

const say = (t) => { progress = t; const el = document.querySelector('#phProgress'); if (el) el.textContent = t; };

actions.uploadPhotos = async (el) => {
  const files = [...(document.querySelector('#phFiles')?.files || [])];
  const cat = document.querySelector('#phCat')?.value;
  const source = document.querySelector('#phSource')?.value;
  if (!cat) throw new Error('Choose a category.');
  if (!files.length) throw new Error('Choose at least one photo.');
  chosenCat = cat;
  el.disabled = true;
  const failed = [];
  let done = 0, skipped = 0;
  for (const [i, file] of files.entries()) {
    say(`Uploading ${i + 1} of ${files.length}...`);
    try {
      const ph = await prepPhoto(file);
      if (livePhotos().some((p) => p.file_name === ph.name && p.category_id === cat)) { skipped++; continue; }
      await addPhoto(cat, ph, source || sourceFrom(file.name));
      done++;
    } catch (e) {
      if (e.message === 'AUTH_NEEDED') { say(''); el.disabled = false; throw e; }
      failed.push(file.name + ': ' + e.message);
    }
  }
  progress = '';
  app.render();
  toast(`${done} uploaded${skipped ? `, ${skipped} already there` : ''}`, 'ok');
  if (failed.length) toast('Not uploaded: ' + failed.join(' | '), 'err');
};
const nameModal = (title, value, save) => openModal({
  title,
  body: field('Category name', html`<input name="name" maxlength="60" value="${value}" required>`),
  submit: 'Save',
  onSubmit: async (fd) => { await save(fd.get('name')); app.render(); }
});
actions.newCategory = () => nameModal('New category', '', async (n) => { const c = await addPhotoCategory(n); chosenCat = c.id; });
actions.renameCategory = (el) => nameModal('Rename category', store.t.PhotoCategories.find((c) => c.id === el.dataset.id).name, (n) => renamePhotoCategory(el.dataset.id, n));
actions.hideCategory = async (el) => {
  if (!(await confirmBox('Hide this category? Its photos stay in Drive and you can show it again.', 'Hide'))) return;
  await hidePhotoCategory(el.dataset.id, true);
  app.render();
};
actions.showCategory = async (el) => { await hidePhotoCategory(el.dataset.id, false); app.render(); };
actions.togglePhoto = async (el) => {
  const p = store.t.Photos.find((x) => x.id === el.dataset.id);
  await updatePhoto(p.id, { usable: p.usable === 'no' ? 'yes' : 'no' });
  app.render();
};
actions.removePhoto = async (el) => {
  if (!(await confirmBox('Remove this photo from the library? The file stays in your Drive.', 'Remove'))) return;
  await updatePhoto(el.dataset.id, { removed: true });
  app.render();
};
