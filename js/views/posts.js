// Social posts: pick a version, make small edits, approve. The Worker publishes at 6 pm.
import { html, num } from '../util.js';
import { store, addPost, updatePost, addSocialLead, livePhotos, markPhotoUsed } from '../store.js';
import { actions, app, toast, confirmBox, openModal, field, optionList } from '../ui.js';
import { DESIGNS, draw, toJpeg } from '../graphic.js';
import { WORKER_URL, appKey, setAppKey, worker, publishTime, whenText, versionsOf, withContact, livePosts, newComments, fromRemote, applyRemote, logPosted, syncPosts } from '../social.js';

const edits = {}; // post id -> what is on screen (kept while the page re-draws)
const byId = (id) => livePosts().find((p) => p.id === id);
const isDraft = (p) => !p.status || p.status === 'draft';
const kindLabel = (k) => (k === 'commercial' ? 'Commercial' : k === 'test' ? 'Test' : 'Residential');
const demo = () => store.backend.kind === 'demo';

function pick(p, i) {
  const v = versionsOf(p)[i] || { headline: '', points: [], design: 'checklist', caption: '' };
  return { chosen: i, headline: v.headline, points: [0, 1, 2].map((n) => v.points[n] || ''), design: v.design, caption: withContact(v.caption), photo: edits[p.id]?.photo || null, photo_id: edits[p.id] ? edits[p.id].photo_id : p.photo_id || '' };
}
function state(p) {
  if (!edits[p.id]) {
    edits[p.id] = p.caption
      ? { chosen: num(p.chosen), headline: p.headline, points: [0, 1, 2].map((n) => String(p.points || '').split('|')[n] || ''), design: p.design || 'checklist', caption: p.caption, photo: null, photo_id: p.photo_id || '' }
      : pick(p, 0);
  }
  return edits[p.id];
}
const saved = (s) => ({ chosen: s.chosen, headline: s.headline, points: s.points.map((x) => x.replace(/\|/g, '/')).join('|'), design: s.design, caption: s.caption, photo_id: s.photo_id });

// Loads the chosen library photo from Drive (once per choice), then redraws the picture.
function loadPhoto(s) {
  if (!s.photo_id || s.photo) return Promise.resolve(true);
  if (s.loading?.id !== s.photo_id) {
    const id = s.photo_id;
    s.loading = { id, done: store.backend.fetchFileBlob(id).then(createImageBitmap)
      .then((b) => { if (s.photo_id === id) s.photo = b; return true; })
      .catch(() => { s.loading = null; return false; }) };
  }
  return s.loading.done;
}
function photoOptions(selected) {
  const list = livePhotos().filter((x) => x.usable !== 'no' || x.file_id === selected);
  const cats = (store.t.PhotoCategories || []).filter((c) => list.some((x) => x.category_id === c.id && (!c.hidden || x.file_id === selected)));
  return html`<option value="">No library photo</option>${cats.map((c) => html`<optgroup label="${c.name}">${optionList(list.filter((x) => x.category_id === c.id).map((x) => ({ v: x.file_id, l: x.description || x.file_name })), selected)}</optgroup>`)}`;
}

function paint(id) {
  const c = document.querySelector(`canvas[data-canvas="${id}"]`);
  const p = byId(id);
  if (!c || !p) return;
  const s = state(p);
  draw(c, { kind: p.kind, headline: s.headline, points: s.points, design: s.design }, s.photo);
  if (s.photo_id && !s.photo) loadPhoto(s).then((ok) => { if (ok && s.photo) paint(id); });
}
const paintAll = () => setTimeout(async () => {
  try { await document.fonts?.load('800 40px Inter'); } catch {}
  document.querySelectorAll('canvas[data-canvas]').forEach((c) => paint(c.dataset.canvas));
}, 0);

const groupBox = (p) => (p.group_line ? html`<div class="note-box"><b>For Facebook groups:</b> ${p.group_line}<div class="btn-row" style="margin-top:8px"><button class="btn small" data-act="copyGroup" data-id="${p.id}">Copy</button></div></div>` : '');

function draftCard(p) {
  const s = state(p);
  const vs = versionsOf(p);
  const planned = Date.parse(p.date + 'T18:00:00-07:00');
  return html`
  <section class="card sp">
    <div class="card-head"><h3>${kindLabel(p.kind)} · ${p.topic || 'Post'}</h3><span class="pill amber">Needs approval</span></div>
    ${planned < Date.now() ? html`<p class="warn">Held: its planned time has passed. If you approve now, it publishes ${whenText(publishTime(p.date))}.</p>` : html`<p class="muted">Publishes ${whenText(publishTime(p.date))} if approved before then.</p>`}
    ${p.error ? html`<p class="warn">${p.error}</p>` : ''}
    ${vs.length > 1 ? html`<div class="seg">${vs.map((v, i) => html`<button type="button" class="${i === s.chosen ? 'on' : ''}" data-act="pickVersion" data-id="${p.id}" data-v="${i}">${v.label}</button>`)}</div>` : ''}
    <div class="sp-cols">
      <canvas class="sp-art" data-canvas="${p.id}" aria-label="Preview of the picture"></canvas>
      <div class="sp-form">
        ${field('Headline on the picture', html`<input data-pf="headline" data-id="${p.id}" value="${s.headline}">`)}
        ${[0, 1, 2].map((n) => field('Point ' + (n + 1), html`<input data-pf="p${n}" data-id="${p.id}" value="${s.points[n]}">`))}
        ${field('Design', html`<select data-pf="design" data-id="${p.id}">${optionList(DESIGNS, s.design)}</select>`)}
        ${field('Photo from your library', html`<select data-pf="photo_id" data-id="${p.id}">${photoOptions(s.photo_id)}</select>`, livePhotos().length ? '' : 'Add pictures on the Photo library page.')}
        ${field('Or a photo from this computer', html`<input type="file" accept="image/*" data-pf="photo" data-id="${p.id}">`, s.photo && !s.photo_id ? 'Photo added.' : 'Use only photos you took or are free to use.')}
        ${field('Caption', html`<textarea rows="9" data-pf="caption" data-id="${p.id}">${s.caption}</textarea>`)}
        ${p.sources ? html`<p class="muted pre"><b>Sources checked:</b> ${p.sources}</p>` : ''}
        ${groupBox(p)}
        <div class="btn-row">
          <button class="btn primary big" data-act="approvePost" data-id="${p.id}">Approve</button>
          <button class="btn" data-act="saveDraft" data-id="${p.id}">Save edits</button>
          <button class="btn ghost danger" data-act="dropPost" data-id="${p.id}">Remove</button>
        </div>
      </div>
    </div>
  </section>`;
}

const links = (p) => html`${p.fb_link ? html`<a class="btn small" href="${p.fb_link}" target="_blank" rel="noopener">Open on Facebook</a>` : ''}${p.ig_link ? html`<a class="btn small" href="${p.ig_link}" target="_blank" rel="noopener">Open on Instagram</a>` : ''}`;

function scheduledCard(p) {
  return html`
  <section class="card">
    <div class="card-head"><h3>${kindLabel(p.kind)} · ${p.topic || p.headline}</h3><span class="pill" style="background:#E3ECFF;color:#1D3FA8">${p.status === 'publishing' ? 'Publishing now' : 'Approved'}</span></div>
    <p><b>${p.status === 'publishing' ? 'Going out now.' : 'Publishes ' + whenText(p.publish_at)}</b></p>
    ${p.error ? html`<p class="warn">Retrying: ${p.error}</p>` : ''}
    <p class="pre muted">${p.caption}</p>
    ${groupBox(p)}
    ${p.status === 'approved' ? html`<div class="btn-row" style="margin-top:10px"><button class="btn" data-act="unapprove" data-id="${p.id}">Undo approval and edit</button><button class="btn outline" data-act="publishNow" data-id="${p.id}">Publish now</button></div>` : ''}
  </section>`;
}

function problemCard(p) {
  const row = (key, label) => {
    const st = p[key + '_state'];
    return html`<div class="row"><b class="row-main">${label}: ${st === 'posted' ? 'posted' : st === 'check' ? 'unsure, look before retrying' : st === 'skipped' ? 'skipped' : 'not posted'}</b>
      ${st === 'failed' || st === 'check' ? html`<button class="btn small" data-act="resolvePost" data-id="${p.id}" data-p="${key}" data-a="retry">Try again</button>
        <button class="btn small" data-act="resolvePost" data-id="${p.id}" data-p="${key}" data-a="mark-posted">It is there</button>
        <button class="btn small ghost" data-act="resolvePost" data-id="${p.id}" data-p="${key}" data-a="skip">Skip</button>` : ''}</div>`;
  };
  return html`
  <section class="card" style="border:2px solid #C2410C">
    <div class="card-head"><h3>${kindLabel(p.kind)} · ${p.topic || p.headline}</h3><span class="pill amber">Needs attention</span></div>
    <p class="warn">${p.error}</p>${row('fb', 'Facebook')}${row('ig', 'Instagram')}<div class="btn-row">${links(p)}</div>
  </section>`;
}

function postedCard(p) {
  const fresh = newComments(p);
  const leads = store.t.Leads.filter((l) => l.post_id === p.id && !l.archived);
  return html`
  <section class="card">
    <div class="card-head"><h3>${kindLabel(p.kind)} · ${p.topic || p.headline}</h3><span class="pill" style="background:#DDF3E4;color:#14663A">Posted ${whenText(p.posted_at || p.publish_at)}</span></div>
    <p class="muted">${num(p.likes)} likes · ${num(p.comments)} comments${fresh ? html` · <span class="pill amber">${fresh} new</span>` : ''} · ${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}</p>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn primary" data-act="logSocial" data-id="${p.id}" data-how="call">Log a call</button>
      <button class="btn" data-act="logSocial" data-id="${p.id}" data-how="message">Log a message</button>
      ${fresh ? html`<button class="btn" data-act="seenComments" data-id="${p.id}">Mark comments seen</button>` : ''}
      ${links(p)}
    </div>
    ${leads.map((l) => html`<div class="row slim"><a class="lead-link" href="#/lead/${l.id}">${l.name}</a><span class="muted">${l.source}</span></div>`)}
    ${groupBox(p)}
  </section>`;
}

const STYLE = html`<style>.sp{display:flex;flex-direction:column;gap:12px}.sp .seg{align-self:flex-start;flex-wrap:wrap}.sp-cols{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}.sp-art{flex:0 1 380px;width:100%;max-width:420px;height:auto;aspect-ratio:4/5;border:1px solid var(--line);border-radius:10px}.sp-form{flex:1 1 320px;min-width:0}.sp-form .btn-row{margin-top:12px}</style>`;

export function render() {
  const all = livePosts().slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const drafts = all.filter(isDraft);
  const waiting = all.filter((p) => p.status === 'approved' || p.status === 'publishing');
  const problems = all.filter((p) => p.status === 'problem');
  const posted = all.filter((p) => p.status === 'posted').reverse().slice(0, 15);
  paintAll();
  return html`${STYLE}
  <div class="page-head"><div><h1>Social posts</h1><p class="muted">Approve here. Posts go to Facebook and Instagram at 6 pm.</p></div>
    <div class="btn-row"><button class="btn" data-act="checkResults">↻ Check results</button><button class="btn" data-act="newPost">+ Write a post</button></div></div>
  ${demo() ? html`<p class="note-box">Demo mode: nothing can be published.</p>` : appKey() ? '' : html`
    <section class="card"><h3>Connect this device (once)</h3>
      <p class="muted">Open the <a href="${WORKER_URL}/connect" target="_blank" rel="noopener">connect page</a>, enter your admin key, click <b>Create CRM app key</b>, copy it and paste it here.</p>
      <div class="btn-row" style="margin-top:10px"><input type="password" id="posterKey" placeholder="Paste the app key" autocomplete="off" class="search"><button class="btn primary" data-act="saveKey">Connect</button></div></section>`}
  ${problems.map(problemCard)}
  ${drafts.map(draftCard)}
  ${waiting.map(scheduledCard)}
  ${posted.map(postedCard)}
  ${all.length ? '' : html`<section class="card"><p class="empty">No posts yet. Drafts appear here when Claude prepares them.</p></section>`}
  ${appKey() && !demo() ? html`<div><button class="btn ghost small" data-act="forgetKey">Disconnect this device</button></div>` : ''}`;
}

function onEdit(e) {
  const el = e.target.closest && e.target.closest('[data-pf]');
  if (!el) return;
  const p = byId(el.dataset.id);
  if (!p) return;
  const s = state(p);
  const f = el.dataset.pf;
  if (f === 'photo_id') {
    if (s.photo_id === el.value) return;
    s.photo_id = el.value;
    s.photo = null;
    const own = document.querySelector(`input[type=file][data-id="${p.id}"]`);
    if (own) own.value = '';
    return paint(p.id);
  }
  if (f === 'photo') {
    const file = el.files && el.files[0];
    if (!file) { if (!s.photo_id) s.photo = null; return paint(p.id); }
    createImageBitmap(file).then((b) => {
      s.photo = b;
      s.photo_id = '';
      const lib = document.querySelector(`select[data-pf="photo_id"][data-id="${p.id}"]`);
      if (lib) lib.value = '';
      paint(p.id);
    }).catch(() => toast('That photo could not be opened.', 'err'));
    return;
  }
  if (/^p\d$/.test(f)) s.points[Number(f[1])] = el.value;
  else s[f] = el.value;
  if (f !== 'caption') paint(p.id);
}
if (typeof document !== 'undefined') {
  document.addEventListener('input', onEdit);
  document.addEventListener('change', (e) => { if (e.target.matches?.('select[data-pf], input[type=file][data-pf]')) onEdit(e); });
}

const run = (fn) => async (el) => {
  el.disabled = true;
  try { await fn(el); } catch (e) { toast(e.message, 'err'); }
  el.disabled = false;
};
function needKey() {
  if (demo()) throw new Error('Demo mode cannot publish. Sign in with Google.');
  if (!appKey()) throw new Error('Connect this device first (box at the top of this page).');
}

actions.saveKey = run(async () => {
  const k = document.querySelector('#posterKey').value.trim();
  if (!k) throw new Error('Paste the app key first.');
  const s = await worker('/api/status', { key: k });
  setAppKey(k);
  toast(`Connected to ${s.page} and @${s.instagram}`, 'ok');
  await syncPosts(true);
  app.render();
});
actions.forgetKey = () => { setAppKey(''); app.render(); };
actions.checkResults = run(async () => { needKey(); await syncPosts(true); app.render(); toast('Up to date', 'ok'); });
actions.pickVersion = (el) => { const p = byId(el.dataset.id); edits[p.id] = pick(p, Number(el.dataset.v)); app.render(); };
actions.saveDraft = run(async (el) => { const p = byId(el.dataset.id); await updatePost(p.id, saved(state(p))); toast('Saved', 'ok'); });
actions.dropPost = run(async (el) => {
  if (!(await confirmBox('Remove this draft? It stays in your sheet, marked cancelled.', 'Remove'))) return;
  await updatePost(el.dataset.id, { status: 'cancelled' });
  app.render();
});
actions.approvePost = run(async (el) => {
  needKey();
  const p = byId(el.dataset.id);
  const s = state(p);
  if (!s.headline.trim() || !s.caption.trim()) throw new Error('Add a headline and a caption first.');
  if (s.photo_id && !(await loadPhoto(s))) throw new Error('The chosen photo did not load. Try again, or choose "No library photo".');
  const when = publishTime(p.date);
  if (!(await confirmBox(`Approve this picture and caption? It will publish to Facebook and Instagram on ${whenText(when)}.`, 'Approve'))) return;
  const canvas = draw(document.createElement('canvas'), { kind: p.kind, headline: s.headline, points: s.points, design: s.design }, s.photo);
  const form = new FormData();
  form.append('date', p.date);
  form.append('kind', p.kind);
  form.append('title', p.topic || s.headline);
  form.append('version', String(s.chosen));
  form.append('caption', s.caption);
  form.append('image', await toJpeg(canvas), 'post.jpg');
  const r = await worker('/api/posts/' + p.id, { method: 'PUT', body: form });
  await updatePost(p.id, { ...saved(s), ...fromRemote(r.post) });
  if (s.photo_id) await markPhotoUsed(s.photo_id, p.date).catch((e) => console.warn(e));
  delete edits[p.id];
  app.render();
  toast('Approved. Publishes ' + whenText(r.post.publishAt), 'ok');
});
actions.unapprove = run(async (el) => {
  needKey();
  try { await worker('/api/posts/' + el.dataset.id, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) { await syncPosts(true); app.render(); throw e; } }
  await updatePost(el.dataset.id, { status: 'draft', publish_at: '', error: '' });
  app.render();
});
actions.publishNow = run(async (el) => {
  needKey();
  if (!(await confirmBox('Publish to Facebook and Instagram right now? This is public.', 'Publish now'))) return;
  toast('Publishing… this can take a minute.');
  const r = await worker(`/api/posts/${el.dataset.id}/publish-now`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
  await applyRemote(el.dataset.id, fromRemote(r.post));
  await logPosted(el.dataset.id);
  app.render();
});
actions.resolvePost = run(async (el) => {
  needKey();
  const { id, p, a } = el.dataset;
  if (a === 'retry' && !(await confirmBox(`Look at your ${p === 'fb' ? 'Facebook Page' : 'Instagram profile'} first. Try again only if the post is NOT there.`, 'Try again'))) return;
  const r = await worker(`/api/posts/${id}/resolve`, { method: 'POST', body: JSON.stringify({ platform: p, action: a }) });
  await applyRemote(id, fromRemote(r.post));
  await logPosted(id);
  app.render();
});
actions.seenComments = run(async (el) => { const p = byId(el.dataset.id); await updatePost(p.id, { comments_seen: num(p.comments) }); app.render(); });
actions.copyGroup = async (el) => {
  const text = byId(el.dataset.id).group_line;
  try { await navigator.clipboard.writeText(text); toast('Copied', 'ok'); } catch { toast(text); }
};
actions.logSocial = (el) => {
  const p = byId(el.dataset.id);
  const how = el.dataset.how;
  openModal({
    title: how === 'call' ? 'Log a call from this post' : 'Log a message from this post',
    body: html`${field('Name (optional)', html`<input name="name">`)}${field('Phone (optional)', html`<input name="phone" type="tel">`)}${field('What did they ask? (optional)', html`<textarea name="note" rows="3"></textarea>`)}`,
    submit: 'Save lead',
    onSubmit: async (fd) => {
      await addSocialLead(p, { ...Object.fromEntries(fd.entries()), how });
      toast('Lead saved', 'ok');
      app.render();
    }
  });
};
actions.newPost = () => openModal({
  title: 'Write a post',
  body: html`
    ${field('Type', html`<select name="kind">${optionList([{ v: 'test', l: 'Test post' }, { v: 'residential', l: 'Residential' }, { v: 'commercial', l: 'Commercial' }], 'test')}</select>`)}
    ${field('Date', html`<input type="date" name="date" value="${store.today}" min="${store.today}" required>`)}
    ${field('Headline', html`<input name="headline" required>`)}
    ${field('Caption', html`<textarea name="caption" rows="4" required></textarea>`)}`,
  submit: 'Create draft',
  onSubmit: async (fd) => {
    const f = Object.fromEntries(fd.entries());
    if (!f.headline.trim() || !f.caption.trim()) throw new Error('Add a headline and a caption.');
    await addPost({ kind: f.kind, date: f.date, topic: f.headline.trim(), versions: JSON.stringify([{ label: 'Mine', headline: f.headline.trim(), points: [], design: 'headline', caption: f.caption.trim() }]) });
    app.render();
  }
});
