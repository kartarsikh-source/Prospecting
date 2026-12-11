// Business rules (pure functions, no DOM). All the "what is due / what is today's task" logic lives here.
import { addDays, dayNum, daysBetween, groupBy, monthOf, num, toISO } from './util.js';
import { POST_TOPICS } from './schema.js';

const mod = (a, n) => ((a % n) + n) % n;
export const setting = (st, key, d = '') => (st.settings && st.settings[key] !== undefined && st.settings[key] !== '' ? st.settings[key] : d);

const REPLY_STATUS = new Set(['responded', 'client', 'not_interested']);
const POSITIVE_STATUS = new Set(['responded', 'client']);

// ---------- leads ----------
export function enrich(st, today) {
  const max = num(setting(st, 'max_touches', 3), 3);
  const camp = Object.fromEntries(st.campaigns.map((c) => [c.key, c]));
  const byLead = groupBy(st.mailings, 'lead_id');
  const respByLead = groupBy(st.activity.filter((a) => a.type === 'response'), 'lead_id');
  const out = [];
  for (const l of st.leads) {
    if (l.archived) continue;
    // website leads are not mailed: their stage comes straight from the status you set
    if (String(l.campaign).startsWith('web-')) {
      const WEB = { new: 'webnew', contacted: 'contacted', appointment: 'appointment', client: 'client', not_interested: 'closed' };
      out.push({
        ...l, touches: 0, last: '', next: '', stage: WEB[l.status || 'new'] || 'webnew', mailings: [], web: true,
        campaignObj: camp[l.campaign] || { gap1: 0, gap2: 0, group: 'residential' }, replied: false, positive: false, daysOver: 0, review: false
      });
      continue;
    }
    const ms = (byLead[l.id] || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const touches = Math.max(num(l.touches), ms.length);
    let last = toISO(l.last_mailed);
    if (ms.length && ms[ms.length - 1].date > last) last = ms[ms.length - 1].date;
    const c = camp[l.campaign] || { gap1: 90, gap2: 90, group: 'commercial' };
    let next = '';
    if (touches > 0 && touches < max && last) next = addDays(last, touches === 1 ? num(c.gap1, 90) : num(c.gap2, 90));
    const st0 = l.status || '';
    let stage;
    if (st0 === 'client') stage = 'client';
    else if (st0 === 'not_interested') stage = 'closed';
    else if (st0 === 'responded') stage = 'responded';
    else if (touches === 0) stage = 'new';
    else if (touches >= max) stage = 'complete';
    else if (next && next <= today) stage = 'due';
    else stage = 'mailed';
    // clients, closed leads and responders are handled personally, so no automatic follow-up date
    if (['client', 'closed', 'complete', 'responded'].includes(stage)) next = '';
    const replied = REPLY_STATUS.has(st0) || (respByLead[l.id] || []).length > 0;
    const positive = POSITIVE_STATUS.has(st0);
    out.push({
      ...l, touches, last, next, stage, mailings: ms, campaignObj: c, replied, positive,
      daysOver: stage === 'due' ? daysBetween(next, today) : 0,
      review: stage === 'due' && touches === 2
    });
  }
  return out;
}

export function suggestion(lead) {
  const n = lead.touches + 1;
  const res = (lead.campaignObj && lead.campaignObj.group) === 'residential';
  if (n <= 1) return 'First mailing (cold flyer)';
  if (n === 2) return res ? 'Letter with useful market info' : 'Short market or business update letter';
  return 'Letter with a clear offer';
}

export function dueFollowups(enriched) {
  return enriched.filter((l) => l.stage === 'due').sort((a, b) => (a.next < b.next ? -1 : a.next > b.next ? 1 : 0));
}
export const callbacks = (enriched) => enriched.filter((l) => l.stage === 'responded');
export function upcomingFollowups(enriched, today, days = 21) {
  const end = addDays(today, days);
  return enriched
    .filter((l) => (l.stage === 'mailed') && l.next && l.next <= end)
    .sort((a, b) => (a.next < b.next ? -1 : 1));
}

export function scoreboard(enriched, campaigns) {
  return campaigns.filter((c) => !String(c.key).startsWith('web-')).map((c) => {
    const ls = enriched.filter((l) => l.campaign === c.key);
    const mailed = ls.filter((l) => l.touches > 0).length;
    return {
      campaign: c,
      total: ls.length,
      mailed,
      replied: ls.filter((l) => l.replied).length,
      positive: ls.filter((l) => l.positive).length,
      due: ls.filter((l) => l.stage === 'due').length,
      bar: ls.length ? mailed / ls.length : 0
    };
  });
}

// The next unmailed leads, grouped by category (cuisine) then nearest first.
export function nextBatch(enriched, campaignKey, n) {
  return enriched
    .filter((l) => l.campaign === campaignKey && l.stage === 'new')
    .sort((a, b) => {
      const s = (Number(b.score) || 0) - (Number(a.score) || 0); // v2: highest lead score first
      if (s) return s;
      const da = a.distance_km ?? 9999;
      const db = b.distance_km ?? 9999;
      return da - db || String(a.name).localeCompare(String(b.name));
    })
    .slice(0, n);
}

// ---------- daily task rotation ----------
export function taskForDate(plan, anchor, iso) {
  const len = plan.length || 8;
  const diff = dayNum(iso) - dayNum(anchor);
  const idx = mod(diff, len);
  const cycle = Math.floor(diff / len);
  const row = plan.find((p) => num(p.idx) === idx) || { idx, kind: 'off', title: 'No task planned', steps: '' };
  const topics = POST_TOPICS[idx];
  const topic = topics ? topics[mod(cycle, topics.length)] : '';
  const half = Math.max(1, Math.floor(len / 2));
  return {
    date: iso, logKey: iso, idx, cycle, row, topic,
    kind: row.kind,
    dayLabel: `${row.kind === 'driving' ? 'Driving' : 'Off'} day ${(idx % half) + 1} of ${half}`,
    steps: String(row.steps || '').split('|').map((s) => s.replace('{topic}', topic).trim()).filter(Boolean)
  };
}

export const isDone = (log, key) => log.some((l) => l.key === key && l.done);
export const logRow = (log, key) => log.find((l) => l.key === key);

// Tasks the user pushed to a later date. They are stored as Log rows keyed "M:<original date>".
function movedFrom(plan, anchor, l) {
  const orig = String(l.key).slice(2);
  return { ...taskForDate(plan, anchor, orig), date: l.date, origDate: orig, logKey: l.key, moved: true };
}
export function movedTasks(plan, anchor, log, today) {
  return log.filter((l) => String(l.key).startsWith('M:') && !l.done && l.date && l.date <= today).map((l) => movedFrom(plan, anchor, l));
}
export function movedUpcoming(plan, anchor, log, iso) {
  return log.filter((l) => String(l.key).startsWith('M:') && !l.done && l.date === iso).map((l) => movedFrom(plan, anchor, l));
}

// Anything not ticked on a past day is carried over (never skipped).
export function carriedOver(plan, anchor, startISO, log, today, maxBack = 7) {
  const out = [];
  let from = addDays(today, -maxBack);
  if (startISO && startISO > from) from = startISO;
  for (let d = from; d < today; d = addDays(d, 1)) {
    if (!isDone(log, d)) out.push(taskForDate(plan, anchor, d));
  }
  return out;
}

// ---------- money ----------
// SPENT = money actually paid out (purchases only). The cost on each mailing is an ALLOCATION used for insights; it is never added to spend.
export const SUPPLIES = [
  { key: 'stamps', cat: 'Stamps', label: 'Stamps' },
  { key: 'paper', cat: 'Paper', label: 'Paper' },
  { key: 'envelopes', cat: 'Envelopes', label: 'Envelopes' },
  { key: 'ink', cat: 'Ink', label: 'Ink' }
];
// Stock you already had before using the app: counts toward what you have and its average cost, but is not spending.
export const isOpening = (e) => /^opening stock/i.test(String(e.note || ''));
const catIs = (e, c) => String(e.category || '').toLowerCase() === c.toLowerCase();
const hasAmount = (e) => e.amount !== null && e.amount !== undefined && e.amount !== '';
const sumOf = (arr, f) => arr.reduce((s, x) => s + num(f(x)), 0);

// Per supply: bought, used, left, average unit cost. Cost per piece = the sum of the averages.
// Method "weighted" (default) = total paid / total quantity bought. Method "latest" = price of the most recent purchase.
export function supplyLedger(st) {
  const settings = st.settings || {};
  const method = settings.avg_method === 'latest' ? 'latest' : 'weighted';
  const pieces = st.mailings.length;
  const rows = SUPPLIES.map((sp) => {
    const ex = st.expenses.filter((e) => catIs(e, sp.cat)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const bought = sumOf(ex, (e) => e.qty);
    const priced = ex.filter((e) => num(e.qty) > 0 && hasAmount(e));
    const pq = sumOf(priced, (e) => e.qty);
    const pa = sumOf(priced, (e) => e.amount);
    let avg = pq ? pa / pq : null;
    if (method === 'latest' && priced.length) { const l = priced[priced.length - 1]; avg = num(l.amount) / num(l.qty); }
    const usesPer = num(settings['uses_per_piece_' + sp.key], 1);
    const used = pieces * usesPer;
    return {
      ...sp, bought, used, left: bought - used, avg, usesPer, tracked: bought > 0, unpriced: bought - pq,
      paid: sumOf(ex.filter((e) => !isOpening(e)), (e) => e.amount), perPiece: avg == null ? 0 : avg * usesPer
    };
  });
  const active = rows.filter((r) => r.tracked && r.usesPer > 0);
  let limiting = null;
  for (const r of active) if (!limiting || r.left / r.usesPer < limiting.left / limiting.usesPer) limiting = r;
  return {
    rows, method, pieces, limiting,
    perPiece: active.reduce((s, r) => s + r.perPiece, 0),
    piecesLeft: limiting ? Math.max(0, Math.floor(limiting.left / limiting.usesPer)) : null,
    missingPrice: active.filter((r) => r.avg == null).map((r) => r.label)
  };
}

export function monthSpend(st, ym) {
  const m = st.mailings.filter((x) => monthOf(x.date) === ym);
  const purchases = st.expenses.filter((e) => monthOf(e.date) === ym && !isOpening(e));
  const spent = sumOf(purchases, (e) => e.amount);
  const allocated = sumOf(m, (x) => x.cost);
  return {
    total: spent, spent, other: spent, mailCost: allocated, allocated, pieces: m.length,
    stamps: purchases.filter((x) => catIs(x, 'stamps')).reduce((s, x) => s + num(x.qty), 0)
  };
}
export const stampsBoughtAllTime = (st) =>
  st.expenses.filter((x) => catIs(x, 'stamps')).reduce((s, x) => s + num(x.qty), 0);

// ---------- insights ----------
function groupStats(rows, keyFn) {
  const g = {};
  for (const r of rows) {
    const k = keyFn(r) || '(none)';
    const o = (g[k] ||= { key: k, mailings: 0, replies: 0, positives: 0, clients: 0, cost: 0 });
    o.mailings++;
    o.cost += r.cost;
    if (r.replied) o.replies++;
    if (r.positive) o.positives++;
    if (r.client) o.clients++;
  }
  return Object.values(g)
    .map((o) => ({
      ...o, rate: o.mailings ? o.replies / o.mailings : 0,
      costPerReply: o.replies ? o.cost / o.replies : null, costPerClient: o.clients ? o.cost / o.clients : null
    }))
    .sort((a, b) => b.mailings - a.mailings);
}

// Cost on one lead's mailings, with a running total after each one. mailings must be oldest first.
export function costTrail(mailings) {
  let run = 0;
  return mailings.map((m) => { run += num(m.cost); return { m, cost: num(m.cost), total: run }; });
}

export function insights(st, enriched) {
  const firstResp = {}, chosen = {};
  for (const a of st.activity) {
    if (a.type !== 'response') continue;
    if (!firstResp[a.lead_id] || a.date < firstResp[a.lead_id]) { firstResp[a.lead_id] = a.date; chosen[a.lead_id] = a.mailing_id || ''; }
  }
  const rows = [];
  const groupOf = Object.fromEntries((st.campaigns || []).map((c) => [c.key, String(c.group || 'commercial').toLowerCase()]));
  for (const l of enriched) {
    let attributed = null;
    if (l.replied && l.mailings.length) {
      const rd = firstResp[l.id] || '';
      const before = rd ? l.mailings.filter((m) => m.date <= rd) : [];
      attributed = (before.length ? before : l.mailings)[(before.length ? before : l.mailings).length - 1];
      const pick = chosen[l.id] && l.mailings.find((m) => m.id === chosen[l.id]);
      if (pick) attributed = pick;
    }
    l.mailings.forEach((m, i) => {
      const isA = attributed && attributed.id === m.id;
      rows.push({
        touch: m.touch_no ? 'Touch ' + m.touch_no : 'Touch ' + (i + 1),
        piece: m.piece, campaign: l.campaign, group: groupOf[l.campaign] || 'commercial', category: l.category, area: l.area,
        cost: num(m.cost), replied: !!isA, positive: !!isA && l.positive, client: !!isA && l.stage === 'client'
      });
    });
  }
  // Insights use MAILING cost only (cost per piece x pieces). What you paid for supplies lives on the Budget page.
  const mailCost = rows.reduce((s, r) => s + r.cost, 0);
  const replies = enriched.filter((l) => l.replied).length;
  const positives = enriched.filter((l) => l.positive).length;
  const clients = enriched.filter((l) => l.stage === 'client').length;
  return {
    mailings: rows.length, spend: mailCost, mailCost, replies, positives, clients,
    costPerReply: replies ? mailCost / replies : null,
    costPerPositive: positives ? mailCost / positives : null,
    costPerClient: clients ? mailCost / clients : null,
    byTouch: groupStats(rows, (r) => r.touch).sort((a, b) => a.key.localeCompare(b.key)),
    byPiece: groupStats(rows, (r) => r.piece),
    byGroup: groupStats(rows, (r) => r.group),
    byCampaign: groupStats(rows, (r) => r.campaign),
    byCategory: groupStats(rows, (r) => r.category),
    byArea: groupStats(rows, (r) => r.area)
  };
}

// ---------- CSV import mapping ----------
const SYN = {
  name: ['name', 'restaurant', 'complex', 'business', 'company', 'lead'],
  category: ['category', 'cuisine', 'type', 'business type'],
  address: ['address', 'street address', 'location'],
  area: ['area', 'neighbourhood', 'neighborhood', 'city'],
  phone: ['phone', 'phone number', 'tel'],
  owner: ['owner', 'contact', 'contact name'],
  units: ['units', 'unit count', '# units'],
  distance_km: ['distance', 'distance km', 'distance_km', 'km', 'from home'],
  last_mailed: ['last mailed', 'last_mailed', 'date', 'mailed'],
  touches: ['touches', 'touch #', 'touch', 'touch number'],
  response: ['response', 'responded'],
  notes: ['notes', 'note', 'comments']
};
export function mapHeaders(headers) {
  const map = {};
  headers.forEach((h, i) => {
    const k = String(h).trim().toLowerCase();
    for (const [field, names] of Object.entries(SYN)) if (!(field in map) && names.includes(k)) map[field] = i;
  });
  return map;
}
export function rowsToLeads(rows, campaign, source = 'import') {
  if (rows.length < 2) return [];
  const map = mapHeaders(rows[0]);
  if (!('name' in map)) return [];
  const get = (r, f) => (f in map ? String(r[map[f]] ?? '').trim() : '');
  const leads = [];
  for (const r of rows.slice(1)) {
    const name = get(r, 'name');
    if (!name) continue;
    const touches = num(get(r, 'touches'));
    const last = toISO(get(r, 'last_mailed'));
    const resp = get(r, 'response');
    const notes = [get(r, 'notes'), resp ? 'Imported response: ' + resp : ''].filter(Boolean).join(' | ');
    leads.push({
      campaign, name, category: get(r, 'category'), area: get(r, 'area'), address: get(r, 'address'),
      phone: get(r, 'phone'), owner: get(r, 'owner'), units: get(r, 'units') ? num(get(r, 'units')) : null,
      distance_km: get(r, 'distance_km') ? num(get(r, 'distance_km')) : null,
      status: resp ? 'responded' : touches > 0 || last ? 'mailed' : 'new',
      touches: touches || (last ? 1 : 0), last_mailed: last, next_followup: '', response: resp, notes, source, archived: false
    });
  }
  return leads;
}

// All-time money paid out, from the purchases log. Supplies (stamps, paper, envelopes, ink) and other spending (shop printing, other) are kept apart.
// Opening stock is not spending and is left out. Purchases with no amount are counted but add $0.
export function spendingSummary(st) {
  const supplyCats = SUPPLIES.map((x) => x.cat);
  const otherCats = ['Printing', 'Other'];
  const rows = st.expenses.filter((e) => !isOpening(e));
  const isSupply = (e) => supplyCats.some((c) => catIs(e, c));
  const sum = (arr) => sumOf(arr, (e) => e.amount);
  const cats = [...supplyCats, ...otherCats].map((c) => {
    const ex = rows.filter((e) => catIs(e, c));
    return { cat: c, supply: supplyCats.includes(c), total: sum(ex), qty: sumOf(ex, (e) => e.qty), count: ex.length };
  });
  const known = new Set([...supplyCats, ...otherCats].map((c) => c.toLowerCase()));
  const stray = rows.filter((e) => !known.has(String(e.category || '').toLowerCase()));
  if (stray.length) cats.push({ cat: 'Other (uncategorised)', supply: false, total: sum(stray), qty: 0, count: stray.length });
  const yms = [...new Set(rows.map((e) => monthOf(e.date)).filter(Boolean))].sort().reverse();
  const months = yms.map((ym) => {
    const ex = rows.filter((e) => monthOf(e.date) === ym);
    const sup = ex.filter(isSupply);
    return { ym, supplies: sum(sup), other: sum(ex) - sum(sup), total: sum(ex), count: ex.length };
  });
  const supplies = sum(rows.filter(isSupply));
  const total = sum(rows);
  return {
    cats, months, supplies, other: total - supplies, total,
    purchases: rows.length, unpriced: rows.filter((e) => !hasAmount(e)).length,
    opening: st.expenses.length - rows.length
  };
}

// ---------- social post reminders (dashboard banner) ----------
const bcDay = (iso) => (Number.isFinite(Date.parse(iso)) ? new Date(Date.parse(iso) - 7 * 3600e3).toISOString().slice(0, 10) : ''); // B.C. is UTC-7
export function postReminders(posts, today, now = Date.now()) {
  const out = [];
  const queued = [];
  for (const p of posts) {
    if (p.status === 'cancelled' || p.kind === 'test') continue;
    const add = (type) => out.push({ type, post: p });
    if (p.status === 'problem') add('problem');
    else if (!p.status || p.status === 'draft') {
      if (p.date <= today && p.date >= addDays(today, -7)) add('approve');
    } else if (p.status === 'approved' || p.status === 'publishing') {
      const at = Date.parse(p.publish_at || p.date + 'T18:00:00-07:00');
      if (now - at > 15 * 60e3) add('unconfirmed');
      else {
        const day = bcDay(new Date(at).toISOString());
        queued.push(day);
        if (day === today) add('tonight');
      }
    } else if (p.status === 'posted') {
      if (bcDay(p.posted_at || p.publish_at) >= addDays(today, -1)) add('posted');
    }
  }
  const last = queued.sort().pop() || '';
  if (!last || last <= addDays(today, 7)) out.push({ type: 'low', last });
  return out;
}
