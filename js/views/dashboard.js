import { html, fmtLong, fmtShort, fmtDow, money, addDays, num, monthOf } from '../util.js';
import { store, view } from '../store.js';
import { taskForDate, isDone, carriedOver, scoreboard, dueFollowups, suggestion, monthSpend } from '../rules.js';
import { actions, dot, dueLabel, app, toast } from '../ui.js';
import { setTaskDone } from '../store.js';

function taskExtras(t) {
  const c = t.row.campaign;
  const btn = (href, label) => html`<a class="btn" href="${href}">${label}</a>`;
  switch (t.idx) {
    case 0: return [btn('#/batch/restaurants', 'Open the next restaurants')];
    case 1: return [btn('#/batch/restaurants', 'Open the batch to log')];
    case 3: return [btn('#/c/townhouse', 'Townhouse complexes'), btn('#/followups', 'Follow-ups due')];
    case 4: case 5: return [html`<button class="btn" data-act="copyClaude" data-text="${`Prep today's task: ${t.row.title}. Topic: ${t.topic}. Give me the caption, an AI image prompt and an optional group one-liner. Surrey-specific, no MLS data.`}">Copy request for Claude</button>`];
    case 6: return [btn('#/followups', 'Open follow-ups')];
    default: return c ? [btn('#/c/' + c, 'Open campaign')] : [];
  }
}

function taskCard(t, { carried = false } = {}) {
  const done = isDone(store.t.Log, t.date);
  return html`
  <section class="card task ${done ? 'is-done' : ''}">
    <div class="task-main">
      <span class="chip">${carried ? 'CARRIED OVER · ' + fmtLong(t.date).toUpperCase() : 'TODAY · ' + t.dayLabel.toUpperCase()} · ~${num(t.row.minutes, 10)} MIN</span>
      <h2>${t.row.title}</h2>
      <ol>${t.steps.map((s) => html`<li>${s}</li>`)}</ol>
    </div>
    <div class="task-actions">
      <button class="btn ${done ? 'ghost' : 'primary'}" data-act="toggleTask" data-date="${t.date}" data-title="${t.row.title}" data-done="${done ? '' : '1'}">${done ? 'Done ✓  (tap to undo)' : 'Mark done'}</button>
      ${carried ? '' : taskExtras(t)}
    </div>
  </section>`;
}

export function render() {
  const st = view();
  const today = store.today;
  const anchor = store.settings.cycle_anchor || today;
  const t = taskForDate(st.plan, anchor, today);
  const carried = carriedOver(st.plan, anchor, store.settings.app_start, st.log, today);
  const sb = scoreboard(store.enriched, st.campaigns);
  const due = dueFollowups(store.enriched);
  const pending = st.pending.filter((p) => p.state === 'pending' || !p.state).length;
  const ym = monthOf(today);
  const sp = monthSpend(st, ym);
  const target = num(store.settings.monthly_budget, 100);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const nextDays = [1, 2, 3, 4].map((i) => taskForDate(st.plan, anchor, addDays(today, i)));

  return html`
  <div class="page-head">
    <div><h1>${greet}, Kartar</h1><p class="muted">${fmtLong(today)} · ${t.dayLabel}${store.backend.kind === 'demo' ? ' · Demo data' : ''}</p></div>
    ${pending ? html`<a class="btn outline" href="#/pending">${pending} new ${pending === 1 ? 'lead' : 'leads'} waiting for your approval</a>` : ''}
  </div>
  ${carried.map((c) => taskCard(c, { carried: true }))}
  ${taskCard(t)}
  <section class="score-grid">
    ${sb.map((s) => html`
      <a class="card score" href="#/c/${s.campaign.key}">
        <div class="score-name">${dot(s.campaign.color)}${s.campaign.name}</div>
        <div class="score-nums">
          <div><b>${s.mailed}</b><span>Mailed</span></div>
          <div><b>${s.replied}</b><span>Responded</span></div>
          <div><b>${s.due}</b><span>Due next</span></div>
        </div>
        <div class="bar"><i style="width:${Math.round(s.bar * 100)}%;background:${s.campaign.color}"></i></div>
        <small class="muted">${s.mailed} of ${s.total} leads mailed</small>
      </a>`)}
  </section>
  <div class="cols">
    <section class="card grow2">
      <div class="card-head"><h3>Follow-ups due</h3><a href="#/followups">View all</a></div>
      ${due.length ? due.slice(0, 6).map((l) => html`
        <div class="row">
          <div class="row-main"><a class="lead-link" href="#/lead/${l.id}">${l.name}</a><small class="muted">${l.campaignObj.name || l.campaign}${l.area ? ' · ' + l.area : ''}</small></div>
          <span class="pill gray">Touch ${l.touches + 1} of 3</span>
          <span class="row-text">${suggestion(l)}</span>
          <span class="pill" style="background:#FFE9D1;color:#8A4300">${dueLabel(l)}</span>
        </div>`) : html`<p class="empty">Nothing is due. Nice and clear.</p>`}
    </section>
    <div class="stack">
      <section class="card">
        <h3>Coming up</h3>
        ${nextDays.map((n) => html`<div class="row slim nowrap"><span class="dow">${fmtDow(n.date)}</span><span>${n.row.title}</span></div>`)}
      </section>
      <section class="card">
        <h3>Mailing budget</h3>
        <div class="budget-line"><b>${money(sp.total)}</b><span class="muted">of ${money(target)} this month</span></div>
        <div class="bar big"><i style="width:${Math.min(100, Math.round((sp.total / (target || 1)) * 100))}%;background:${sp.total > target ? '#C2410C' : '#2F5BEA'}"></i></div>
        <small class="muted">${sp.pieces} pieces mailed this month</small>
      </section>
    </div>
  </div>`;
}

actions.toggleTask = async (el) => {
  try {
    await setTaskDone(el.dataset.date, el.dataset.title, !!el.dataset.done);
    app.render();
  } catch (e) {
    toast(e.message, 'err');
  }
};
actions.copyClaude = async (el) => {
  try {
    await navigator.clipboard.writeText(el.dataset.text);
    toast('Copied. Paste it into a chat with Claude.', 'ok');
  } catch {
    toast(el.dataset.text);
  }
};
