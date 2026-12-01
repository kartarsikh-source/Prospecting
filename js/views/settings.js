import { html } from '../util.js';
import { store, setSetting, saveCampaign, setFlyer, flyerFor, exportAll, reload, setPaused, ruleFor } from '../store.js';
import { METHODS, CONTENT_KINDS, TASK_RULE_DEFAULTS } from '../schema.js';
import * as auth from '../auth.js';
import { actions, app, toast, $$, confirmBox } from '../ui.js';
import { openImport } from '../modals.js';

const inp = (key, label, type = 'text', hint = '', step = '') => html`
  <label class="field"><span>${label}</span><input type="${type}" ${step ? html`step="${step}"` : ''} data-set="${key}" value="${store.settings[key] ?? ''}">${hint ? html`<small>${hint}</small>` : ''}</label>`;

const ACTIONS = [
  ['none', 'Just tick it (no data changes)'],
  ['remember_batch', 'Remember the next batch of leads'],
  ['mail_batch', 'Mark the batch as mailed (touches +1, dates, mailing rows)'],
  ['content', 'Add or update a Content row']
];
const sel = (idx, f, opts, cur) => html`<select data-rule="${idx}:${f}">${opts.map(([v, l]) => html`<option value="${v}" ${String(cur) === String(v) ? html`selected` : ''}>${l}</option>`)}</select>`;
const rin = (idx, f, label, cur, type = 'text') => html`<label class="field"><span>${label}</span><input type="${type}" data-rule="${idx}:${f}" value="${cur ?? ''}"></label>`;
function ruleCard(p) {
  const idx = Number(p.idx);
  const r = ruleFor(idx);
  const camps = [['', '(use the task\'s campaign)'], ...store.t.Campaigns.map((c) => [c.key, c.name])];
  const parts = [html`<label class="field"><span>When I tap Done</span>${sel(idx, 'action', ACTIONS, r.action)}</label>`];
  if (r.action === 'remember_batch' || r.action === 'mail_batch') {
    parts.push(html`<label class="field"><span>Campaign</span>${sel(idx, 'campaign', camps, r.campaign || '')}</label>`, rin(idx, 'count', 'How many leads', r.count, 'number'));
  }
  if (r.action === 'mail_batch') {
    parts.push(html`<label class="field"><span>How it is sent</span>${sel(idx, 'method', METHODS.map((m) => [m, m]), r.method)}</label>`, rin(idx, 'piece', 'Flyer / letter name', r.piece),
      html`<label class="check"><input type="checkbox" data-rule="${idx}:include_due" ${r.include_due ? html`checked` : ''}> Include follow-ups that are due (before new leads)</label>`);
  }
  if (r.action === 'content') {
    parts.push(html`<label class="field"><span>Kind</span>${sel(idx, 'content_kind', CONTENT_KINDS.map((k) => [k, k]), r.content_kind)}</label>`, rin(idx, 'platform', 'Platform', r.platform), rin(idx, 'title', 'Title (the topic is added for posts)', r.title),
      rin(idx, 'content_status', 'Status after Done', r.content_status), rin(idx, 'from_status', 'Instead of adding, update the latest item with this status (optional)', r.from_status));
  }
  return html`<div class="rulebox" style="border-top:1px solid var(--line2);padding:12px 0"><b>${p.title}</b><small class="muted"> · plan day ${idx + 1}</small>${parts}</div>`;
}

export function render() {
  const demo = store.backend.kind === 'demo';
  return html`
  <div class="page-head"><div><h1>Settings</h1><p class="muted">${demo ? 'You are in demo mode: sample data stored only in this browser.' : 'Connected to your Google account.'}</p></div></div>
  <div class="cols">
    <section class="card grow1">
      <h3>Your numbers</h3>
      ${inp('monthly_budget', 'Monthly mailing budget ($)', 'number', '', '1')}
      ${inp('drive_account', 'Google account for flyer links', 'email', 'The Google account that owns your flyers in Drive. If a flyer link says file not found, you are signed into a different account; enter the right one here.')}
      ${inp('cost_per_piece', 'Fallback cost per piece ($)', 'number', 'Only used when no supplies are logged on the Budget page. Otherwise the cost is worked out from your purchases.', '0.01')}
      <label class="field"><span>How to average what you paid</span><select data-set="avg_method"><option value="weighted" ${store.settings.avg_method !== 'latest' ? html`selected` : ''}>Weighted average (total paid ÷ total bought)</option><option value="latest" ${store.settings.avg_method === 'latest' ? html`selected` : ''}>Latest price paid</option></select><small>Used for each supply's average cost on the Budget page.</small></label>
      <p class="muted">How many of each supply one mailed piece uses (leave blank for 1):</p>
      ${['stamps', 'paper', 'envelopes', 'ink'].map((k) => html`<label class="field"><span>${k[0].toUpperCase() + k.slice(1)} per piece</span><input type="number" step="0.1" min="0" placeholder="1" data-set="uses_per_piece_${k}" value="${store.settings['uses_per_piece_' + k] ?? ''}"></label>`)}
      ${inp('batch_size', 'Batch size', 'number', 'How many leads the "next batch" screen shows.', '1')}
      ${inp('home_address', 'Home address', 'text', 'Used by Claude to work out distances when it adds leads.')}
      ${inp('web_leads_sheet_id', 'Website Leads sheet ID', 'text', 'Paste the sheet link or just the ID from your Google Sheet "Website Leads". The CRM only reads it, and the ID stays in your private sheet, not on GitHub. Save, then tap Refresh data.')}
      ${inp('cycle_anchor', 'Cycle start date (Off day 1)', 'date', 'The first day of your 4-off / 4-driving cycle. Change it if your rotation shifts.')}
      <h3>Campaigns</h3>
      <p class="muted">Rename a campaign, change its group or colour. Your leads and mailings stay linked.</p>
      ${store.t.Campaigns.map((c) => html`<div class="gaprow"><input type="text" aria-label="Name" data-camp="${c.key}:name" value="${c.name}"><select aria-label="Group" data-camp="${c.key}:group"><option value="commercial" ${String(c.group).toLowerCase() !== 'residential' ? html`selected` : ''}>Commercial</option><option value="residential" ${String(c.group).toLowerCase() === 'residential' ? html`selected` : ''}>Residential</option></select><input type="color" aria-label="Colour" data-camp="${c.key}:color" value="${c.color || '#5B6376'}"></div>`)}
      <h3>Flyer templates</h3>
      <p class="muted">One generic one-page PDF per campaign and touch, with the address window left blank. When you print a batch, the app puts each lead's name and address in the window and gives you one PDF.</p>
      ${store.t.Campaigns.filter((c) => !c.key.startsWith('web-')).map((c) => html`<div style="margin-bottom:10px"><b>${c.name}</b>${[1, 2, 3].map((t) => { const f = flyerFor(c.key, t); return html`<div style="display:grid;grid-template-columns:62px 1fr;gap:10px;align-items:center;margin-top:6px"><span>Touch ${t}</span><span><small class="${f ? '' : 'muted'}">${f ? f.name : 'No flyer yet'}</small><input type="file" accept="application/pdf" data-flyer="${c.key}:${t}" aria-label="${c.name} touch ${t} flyer PDF"></span></div>`; })}</div>`)}
      ${inp('flyer_addr_x', 'Address position: from the left edge (points)', 'number', 'Default 40. 72 points = 1 inch.', '1')}
      ${inp('flyer_addr_y', 'Address position: from the top edge (points)', 'number', 'Default 152. Raise it to move the address down.', '1')}
      <h3>Follow-up gaps (days)</h3>
      <p class="muted">Days from touch 1 to touch 2, and from touch 2 to touch 3.</p>
      ${store.t.Campaigns.filter((c) => !c.key.startsWith('web-')).map((c) => html`<div class="gaprow"><b>${c.name}</b><input type="number" aria-label="${c.name} gap 1" data-gap="${c.key}:gap1" value="${c.gap1}"><input type="number" aria-label="${c.name} gap 2" data-gap="${c.key}:gap2" value="${c.gap2}"></div>`)}
      <div class="btn-row"><button class="btn primary" data-act="saveSettings">Save settings</button></div>
    </section>
    <div class="stack grow1">
      <section class="card">
        <h3>What "Done" does for each task</h3>
        <p class="muted">Each task type has its own rule. Change the first dropdown to switch what Done does, then press Save rules. Every Done shows a confirmation with Undo.</p>
        ${[...store.t.Plan].sort((a, b) => Number(a.idx) - Number(b.idx)).map(ruleCard)}
        <div class="btn-row"><button class="btn primary" data-act="saveRules">Save rules</button><button class="btn ghost" data-act="resetRules">Reset to defaults</button></div>
      </section>
      <section class="card">
        <h3>Daily tasks</h3>
        <p>${store.settings.paused === 'true' ? 'Paused: no task is due and nothing carries over.' : 'Running: one task per day from the 8-day rotation.'}</p>
        <div class="btn-row"><button class="btn ${store.settings.paused === 'true' ? 'primary' : ''}" data-act="togglePause">${store.settings.paused === 'true' ? 'Resume tasks' : 'Pause tasks'}</button></div>
      </section>
      <section class="card">
        <h3>Data</h3>
        ${demo ? '' : html`<p>Your data lives in a Google Sheet in your own Drive. <a href="${store.backend.url}" target="_blank" rel="noopener">Open the sheet</a></p>`}
        <div class="btn-row">
          <button class="btn" data-act="refreshData">Reload from ${demo ? 'storage' : 'Google'}</button>
          <button class="btn" data-act="importAny">Import leads</button>
          <button class="btn" data-act="exportData">Download a backup</button>
        </div>
      </section>
      <section class="card">
        <h3>Account</h3>
        ${demo ? html`<p>Demo data stays in this browser only.</p><div class="btn-row"><button class="btn" data-act="resetDemo">Reset demo data</button><button class="btn primary" data-act="exitDemo">Connect Google instead</button></div>`
          : html`<p>Signed in with Google. The app can only see the files it created (the data sheet and the flyer-copies folder).</p><div class="btn-row"><button class="btn" data-act="signOut">Sign out</button></div>`}
      </section>
    </div>
  </div>`;
}

actions.saveSettings = async () => {
  try {
    for (const el of $$('[data-set]')) {
      if (String(store.settings[el.dataset.set] ?? '') !== el.value) await setSetting(el.dataset.set, el.value);
    }
    for (const el of $$('[data-gap]')) {
      const [key, f] = el.dataset.gap.split(':');
      const c = store.t.Campaigns.find((x) => x.key === key);
      if (c && String(c[f]) !== el.value) await saveCampaign(key, { [f]: Number(el.value) });
    }
    for (const el of $$('[data-camp]')) {
      const [key, f] = el.dataset.camp.split(':');
      const c = store.t.Campaigns.find((x) => x.key === key);
      const v = f === 'name' ? el.value.trim() : el.value;
      if (c && v && String(c[f]) !== v) await saveCampaign(key, f === 'group' ? { group: v, unit: v === 'residential' ? 'Units' : '' } : { [f]: v });
    }
    toast('Settings saved', 'ok');
    app.render();
  } catch (e) {
    toast(e.message, 'err');
  }
};
// Switching the action saves right away so the right fields appear.
document.addEventListener('change', async (e) => {
  const el = e.target.closest && e.target.closest('[data-rule$=":action"]');
  if (!el) return;
  try {
    const idx = el.dataset.rule.split(':')[0];
    const merged = { ...ruleFor(Number(idx)), action: el.value };
    await setSetting('task_rule_' + idx, JSON.stringify(merged));
    app.render();
  } catch (err) { toast(err.message, 'err'); }
});
const NUM_FIELDS = new Set(['count']);
actions.saveRules = async () => {
  try {
    const byIdx = {};
    for (const el of $$('[data-rule]')) {
      const [idx, f] = el.dataset.rule.split(':');
      const v = el.type === 'checkbox' ? el.checked : NUM_FIELDS.has(f) ? Number(el.value) : el.value;
      (byIdx[idx] ||= {})[f] = v;
    }
    for (const [idx, vals] of Object.entries(byIdx)) {
      const merged = { ...ruleFor(Number(idx)), ...vals };
      if (JSON.stringify(merged) !== JSON.stringify(ruleFor(Number(idx)))) await setSetting('task_rule_' + idx, JSON.stringify(merged));
    }
    toast('Rules saved', 'ok');
    app.render();
  } catch (e) { toast(e.message, 'err'); }
};
actions.resetRules = async () => {
  try {
    for (const idx of Object.keys(TASK_RULE_DEFAULTS)) if (store.settings['task_rule_' + idx]) await setSetting('task_rule_' + idx, '');
    toast('Rules reset to the defaults', 'ok');
    app.render();
  } catch (e) { toast(e.message, 'err'); }
};
actions.refreshData = async () => { try { await reload(); app.render(); toast('Reloaded', 'ok'); } catch (e) { toast(e.message, 'err'); } };
actions.importAny = () => openImport('restaurants');
actions.exportData = () => {
  const blob = new Blob([JSON.stringify(exportAll(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `prospecting-crm-backup-${store.today}.json`;
  a.click();
};
actions.signOut = () => { auth.signOut(); try { localStorage.removeItem('crm_sheet_id'); } catch {} location.hash = '#/'; location.reload(); };
actions.resetDemo = async () => {
  if (!(await confirmBox('Reset the demo data back to the sample data?', 'Reset'))) return;
  store.backend.reset();
  location.reload();
};
actions.exitDemo = () => { try { localStorage.removeItem('crm_mode'); } catch {} location.hash = '#/'; location.reload(); };

actions.togglePause = async () => {
  try { await setPaused(store.settings.paused !== 'true'); app.render(); } catch (e) { toast(e.message, 'err'); }
};

document.addEventListener('change', async (e) => {
  const el = e.target.closest && e.target.closest('[data-flyer]');
  if (!el || !el.files || !el.files[0]) return;
  const f = el.files[0];
  try {
    if (!/pdf/i.test(f.type) && !/\.pdf$/i.test(f.name)) throw new Error('Choose a PDF file.');
    const [camp, touch] = el.dataset.flyer.split(':');
    toast('Saving flyer to Google Drive…');
    await setFlyer(camp, Number(touch), f);
    toast('Flyer saved', 'ok');
    app.render();
  } catch (err) { toast(err.message, 'err'); }
});
