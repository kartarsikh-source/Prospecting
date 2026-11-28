import { html, fmtShort, groupBy } from '../util.js';
import { store } from '../store.js';
import { dueFollowups, callbacks, upcomingFollowups, suggestion } from '../rules.js';
import { RESPONSE_LABEL } from '../schema.js';
import { actions, dot, dueLabel, printAddresses } from '../ui.js';
import { openLogMailing } from '../modals.js';

export function render() {
  const due = dueFollowups(store.enriched);
  const calls = callbacks(store.enriched);
  const soon = upcomingFollowups(store.enriched, store.today, 21);
  const groups = groupBy(due, 'campaign');
  const lastResp = (l) => {
    const a = store.t.Activity.filter((x) => x.lead_id === l.id && x.type === 'response').sort((p, q) => (p.date < q.date ? 1 : -1))[0];
    return a ? `${RESPONSE_LABEL[a.status] || a.status}${a.text ? ': ' + a.text : ''}` : l.response ? RESPONSE_LABEL[l.response] || l.response : '';
  };
  return html`
  <div class="page-head"><div><h1>Follow-ups</h1><p class="muted">Who is due for the next touch, and what to send. Maximum 3 mailings per address, a different message each time.</p></div></div>
  ${Object.keys(groups).length ? Object.entries(groups).map(([k, ls]) => {
    const c = store.t.Campaigns.find((x) => x.key === k) || { name: k, color: '#999' };
    return html`
    <section class="card">
      <div class="card-head"><h3>${dot(c.color)}${c.name} · ${ls.length} due</h3>
        <span class="btn-row"><button class="btn" data-act="printGroup" data-camp="${k}">Print addresses</button><button class="btn primary" data-act="logGroup" data-camp="${k}">Log mailing for all ${ls.length}</button></span></div>
      ${ls.map((l) => html`
        <div class="row">
          <div class="row-main"><a class="lead-link" href="#/lead/${l.id}">${l.name}</a><small class="muted">${[l.area, 'last mailed ' + fmtShort(l.last)].filter(Boolean).join(' · ')}</small></div>
          <span class="pill gray">Touch ${l.touches + 1} of 3</span>
          <span class="row-text">${suggestion(l)}${l.review ? html` <span class="pill amber">Review results first</span>` : ''}</span>
          <span class="pill" style="background:#FFE9D1;color:#8A4300">${dueLabel(l)}</span>
          <span class="btn-row"><button class="btn" data-act="logMail" data-id="${l.id}">Log mailing</button><button class="btn ghost" data-act="logResp" data-id="${l.id}">Responded</button></span>
        </div>`)}
    </section>`;
  }) : html`<section class="card"><p class="empty">Nothing is due right now.</p></section>`}
  <section class="card">
    <div class="card-head"><h3>Needs a personal follow-up (${calls.length})</h3></div>
    ${calls.length ? calls.map((l) => html`
      <div class="row">
        <div class="row-main"><a class="lead-link" href="#/lead/${l.id}">${l.name}</a><small class="muted">${l.campaignObj.name || ''}${l.phone ? ' · ' + l.phone : ''}</small></div>
        <span class="row-text grow">${lastResp(l)}</span>
        <span class="btn-row">${l.phone ? html`<a class="btn" href="tel:${l.phone}">Call</a>` : ''}<button class="btn ghost" data-act="logResp" data-id="${l.id}">Update</button></span>
      </div>`) : html`<p class="empty">No responders waiting. Responses you log show up here.</p>`}
  </section>
  <section class="card">
    <div class="card-head"><h3>Coming up in the next 3 weeks (${soon.length})</h3></div>
    ${soon.length ? soon.map((l) => html`
      <div class="row slim"><a class="lead-link" href="#/lead/${l.id}">${l.name}</a><span class="muted">${l.campaignObj.name || ''}</span><span class="row-text grow">Touch ${l.touches + 1}: ${suggestion(l)}</span><span class="muted">${fmtShort(l.next)}</span></div>`) : html`<p class="empty">Nothing scheduled soon.</p>`}
  </section>`;
}

const dueIds = (k) => dueFollowups(store.enriched).filter((l) => l.campaign === k);
actions.logGroup = (el) => openLogMailing(dueIds(el.dataset.camp).map((l) => l.id), 'Log follow-up mailing');
actions.printGroup = (el) => printAddresses(dueIds(el.dataset.camp), 'Follow-up addresses');
