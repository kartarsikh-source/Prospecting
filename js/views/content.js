import { html, fmtShort } from '../util.js';
import { store, setContentStatus } from '../store.js';
import { actions, app, toast } from '../ui.js';
import { openContentForm } from '../modals.js';

export function render() {
  const items = store.t.Content.filter((c) => c.status !== 'cancelled').sort((a, b) => (a.date < b.date ? 1 : -1));
  return html`
  <div class="page-head"><div><h1>Content posts</h1><p class="muted">Facebook and Instagram posts and shorts, so you can see what you posted and when.</p></div>
    <button class="btn primary" data-act="addContent">+ Add item</button></div>
  <section class="card">
    ${items.length ? items.map((c) => html`
      <div class="row slim"><span class="dow">${fmtShort(c.date)}</span><b>${c.title}</b><span class="muted">${c.kind}${c.platform ? ' · ' + c.platform : ''}</span><span class="grow muted">${c.note || ''}</span>
        ${c.status === 'posted' ? html`<span class="pill" style="background:#DDF3E4;color:#14663A">Posted</span>` : html`<button class="btn" data-act="markPosted" data-id="${c.id}">Mark posted</button>`}</div>`) : html`<p class="empty">Nothing here yet.</p>`}
  </section>`;
}
actions.addContent = () => openContentForm();
actions.markPosted = async (el) => { try { await setContentStatus(el.dataset.id, 'posted'); app.render(); } catch (e) { toast(e.message, 'err'); } };
