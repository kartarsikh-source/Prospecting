// Website leads: the list for each "Website leads" campaign, the page for one web lead, and the dashboard box.
import { html, fmtMedium, fmtShort, todayISO } from '../util.js';
import { store, campaignOf, setWebStatus, markSpam } from '../store.js';
import { WEB_STATUSES } from '../schema.js';
import { waiting } from '../weblead.js';
import { actions, ui, app, stagePill, dot, toast, confirmBox, mapsUrl } from '../ui.js';

const webLeads = () => store.enriched.filter((l) => l.web);
export const newWebLeads = () => webLeads().filter((l) => l.stage === 'webnew').sort((a, b) => String(a.received).localeCompare(String(b.received)));
const groupName = (l) => (String((l.campaignObj || {}).group).toLowerCase() === 'commercial' ? 'Commercial' : 'Residential');
const waitHtml = (l) => {
  const w = waiting(l.received);
  if (!w.label) return '';
  return html`<span class="${w.late ? 'warn' : 'muted'}">${w.label}${w.late ? ' · past 24 h' : ''}</span>`;
};
const phoneLink = (l) => (l.phone ? html`<a href="tel:${String(l.phone).replace(/[^\d+]/g, '')}">${l.phone}</a>` : '–');

// ---------- dashboard box ----------
export function dashboardBox() {
  const fresh = newWebLeads();
  const w = store.web || {};
  const err = w.error ? html`<section class="card" style="border-left:4px solid #C2410C"><h3>Website leads are not loading</h3><p>${w.error}</p></section>` : '';
  if (!fresh.length) {
    const hint = !w.configured && store.backend.kind !== 'demo'
      ? html`<section class="card"><h3>Website leads</h3><p class="muted">Not connected yet. Paste your "Website Leads" sheet ID in <a href="#/settings">Settings</a> and web enquiries will appear here.</p></section>`
      : '';
    return html`${err}${hint}`;
  }
  return html`${err}
  <section class="card" style="border:2px solid #0E8F8F;background:#F2FBFA">
    <div class="card-head"><h3>New web leads (${fresh.length})</h3><span class="muted">Reply within 24 hours</span></div>
    ${fresh.slice(0, 8).map((l) => html`
      <div class="row">
        <div class="row-main"><a class="lead-link" href="#/lead/${l.id}"><b>${l.name}</b></a><small class="muted">${groupName(l)} · ${l.interest || 'Website enquiry'}</small></div>
        <span class="row-text">${l.phone ? html`<a href="tel:${String(l.phone).replace(/[^\d+]/g, '')}">${l.phone}</a>` : l.email || ''}</span>
        ${waitHtml(l)}
        <button class="btn small primary" data-act="webStatus" data-id="${l.id}" data-status="contacted">Mark contacted</button>
      </div>`)}
    ${fresh.length > 8 ? html`<small class="muted">+ ${fresh.length - 8} more in the Website leads lists</small>` : ''}
  </section>`;
}

// ---------- list for one web campaign ----------
const SECTIONS = [
  { key: 'webnew', label: 'New web leads', stages: ['webnew'], open: true, warn: true },
  { key: 'contacted', label: 'Contacted', stages: ['contacted'], open: true },
  { key: 'appointment', label: 'Appointment', stages: ['appointment'], open: true },
  { key: 'client', label: 'Clients', stages: ['client'], open: true },
  { key: 'closed', label: 'Not interested', stages: ['closed'], open: false }
];
const S = (key) => (ui.camp['web:' + key] ||= { open: {} });

export function renderList(r) {
  const key = r.arg;
  const c = campaignOf(key);
  const s = S(key);
  const all = store.enriched.filter((l) => l.campaign === key).sort((a, b) => String(b.received).localeCompare(String(a.received)));
  const secs = SECTIONS.map((sec) => ({ ...sec, rows: all.filter((l) => sec.stages.includes(l.stage)), isOpen: sec.key in s.open ? s.open[sec.key] : sec.open })).filter((x) => x.rows.length);
  const row = (l) => html`
    <div class="tr">
      <a class="lead-link" href="#/lead/${l.id}">${l.name}</a>
      <span>${l.interest || 'Website enquiry'}</span>
      <span>${phoneLink(l)}</span>
      <span>${l.received ? fmtShort(l.received.slice(0, 10)) : '–'} ${l.stage === 'webnew' ? waitHtml(l) : ''}</span>
      <span>${l.source}</span>
      <span>${stagePill(l.stage)}</span>
    </div>`;
  return html`
  <div class="page-head">
    <div><h1>${dot(c.color)}${c.name} · ${String(c.group).toLowerCase() === 'commercial' ? 'Commercial' : 'Residential'}</h1>
    <p class="muted">${all.length} web ${all.length === 1 ? 'lead' : 'leads'} · ${all.filter((l) => l.stage === 'webnew').length} new · ${key.startsWith('web-social') ? 'calls and messages logged from your social posts' : 'from the contact form on your website'}</p></div>
    <div class="btn-row"><button class="btn" data-act="refreshData">↻ Check for new leads</button></div>
  </div>
  <div class="card tbl-wrap"><div class="tbl" style="--cols:2fr 1.2fr 1.3fr 1.6fr 1.6fr 1.2fr">
    <div class="tr th"><span>NAME</span><span>INTEREST</span><span>PHONE</span><span>RECEIVED</span><span>SOURCE</span><span>STATUS</span></div>
    ${secs.map((sec) => html`
      <div class="tr sec" style="display:flex;background:#F6F8FB;padding:10px 20px">
        <button type="button" class="btn ghost small" data-act="toggleWebSec" data-camp="${key}" data-sec="${sec.key}" aria-expanded="${sec.isOpen}">${sec.isOpen ? '▾' : '▸'} <b class="${sec.warn ? 'warn' : ''}">${sec.label}</b> <span class="muted">(${sec.rows.length})${sec.isOpen ? '' : ' – tap to show'}</span></button>
      </div>
      ${sec.isOpen ? sec.rows.map(row) : ''}`)}
    ${all.length ? '' : html`<p class="empty pad">${key.startsWith('web-social') ? 'No leads from posts yet. Log a call or message on the Social posts page.' : 'No web leads here yet. When someone fills in the form on your website, they appear here.'}</p>`}
  </div></div>`;
}

// ---------- the page for one web lead ----------
export function renderLead(l) {
  const c = l.campaignObj;
  const notes = store.t.Activity.filter((a) => a.lead_id === l.id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(a.created + a.id) < String(b.created + b.id) ? 1 : -1));
  const recv = l.received ? fmtMedium(l.received.slice(0, 10)) + ' at ' + l.received.slice(11, 16) : '–';
  return html`
  <a class="back" href="#/c/${l.campaign}">← ${c.name || 'Back'} · ${groupName(l)}</a>
  <div class="page-head">
    <div><h1>${l.name}</h1><p class="muted">${l.interest || 'Website enquiry'} · ${groupName(l)} · Web lead</p></div>
    <div class="btn-row">${stagePill(l.stage)}</div>
  </div>
  <div class="cols">
    <div class="stack grow1">
      <section class="card">
        <h3>Contact</h3>
        <dl>
          <dt>Phone</dt><dd>${phoneLink(l)}</dd>
          <dt>Email</dt><dd>${l.email ? html`<a href="mailto:${l.email}">${l.email}</a>` : '–'}</dd>
          ${l.address ? html`<dt>Property address</dt><dd>${l.address}</dd>` : ''}
          <dt>Interested in</dt><dd>${l.interest || '–'}</dd>
          <dt>Received</dt><dd>${recv} ${l.stage === 'webnew' ? waitHtml(l) : ''}</dd>
          <dt>Came from</dt><dd>${l.source || '–'}</dd>
        </dl>
        <div class="btn-row">
          ${l.phone ? html`<a class="btn primary" href="tel:${String(l.phone).replace(/[^\d+]/g, '')}">Call</a>` : ''}
          ${l.email ? html`<a class="btn" href="mailto:${l.email}">Email</a>` : ''}
          ${l.address ? html`<a class="btn" href="${mapsUrl({ name: '', address: l.address })}" target="_blank" rel="noopener">Maps</a>` : ''}
        </div>
      </section>
      <section class="card">
        <h3>Status</h3>
        <div class="btn-row" style="flex-wrap:wrap">
          ${WEB_STATUSES.map((st) => html`<button class="btn ${(l.status || 'new') === st.v ? 'primary' : ''}" data-act="webStatus" data-id="${l.id}" data-status="${st.v}">${st.l}</button>`)}
        </div>
        <button class="btn ghost danger" data-act="markSpam" data-id="${l.id}">Mark as spam</button>
      </section>
    </div>
    <div class="stack grow2">
      <section class="card">
        <h3>Their message</h3>
        <p class="pre">${l.message || 'No message.'}</p>
      </section>
      <section class="card">
        <h3>Notes and history</h3>
        ${notes.length ? notes.map((a) => html`<div class="tl"><span class="tl-date">${fmtShort(a.date)}</span><span class="tl-body">${a.text}</span><span class="pill gray">Note</span></div>`) : html`<p class="empty">Nothing yet.</p>`}
        <textarea id="noteText" rows="3" placeholder="A call, a voicemail, what you agreed…"></textarea>
        <div class="btn-row"><button class="btn primary" data-act="saveNote" data-id="${l.id}">Save note</button></div>
      </section>
    </div>
  </div>`;
}

actions.webStatus = async (el) => {
  try {
    await setWebStatus(el.dataset.id, el.dataset.status);
    app.render();
  } catch (e) { toast(e.message, 'err'); }
};
actions.markSpam = async (el) => {
  if (!(await confirmBox('Mark this lead as spam? It disappears from your lists but stays in your sheet (archived), so it is never imported again.', 'Mark as spam'))) return;
  try {
    await markSpam(el.dataset.id);
    location.hash = '#/';
  } catch (e) { toast(e.message, 'err'); }
};
actions.toggleWebSec = (el) => {
  const s = S(el.dataset.camp);
  const sec = SECTIONS.find((x) => x.key === el.dataset.sec);
  s.open[sec.key] = !(sec.key in s.open ? s.open[sec.key] : sec.open);
  app.render();
};
