import { html, raw, esc } from './util.js';
import { CLIENT_ID } from '../config.js';
import * as auth from './auth.js';
import { SheetsBackend } from './google.js';
import { LocalBackend } from './local.js';
import { store, init, reload, leadById, setLeadStatus } from './store.js';
import { openCampaignForm } from './modals.js';
import { actions, app, ui, $, $$, toast, hydrateFiles, closeModal } from './ui.js';
import * as dashboard from './views/dashboard.js';
import * as campaign from './views/campaign.js';
import * as lead from './views/lead.js';
import * as followups from './views/followups.js';
import * as batch from './views/batch.js';
import * as budget from './views/budget.js';
import * as spending from './views/spending.js';
import * as insights from './views/insights.js';
import * as pending from './views/pending.js';
import * as content from './views/content.js';
import * as posts from './views/posts.js';
import * as photos from './views/photos.js';
import { badgeCount, syncPosts } from './social.js';
import { mount as mountAsk } from './assistant.js';
import * as settings from './views/settings.js';

const VIEWS = { dashboard, c: campaign, lead, followups, batch, budget, spending, insights, pending, content, posts, photos, settings };
let ready = false;
let lastRoute = '';

const parse = () => {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: name || 'dashboard', arg: decodeURIComponent(arg || '') };
};

// ---------- shell ----------
function navItem(href, label, color, count, active) {
  return html`<a class="nav-item ${active ? 'active' : ''}" href="${href}"><span class="dot" style="background:${color}"></span><span class="grow">${label}</span>${count ? html`<span class="count">${count}</span>` : ''}</a>`;
}
// Sidebar order: Commercial, then Residential, then any other group you add.
const GROUP_ORDER = ['commercial', 'residential'];
function groupsOf(camps) {
  const g = {};
  for (const c of camps) (g[String(c.group || 'commercial').toLowerCase()] ||= []).push(c);
  return Object.entries(g).sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a[0]), ib = GROUP_ORDER.indexOf(b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0]);
  });
}
actions.addCampaign = () => openCampaignForm();
function shell(r, inner) {
  const activeCamp = r.name === 'c' || r.name === 'batch' ? r.arg : r.name === 'lead' ? (leadById(r.arg) || {}).campaign : '';
  const dueN = store.enriched.filter((l) => l.stage === 'due').length;
  const pendN = store.t.Pending.filter((p) => p.state === 'pending' || !p.state).length;
  // website leads show how many are NEW (not yet contacted); other campaigns show their lead count
  const n = (k) => store.enriched.filter((l) => l.campaign === k && (k.startsWith('web-') ? l.stage === 'webnew' : true)).length;
  return html`
  <header class="topbar"><button class="menu" data-act="toggleNav" aria-label="Menu">☰</button><b>Surrey Prospecting</b></header>
  <div class="layout">
    <nav class="side" aria-label="Main">
      <div class="brand">Surrey Prospecting</div>
      ${navItem('#/', 'Dashboard', '#2F5BEA', '', r.name === 'dashboard')}
      ${groupsOf(store.t.Campaigns).map(([g, cs]) => html`<div class="nav-label">${g.toUpperCase()}</div>
      ${cs.map((c) => navItem('#/c/' + c.key, c.name, c.color, n(c.key), activeCamp === c.key))}`)}
      <button class="btn ghost small" data-act="addCampaign">+ Add campaign</button>
      <div class="nav-label">WORK</div>
      ${navItem('#/followups', 'Follow-ups', '#5B6376', dueN, r.name === 'followups')}
      ${navItem('#/pending', 'Pending leads', '#5B6376', pendN, r.name === 'pending')}
      ${navItem('#/posts', 'Social posts', '#C02675', badgeCount(), r.name === 'posts')}
      ${navItem('#/photos', 'Photo library', '#C02675', '', r.name === 'photos')}
      ${navItem('#/content', 'Content posts', '#5B6376', '', r.name === 'content')}
      ${navItem('#/budget', 'Budget', '#5B6376', '', r.name === 'budget')}
      ${navItem('#/spending', 'Spending', '#5B6376', '', r.name === 'spending')}
      ${navItem('#/insights', 'Insights', '#5B6376', '', r.name === 'insights')}
      <div class="side-foot">
        ${navItem('#/settings', 'Settings', '#5B6376', '', r.name === 'settings')}
        <button class="btn ghost small" data-act="refreshData">↻ Refresh data</button>
        <small class="muted">${store.backend.kind === 'demo' ? 'Demo mode · sample data' : 'Google connected'}</small>
      </div>
    </nav>
    <main id="main" tabindex="-1"><div id="askslot"></div>${inner}</main>
  </div>`;
}

function render() {
  if (!ready) return;
  const r = parse();
  const v = VIEWS[r.name] || VIEWS.dashboard;
  let inner;
  try {
    inner = v.render(r);
  } catch (e) {
    console.error(e);
    inner = html`<section class="card"><h3>Something went wrong drawing this page</h3><p>${e.message}</p><a class="btn" href="#/">Back to the dashboard</a></section>`;
  }
  const ae = document.activeElement;
  const fk = ae && ae.dataset && ae.dataset.filter ? { k: ae.dataset.filter, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const y = window.scrollY;
  $('#app').innerHTML = String(shell(r, inner));
  const key = location.hash;
  if (key !== lastRoute) { window.scrollTo(0, 0); document.body.classList.remove('nav-open'); } else window.scrollTo(0, y);
  lastRoute = key;
  if (fk) {
    const el = $(`[data-filter="${fk.k}"]`);
    if (el) { el.focus(); try { el.setSelectionRange(fk.s, fk.e); } catch {} }
  }
  mountAsk();
  hydrateFiles();
}
app.render = render;

// ---------- boot screens ----------
function screen(inner) {
  $('#app').innerHTML = String(html`<div class="login"><div class="login-card">${inner}</div></div>`);
}
const loading = (msg = 'Loading your data…') => screen(html`<h1>Surrey Prospecting</h1><p class="muted">${msg}</p><div class="spinner" aria-hidden="true"></div>`);

function loginScreen(msg = '') {
  const cid = CLIENT_ID || localStorage.getItem('crm_client_id') || '';
  auth.preload(); // so the sign-in pop-up opens instantly when you tap the button
  screen(html`
    <h1>Surrey Prospecting</h1>
    <p class="muted">Your private prospecting CRM. Your data stays in your own Google account.</p>
    ${msg ? html`<p class="form-error">${msg}</p>` : ''}
    ${cid ? '' : html`<label class="field"><span>Google Client ID</span><input id="cid" placeholder="123456789-abc.apps.googleusercontent.com"><small>One-time setup, see README step 2. Saved in this browser only.</small></label>`}
    <div class="btn-row col">
      <button class="btn primary big" data-act="googleSignIn">Sign in with Google</button>
      <button class="btn big" data-act="startDemo">Try the demo (sample data)</button>
    </div>`);
}

async function startWith(backend) {
  loading();
  try {
    await init(backend);
  } catch (e) {
    console.error(e);
    const needs = e.message === 'AUTH_NEEDED';
    return loginScreen(needs ? 'Please sign in again.' : 'Could not load your data: ' + e.message);
  }
  ready = true;
  window.__crm = { store, actions };
  render();
  checkPosts();
}
// Ask the posting Worker what happened to approved posts (results, comments). Never blocks the app.
async function checkPosts() {
  try {
    if ((await syncPosts()) && !$('#modal').open && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) render();
  } catch (e) {
    if (e.message === 'AUTH_NEEDED') $('#banner').hidden = false;
    else console.warn(e);
  }
}

async function boot() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
  const mode = localStorage.getItem('crm_mode');
  if (mode === 'demo') return startWith(new LocalBackend());
  const cid = CLIENT_ID || localStorage.getItem('crm_client_id');
  if (cid) auth.setClientId(cid);
  if (mode === 'google' && cid && auth.hasToken()) return startWith(new SheetsBackend(auth));
  loginScreen(mode === 'google' ? 'Tap below to continue with Google.' : '');
}

// ---------- actions ----------
actions.googleSignIn = async () => {
  const box = $('#cid');
  if (box) {
    const v = box.value.trim();
    if (!/\.apps\.googleusercontent\.com$/.test(v)) return loginScreen('That does not look like a Client ID. It ends in .apps.googleusercontent.com');
    localStorage.setItem('crm_client_id', v);
  }
  const cid = CLIENT_ID || localStorage.getItem('crm_client_id');
  auth.setClientId(cid);
  try {
    await auth.signIn('');
  } catch (e) {
    return loginScreen(e.message === 'AUTH_NEEDED' ? 'Sign-in was closed before it finished. Try again.' : 'Sign-in failed: ' + e.message);
  }
  localStorage.setItem('crm_mode', 'google');
  startWith(new SheetsBackend(auth));
};
actions.startDemo = () => { localStorage.setItem('crm_mode', 'demo'); startWith(new LocalBackend()); };
actions.reconnect = async () => {
  try {
    await auth.signIn('');
    $('#banner').hidden = true;
    toast('Reconnected', 'ok');
  } catch (e) {
    toast('Could not reconnect: ' + e.message, 'err');
  }
};
actions.toggleNav = () => document.body.classList.toggle('nav-open');

// ---------- global events ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
  Promise.resolve(fn(el, e)).catch((err) => { console.error(err); toast(err.message, 'err'); });
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-filter]');
  if (el) campaign.onFilter(el);
});
window.addEventListener('hashchange', render);

// drag a card on the board to change its status
document.addEventListener('dragstart', (e) => {
  const c = e.target.closest && e.target.closest('[data-lead]');
  if (c) { e.dataTransfer.setData('text/plain', c.dataset.lead); e.dataTransfer.effectAllowed = 'move'; }
});
document.addEventListener('dragover', (e) => {
  const col = e.target.closest && e.target.closest('[data-drop]');
  if (col) { e.preventDefault(); $$('.bcol.over').forEach((x) => x.classList.remove('over')); col.classList.add('over'); }
});
document.addEventListener('drop', async (e) => {
  const col = e.target.closest && e.target.closest('[data-drop]');
  $$('.bcol.over').forEach((x) => x.classList.remove('over'));
  if (!col) return;
  e.preventDefault();
  const id = e.dataTransfer.getData('text/plain');
  const to = col.dataset.drop;
  if (!id || !leadById(id)) return;
  if (to === 'due') return toast('"Due" is worked out from the dates, so you can\'t drop a card there.');
  const map = { responded: 'responded', client: 'client', closed: 'not_interested', mailed: 'mailed', new: 'new' };
  try {
    await setLeadStatus(id, map[to]);
    render();
  } catch (err) {
    toast(err.message, 'err');
  }
});

// pick up changes made elsewhere (e.g. leads Claude added) when you come back to the tab
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !ready) return;
  if (Date.now() - store.loadedAt < 90000 || $('#modal').open) return;
  try { await reload(); render(); checkPosts(); } catch (e) { if (e.message === 'AUTH_NEEDED') $('#banner').hidden = false; }
});

boot();
