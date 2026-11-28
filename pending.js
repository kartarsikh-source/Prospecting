import { html, fmtShort } from '../util.js';
import { store, approvePending, rejectPending } from '../store.js';
import { actions, app, toast, campName } from '../ui.js';

const open = () => store.t.Pending.filter((p) => p.state === 'pending' || !p.state);

export function render() {
  const ps = open();
  return html`
  <div class="page-head"><div><h1>Pending leads</h1><p class="muted">New addresses waiting for your OK. Ask Claude to find or shortlist leads in a chat, and anything added here waits for you. Approved leads join the campaign list.</p></div>
    ${ps.length ? html`<button class="btn primary" data-act="approveAll">Approve all ${ps.length}</button>` : ''}</div>
  <section class="card">
    ${ps.length ? ps.map((p) => html`
      <div class="row">
        <div class="row-main"><b>${p.name}</b><small class="muted">${[campName(p.campaign), p.category, p.area].filter(Boolean).join(' · ')}</small></div>
        <span class="row-text grow">${p.address || ''}${p.note ? html`<br><small class="muted">${p.note}</small>` : ''}</span>
        <span class="muted">${p.distance_km != null ? p.distance_km + ' km' : ''}</span>
        <span class="muted">${p.found ? fmtShort(p.found) : ''}</span>
        <span class="btn-row"><button class="btn primary" data-act="approve" data-id="${p.id}">Approve</button><button class="btn ghost" data-act="reject" data-id="${p.id}">Reject</button></span>
      </div>`) : html`<p class="empty">Nothing waiting. When you ask Claude for new addresses and approve the shortlist in the chat, Claude can add them straight to your campaigns.</p>`}
  </section>`;
}

actions.approve = async (el) => { try { await approvePending(el.dataset.id); toast('Added to the campaign', 'ok'); app.render(); } catch (e) { toast(e.message, 'err'); } };
actions.reject = async (el) => { try { await rejectPending(el.dataset.id); app.render(); } catch (e) { toast(e.message, 'err'); } };
actions.approveAll = async () => {
  try { for (const p of open()) await approvePending(p.id); toast('All approved', 'ok'); app.render(); } catch (e) { toast(e.message, 'err'); }
};
