import { html, money, num, monthOf, addDays, fmtShort, parseDate, isoOf } from '../util.js';
import { liveMailings, store } from '../store.js';
import { monthSpend, stampsBoughtAllTime } from '../rules.js';
import { actions, ui, app, dot } from '../ui.js';
import { openExpense } from '../modals.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shiftMonth = (ym, d) => {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return isoOf(dt).slice(0, 7);
};

export function render() {
  const ym = ui.month || monthOf(store.today);
  const [y, m] = ym.split('-').map(Number);
  const target = num(store.settings.monthly_budget, 100);
  const cost = num(store.settings.cost_per_piece, 1.14);
  const sp = monthSpend(store.t && { mailings: liveMailings(), expenses: store.t.Expenses }, ym);
  const left = target - sp.total;
  const byCamp = store.t.Campaigns.map((c) => {
    const ms = liveMailings().filter((x) => x.campaign === c.key && monthOf(x.date) === ym);
    const ex = store.t.Expenses.filter((x) => x.campaign === c.key && monthOf(x.date) === ym);
    return { c, pieces: ms.length, spend: ms.reduce((s, x) => s + num(x.cost), 0) + ex.reduce((s, x) => s + num(x.amount), 0) };
  });
  const exp = store.t.Expenses.filter((x) => monthOf(x.date) === ym).sort((a, b) => (a.date < b.date ? 1 : -1));
  return html`
  <div class="page-head">
    <div><h1>Budget</h1><p class="muted">Target ${money(target)} a month, about ${money(cost)} per stamp. Change these in Settings.</p></div>
    <div class="btn-row"><button class="btn" data-act="monthShift" data-d="-1" aria-label="Previous month">‹</button><b class="month">${MONTHS[m - 1]} ${y}</b><button class="btn" data-act="monthShift" data-d="1" aria-label="Next month">›</button><button class="btn primary" data-act="addExpense">+ Add expense</button></div>
  </div>
  <section class="stats">
    <div class="card stat"><span>Spent this month</span><b>${money(sp.total)}</b></div>
    <div class="card stat"><span>Remaining</span><b class="${left < 0 ? 'warn' : ''}">${money(left)}</b></div>
    <div class="card stat"><span>Pieces mailed</span><b>${sp.pieces}</b></div>
    <div class="card stat"><span>Pieces you can still afford</span><b>${cost > 0 ? Math.max(0, Math.floor(left / cost)) : '–'}</b></div>
    <div class="card stat"><span>Stamps bought (all time)</span><b>${stampsBoughtAllTime(store.t && { expenses: store.t.Expenses })}</b></div>
  </section>
  <section class="card"><div class="bar big"><i style="width:${Math.min(100, Math.round((sp.total / (target || 1)) * 100))}%;background:${left < 0 ? '#C2410C' : '#2F5BEA'}"></i></div>
    <small class="muted">${money(sp.mailCost)} on mailings (cost recorded on each mailing) + ${money(sp.other)} on other expenses</small></section>
  <div class="cols">
    <section class="card grow1"><h3>By campaign</h3>
      ${byCamp.map((b) => html`<div class="row slim"><span>${dot(b.c.color)}${b.c.name}</span><span class="grow muted">${b.pieces} pieces</span><b>${money(b.spend)}</b></div>`)}
    </section>
    <section class="card grow2"><h3>Expenses</h3>
      ${exp.length ? exp.map((e) => html`<div class="row slim"><span class="dow">${fmtShort(e.date)}</span><span>${e.category}${e.qty ? ' × ' + e.qty : ''}</span><span class="grow muted">${e.note || ''}</span><b>${money(e.amount)}</b></div>`) : html`<p class="empty">No expenses logged this month. Stamps and printing you buy go here; each mailing's own cost is already counted.</p>`}
    </section>
  </div>`;
}

actions.monthShift = (el) => { ui.month = shiftMonth(ui.month || monthOf(store.today), Number(el.dataset.d)); app.render(); };
actions.addExpense = () => openExpense();
