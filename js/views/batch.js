import { html, raw } from '../util.js';
import { store, campaignOf, settingNum, flyerFor } from '../store.js';
import { nextBatch, dueFollowups, suggestion } from '../rules.js';
import { actions, ui, app, dot, dueLabel, toast } from '../ui.js';
import { buildBatchPdf, openPdf } from '../flyers.js';
import { openLogMailing } from '../modals.js';

function current(key) {
  const mode = ui.batchMode[key] || 'new';
  const n = settingNum('batch_size', 20);
  const ls = mode === 'due'
    ? dueFollowups(store.enriched).filter((l) => l.campaign === key).slice(0, n)
    : nextBatch(store.enriched, key, n);
  // each lead gets the generic flyer for ITS next touch, so follow-ups can mix touch 2 and 3
  const byTouch = {};
  for (const l of ls) (byTouch[(l.touches || 0) + 1] ||= []).push(l);
  const groups = Object.entries(byTouch).map(([t, list]) => ({ touch: Number(t), list, flyer: flyerFor(key, Number(t)) }));
  return { mode, n, ls, groups, missing: groups.filter((g) => !g.flyer) };
}

export function render(r) {
  const key = r.arg;
  const c = campaignOf(key);
  if (!c) return html`<p class="empty">Unknown campaign.</p>`;
  const { mode, n, ls, groups, missing } = current(key);
  const blocked = !ls.length || missing.length > 0;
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
      <span class="btn-row"><button class="btn primary" data-act="logBatch" data-camp="${key}" ${blocked ? raw('disabled') : ''}>Log all ${ls.length} as mailed</button></span></div>
    ${groups.map((g) => g.flyer
      ? html`<div class="row slim"><span class="grow"><b>Touch ${g.touch} flyer:</b> ${g.flyer.name} <span class="muted">· ${g.list.length} ${g.list.length === 1 ? 'copy' : 'copies'}, each with its own address</span></span><button class="btn" data-act="printFlyers" data-camp="${key}" data-touch="${g.touch}">Print ${g.list.length} ${g.list.length === 1 ? 'flyer' : 'flyers'} (PDF)</button></div>`
      : html`<p class="note-box">No touch ${g.touch} flyer saved for ${c.name} yet, so printing and logging are switched off. Add the generic flyer in <a href="#/settings">Settings → Flyer templates</a>.</p>`)}
    ${ls.length ? ls.map((l, i) => html`
      <div class="row slim"><span class="dow">${i + 1}</span><a class="lead-link" href="#/lead/${l.id}">${l.name}</a><span class="muted">${l.category || ''}</span><span class="row-text grow">${l.address || ''}</span>${mode === 'due' ? html`<span class="pill" style="background:#FFE9D1;color:#8A4300">${dueLabel(l)}</span>` : html`<span class="muted">${l.distance_km != null ? l.distance_km + ' km' : ''}</span>`}</div>`) : html`<p class="empty">${mode === 'due' ? 'No follow-ups are due for this campaign.' : 'Every lead in this campaign has been mailed. Add or import more.'}</p>`}
  </section>
  <p class="muted">Tip: print the flyers on Off day 1 (the address shows through the window envelope), mail on Off day 2, then tap "Log all as mailed". The flyer is linked to each lead and the next follow-up date is set for you.</p>`;
}

actions.batchMode = (el) => { ui.batchMode[el.dataset.camp] = el.dataset.mode; app.render(); };
actions.printFlyers = async (el) => {
  const g = current(el.dataset.camp).groups.find((x) => x.touch === Number(el.dataset.touch));
  if (!g || !g.flyer) return toast('No flyer saved for this touch yet.', 'err');
  try {
    const n = (k) => { const v = parseFloat(store.settings[k]); return Number.isFinite(v) ? v : undefined; };
    await openPdf(async () => buildBatchPdf(await store.backend.fetchFileBlob(g.flyer.id), g.list, { x: n('flyer_addr_x'), y: n('flyer_addr_y') }));
  } catch (e) { toast('Could not make the flyers: ' + e.message, 'err'); }
};
actions.logBatch = (el) => openLogMailing(current(el.dataset.camp).ls.map((l) => l.id), 'Log this batch as mailed');
