import { html, raw, fmtShort } from '../util.js';
import { store, campaignOf } from '../store.js';
import { STAGES } from '../schema.js';
import { actions, ui, app, stagePill, dueLabel, dot, optionList, printAddresses, toast } from '../ui.js';
import { openLogMailing, openLeadForm, openImport } from '../modals.js';
import * as webleads from './webleads.js';

const BOARD = [
  { key: 'new', label: 'New', stages: ['new'] },
  { key: 'mailed', label: 'Mailed', stages: ['mailed'] },
  { key: 'due', label: 'Due for follow-up', stages: ['due'] },
  { key: 'responded', label: 'Responded', stages: ['responded'] },
  { key: 'client', label: 'Client', stages: ['client'] },
  { key: 'closed', label: 'Closed', stages: ['closed', 'complete'] }
];

const S = (key) => (ui.camp[key] ||= { mode: 'table', search: '', category: '', stage: '', area: '', sort: 'added', open: {}, sel: new Set() });

// The table is split into sections so the main list is only leads still to mail. Due follow-ups and responders sit on top.
const SECTIONS = [
  { key: 'due', label: 'Due for follow-up', stages: ['due'], open: true, warn: true },
  { key: 'responded', label: 'Responded / clients', stages: ['responded', 'client'], open: true },
  { key: 'new', label: 'To mail', stages: ['new'], open: true },
  { key: 'mailed', label: 'Mailed / waiting for follow-up', stages: ['mailed'], open: false },
  { key: 'closed', label: 'Closed / finished', stages: ['closed', 'complete'], open: false }
];
// A section is forced open while searching or filtering by status, so nothing you look for is hidden.
const isOpen = (s, sec) => !!s.stage || !!s.search.trim() || (sec.key in s.open ? s.open[sec.key] : sec.open);
const sectionsOf = (ls, s) => SECTIONS.map((sec) => ({ ...sec, rows: ls.filter((l) => sec.stages.includes(l.stage)), isOpen: isOpen(s, sec) })).filter((x) => x.rows.length);
const visibleRows = (ls, s) => sectionsOf(ls, s).filter((x) => x.isOpen).flatMap((x) => x.rows);

function list(key, s) {
  let ls = store.enriched.filter((l) => l.campaign === key);
  const q = s.search.trim().toLowerCase();
  if (q) ls = ls.filter((l) => [l.name, l.address, l.category, l.area, l.owner].join(' ').toLowerCase().includes(q));
  if (s.category) ls = ls.filter((l) => l.category === s.category);
  if (s.area) ls = ls.filter((l) => l.area === s.area);
  if (s.stage) ls = ls.filter((l) => l.stage === s.stage);
  // Default order = the order leads were added: `created` date, then their row in the sheet. Nothing else moves them.
  const added = (a, b) => String(a.created || '').localeCompare(String(b.created || '')) || (a._row || 0) - (b._row || 0);
  const hasDist = (l) => l.distance_km !== null && l.distance_km !== undefined && l.distance_km !== '';
  const by = {
    added,
    name: (a, b) => a.name.localeCompare(b.name),
    category: (a, b) => String(a.category).localeCompare(String(b.category)) || a.name.localeCompare(b.name),
    due: (a, b) => (a.stage === 'due' ? 0 : 1) - (b.stage === 'due' ? 0 : 1) || String(a.next || '9999').localeCompare(String(b.next || '9999')),
    last: (a, b) => String(b.last).localeCompare(String(a.last))
  };
  // Every sort falls back to "order added" for ties, so the list never reshuffles.
  ls.sort((a, b) => (by[s.sort] || added)(a, b) || added(a, b));
  if (s.sort === 'distance') {
    // Nearest first for leads that have a distance; leads without one keep their place in the list (they never drop to the bottom).
    const sorted = ls.filter(hasDist).sort((a, b) => a.distance_km - b.distance_km || added(a, b));
    let i = 0;
    ls = ls.map((l) => (hasDist(l) ? sorted[i++] : l));
  }
  return ls;
}

export function render(r) {
  const key = r.arg;
  const c = campaignOf(key);
  if (!c) return html`<p class="empty">That campaign doesn't exist. <a href="#/">Back to the dashboard</a></p>`;
  if (key.startsWith('web-')) return webleads.renderList(r); // website leads have their own simpler list
  const s = S(key);
  const all = store.enriched.filter((l) => l.campaign === key);
  const ls = list(key, s);
  const cats = [...new Set(all.map((l) => l.category).filter(Boolean))].sort();
  const areas = [...new Set(all.map((l) => l.area).filter(Boolean))].sort();
  const sel = [...s.sel].filter((id) => ls.some((l) => l.id === id));
  const hasUnits = !!c.unit;
  const cols = hasUnits ? '32px 2.2fr 1.1fr .7fr 1fr 1.1fr .9fr 1fr 1.2fr .8fr' : '32px 2.2fr 1.2fr 1.1fr 1.1fr .9fr 1fr 1.2fr .8fr';
  const dueN = all.filter((l) => l.stage === 'due').length;

  const vis = visibleRows(ls, s);
  const secs = sectionsOf(ls, s);
  const rowHtml = (l) => html`
      <div class="tr">
        <span><input type="checkbox" data-act="toggleSel" data-camp="${key}" data-id="${l.id}" aria-label="Select ${l.name}" ${s.sel.has(l.id) ? raw('checked') : ''}></span>
        <a class="lead-link" href="#/lead/${l.id}">${l.name}</a>
        <span>${l.category}</span>${hasUnits ? html`<span>${l.units ?? ''}</span>` : ''}
        <span>${l.area}</span>
        <span>${stagePill(l.stage)}</span>
        <span>${l.touches} of 3</span>
        <span>${l.last ? fmtShort(l.last) : '–'}</span>
        <span class="${l.stage === 'due' ? 'warn' : ''}">${dueLabel(l)}</span>
        <span>${l.distance_km != null ? l.distance_km + ' km' : ''}</span>
      </div>`;

  const table = html`
  <div class="card tbl-wrap"><div class="tbl" style="--cols:${cols}">
    <div class="tr th"><span><input type="checkbox" data-act="toggleAll" data-camp="${key}" aria-label="Select all shown" ${vis.length && vis.every((l) => s.sel.has(l.id)) ? raw('checked') : ''}></span><span>NAME</span><span>${c.group === 'residential' ? 'TYPE' : 'CUISINE / TYPE'}</span>${hasUnits ? html`<span>UNITS</span>` : ''}<span>AREA</span><span>STATUS</span><span>TOUCHES</span><span>LAST MAILED</span><span>NEXT FOLLOW-UP</span><span>FROM HOME</span></div>
    ${secs.map((sec) => html`
      <div class="tr sec" style="display:flex;background:#F6F8FB;padding:10px 20px">
        <button type="button" class="btn ghost small" data-act="toggleSec" data-camp="${key}" data-sec="${sec.key}" aria-expanded="${sec.isOpen}">${sec.isOpen ? '▾' : '▸'} <b class="${sec.warn ? 'warn' : ''}">${sec.label}</b> <span class="muted">(${sec.rows.length})${sec.isOpen ? '' : ' – tap to show'}</span></button>
      </div>
      ${sec.isOpen ? sec.rows.map(rowHtml) : ''}`)}
    ${ls.length ? '' : html`<p class="empty pad">No leads match. Add one, or import your existing sheet.</p>`}
  </div></div>`;

  const board = html`
  <div class="board">
    ${BOARD.map((col) => {
      const cards = ls.filter((l) => col.stages.includes(l.stage));
      const st = STAGES[col.key] || STAGES.closed;
      return html`
      <section class="bcol" data-drop="${col.key}">
        <div class="bcol-head"><span class="pill" style="background:${st.bg};color:${st.fg}">${col.label}</span><span class="muted">${cards.length}</span></div>
        ${cards.slice(0, 60).map((l) => html`
          <a class="bcard" href="#/lead/${l.id}" draggable="true" data-lead="${l.id}">
            <b>${l.name}</b>
            <small class="muted">${[l.category, l.area].filter(Boolean).join(' · ')}</small>
            <span class="bmeta"><span>${l.touches} of 3</span><span>${dueLabel(l)}</span></span>
          </a>`)}
        ${cards.length > 60 ? html`<small class="muted">+ ${cards.length - 60} more (use Table view)</small>` : ''}
      </section>`;
    })}
  </div>`;

  return html`
  <div class="page-head">
    <div><h1>${dot(c.color)}${c.name}</h1><p class="muted">${all.length} leads · ${all.filter((l) => l.stage === 'new').length} to mail · ${all.filter((l) => l.touches > 0).length} mailed · ${all.filter((l) => l.replied).length} responded${dueN ? ' · ' : ''}${dueN ? html`<span class="warn">${dueN} due now</span>` : ''}</p></div>
    <div class="btn-row">
      <a class="btn" href="#/batch/${key}">Next batch to mail</a>
      <button class="btn" data-act="importLeads" data-camp="${key}">Import</button>
      <button class="btn primary" data-act="addLead" data-camp="${key}">+ Add lead</button>
    </div>
  </div>
  <div class="toolbar">
    <div class="seg"><button class="${s.mode === 'table' ? 'on' : ''}" data-act="setMode" data-camp="${key}" data-mode="table">Table</button><button class="${s.mode === 'board' ? 'on' : ''}" data-act="setMode" data-camp="${key}" data-mode="board">Board</button></div>
    <input class="search" type="search" placeholder="Search name or address" value="${s.search}" data-filter="search" data-camp="${key}" aria-label="Search">
    <select data-filter="category" data-camp="${key}" aria-label="Category"><option value="">${c.group === 'residential' ? 'Type' : 'Cuisine'}: all</option>${optionList(cats, s.category)}</select>
    <select data-filter="area" data-camp="${key}" aria-label="Area"><option value="">Area: all</option>${optionList(areas, s.area)}</select>
    <select data-filter="stage" data-camp="${key}" aria-label="Status"><option value="">Status: all</option>${optionList(Object.entries(STAGES).map(([v, o]) => ({ v, l: o.label })), s.stage)}</select>
    <select data-filter="sort" data-camp="${key}" aria-label="Sort"><option value="added" ${s.sort === 'added' ? raw('selected') : ''}>Sort: order added</option><option value="distance" ${s.sort === 'distance' ? raw('selected') : ''}>Sort: nearest first</option><option value="name" ${s.sort === 'name' ? raw('selected') : ''}>Sort: name</option><option value="category" ${s.sort === 'category' ? raw('selected') : ''}>Sort: cuisine / type</option><option value="due" ${s.sort === 'due' ? raw('selected') : ''}>Sort: due first</option><option value="last" ${s.sort === 'last' ? raw('selected') : ''}>Sort: last mailed</option></select>
  </div>
  ${sel.length ? html`<div class="selbar"><b>${sel.length} selected</b><button class="btn primary" data-act="logSel" data-camp="${key}">Log mailing</button><button class="btn" data-act="printSel" data-camp="${key}">Print addresses</button><button class="btn ghost" data-act="clearSel" data-camp="${key}">Clear</button></div>` : ''}
  ${s.mode === 'board' ? board : table}`;
}

actions.setMode = (el) => { S(el.dataset.camp).mode = el.dataset.mode; app.render(); };
actions.toggleSel = (el) => {
  const s = S(el.dataset.camp);
  el.checked ? s.sel.add(el.dataset.id) : s.sel.delete(el.dataset.id);
  app.render();
};
actions.toggleAll = (el) => {
  const s = S(el.dataset.camp);
  const ls = visibleRows(list(el.dataset.camp, s), s); // only the sections you can see
  if (el.checked) ls.forEach((l) => s.sel.add(l.id));
  else s.sel.clear();
  app.render();
};
actions.toggleSec = (el) => {
  const s = S(el.dataset.camp);
  const sec = SECTIONS.find((x) => x.key === el.dataset.sec);
  s.open[sec.key] = !(sec.key in s.open ? s.open[sec.key] : sec.open);
  app.render();
};
actions.clearSel = (el) => { S(el.dataset.camp).sel.clear(); app.render(); };
actions.logSel = (el) => openLogMailing([...S(el.dataset.camp).sel]);
actions.printSel = (el) => {
  const ids = new Set(S(el.dataset.camp).sel);
  printAddresses(store.enriched.filter((l) => ids.has(l.id)), 'Envelope addresses');
};
actions.addLead = (el) => openLeadForm({ campaign: el.dataset.camp });
actions.importLeads = (el) => openImport(el.dataset.camp);

// filters (search box, dropdowns)
export function onFilter(el) {
  const s = S(el.dataset.camp);
  s[el.dataset.filter] = el.value;
  app.render();
}
