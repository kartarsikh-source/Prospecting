// The app's data layer: holds everything in memory, writes changes through to the backend
// (Google Sheet or demo storage), and keeps the derived values (stages, due dates) up to date.
import { KEY, ID_PREFIX, DEFAULT_CAMPAIGNS, WEB_CAMPAIGNS, DEFAULT_PLAN, DEFAULT_SETTINGS, TASK_RULE_DEFAULTS, DEFAULT_PHOTO_CATEGORIES, codeFor } from './schema.js';
import { parseWebRows, sheetIdFrom } from './weblead.js';
import { enrich, nextBatch, dueFollowups, supplyLedger } from './rules.js';
import { uid, todayISO, normName, num, daysBetween } from './util.js';

export const store = {
  backend: null,
  t: {},
  settings: {},
  enriched: [],
  today: todayISO(),
  loadedAt: 0,
  web: { configured: false, error: '', added: 0 } // result of the last check of the Website Leads sheet
};

// Mailings that were undone are kept in the sheet (rows are never deleted) but marked VOIDED, and ignored everywhere.
export const isVoided = (m) => String(m.notes || '').startsWith('VOIDED');
export const liveMailings = () => (store.t.Mailings || []).filter((m) => !isVoided(m));

export function view() {
  const t = store.t;
  return {
    leads: t.Leads || [], mailings: liveMailings(), activity: t.Activity || [], campaigns: t.Campaigns || [],
    expenses: t.Expenses || [], plan: t.Plan || [], log: t.Log || [], settings: store.settings, content: t.Content || [], pending: t.Pending || []
  };
}

export function recompute() {
  store.today = todayISO();
  store.settings = Object.fromEntries((store.t.Settings || []).map((s) => [s.key, s.value]));
  store.enriched = enrich(view(), store.today);
}

export const campaignOf = (key) => (store.t.Campaigns || []).find((c) => c.key === key);
export const leadById = (id) => store.enriched.find((l) => l.id === id);
export const settingNum = (k, d = 0) => num(store.settings[k], d);
// What one mailed piece costs: the sum of the supply averages (stamp + paper + envelope + ink). Falls back to the Settings value if no supplies are logged.
export function costPerPiece() {
  const L = supplyLedger(view());
  return L.perPiece > 0 ? Math.round(L.perPiece * 10000) / 10000 : settingNum('cost_per_piece', 1.14);
}

export async function init(backend) {
  store.backend = backend;
  await backend.connect();
  await reload();
}

export async function reload() {
  const data = await store.backend.load();
  const fill = data._fillIds || [];
  delete data._fillIds;
  store.t = data;
  recompute();
  // first run (or a tab someone cleared): put the default campaigns, plan and settings in
  if (!store.t.Campaigns.length) await add('Campaigns', DEFAULT_CAMPAIGNS.map((c) => ({ ...c })));
  if (!store.t.Plan.length) await add('Plan', DEFAULT_PLAN.map((p) => ({ ...p })));
  const have = new Set(store.t.Settings.map((s) => s.key));
  const missing = Object.entries({ ...DEFAULT_SETTINGS, app_start: todayISO() }).filter(([k]) => !have.has(k));
  if (missing.length) await add('Settings', missing.map(([key, value]) => ({ key, value })));
  if (!(store.t.PhotoCategories ||= []).length) await add('PhotoCategories', DEFAULT_PHOTO_CATEGORIES.map((name) => ({ name, folder_id: '', hidden: false, created: todayISO() })));
  store.t.Photos ||= [];
  // the two "Website leads" campaigns (Residential / Commercial) are added once, next to your others
  const haveC = new Set(store.t.Campaigns.map((c) => c.key));
  const newC = WEB_CAMPAIGNS.filter((c) => !haveC.has(c.key));
  if (newC.length) await add('Campaigns', newC.map((c) => ({ ...c })));
  // rows added by hand or by Claude without an id get one
  for (const { tab, o } of fill) {
    o.id = uid(ID_PREFIX[tab]);
    if (!o.created && 'created' in o) o.created = todayISO();
    if (store.backend.setCells) await store.backend.setCells(tab, o._row, { id: o.id });
  }
  recompute();
  await syncWebLeads();
  store.loadedAt = Date.now();
}

// ---------- website leads ----------
// Reads the separate "Website Leads" sheet (READ ONLY) and adds any submission the CRM has not seen yet as a new lead.
// A problem here never stops the rest of the app from loading: it is shown on the dashboard instead.
export async function syncWebLeads() {
  const id = sheetIdFrom(store.settings.web_leads_sheet_id);
  store.web = { configured: !!id, error: '', added: 0 };
  if (!id || !store.backend.loadWebLeads) return;
  try {
    const rows = await store.backend.loadWebLeads(id);
    const seen = new Set(store.t.Leads.map((l) => l.web_key).filter(Boolean));
    const fresh = parseWebRows(rows).filter((l) => !seen.has(l.web_key));
    if (fresh.length) await add('Leads', fresh);
    store.web.added = fresh.length;
  } catch (e) {
    if (e.message === 'AUTH_NEEDED') throw e;
    const denied = e.status === 403 || e.status === 404;
    store.web.error = denied
      ? 'The CRM could not open your Website Leads sheet. Sign out and sign in again, and tick the permission to view your spreadsheets. Also check the sheet ID in Settings.'
      : 'Could not read your Website Leads sheet: ' + e.message;
  }
}

// What you do with a website lead. The change is also noted in its history.
const WEB_LABEL = { new: 'New web lead', contacted: 'Contacted', appointment: 'Appointment', client: 'Client', not_interested: 'Not interested' };
export async function setWebStatus(id, status) {
  const l = leadById(id);
  if (!l) return;
  await patch('Leads', id, { status });
  await add('Activity', [{ lead_id: id, lead_name: l.name, date: todayISO(), type: 'note', status: '', text: 'Marked ' + (WEB_LABEL[status] || status), mailing_id: '' }]);
}
// Spam: hidden from every list but kept in the sheet (archived = TRUE), so it is never imported again.
export async function markSpam(id) {
  await patch('Leads', id, { archived: true, notes: 'Marked as spam' });
}

// ---------- generic writes ----------
async function add(tab, objs) {
  const today = todayISO();
  for (const o of objs) {
    if (KEY[tab] === 'id' && !o.id) o.id = uid(ID_PREFIX[tab]);
    if (['Leads', 'Mailings', 'Activity'].includes(tab)) o.created ||= today;
  }
  await store.backend.append(tab, objs);
  (store.t[tab] ||= []).push(...objs);
  recompute();
  return objs;
}
async function patch(tab, key, p) {
  await store.backend.update(tab, key, p);
  const row = store.t[tab].find((r) => String(r[KEY[tab]]) === String(key));
  if (row) Object.assign(row, p);
  recompute();
}
async function patchMany(tab, items) {
  if (!items.length) return;
  await store.backend.updateMany(tab, items);
  for (const { key, patch: p } of items) {
    const row = store.t[tab].find((r) => String(r[KEY[tab]]) === String(key));
    if (row) Object.assign(row, p);
  }
  recompute();
}

// ---------- leads ----------
export async function addLead(f) {
  const lead = {
    campaign: f.campaign, name: String(f.name || '').trim(), category: f.category || '', area: f.area || '', address: f.address || '',
    phone: f.phone || '', owner: f.owner || '', units: f.units === '' || f.units == null ? null : num(f.units),
    distance_km: f.distance_km === '' || f.distance_km == null ? null : num(f.distance_km),
    status: 'new', touches: 0, last_mailed: '', next_followup: '', response: '', notes: f.notes || '', source: f.source || 'manual', archived: false
  };
  const [o] = await add('Leads', [lead]);
  return o;
}

export async function addLeads(list) {
  const seen = new Set(store.t.Leads.map((l) => l.campaign + '|' + normName(l.name) + '|' + normName(l.address)));
  const fresh = [];
  let skipped = 0;
  for (const l of list) {
    const k = l.campaign + '|' + normName(l.name) + '|' + normName(l.address);
    if (seen.has(k)) { skipped++; continue; }
    seen.add(k);
    fresh.push({ units: null, distance_km: null, phone: '', owner: '', ...l, id: undefined, archived: false });
  }
  if (fresh.length) await add('Leads', fresh);
  return { added: fresh.length, skipped };
}

export const updateLead = (id, p) => patch('Leads', id, p);
export const archiveLead = (id) => patch('Leads', id, { archived: true });

export async function setLeadStatus(id, status) {
  const l = leadById(id);
  if (!l) return;
  if (status === 'new' || status === 'mailed') status = l.touches > 0 ? 'mailed' : 'new';
  await patch('Leads', id, { status });
}

export async function uploadFile(blob, name) {
  const f = await store.backend.uploadFile(blob, name, store.settings.drive_folder_id || '');
  if (f.folderId && f.folderId !== store.settings.drive_folder_id) await setSetting('drive_folder_id', f.folderId);
  return f;
}

export { codeFor };

// Log one mailing for each lead in leadIds. file = { blob, name } is attached to every mailing.
export async function logMailing({ leadIds, date, piece, method, cost, notes, file }) {
  let fileId = '';
  let fileName = '';
  if (file) {
    const f = await uploadFile(file.blob, file.name);
    fileId = f.id;
    fileName = f.name;
  }
  const mailings = leadIds.map((id) => {
    const l = leadById(id);
    const fl = fileId ? null : flyerFor(l.campaign, l.touches + 1); // no photo given: link the generic flyer for this touch
    return {
      lead_id: id, lead_name: l.name, campaign: l.campaign, date, touch_no: l.touches + 1, piece: piece || '',
      code: codeFor(l.campaign, l.touches + 1), method: method || '', cost: num(cost), file_id: fileId || (fl ? fl.id : ''), file_name: fileName || (fl ? fl.name : ''), notes: notes || ''
    };
  });
  await add('Mailings', mailings);
  // write the counters back to the lead row so the sheet itself stays readable
  const items = leadIds.map((id) => {
    const l = leadById(id);
    const cur = (store.t.Leads.find((x) => x.id === id) || {}).status || '';
    return { key: id, patch: { touches: l.touches, last_mailed: l.last, next_followup: l.next, status: !cur || cur === 'new' ? 'mailed' : cur } };
  });
  await patchMany('Leads', items);
  return mailings;
}

export async function logResponse(leadId, { date, status, text, mailingId, code }) {
  const l = leadById(leadId);
  // the reply is credited to the chosen mailing, or else the last one sent on or before the reply date
  let idx = mailingId ? l.mailings.findIndex((m) => m.id === mailingId) : -1;
  if (idx < 0) for (let i = l.mailings.length - 1; i >= 0; i--) if (!date || l.mailings[i].date <= date) { idx = i; break; }
  if (idx < 0) idx = l.mailings.length - 1;
  const credited = idx >= 0 ? l.mailings[idx] : null;
  const costToReply = credited ? l.mailings.slice(0, idx + 1).reduce((s, m) => s + num(m.cost), 0) : 0;
  await add('Activity', [{
    lead_id: leadId, lead_name: l.name, date, type: 'response', status, text: text || '', mailing_id: credited ? credited.id : '',
    cost_to_reply: Math.round(costToReply * 10000) / 10000, touch_no: credited ? num(credited.touch_no, idx + 1) : null,
    code: String(code || '').trim().toUpperCase() || 'unknown' // v2: never guess the code
  }]);
  const map = { client: 'client', not_interested: 'not_interested', interested: 'responded', call_back: 'responded', appointment: 'responded' };
  await patch('Leads', leadId, { status: map[status] || 'responded', response: status });
}

// v2: a piece came back undelivered. Archive the lead (nothing is deleted) and note why.
export async function markReturned(leadId, date, reason) {
  const l = leadById(leadId);
  await add('Activity', [{ lead_id: leadId, lead_name: l.name, date, type: 'note', status: '', text: 'Returned mail: ' + (reason || 'no reason given'), mailing_id: '', code: '' }]);
  await patch('Leads', leadId, { archived: true, notes: [l.notes, 'Returned mail ' + date + ': ' + (reason || '')].filter(Boolean).join(' | ') });
}

export async function addNote(leadId, date, text) {
  const l = leadById(leadId);
  await add('Activity', [{ lead_id: leadId, lead_name: l.name, date, type: 'note', status: '', text, mailing_id: '' }]);
}

// ---------- daily log ----------
async function putLog(obj) {
  await store.backend.upsert('Log', obj);
  const row = store.t.Log.find((x) => x.key === obj.key);
  if (row) Object.assign(row, obj);
  else store.t.Log.push(obj);
  recompute();
}
const isMoved = (key) => String(key).startsWith('M:');
const logOf = (key) => store.t.Log.find((x) => x.key === key);
const nowISO = () => new Date().toISOString();

// The "effects" of a Done (what it changed) are kept in the Log row's note so Undo can put everything back.
const effectsOf = (note) => {
  const s = String(note || '');
  const i = s.indexOf('effects:');
  if (i < 0) return null;
  try { return JSON.parse(s.slice(i + 8)); } catch { return null; }
};
const stripEffects = (note) => String(note || '').replace(/\s*effects:[\s\S]*$/, '');

export async function setTaskDone(key, title, done, fx = null) {
  const prev = logOf(key);
  const base = isMoved(key) ? stripEffects(prev?.note || '') : '';
  const note = fx ? (base ? base + ' ' : '') + 'effects:' + JSON.stringify(fx) : base;
  await putLog({ key, date: isMoved(key) ? (prev?.date || key.slice(2)) : key, title, done, done_at: done ? nowISO() : '', note });
}
// Clears a task without doing it. It is not carried over.
export async function skipTask(key, title) {
  const prev = logOf(key);
  await putLog({ key, date: isMoved(key) ? (prev?.date || key.slice(2)) : key, title, done: true, done_at: nowISO(), note: 'skipped' });
}
// Pushes a task to a later date. The original day is cleared; a "moved" copy appears on the new date.
export async function moveTask(key, title, target) {
  const prev = logOf(key);
  if (isMoved(key)) { await putLog({ ...prev, date: target, done: false, done_at: '' }); return; }
  await putLog({ key, date: key, title, done: true, done_at: nowISO(), note: 'moved:' + target });
  await putLog({ key: 'M:' + key, date: target, title, done: false, done_at: '', note: 'from:' + key });
}
export async function undoTask(key) {
  const prev = logOf(key);
  if (!prev) return;
  const fx = effectsOf(prev.note);
  if (fx) await revertEffects(fx);
  const oldNote = stripEffects(prev.note);
  await putLog({ ...prev, done: false, done_at: '', note: isMoved(key) ? oldNote : '' });
  if (!isMoved(key) && oldNote.startsWith('moved:')) {
    const m = logOf('M:' + key);
    if (m) await putLog({ ...m, done: true, done_at: nowISO(), note: 'cancelled' });
  }
}

// ---------- what "Done" does (task rules) ----------
export function ruleFor(idx) {
  let saved = {};
  try { saved = JSON.parse(store.settings['task_rule_' + idx] || '{}') || {}; } catch { saved = {}; }
  return { ...(TASK_RULE_DEFAULTS[idx] || { action: 'none' }), ...saved };
}

async function putRaw(tab, key, p) { return patch(tab, key, p); }

// Puts back everything a Done changed. Mailings are marked VOIDED, never deleted.
export async function revertEffects(fx) {
  if (fx.leads && fx.leads.length) await patchMany('Leads', fx.leads.map(({ id, prev }) => ({ key: id, patch: prev })));
  if (fx.mailings && fx.mailings.length) await patchMany('Mailings', fx.mailings.map((id) => ({ key: id, patch: { notes: 'VOIDED: Done was undone ' + todayISO() } })));
  for (const c of fx.content || []) await putRaw('Content', c.id, { status: c.created ? 'cancelled' : c.prevStatus });
  if (fx.setting) await setSetting(fx.setting.key, fx.setting.prev);
}

// Ticks a task AND does what its rule says. Returns { summary } (empty when nothing changed) for the confirmation toast.
export async function completeTask({ key, title, idx, topic }) {
  const rule = ruleFor(idx);
  const planRow = (store.t.Plan || []).find((p) => num(p.idx) === idx) || {};
  const camp = rule.campaign || planRow.campaign || '';
  const campName = (campaignOf(camp) || {}).name || camp;
  const today = todayISO();
  const fx = { leads: [], mailings: [], content: [], setting: null };
  let summary = '';

  // A batch logged within 3 days (print and mail days are 1 apart, cycles 8) is this batch: don't start another.
  const logged = liveMailings().some((m) => m.campaign === camp && Math.abs(daysBetween(m.date, today)) <= 3);
  const already = `${campName} mailings are already logged for the last few days, so no new batch was`;

  if (rule.action === 'remember_batch' && logged) {
    summary = `Ticked. ${already} saved.`;
  } else if (rule.action === 'remember_batch') {
    const n = num(rule.count, settingNum('batch_size', 20));
    const ls = nextBatch(store.enriched, camp, n);
    fx.setting = { key: 'current_batch', prev: store.settings.current_batch ?? '' };
    await setSetting('current_batch', JSON.stringify({ campaign: camp, date: today, ids: ls.map((l) => l.id) }));
    summary = ls.length ? `Saved this batch of ${ls.length} (${campName}). Done on the mailing day will mark exactly these as mailed.` : `No unmailed leads left in ${campName}.`;
  } else if (rule.action === 'mail_batch') {
    const n = num(rule.count, settingNum('batch_size', 20));
    let cb = null;
    try { cb = JSON.parse(store.settings.current_batch || 'null'); } catch { cb = null; }
    const hasCb = !!(cb && cb.campaign === camp && Array.isArray(cb.ids));
    const usable = (id) => { const l = leadById(id); return l && l.campaign === camp && l.stage === 'new'; };
    let ids = [];
    if (rule.include_due) ids.push(...dueFollowups(store.enriched).filter((l) => l.campaign === camp).slice(0, n).map((l) => l.id));
    if (hasCb) ids.push(...cb.ids.filter(usable));
    else if (!logged && ids.length < n) ids.push(...nextBatch(store.enriched, camp, n - ids.length).map((l) => l.id));
    ids = [...new Set(ids)];
    if (!hasCb) ids = ids.slice(0, Math.max(n, 0) || ids.length);
    if (ids.length) {
      const rawBy = Object.fromEntries(store.t.Leads.map((r) => [r.id, r]));
      fx.leads = ids.map((id) => {
        const r = rawBy[id] || {};
        return { id, prev: { touches: num(r.touches), last_mailed: r.last_mailed || '', next_followup: r.next_followup || '', status: r.status || 'new' } };
      });
      const lastPiece = (liveMailings().filter((m) => m.campaign === camp && m.piece).slice(-1)[0] || {}).piece || '';
      const mailings = await logMailing({ leadIds: ids, date: today, piece: rule.piece || lastPiece, method: rule.method || 'Canada Post', cost: costPerPiece(), notes: 'Logged by Done' });
      fx.mailings = mailings.map((m) => m.id);
      const nxt = leadById(ids[0]);
      summary = `Marked ${ids.length} ${campName} as mailed (touch ${nxt ? nxt.touches : 1}). Next follow-up ${nxt && nxt.next ? nxt.next : 'not set'}.`;
    } else {
      summary = logged ? `Ticked. ${already} marked as mailed.` : `Ticked. There was nothing left to mail in ${campName}, so no leads changed.`;
    }
    if (hasCb) {
      fx.setting = { key: 'current_batch', prev: store.settings.current_batch ?? '' };
      await setSetting('current_batch', '');
    }
  } else if (rule.action === 'content') {
    const kind = rule.content_kind || 'Other';
    const label = (rule.title || kind) + (topic ? ': ' + topic : '');
    let found = null;
    if (rule.from_status) {
      found = store.t.Content.filter((c) => c.kind === kind && c.status === rule.from_status).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
    }
    if (found) {
      fx.content.push({ id: found.id, prevStatus: found.status });
      await putRaw('Content', found.id, { status: rule.content_status || 'posted', date: found.date });
      summary = `Content: "${found.title}" is now ${rule.content_status || 'posted'}.`;
    } else {
      const [row] = await addContent({ date: today, kind, platform: rule.platform || '', title: label, status: rule.content_status || 'posted', note: 'Added by Done' });
      fx.content.push({ id: row.id, created: true });
      summary = `Added to Content: ${label} (${rule.content_status || 'posted'}).`;
    }
  }

  const changed = fx.leads.length || fx.mailings.length || fx.content.length || fx.setting;
  await setTaskDone(key, title, true, changed ? fx : null);
  return { summary, changed: !!changed };
}

export async function setPaused(paused) {
  await setSetting('paused', paused ? 'true' : 'false');
  if (!paused) await setSetting('app_start', store.today); // nothing from the paused days carries over
}

// ---------- budget / content / pending / settings ----------
export const addExpense = (e) => add('Expenses', [{ date: e.date, category: e.category, qty: e.qty === '' || e.qty == null ? null : num(e.qty), amount: e.amount === '' || e.amount == null ? null : num(e.amount), campaign: e.campaign || '', note: e.note || '' }]);
export const addContent = (c) => add('Content', [{ date: c.date, kind: c.kind, platform: c.platform || '', title: c.title, status: c.status || 'planned', note: c.note || '' }]);
export const setContentStatus = (id, status) => patch('Content', id, { status });

// ---------- social posts ----------
export const addPost = async (p) => (await add('Posts', [{ status: 'draft', created: todayISO(), ...p }]))[0];
export const updatePost = (id, p) => patch('Posts', id, p);
// A call or message that came from a post becomes a lead linked to it.
export async function addSocialLead(post, { name, phone, how, note }) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const received = `${todayISO()}T${pad(now.getHours())}:${pad(now.getMinutes())}:00`;
  const campaign = post.kind === 'commercial' ? 'web-social-commercial' : 'web-social-residential';
  const [lead] = await add('Leads', [{
    campaign, name: String(name || '').trim() || (how === 'call' ? 'Caller' : 'Message') + ' from post', category: post.topic || 'Social post',
    area: '', address: '', phone: String(phone || '').trim(), owner: '', units: null, distance_km: null,
    status: how === 'call' ? 'contacted' : 'new', touches: 0, last_mailed: '', next_followup: '', response: '', notes: '',
    source: `Social post · ${how === 'call' ? 'call' : 'message'}`, archived: false, email: '', message: String(note || '').trim(),
    interest: post.topic || 'Social post', web_key: '', received, post_id: post.id
  }]);
  return lead;
}

export async function approvePending(id) {
  const p = store.t.Pending.find((x) => x.id === id);
  if (!p) return;
  await addLead({ ...p, source: p.source || 'Claude shortlist', notes: p.note || '' });
  await patch('Pending', id, { state: 'approved' });
}
export const rejectPending = (id) => patch('Pending', id, { state: 'rejected' });

export async function setSetting(key, value) {
  const obj = { key, value: String(value ?? '') };
  await store.backend.upsert('Settings', obj);
  const row = store.t.Settings.find((s) => s.key === key);
  if (row) row.value = obj.value;
  else store.t.Settings.push(obj);
  recompute();
}

// ---------- photo library ----------
export const PHOTO_ROOT = 'Photo Library';
export const livePhotos = () => (store.t.Photos || []).filter((p) => !p.removed);
const catById = (id) => (store.t.PhotoCategories || []).find((c) => c.id === id);
function cleanCategoryName(name, skipId) {
  const nm = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!nm) throw new Error('Enter a category name.');
  if (store.t.PhotoCategories.some((c) => c.id !== skipId && c.name.toLowerCase() === nm.toLowerCase())) throw new Error('That category already exists (check the hidden ones).');
  return nm;
}
async function photoRoot() {
  const saved = store.settings.photo_folder_id;
  if (saved && (await store.backend.folderOk(saved))) return saved;
  const app = await store.backend.ensureFolder?.(store.settings.drive_folder_id || '');
  if (app && app !== store.settings.drive_folder_id) await setSetting('drive_folder_id', app);
  const id = await store.backend.createFolder(PHOTO_ROOT, app);
  await setSetting('photo_folder_id', id);
  return id;
}
async function categoryFolder(c) {
  if (c.folder_id && (await store.backend.folderOk(c.folder_id))) return c.folder_id;
  const id = await store.backend.createFolder(c.name, await photoRoot());
  await patch('PhotoCategories', c.id, { folder_id: id });
  return id;
}
export async function addPhotoCategory(name) {
  const [c] = await add('PhotoCategories', [{ name: cleanCategoryName(name), folder_id: '', hidden: false, created: todayISO() }]);
  await categoryFolder(c);
  return c;
}
export async function renamePhotoCategory(id, name) {
  const c = catById(id);
  const nm = cleanCategoryName(name, id);
  if (c.folder_id && (await store.backend.folderOk(c.folder_id))) await store.backend.renameFile(c.folder_id, nm);
  await patch('PhotoCategories', id, { name: nm });
  await patchMany('Photos', store.t.Photos.filter((p) => p.category_id === id).map((p) => ({ key: p.id, patch: { category: nm } })));
}
export const hidePhotoCategory = (id, hidden) => patch('PhotoCategories', id, { hidden });
// photo = { blob, name, width, height }
export async function addPhoto(categoryId, photo, source) {
  const c = catById(categoryId);
  if (!c) throw new Error('Choose a category.');
  const f = await store.backend.uploadFile(photo.blob, photo.name, await categoryFolder(c));
  const [row] = await add('Photos', [{
    category_id: c.id, category: c.name, file_id: f.id, file_name: photo.name, source: source || '', width: photo.width, height: photo.height,
    tags: '', description: '', usable: '', note: '', last_used: '', times_used: 0, removed: false, created: todayISO()
  }]);
  return row;
}
export const updatePhoto = (id, p) => patch('Photos', id, p);
// called when a post is approved with a library photo, so the same picture does not keep repeating
export async function markPhotoUsed(fileId, date) {
  const p = (store.t.Photos || []).find((x) => x.file_id === fileId);
  if (p && p.last_used !== date) await patch('Photos', p.id, { last_used: date, times_used: num(p.times_used) + 1 });
}

export const GROUP_GAPS = { commercial: [90, 90], residential: [42, 93] };
// Add a campaign without touching code. Blank gaps use the group default (commercial 90/90, residential 42/93).
export async function addCampaign({ name, group, color, gap1, gap2 }) {
  const nm = String(name || '').trim();
  if (!nm) throw new Error('Enter a name.');
  const base = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'campaign';
  let key = base, i = 2;
  while ((store.t.Campaigns || []).some((c) => c.key === key)) key = base + '-' + i++;
  const g = String(group || 'commercial').toLowerCase();
  const d = GROUP_GAPS[g] || GROUP_GAPS.commercial;
  const n = (v, dflt) => (v === '' || v == null || !(Number(v) > 0) ? dflt : Number(v));
  const row = { key, name: nm, color: color || '#5B6376', group: g, gap1: n(gap1, d[0]), gap2: n(gap2, d[1]), unit: g === 'residential' ? 'Units' : '' };
  await add('Campaigns', [row]);
  return row;
}

// Generic flyer template for a campaign and touch. The PDF is uploaded once in Settings; its Drive id lives in Settings (flyer_<campaign>_<touch>).
export function flyerFor(camp, touch) {
  const id = store.settings['flyer_' + camp + '_' + touch];
  if (!id) return null;
  const name = store.settings['flyer_' + camp + '_' + touch + '_name'] || 'flyer.pdf';
  return { id, name, piece: name.replace(/\.pdf$/i, '') };
}
export async function setFlyer(camp, touch, blob) {
  const c = campaignOf(camp);
  const name = `${c ? c.name : camp} - Touch ${touch} - generic flyer.pdf`;
  const f = await uploadFile(blob, name);
  await setSetting('flyer_' + camp + '_' + touch, f.id);
  await setSetting('flyer_' + camp + '_' + touch + '_name', name);
  return f;
}

export async function saveCampaign(key, p) {
  await patch('Campaigns', key, p);
}

export function exportAll() {
  const out = {};
  for (const [k, v] of Object.entries(store.t)) out[k] = v.map(({ _row, ...rest }) => rest);
  return out;
}
