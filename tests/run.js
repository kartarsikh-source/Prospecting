import assert from 'node:assert/strict';
import { makeFakeGoogle } from './fake-google.js';
import * as U from '../js/util.js';
import * as R from '../js/rules.js';
import { TABS, DEFAULT_PLAN, DEFAULT_CAMPAIGNS } from '../js/schema.js';
import { SheetsBackend, colL } from '../js/google.js';
import { LocalBackend } from '../js/local.js';
import * as S from '../js/store.js';
import * as A from '../js/assistant-core.js';

let pass = 0, fail = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const memStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => (m[k] = String(v)), removeItem: (k) => delete m[k] }; };

// ---------- util ----------
test('dates: parse, add, between', () => {
  assert.equal(U.toISO('2026-11-28'), '2026-11-28');
  assert.equal(U.toISO('Sat Nov 28, 2026'), '2026-11-28');
  assert.equal(U.toISO(46354), '2026-11-28'); // sheets serial
  assert.equal(U.addDays('2026-11-28', 42), '2027-01-09');
  assert.equal(U.daysBetween('2026-11-28', '2026-12-06'), 8);
  assert.equal(U.toISO('garbage'), '');
});
test('html escapes values but not nested html', () => {
  const evil = '<img src=x onerror=alert(1)>';
  assert.ok(!String(U.html`<b>${evil}</b>`).includes('<img'));
  assert.equal(String(U.html`<i>${U.html`<b>${'a&b'}</b>`}</i>`), '<i><b>a&amp;b</b></i>');
});
test('csv: quotes, commas, tabs', () => {
  const rows = U.parseDelimited('name,addr\n"Joe, Jr","1 ""Main"" St"\nAnn,2 Oak');
  assert.deepEqual(rows, [['name', 'addr'], ['Joe, Jr', '1 "Main" St'], ['Ann', '2 Oak']]);
  assert.deepEqual(U.parseDelimited('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.equal(U.colL ?? 1, 1);
  assert.equal(colL(0), 'A'); assert.equal(colL(25), 'Z'); assert.equal(colL(26), 'AA');
});

// ---------- rules ----------
const base = (over = {}) => ({
  leads: [], mailings: [], activity: [], campaigns: DEFAULT_CAMPAIGNS, expenses: [], plan: DEFAULT_PLAN, log: [],
  settings: { max_touches: '3', cycle_anchor: '2026-11-28' }, ...over
});
const lead = (o) => ({ id: 'L1', campaign: 'restaurants', name: 'X', status: 'new', touches: 0, archived: false, ...o });

test('task rotation matches the schedule (Sat Nov 28 = Off 1, Wed Dec 2 = Driving 1, Dec 6 repeats)', () => {
  const t = (d) => R.taskForDate(DEFAULT_PLAN, '2026-11-28', d);
  assert.equal(t('2026-11-28').idx, 0);
  assert.equal(t('2026-11-28').dayLabel, 'Off day 1 of 4');
  assert.equal(t('2026-12-01').idx, 3);
  assert.equal(t('2026-12-02').idx, 4);
  assert.equal(t('2026-12-02').dayLabel, 'Driving day 1 of 4');
  assert.equal(t('2026-12-05').idx, 7);
  assert.equal(t('2026-12-06').idx, 0);
  assert.equal(t('2026-11-27').idx, 7); // day before the anchor still works
  assert.notEqual(t('2026-12-02').topic, t('2026-12-10').topic); // topic rotates each cycle
  assert.ok(t('2026-12-02').steps[0].includes(t('2026-12-02').topic));
});
test('missed tasks carry over until ticked', () => {
  const log = [{ key: '2026-11-28', done: true }];
  const c = R.carriedOver(DEFAULT_PLAN, '2026-11-28', '2026-11-28', log, '2026-12-01');
  assert.deepEqual(c.map((x) => x.date), ['2026-11-29', '2026-11-30']);
  assert.equal(R.carriedOver(DEFAULT_PLAN, '2026-11-28', '2026-12-01', log, '2026-12-01').length, 0);
});
test('follow-up dates: restaurants 90 days, residential 42 then 93, max 3 touches', () => {
  const st = base({ leads: [
    lead({ id: 'a', touches: 1, last_mailed: '2026-01-01' }),
    lead({ id: 'b', campaign: 'townhouse', touches: 1, last_mailed: '2026-01-01' }),
    lead({ id: 'c', campaign: 'townhouse', touches: 2, last_mailed: '2026-01-01' }),
    lead({ id: 'd', touches: 3, last_mailed: '2026-01-01' }),
    lead({ id: 'e' })
  ] });
  const e = Object.fromEntries(R.enrich(st, '2026-02-01').map((l) => [l.id, l]));
  assert.equal(e.a.next, '2026-04-01'); assert.equal(e.a.stage, 'mailed');
  assert.equal(e.b.next, '2026-02-12'); assert.equal(e.b.stage, 'mailed');
  assert.equal(e.c.next, '2026-04-04'); assert.equal(e.c.review, false);
  assert.equal(e.d.next, ''); assert.equal(e.d.stage, 'complete');
  assert.equal(e.e.stage, 'new');
  const e2 = Object.fromEntries(R.enrich(st, '2026-02-12').map((l) => [l.id, l]));
  assert.equal(e2.b.stage, 'due'); assert.equal(e2.b.daysOver, 0);
  const e3 = Object.fromEntries(R.enrich(st, '2026-04-06').map((l) => [l.id, l]));
  assert.equal(e3.c.stage, 'due'); assert.equal(e3.c.review, true); // review after touch 2 before touch 3
  assert.equal(R.suggestion(e3.c), 'Letter with a clear offer');
  assert.equal(R.suggestion(e2.b), 'Letter with useful market info');
});
test('responders and clients are never "due"; mailings table overrides legacy counts', () => {
  const st = base({
    leads: [lead({ id: 'a', status: 'responded', touches: 1, last_mailed: '2020-01-01' }), lead({ id: 'b', touches: 0 })],
    mailings: [{ id: 'm1', lead_id: 'b', date: '2026-03-01', touch_no: 1, cost: 1.14 }, { id: 'm2', lead_id: 'b', date: '2026-06-01', touch_no: 2, cost: 1.14 }]
  });
  const e = Object.fromEntries(R.enrich(st, '2026-12-01').map((l) => [l.id, l]));
  assert.equal(e.a.stage, 'responded');
  assert.equal(e.b.touches, 2); assert.equal(e.b.last, '2026-06-01'); assert.equal(e.b.next, '2026-08-30');
  assert.equal(R.dueFollowups(Object.values(e)).length, 1);
});
test('csv import maps the existing Restaurants sheet headers', () => {
  const rows = U.parseDelimited('Restaurant,Cuisine,Address,Last Mailed,Touches,Response,Next Follow-up\nThe Railway Cafe,Cafe,"#1, 13375 115 Ave, Surrey",,0,,\nOld One,Indian,1 Main St,2026-10-01,1,Called back,');
  const out = R.rowsToLeads(rows, 'restaurants');
  assert.equal(out.length, 2);
  assert.equal(out[0].name, 'The Railway Cafe'); assert.equal(out[0].address, '#1, 13375 115 Ave, Surrey'); assert.equal(out[0].status, 'new');
  assert.equal(out[1].status, 'responded'); assert.equal(out[1].touches, 1); assert.equal(out[1].last_mailed, '2026-10-01');
  const t = R.rowsToLeads(U.parseDelimited('Complex,Units,Date,Method,Response,Touch #\nOak Court,40,2026-11-01,Hand drop,,1'), 'townhouse');
  assert.equal(t[0].units, 40); assert.equal(t[0].touches, 1);
});
test('insights: attribute the reply to the right touch and piece, and work out cost per reply', () => {
  const st = base({
    leads: [lead({ id: 'a', status: 'responded', category: 'Punjabi' }), lead({ id: 'b', category: 'Chinese' })],
    mailings: [
      { id: 'm1', lead_id: 'a', date: '2026-01-01', touch_no: 1, piece: 'v1', cost: 1 },
      { id: 'm2', lead_id: 'a', date: '2026-03-01', touch_no: 2, piece: 'v2', cost: 1 },
      { id: 'm3', lead_id: 'b', date: '2026-01-01', touch_no: 1, piece: 'v1', cost: 1 }
    ],
    activity: [{ id: 'x', lead_id: 'a', type: 'response', date: '2026-03-10', status: 'interested' }],
    expenses: [{ amount: 1, category: 'Printing' }]
  });
  const ins = R.insights(st, R.enrich(st, '2026-12-01'));
  assert.equal(ins.spend, 4); assert.equal(ins.replies, 1); assert.equal(ins.costPerReply, 4);
  const t2 = ins.byTouch.find((x) => x.key === 'Touch 2');
  assert.equal(t2.replies, 1); assert.equal(ins.byTouch.find((x) => x.key === 'Touch 1').replies, 0);
  assert.equal(ins.byPiece.find((x) => x.key === 'v2').replies, 1);
});
test('batch = next unmailed, highest lead score first, then nearest (v2)', () => {
  const st = base({ leads: [lead({ id: '1', name: 'B', category: 'Thai', distance_km: 5, score: 0 }), lead({ id: '2', name: 'A', category: 'Chinese', distance_km: 9, score: 2 }), lead({ id: '3', name: 'C', category: 'Thai', distance_km: 3, score: 2 }), lead({ id: '4', name: 'D', category: 'Thai', distance_km: 1 })] });
  const b = R.nextBatch(R.enrich(st, '2026-02-01'), 'restaurants', 3);
  assert.deepEqual(b.map((x) => x.id), ['3', '2', '4']);
});
test('v2: mailing code is campaign letter + touch', () => {
  assert.equal(S.codeFor('restaurants', 1), 'R1');
  assert.equal(S.codeFor('townhouse', 2), 'T2');
  assert.equal(S.codeFor('daycares', 1), 'D1');
});

// ---------- Google backend against the fake API ----------
async function sheetsSetup() {
  const fake = makeFakeGoogle();
  globalThis.fetch = fake.fetch;
  const auth = { token: async () => 'tok', invalidate() {} };
  const be = new SheetsBackend(auth, memStore());
  return { fake, be, auth };
}
test('google: first run creates one spreadsheet with every tab and headers; second device finds it', async () => {
  const { fake, be, auth } = await sheetsSetup();
  await be.connect();
  assert.equal(Object.keys(fake.sheets).length, 1);
  const tabs = fake.sheets[be.id].tabs;
  for (const t of Object.keys(TABS)) assert.deepEqual(tabs[t][0], TABS[t], t + ' headers');
  const be2 = new SheetsBackend(auth, memStore()); // phone: empty localStorage
  await be2.connect();
  assert.equal(be2.id, be.id);
  assert.equal(Object.keys(fake.sheets).length, 1);
});
test('google: append/update/load round trip, columns matched by name even if reordered or extended', async () => {
  const { fake, be } = await sheetsSetup();
  await be.connect();
  const tab = fake.sheets[be.id].tabs.Leads;
  // user reorders: puts an extra "Hot?" column first
  tab[0] = ['Hot?', ...tab[0]];
  await be.ensureTabs();
  await be.load();
  const o = { id: 'L-1', campaign: 'restaurants', name: 'Cafe', touches: 0, units: null, archived: false };
  await be.append('Leads', [o]);
  assert.equal(o._row, 2);
  assert.equal(tab[1][0], '');          // extra col left blank
  assert.equal(tab[1][1], 'L-1');       // id shifted by one column
  await be.update('Leads', 'L-1', { touches: 2, last_mailed: '2026-11-28', status: 'mailed' });
  const data = await be.load();
  const l = data.Leads[0];
  assert.equal(l.id, 'L-1'); assert.equal(l.touches, 2); assert.equal(l.last_mailed, '2026-11-28'); assert.equal(l.archived, false); assert.equal(l.units, null);
  await assert.rejects(be.update('Leads', 'nope', { touches: 1 }), /not found/);
});
test('google: rows typed by hand (sheet serial dates, numbers as phone, TRUE strings) load cleanly and blank ids are flagged', async () => {
  const { fake, be } = await sheetsSetup();
  await be.connect();
  const h = fake.sheets[be.id].tabs.Leads[0];
  const row = h.map(() => '');
  const set = (k, v) => (row[h.indexOf(k)] = v);
  set('name', 'Hand Typed'); set('campaign', 'condo'); set('phone', 6045550100); set('last_mailed', 46354); set('archived', 'TRUE'); set('touches', '2');
  fake.sheets[be.id].tabs.Leads.push(row);
  const data = await be.load();
  const l = data.Leads[0];
  assert.equal(l.phone, '6045550100'); assert.equal(l.last_mailed, '2026-11-28'); assert.equal(l.archived, true); assert.equal(l.touches, 2);
  assert.equal(data._fillIds.length, 1);
});
test('google: upsert updates an existing row and adds a missing one; Drive upload returns an id', async () => {
  const { fake, be } = await sheetsSetup();
  await be.connect(); await be.load();
  await be.upsert('Settings', { key: 'monthly_budget', value: '100' });
  await be.upsert('Settings', { key: 'monthly_budget', value: '150' });
  await be.upsert('Settings', { key: 'cost_per_piece', value: '1.2' });
  const rows = fake.sheets[be.id].tabs.Settings;
  assert.deepEqual(rows.slice(1), [['monthly_budget', '150'], ['cost_per_piece', '1.2']]);
  const f = await be.uploadFile(new Blob(['hi'], { type: 'image/jpeg' }), 'flyer.jpg', '');
  assert.ok(f.id && f.folderId);
  const f2 = await be.uploadFile(new Blob(['hi']), 'flyer2.jpg', f.folderId);
  assert.equal(f2.folderId, f.folderId);
});

// ---------- store flows (demo backend) ----------
test('store: first run seeds campaigns/plan/settings; logging mailings updates counts and dates', async () => {
  const be = new LocalBackend(memStore());
  await S.init(be);
  assert.equal(S.store.t.Campaigns.length, 4);
  assert.equal(S.store.t.Plan.length, 8);
  assert.ok(S.store.settings.monthly_budget);
  // wipe demo leads, start with 3 fresh ones
  const a = await S.addLead({ campaign: 'townhouse', name: 'Oak Court', units: 40 });
  const b = await S.addLead({ campaign: 'townhouse', name: 'Elm Gardens' });
  const today = U.todayISO();
  await S.logMailing({ leadIds: [a.id, b.id], date: today, piece: 'Townhouse flyer v1', method: 'Hand drop', cost: 0.6 });
  const la = S.leadById(a.id);
  assert.equal(la.touches, 1); assert.equal(la.stage, 'mailed'); assert.equal(la.next, U.addDays(today, 42));
  assert.equal(S.store.t.Leads.find((x) => x.id === a.id).next_followup, U.addDays(today, 42));
  await S.logMailing({ leadIds: [a.id], date: U.addDays(today, 1), piece: 'Letter', method: 'Canada Post', cost: 1.14 });
  assert.equal(S.leadById(a.id).touches, 2);
  assert.equal(S.leadById(a.id).next, U.addDays(today, 1 + 93));
  await S.logResponse(a.id, { date: today, status: 'call_back', text: 'Manager called' });
  assert.equal(S.leadById(a.id).stage, 'responded');
  const dup = await S.addLeads([{ campaign: 'townhouse', name: 'oak court', address: '' }, { campaign: 'townhouse', name: 'New Place', address: '' }]);
  assert.deepEqual(dup, { added: 1, skipped: 1 });
  await S.setTaskDone(today, 'Test', true);
  assert.equal(R.isDone(S.store.t.Log, today), true);
  await S.setTaskDone(today, 'Test', false);
  assert.equal(R.isDone(S.store.t.Log, today), false);
  // pending -> approved lead
  const before = S.store.t.Leads.length;
  await S.approvePending('P-d01');
  assert.equal(S.store.t.Leads.length, before + 1);
  assert.equal(S.store.t.Pending.find((p) => p.id === 'P-d01').state, 'approved');
});

test('Done never starts a second batch after the batch was logged by hand', async () => {
  await S.init(new LocalBackend(memStore()));
  S.store.t.Mailings.length = 0;
  const a = await S.addLead({ campaign: 'restaurants', name: 'Sent One' });
  const b = await S.addLead({ campaign: 'restaurants', name: 'Not Sent' });
  await S.logMailing({ leadIds: [a.id], date: U.addDays(U.todayISO(), 1), cost: 0.66 });
  await S.completeTask({ key: 'print', title: 'Print', idx: 0 });
  assert.ok(!S.store.settings.current_batch);
  await S.completeTask({ key: 'mail', title: 'Mail', idx: 1 });
  assert.equal(S.leadById(b.id).touches, 0);
  assert.equal(S.store.t.Mailings.length, 1);
  // with no earlier log, Done still works as before
  S.store.t.Mailings.length = 0;
  await S.completeTask({ key: 'mail2', title: 'Mail', idx: 1 });
  assert.equal(S.leadById(b.id).touches, 1);
});

test('post reminders: tonight, posted, unapproved, failed and running low', () => {
  const at = (d) => new Date(d + 'T18:00:00-07:00').toISOString();
  const posts = [
    { id: 'a', date: '2026-12-10', kind: 'residential', status: 'approved', publish_at: at('2026-12-10') },
    { id: 'b', date: '2026-12-30', kind: 'residential', status: 'approved', publish_at: at('2026-12-30') },
    { id: 't', date: '2026-12-31', kind: 'test', status: 'approved', publish_at: at('2026-12-31') }
  ];
  const run = (day, list = posts) => R.postReminders(list, day, Date.parse(day + 'T13:00:00-07:00')).map((r) => r.type);
  assert.deepEqual(run('2026-12-09'), []);
  assert.deepEqual(run('2026-12-10'), ['tonight']);
  assert.deepEqual(run('2026-12-11'), ['unconfirmed']);
  assert.deepEqual(run('2026-12-11', [{ ...posts[0], status: 'posted', posted_at: at('2026-12-10') }, posts[1]]), ['posted']);
  assert.deepEqual(run('2026-12-22', [posts[1]]), []);
  assert.deepEqual(run('2026-12-23', [posts[1]]), ['low']);
  assert.deepEqual(run('2027-01-05', []), ['low']);
  assert.deepEqual(run('2026-12-09', [{ id: 'd', date: '2026-12-09', status: 'draft' }, { id: 'p', date: '2026-12-08', status: 'problem' }, posts[1]]), ['approve', 'problem']);
});

// ---------- assistant bar (proposals are only applied after Confirm; here we test the apply step) ----------
test('assistant: context, checks, and applying notes, replies, leads and post drafts', async () => {
  await S.init(new LocalBackend(memStore()));
  const lead = await S.addLead({ campaign: 'restaurants', name: 'Test Dosa House', area: 'Newton' });
  const ctx = A.buildContext();
  assert.ok(ctx.leads.some((l) => l.id === lead.id && l.n === 'Test Dosa House'));
  assert.ok(ctx.campaigns.some((c) => c.key === 'restaurants' && c.mailing));
  assert.ok(!ctx.leads.some((l) => l.archived));
  // bad proposals are refused, good ones pass
  assert.ok(A.check({ type: 'add_note', lead_id: 'nope', text: 'x' }));
  assert.ok(A.check({ type: 'log_response', lead_id: lead.id, status: 'maybe' }));
  assert.ok(A.check({ type: 'add_leads', campaign: 'web-residential', leads: [{ name: 'X' }] }));
  assert.ok(A.check({ type: 'delete_lead', lead_id: lead.id }));
  assert.equal(A.check({ type: 'add_note', lead_id: lead.id, text: 'Spoke to owner' }), '');
  const r1 = await A.apply([
    { type: 'add_note', lead_id: lead.id, text: 'Spoke to owner', date: '2026-12-09' },
    { type: 'log_response', lead_id: lead.id, status: 'call_back', text: 'Wants a call Friday', date: '2026-12-09' },
    { type: 'add_leads', campaign: 'restaurants', leads: [{ name: 'test dosa house' }, { name: 'Fresh Daycare Cafe', area: 'Fleetwood', address: '1 Main St' }] }
  ]);
  assert.ok(r1.every((x) => x.ok), JSON.stringify(r1));
  assert.equal(S.leadById(lead.id).stage, 'responded');
  assert.ok(S.store.t.Activity.some((a) => a.lead_id === lead.id && a.type === 'note' && a.text === 'Spoke to owner'));
  assert.ok(r1[2].text.startsWith('1 lead(s) added, 1 already'));
  // post draft: needs a free date, 2 to 3 complete versions, and lands as a draft
  const v = (l) => ({ label: l, headline: 'Buying your first home?', points: ['a', 'b', 'c'], design: 'checklist', caption: 'Caption text' });
  const draft = { type: 'create_post_draft', kind: 'residential', date: '2026-12-16', topic: 'First-time buyer checklist', versions: [v('Friendly'), v('Professional')], group_line: 'Tip of the week' };
  assert.equal(A.check(draft), '');
  assert.ok(A.check({ ...draft, versions: [v('Only one')] }));
  const r2 = await A.apply([draft]);
  assert.ok(r2[0].ok, JSON.stringify(r2));
  const saved = S.store.t.Posts.find((p) => p.date === '2026-12-16');
  assert.equal(saved.status, 'draft');
  assert.equal(JSON.parse(saved.versions).length, 2);
  assert.ok(A.check(draft), 'a second draft for the same day and kind is refused');
  assert.ok(['', ...[A.nextPostDay('residential')]].length);
});

for (const [name, fn] of tests) {
  try {
    await fn();
    pass++;
    console.log('  ok  ', name);
  } catch (e) {
    fail++;
    console.log('  FAIL', name, '\n      ', (e && e.message) || e);
    if (process.env.TRACE) console.log(e.stack);
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
