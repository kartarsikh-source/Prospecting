import { html, raw, money, pct } from '../util.js';
import { store, view } from '../store.js';
import { insights } from '../rules.js';

const COLS = raw('grid-template-columns:1.8fr .7fr .7fr .7fr 1fr 1fr');

function table(title, rows, label = (k) => k, note = '') {
  const max = Math.max(0.0001, ...rows.map((r) => r.rate));
  return html`
  <section class="card">
    <h3>${title}</h3>${note ? html`<p class="muted">${note}</p>` : ''}
    ${rows.length ? html`
    <div class="itbl">
      <div class="itr th" style="${COLS}"><span></span><span>Mailed</span><span>Replies</span><span>Rate</span><span>Cost / reply</span><span>Cost / client</span></div>
      ${rows.map((r) => html`
      <div class="itr" style="${COLS}"><span class="ilabel"><b>${label(r.key)}</b><i class="bar slim"><i style="width:${Math.round((r.rate / max) * 100)}%"></i></i></span><span>${r.mailings}</span><span>${r.replies}</span><span>${pct(r.rate)}</span><span>${r.costPerReply != null ? money(r.costPerReply) : '–'}</span><span>${r.costPerClient != null ? money(r.costPerClient) : '–'}</span></div>`)}
    </div>` : html`<p class="empty">Nothing to compare yet.</p>`}
  </section>`;
}

export function render() {
  const camps = Object.fromEntries(store.t.Campaigns.map((c) => [c.key, c.name]));
  const ins = insights(view(), store.enriched);
  const few = ins.mailings < 20;
  return html`
  <div class="page-head"><div><h1>Insights</h1><p class="muted">What is working. Every mailing and response is linked to the lead, the flyer or letter, the touch and the cost.</p></div></div>
  ${few ? html`<p class="note-box">Only ${ins.mailings} mailings logged so far, so treat these numbers as early hints. They get useful after a few dozen mailings and a few replies.</p>` : ''}
  <section class="stats">
    <div class="card stat"><span>Mailings logged</span><b>${ins.mailings}</b></div>
    <div class="card stat"><span>Mailing cost (all mailings)</span><b>${money(ins.mailCost)}</b></div>
    <div class="card stat"><span>Leads that replied</span><b>${ins.replies}</b></div>
    <div class="card stat"><span>Cost per reply</span><b>${ins.costPerReply != null ? money(ins.costPerReply) : '–'}</b></div>
    <div class="card stat"><span>Cost per interested lead</span><b>${ins.costPerPositive != null ? money(ins.costPerPositive) : '–'}</b></div>
    <div class="card stat"><span>Cost per client</span><b>${ins.costPerClient != null ? money(ins.costPerClient) : '–'}</b></div>
  </section>
  <div class="cols">
    <div class="stack grow1">${table('By group', ins.byGroup, (k) => k[0].toUpperCase() + k.slice(1), 'Commercial (businesses) against residential (homes and complexes).')}${table('By touch', ins.byTouch, (k) => k, 'Does the first, second or third mailing get replies?')}${table('By campaign', ins.byCampaign, (k) => camps[k] || k)}</div>
    <div class="stack grow1">${table('By flyer or letter', ins.byPiece, (k) => k, 'Which message works best? Use the same name each time you log it.')}${table('By cuisine / type', ins.byCategory)}${table('By neighbourhood', ins.byArea)}</div>
  </div>
  <p class="muted">A "reply" is any response you logged (interested, call back, client or not interested). The reply is credited to the mailing you chose when you logged it (usually the last one sent). All costs here are mailing cost only (cost per piece × pieces mailed). What you paid for supplies is on the Budget page.</p>`;
}
