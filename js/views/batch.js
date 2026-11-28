import { html, raw } from '../util.js';
import { store, campaignOf, settingNum } from '../store.js';
import { nextBatch, dueFollowups, suggestion } from '../rules.js';
import { actions, ui, app, dot, dueLabel, printAddresses } from '../ui.js';
import { openLogMailing } from '../modals.js';

function current(key) {
  const mode = ui.batchMode[key] || 'new';
  const n = settingNum('batch_size', 20);
  const ls = mode === 'due'
    ? dueFollowups(store.enriched).filter((l) => l.campaign === key).slice(0, n)
    : nextBatch(store.enriched, key, n);
  return { mode, n, ls };
}

export function render(r) {
  const key = r.arg;
  const c = campaignOf(key);
  if (!c) return html`<p class="empty">Unknown campaign.</p>`;
  const { mode, n, ls } = current(key);
  return html`
  <a class="back" href="#/c/${key}">← ${c.name}</a>
  <div class="page-head">
    <div><h1>${dot(c.color)}${mode === 'due' ? 'Follow-up letters due' : 'Next ' + n + ' to mail'}</h1><p class="muted">${mode === 'due' ? 'Due follow-ups, most overdue first.' : 'The next unmailed leads, grouped by cuisine / type and nearest first.'} Change the batch size in Settings.</p></div>
    <div class="btn-row">
      <div class="seg"><button class="${mode === 'new' ? 'on' : ''}" data-act="batchMode" data-camp="${key}" data-mode="new">First mailing</button><button class="${mode === 'due' ? 'on' : ''}" data-act="batchMode" data-camp="${key}" data-mode="due">Follow-ups</button></div>
    </div>
  </div>
  <section class="card">
    <div class="card-head"><h3>${ls.length} ${ls.length === 1 ? 'lead' : 'leads'}</h3>
      <span class="btn-row"><button class="btn" data-act="printBatch" data-camp="${key}" ${ls.length ? '' : raw('disabled')}>Print addresses</button><button class="btn primary" data-act="logBatch" data-camp="${key}" ${ls.length ? '' : raw('disabled')}>Log all ${ls.length} as mailed</button></span></div>
    ${ls.length ? ls.map((l, i) => html`
      <div class="row slim"><span class="dow">${i + 1}</span><a class="lead-link" href="#/lead/${l.id}">${l.name}</a><span class="muted">${l.category || ''}</span><span class="row-text grow">${l.address || ''}</span>${mode === 'due' ? html`<span class="pill" style="background:#FFE9D1;color:#8A4300">${dueLabel(l)}</span>` : html`<span class="muted">${l.distance_km != null ? l.distance_km + ' km' : ''}</span>`}</div>`) : html`<p class="empty">${mode === 'due' ? 'No follow-ups are due for this campaign.' : 'Every lead in this campaign has been mailed. Add or import more.'}</p>`}
  </section>
  <p class="muted">Tip: print the addresses on Off day 1, mail on Off day 2, then tap "Log all as mailed" and attach a photo of the flyer. Each lead's next follow-up date is set for you.</p>`;
}

actions.batchMode = (el) => { ui.batchMode[el.dataset.camp] = el.dataset.mode; app.render(); };
actions.printBatch = (el) => printAddresses(current(el.dataset.camp).ls, 'Envelope addresses');
actions.logBatch = (el) => openLogMailing(current(el.dataset.camp).ls.map((l) => l.id), 'Log this batch as mailed');
