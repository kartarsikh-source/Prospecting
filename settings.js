import { html } from '../util.js';
import { store, setSetting, saveCampaign, exportAll, reload, setPaused } from '../store.js';
import * as auth from '../auth.js';
import { actions, app, toast, $$, confirmBox } from '../ui.js';
import { openImport } from '../modals.js';

const inp = (key, label, type = 'text', hint = '', step = '') => html`
  <label class="field"><span>${label}</span><input type="${type}" ${step ? html`step="${step}"` : ''} data-set="${key}" value="${store.settings[key] ?? ''}">${hint ? html`<small>${hint}</small>` : ''}</label>`;

export function render() {
  const demo = store.backend.kind === 'demo';
  return html`
  <div class="page-head"><div><h1>Settings</h1><p class="muted">${demo ? 'You are in demo mode: sample data stored only in this browser.' : 'Connected to your Google account.'}</p></div></div>
  <div class="cols">
    <section class="card grow1">
      <h3>Your numbers</h3>
      ${inp('monthly_budget', 'Monthly mailing budget ($)', 'number', '', '1')}
      ${inp('cost_per_piece', 'Default cost per piece ($)', 'number', 'Used to fill in each mailing (stamp price).', '0.01')}
      ${inp('batch_size', 'Batch size', 'number', 'How many leads the "next batch" screen shows.', '1')}
      ${inp('home_address', 'Home address', 'text', 'Used by Claude to work out distances when it adds leads.')}
      ${inp('cycle_anchor', 'Cycle start date (Off day 1)', 'date', 'The first day of your 4-off / 4-driving cycle. Change it if your rotation shifts.')}
      <h3>Follow-up gaps (days)</h3>
      <p class="muted">Days from touch 1 to touch 2, and from touch 2 to touch 3.</p>
      ${store.t.Campaigns.map((c) => html`<div class="gaprow"><b>${c.name}</b><input type="number" aria-label="${c.name} gap 1" data-gap="${c.key}:gap1" value="${c.gap1}"><input type="number" aria-label="${c.name} gap 2" data-gap="${c.key}:gap2" value="${c.gap2}"></div>`)}
      <div class="btn-row"><button class="btn primary" data-act="saveSettings">Save settings</button></div>
    </section>
    <div class="stack grow1">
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
    toast('Settings saved', 'ok');
    app.render();
  } catch (e) {
    toast(e.message, 'err');
  }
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
