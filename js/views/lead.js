import { html, fmtMedium, fmtShort, money, todayISO } from '../util.js';
import { store, leadById, addNote, archiveLead, markReturned } from '../store.js';
import { RESPONSE_LABEL } from '../schema.js';
import { suggestion, costTrail } from '../rules.js';
import { actions, app, stagePill, dueLabel, mapsUrl, thumb, toast, confirmBox, dot, $ } from '../ui.js';
import { openLogMailing, openLogResponse, openLeadForm } from '../modals.js';
import * as webleads from './webleads.js';

// Drive files are private to one Google account. Without authuser, a browser signed into a different account shows "file not found" (404).
const driveUrl = (id) => {
  const acct = String(store.settings.drive_account || '').trim();
  return 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view' + (acct ? '?authuser=' + encodeURIComponent(acct) : '');
};
// The flyer or letter that went out. PDFs open in Google Drive (signed-in tab); photos saved by the app keep their thumbnail.
const flyer = (m) => (/\.pdf$/i.test(String(m.file_name || ''))
  ? html`<a class="btn small" href="${driveUrl(m.file_id)}" target="_blank" rel="noopener">Open flyer (PDF)</a><small class="muted">${m.file_name}</small>`
  : thumb(m.file_id, m.file_name));

export function render(r) {
  const l = leadById(r.arg);
  if (!l) return html`<p class="empty">That lead wasn't found (it may have been archived). <a href="#/">Back to the dashboard</a></p>`;
  if (l.web) return webleads.renderLead(l);
  const c = l.campaignObj;
  const events = [
    ...l.mailings.map((m) => ({ kind: 'mail', date: m.date, key: m.created + m.id, m })),
    ...store.t.Activity.filter((a) => a.lead_id === l.id).map((a) => ({ kind: a.type, date: a.date, key: a.created + a.id, a }))
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.key < b.key ? 1 : -1));
  const files = [...new Map(l.mailings.filter((m) => m.file_id).map((m) => [m.file_id, m])).values()];
  const trail = costTrail(l.mailings);
  const costOf = Object.fromEntries(trail.map((t) => [t.m.id, t]));
  const totalCost = trail.length ? trail[trail.length - 1].total : 0;
  const canMail = !['client', 'closed', 'complete'].includes(l.stage);

  return html`
  <a class="back" href="#/c/${l.campaign}">← ${c.name || 'Back'}</a>
  <div class="page-head">
    <div><h1>${l.name}</h1><p class="muted">${[l.category, l.area].filter(Boolean).join(' · ')}</p></div>
    <div class="btn-row">
      ${stagePill(l.stage)}
      ${canMail ? html`<button class="btn primary" data-act="logMail" data-id="${l.id}">Log a mailing</button>` : ''}
      <button class="btn" data-act="logResp" data-id="${l.id}">Log a response</button>
      <button class="btn" data-act="returnedMail" data-id="${l.id}">Returned mail</button>
      <button class="btn" data-act="editLead" data-id="${l.id}">Edit</button>
    </div>
  </div>
  <div class="cols">
    <div class="stack grow1">
      <section class="card">
        <h3>Contact</h3>
        <dl>
          <dt>Address</dt><dd>${l.address || '–'}</dd>
          <dt>Owner / contact</dt><dd>${l.owner || 'Not recorded yet'}</dd>
          <dt>Phone</dt><dd>${l.phone ? html`<a href="tel:${l.phone}">${l.phone}</a>` : '–'}</dd>
          ${l.units != null ? html`<dt>Units</dt><dd>${l.units}</dd>` : ''}
          <dt>From home</dt><dd>${l.distance_km != null ? l.distance_km + ' km' : '–'}</dd>
        </dl>
        ${l.address ? html`<a class="btn" href="${mapsUrl(l)}" target="_blank" rel="noopener">Open in Maps</a>` : ''}
      </section>
      <section class="card">
        <h3>Status</h3>
        <dl>
          <dt>Campaign</dt><dd>${dot(c.color || '#999')}${c.name}</dd>
          <dt>Touches</dt><dd>${l.touches} of 3</dd>
          <dt>Mailing cost so far</dt><dd>${money(totalCost)}${trail.length ? html` <small class="muted">(${trail.length} ${trail.length === 1 ? 'mailing' : 'mailings'})</small>` : ''}</dd>
          <dt>Last mailed</dt><dd>${l.last ? fmtMedium(l.last) : 'Not yet'}</dd>
          <dt>Next follow-up</dt><dd class="${l.stage === 'due' ? 'warn' : ''}">${l.next ? fmtMedium(l.next) + (l.stage === 'due' ? ' (' + dueLabel(l) + ')' : '') : l.stage === 'new' ? 'Not mailed yet' : '–'}</dd>
          <dt>Source</dt><dd>${l.source || '–'}</dd>
        </dl>
        ${l.review ? html`<p class="note-box">Review the results so far before sending touch 3.</p>` : ''}
        <button class="btn ghost danger" data-act="archiveLead" data-id="${l.id}">Archive this lead</button>
      </section>
    </div>
    <div class="stack grow2">
      <section class="card">
        <h3>Mailing history</h3>
        ${l.next && canMail && l.stage !== 'responded' ? html`<div class="tl next"><span class="tl-date">${fmtShort(l.next)}</span><span class="tl-body"><b>Touch ${l.touches + 1}: ${suggestion(l)}</b><small class="muted">${l.stage === 'due' ? 'Due now' : 'Scheduled by your follow-up rules'}</small></span>${stagePill(l.stage === 'due' ? 'due' : 'mailed')}</div>` : ''}
        ${l.stage === 'new' ? html`<div class="tl next"><span class="tl-date">Next</span><span class="tl-body"><b>Touch 1: first mailing (cold flyer)</b></span>${stagePill('new')}</div>` : ''}
        ${events.length ? events.map((e) => (e.kind === 'mail' ? html`
          <div class="tl"><span class="tl-date">${fmtShort(e.date)}</span>
            <span class="tl-body"><b>Touch ${e.m.touch_no || '?'}: ${e.m.piece || 'Mailing'}</b><small class="muted">${[e.m.method, 'cost ' + money(e.m.cost), costOf[e.m.id] ? 'running total ' + money(costOf[e.m.id].total) : '', e.m.notes].filter(Boolean).join(' · ')}</small>${e.m.file_id ? flyer(e.m) : html`<small class="muted">No flyer copy saved</small>`}</span>
            <span class="pill" style="background:#E3ECFF;color:#1D3FA8">Mailed</span></div>`
          : e.kind === 'response' ? html`
          <div class="tl"><span class="tl-date">${fmtShort(e.date)}</span>
            <span class="tl-body"><b>Response: ${RESPONSE_LABEL[e.a.status] || e.a.status}</b>${replyCost(e.a, trail) ? html`<small class="muted">${replyCost(e.a, trail)}</small>` : ''}<small>${e.a.text}</small></span>
            <span class="pill" style="background:#DDF3E4;color:#14663A">Response</span></div>`
          : html`
          <div class="tl"><span class="tl-date">${fmtShort(e.date)}</span>
            <span class="tl-body"><b>Note</b><small>${e.a.text}</small></span>
            <span class="pill gray">Note</span></div>`)) : html`<p class="empty">No history yet.</p>`}
      </section>
      <section class="card">
        <h3>Add a note</h3>
        <textarea id="noteText" rows="3" placeholder="A call, a visit, something you noticed…"></textarea>
        <div class="btn-row"><button class="btn primary" data-act="saveNote" data-id="${l.id}">Save note</button></div>
        ${l.notes ? html`<p class="muted pre">Original notes: ${l.notes}</p>` : ''}
      </section>
      <section class="card">
        <h3>Copies of what was sent</h3>
        ${files.length ? html`<div class="thumbs">${files.map((m) => html`<div>${flyer(m)}<small class="muted">${fmtShort(m.date)} · touch ${m.touch_no || '?'}</small></div>`)}</div>` : html`<p class="muted">Attach a photo or PDF when you log a mailing and it appears here, saved in your Google Drive.</p>`}
      </section>
    </div>
  </div>`;
}

// "Reply at touch 1 · cost to get it $0.66" (uses what was recorded; works it out for older responses)
function replyCost(a, trail) {
  let touch = a.touch_no;
  let cost = a.cost_to_reply;
  if ((cost === null || cost === undefined || cost === '') && a.mailing_id) {
    const i = trail.findIndex((t) => t.m.id === a.mailing_id);
    if (i >= 0) { cost = trail[i].total; touch = touch || trail[i].m.touch_no || i + 1; }
  }
  if (cost === null || cost === undefined || cost === '') return '';
  return `Reply came from touch ${touch || '?'} · cost to get it ${money(cost)}`;
}
actions.returnedMail = async (el) => {
  const reason = window.prompt('Why did it come back? (e.g. moved, closed, wrong address). This archives the lead; nothing is deleted.');
  if (reason === null) return;
  try { await markReturned(el.dataset.id, todayISO(), reason.trim()); toast('Archived as returned mail', 'ok'); location.hash = '#/'; app.render(); } catch (e) { toast('Could not save: ' + e.message, 'err'); }
};
actions.logMail = (el) => openLogMailing([el.dataset.id]);
actions.logResp = (el) => openLogResponse(el.dataset.id);
actions.editLead = (el) => openLeadForm({ lead: store.t.Leads.find((x) => x.id === el.dataset.id) });
actions.saveNote = async (el) => {
  const box = $('#noteText');
  const text = box && box.value.trim();
  if (!text) return toast('Type a note first.', 'err');
  try {
    await addNote(el.dataset.id, todayISO(), text);
    app.render();
  } catch (e) {
    toast(e.message, 'err');
  }
};
actions.archiveLead = async (el) => {
  if (!(await confirmBox('Archive this lead? It disappears from lists but stays in your sheet (the archived column is set to TRUE).', 'Archive'))) return;
  try {
    await archiveLead(el.dataset.id);
    location.hash = '#/';
  } catch (e) {
    toast(e.message, 'err');
  }
};
