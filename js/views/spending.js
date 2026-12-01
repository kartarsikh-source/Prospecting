import { html, money } from '../util.js';
import { view } from '../store.js';
import { spendingSummary } from '../rules.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const label = (ym) => { const [y, m] = ym.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; };
const qty = (v) => (Math.round(v * 100) / 100).toLocaleString('en-CA');

export function render() {
  const S = spendingSummary(view());
  const catLabel = (c) => (c === 'Printing' ? 'Printing at a shop' : c);
  return html`
  <div class="page-head"><div><h1>Spending</h1><p class="muted">Everything you have paid out, all time. Built from the purchases you log on the Budget page. Opening stock is not counted.</p></div></div>
  <section class="stats">
    <div class="card stat"><span>Total spent, all time</span><b>${money(S.total)}</b></div>
    <div class="card stat"><span>Supplies</span><b>${money(S.supplies)}</b></div>
    <div class="card stat"><span>Printing and other</span><b>${money(S.other)}</b></div>
    <div class="card stat"><span>Purchases logged</span><b>${S.purchases}</b></div>
  </section>
  <div class="cols">
    <section class="card grow1"><h3>By what you bought</h3>
      <div class="tbl" style="--cols:1.5fr 1fr 1fr 1fr;min-width:0">
        <div class="tr th"><span>ITEM</span><span>TYPE</span><span>QTY</span><span>PAID</span></div>
        ${S.cats.map((c) => html`<div class="tr"><b>${catLabel(c.cat)}</b><span class="muted">${c.supply ? 'Supply' : 'Other'}</span><span>${c.qty ? qty(c.qty) : '–'}</span><b>${money(c.total)}</b></div>`)}
        <div class="tr"><b>Total</b><span></span><span></span><b>${money(S.total)}</b></div>
      </div>
    </section>
    <section class="card grow2"><h3>By month</h3>
      ${S.months.length ? html`<div class="tbl" style="--cols:1.3fr 1fr 1fr 1fr;min-width:0">
        <div class="tr th"><span>MONTH</span><span>SUPPLIES</span><span>OTHER</span><span>TOTAL</span></div>
        ${S.months.map((m) => html`<div class="tr"><b>${label(m.ym)}</b><span>${money(m.supplies)}</span><span>${m.other ? money(m.other) : '–'}</span><b>${money(m.total)}</b></div>`)}
      </div>` : html`<p class="empty">No purchases logged yet. Log them on the Budget page.</p>`}
    </section>
  </div>
  <p class="muted">${S.unpriced ? S.unpriced + ' purchase' + (S.unpriced === 1 ? ' has' : 's have') + ' no price entered and count as $0. ' : ''}${S.opening ? S.opening + ' opening-stock entr' + (S.opening === 1 ? 'y is' : 'ies are') + ' left out. ' : ''}Mailing cost on each lead is an allocation of these purchases, so it is not added here.</p>`;
}
