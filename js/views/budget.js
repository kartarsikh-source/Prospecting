import { html, money, num, monthOf, fmtShort, isoOf } from '../util.js';
import { liveMailings, store, view } from '../store.js';
import { monthSpend, supplyLedger, isOpening } from '../rules.js';
import { actions, ui, app, dot } from '../ui.js';
import { openExpense } from '../modals.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shiftMonth = (ym, d) => {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return isoOf(dt).slice(0, 7);
};
// unit prices are small, so show 3 decimals under 10 cents
const unitMoney = (v) => (v === null || v === undefined ? 'price not entered' : '$' + (v < 0.1 ? v.toFixed(3) : v.toFixed(2)));
const qty = (v) => (Math.round(v * 100) / 100).toLocaleString('en-CA');

export function render() {
  const st = view();
  const ym = ui.month || monthOf(store.today);
  const [y, m] = ym.split('-').map(Number);
  const target = num(store.settings.monthly_budget, 100);
  const sp = monthSpend(st, ym);
  const L = supplyLedger(st);
  const left = target - sp.spent;
  const byCamp = store.t.Campaigns.map((c) => {
    const ms = liveMailings().filter((x) => x.campaign === c.key && monthOf(x.date) === ym);
    return { c, pieces: ms.length, allocated: ms.reduce((s, x) => s + num(x.cost), 0) };
  });
  const exp = store.t.Expenses.filter((x) => monthOf(x.date) === ym).sort((a, b) => (a.date < b.date ? 1 : -1));
  const method = L.method === 'latest' ? 'latest price paid' : 'weighted average (total paid ÷ total bought)';
  return html`
  <div class="page-head">
    <div><h1>Budget</h1><p class="muted">Target ${money(target)} a month of purchases. Spent means money you actually paid out.</p></div>
    <div class="btn-row"><button class="btn" data-act="monthShift" data-d="-1" aria-label="Previous month">‹</button><b class="month">${MONTHS[m - 1]} ${y}</b><button class="btn" data-act="monthShift" data-d="1" aria-label="Next month">›</button><button class="btn primary" data-act="addExpense">+ Log a purchase</button></div>
  </div>
  <section class="stats">
    <div class="card stat"><span>Spent this month</span><b>${money(sp.spent)}</b></div>
    <div class="card stat"><span>Left of ${money(target)} target</span><b class="${left < 0 ? 'warn' : ''}">${money(left)}</b></div>
    <div class="card stat"><span>Cost per piece</span><b>${L.perPiece > 0 ? unitMoney(L.perPiece) : '–'}</b></div>
    <div class="card stat"><span>Pieces left (supplies)</span><b>${L.piecesLeft === null ? '–' : L.piecesLeft.toLocaleString('en-CA')}</b></div>
    <div class="card stat"><span>Pieces mailed this month</span><b>${sp.pieces}</b></div>
  </section>
  <section class="card"><div class="bar big"><i style="width:${Math.min(100, Math.round((sp.spent / (target || 1)) * 100))}%;background:${left < 0 ? '#C2410C' : '#2F5BEA'}"></i></div>
    <small class="muted">Purchases this month: ${money(sp.spent)}. The ${money(sp.allocated)} cost recorded on this month's ${sp.pieces} mailings is an allocation of what you already bought, so it is not added to spending.</small></section>
  <section class="card"><h3>Supplies</h3>
    <div class="tbl" style="--cols:1.3fr 1fr 1fr 1fr 1.3fr;min-width:0">
      <div class="tr th"><span>SUPPLY</span><span>BOUGHT</span><span>USED</span><span>LEFT</span><span>AVERAGE COST EACH</span></div>
      ${L.rows.map((r) => html`<div class="tr"><b>${r.label}</b>${r.tracked
        ? html`<span>${qty(r.bought)}</span><span>${qty(r.used)}${r.usesPer !== 1 ? html` <small class="muted">(${r.usesPer} per piece)</small>` : ''}</span><span class="${r.left < 0 ? 'warn' : ''}"><b>${qty(r.left)}</b></span><span>${unitMoney(r.avg)}${r.unpriced > 0 && r.avg !== null ? html` <small class="muted">(${qty(r.unpriced)} unpriced)</small>` : ''}</span>`
        : html`<span class="muted" style="grid-column: span 4">None logged yet. Not counted in pieces left or cost per piece.</span>`}</div>`)}
    </div>
    <p class="muted">Cost per piece = the sum of the averages above${L.missingPrice.length ? ' (no price yet for ' + L.missingPrice.join(', ') + ', so they count as $0)' : ''}. Pieces left = the smallest supply left${L.limiting ? ' (' + L.limiting.label.toLowerCase() + ' right now)' : ''}. Average method: ${method}. You can change it in Settings.</p>
  </section>
  <div class="cols">
    <section class="card grow1"><h3>Mailing cost by campaign</h3><p class="muted">Allocation for insights, not spending.</p>
      ${byCamp.map((b) => html`<div class="row slim"><span>${dot(b.c.color)}${b.c.name}</span><span class="grow muted">${b.pieces} pieces</span><b>${money(b.allocated)}</b></div>`)}
    </section>
    <section class="card grow2"><h3>Purchases</h3>
      ${exp.length ? exp.map((e) => html`<div class="row slim"><span class="dow">${fmtShort(e.date)}</span><span>${e.category}${e.qty ? ' × ' + qty(num(e.qty)) : ''}</span><span class="grow muted">${e.note || ''}</span>${isOpening(e) ? html`<span class="pill gray">Opening stock</span>` : ''}<b>${e.amount === null || e.amount === undefined || e.amount === '' ? '–' : money(e.amount)}</b></div>`) : html`<p class="empty">No purchases logged this month. Log stamps, paper, envelopes and ink when you buy them.</p>`}
    </section>
  </div>`;
}

actions.monthShift = (el) => { ui.month = shiftMonth(ui.month || monthOf(store.today), Number(el.dataset.d)); app.render(); };
actions.addExpense = () => openExpense();
