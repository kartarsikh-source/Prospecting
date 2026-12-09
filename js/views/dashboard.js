import { html, fmtLong, fmtShort, fmtDow, money, addDays, num, monthOf } from '../util.js';
import { openModal, field } from '../ui.js';
import { store, view } from '../store.js';
import { taskForDate, isDone, logRow, movedTasks, movedUpcoming, carriedOver, scoreboard, dueFollowups, suggestion, monthSpend, supplyLedger, postReminders } from '../rules.js';
import { actions, dot, dueLabel, app, toast, toastAction } from '../ui.js';
import { dashboardBox } from './webleads.js';
import { livePosts, whenText } from '../social.js';
import { completeTask, skipTask, moveTask, undoTask, setPaused } from '../store.js';

function taskExtras(t) {
  const c = t.row.campaign;
  const btn = (href, label) => html`<a class="btn" href="${href}">${label}</a>`;
  switch (t.idx) {
    case 0: return [btn('#/batch/restaurants', 'Open the next restaurants')];
    case 1: return [btn('#/batch/restaurants', 'Open the batch to log')];
    case 3: return [btn('#/c/townhouse', 'Townhouse complexes'), btn('#/followups', 'Follow-ups due')];
    case 4: case 5: return [btn('#/posts', 'Open social posts')];
    case 6: return [btn('#/followups', 'Open follow-ups')];
    default: return c ? [btn('#/c/' + c, 'Open campaign')] : [];
  }
}

function taskCard(t, { carried = false } = {}) {
  const row = logRow(store.t.Log, t.logKey);
  const done = !!(row && row.done);
  const note = String(row?.note || '');
  const doneLabel = note.startsWith('moved:') ? `Moved to ${fmtLong(note.slice(6))} (tap to undo)` : note === 'skipped' ? 'Skipped (tap to undo)' : 'Done ✓  (tap to undo)';
  const chip = t.moved ? 'MOVED TASK · FROM ' + fmtLong(t.origDate).toUpperCase() : carried ? 'CARRIED OVER · ' + fmtLong(t.date).toUpperCase() : 'TODAY · ' + t.dayLabel.toUpperCase();
  return html`
  <section class="card task ${done ? 'is-done' : ''}">
    <div class="task-main">
      <span class="chip">${chip} · ~${num(t.row.minutes, 10)} MIN</span>
      <h2>${t.row.title}</h2>
      <ol>${t.steps.map((s) => html`<li>${s}</li>`)}</ol>
    </div>
    <div class="task-actions">
      ${done
        ? html`<button class="btn ghost" data-act="undoTask" data-key="${t.logKey}">${doneLabel}</button>`
        : html`<button class="btn primary" data-act="toggleTask" data-date="${t.logKey}" data-title="${t.row.title}" data-idx="${t.idx}" data-topic="${t.topic || ''}">Mark done</button>
               <div class="btn-row"><button class="btn small" data-act="moveTask" data-key="${t.logKey}" data-title="${t.row.title}">Move to later</button><button class="btn small" data-act="skipTask" data-key="${t.logKey}" data-title="${t.row.title}">Skip this time</button></div>`}
      ${carried || t.moved || done ? '' : taskExtras(t)}
    </div>
  </section>`;
}

const POST_TEXT = {
  problem: ['Failed', 'This post did not publish. Open Social posts to fix it.'],
  approve: ['Approve', 'Not approved yet. Approve it to publish at the next 6 pm.'],
  tonight: ['Tonight', 'Goes out at 6 pm today.'],
  unconfirmed: ['Check', 'Its time has passed. Open Social posts to confirm it went out.'],
  posted: ['Posted', 'It went out. Check comments and share it to groups.']
};
function postBox() {
  const list = postReminders(livePosts(), store.today);
  if (!list.length) return '';
  return html`
  <section class="card" style="border-left:4px solid #C02675">
    <div class="card-head"><h3>Social post reminders</h3><a href="#/posts">Open social posts</a></div>
    ${list.map((r) => {
      if (r.type === 'low') return html`<div class="row"><span class="pill amber">Running low</span><span class="row-text">${r.last ? `Your last approved post is ${fmtLong(r.last)}.` : 'No posts are lined up.'} Ask Claude for new drafts.</span></div>`;
      const p = r.post;
      const [label, text] = POST_TEXT[r.type];
      return html`<div class="row">
        <span class="pill ${r.type === 'posted' ? 'gray' : 'amber'}">${label}</span>
        <div class="row-main"><b>${p.topic || p.headline || 'Post'}</b><small class="muted">${whenText(p.posted_at || p.publish_at) || fmtLong(p.date)}</small></div>
        <span class="row-text">${text}</span>
        ${p.group_line && (r.type === 'tonight' || r.type === 'posted') ? html`<button class="btn small" data-act="copyGroup" data-id="${p.id}">Copy group line</button>` : ''}
      </div>`;
    })}
  </section>`;
}

export function render() {
  const st = view();
  const today = store.today;
  const anchor = store.settings.cycle_anchor || today;
  const t = taskForDate(st.plan, anchor, today);
  const paused = store.settings.paused === 'true';
  const carried = [...movedTasks(st.plan, anchor, st.log, today), ...carriedOver(st.plan, anchor, store.settings.app_start, st.log, today)];
  const sb = scoreboard(store.enriched, st.campaigns);
  const due = dueFollowups(store.enriched);
  const pending = st.pending.filter((p) => p.state === 'pending' || !p.state).length;
  const ym = monthOf(today);
  const sp = monthSpend(st, ym);
  const L = supplyLedger(st);
  const target = num(store.settings.monthly_budget, 100);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const nextDays = [1, 2, 3, 4].flatMap((i) => { const d = addDays(today, i); return [taskForDate(st.plan, anchor, d), ...movedUpcoming(st.plan, anchor, st.log, d)]; });

  return html`
  <div class="page-head">
    <div><h1>${greet}, Kartar</h1><p class="muted">${fmtLong(today)} · ${t.dayLabel}${store.backend.kind === 'demo' ? ' · Demo data' : ''}</p></div>
    ${paused ? '' : html`<button class="btn ghost" data-act="pauseTasks">Pause tasks</button>`}
    ${pending ? html`<a class="btn outline" href="#/pending">${pending} new ${pending === 1 ? 'lead' : 'leads'} waiting for your approval</a>` : ''}
  </div>
  ${dashboardBox()}
  ${postBox()}
  ${paused ? html`<section class="card task"><div class="task-main"><span class="chip">PAUSED</span><h2>Daily tasks are paused</h2><ol><li>Nothing is due and nothing carries over while you test.</li><li>Press Resume when you are ready. The rotation picks up with today's task.</li></ol></div><div class="task-actions"><button class="btn primary" data-act="resumeTasks">Resume tasks</button></div></section>`
    : html`${carried.map((c) => taskCard(c, { carried: !c.moved }))}${taskCard(t)}`}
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
        ${paused ? html`<p class="empty">Paused</p>` : nextDays.map((n) => html`<div class="row slim nowrap"><span class="dow">${fmtDow(n.date)}</span><span>${n.row.title}${n.moved ? ' (moved)' : ''}</span></div>`)}
      </section>
      <section class="card">
        <h3>Mailing budget</h3>
        <div class="budget-line"><b>${money(sp.spent)}</b><span class="muted">of ${money(target)} spent this month</span></div>
        <div class="bar big"><i style="width:${Math.min(100, Math.round((sp.spent / (target || 1)) * 100))}%;background:${sp.spent > target ? '#C2410C' : '#2F5BEA'}"></i></div>
        <small class="muted">${sp.pieces} pieces mailed this month${L.piecesLeft === null ? '' : ' · supplies for ' + L.piecesLeft.toLocaleString('en-CA') + ' more'}</small>
      </section>
    </div>
  </div>`;
}

actions.toggleTask = async (el) => {
  const key = el.dataset.date;
  el.disabled = true; // no double taps
  try {
    const r = await completeTask({ key, title: el.dataset.title, idx: Number(el.dataset.idx), topic: el.dataset.topic || '' });
    app.render();
    const undo = async () => { await undoTask(key); app.render(); toast('Undone. Everything is back as it was.', 'ok'); };
    if (r.changed) toastAction(r.summary, 'Undo', undo);
    else toast(r.summary || 'Done ✓', 'ok');
  } catch (e) {
    el.disabled = false;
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

actions.undoTask = async (el) => {
  try { await undoTask(el.dataset.key); app.render(); } catch (e) { toast(e.message, 'err'); }
};
actions.skipTask = async (el) => {
  try { await skipTask(el.dataset.key, el.dataset.title); toast('Skipped. It will not carry over.', 'ok'); app.render(); } catch (e) { toast(e.message, 'err'); }
};
actions.moveTask = (el) => {
  const { key, title } = el.dataset;
  openModal({
    title: 'Move this task to a later day',
    body: html`${field('New date', html`<input type="date" name="date" min="${addDays(store.today, 1)}" value="${addDays(store.today, 1)}" required>`, 'It shows up on the dashboard that day.')}`,
    submit: 'Move it',
    onSubmit: async (fd) => {
      const d = String(fd.get('date') || '');
      if (!d || d <= store.today) throw new Error('Pick a day after today.');
      await moveTask(key, title, d);
      toast('Moved to ' + fmtLong(d), 'ok');
      app.render();
    }
  });
};
actions.pauseTasks = async () => {
  try { await setPaused(true); toast('Tasks paused', 'ok'); app.render(); } catch (e) { toast(e.message, 'err'); }
};
actions.resumeTasks = async () => {
  try { await setPaused(false); toast('Tasks resumed', 'ok'); app.render(); } catch (e) { toast(e.message, 'err'); }
};
