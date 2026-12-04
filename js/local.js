// Demo backend: keeps everything in this browser only (localStorage), with sample data.
// Lets you try the whole app without signing in. Nothing here ever touches Google.
import { TABS, KEY } from './schema.js';
import { addDays, todayISO } from './util.js';

const LS = 'crm_demo_v1';

export function demoSeed(today = todayISO()) {
  const d = (n) => addDays(today, n);
  const L = (id, campaign, name, category, area, address, dist, extra = {}) => ({
    id, campaign, name, category, area, address, phone: '', owner: '', units: null, distance_km: dist,
    status: 'new', touches: 0, last_mailed: '', next_followup: '', response: '', notes: '', source: 'demo', created: d(-60), archived: false, ...extra
  });
  const leads = [
    L('L-d01', 'restaurants', 'Sample Biryani House', 'Punjabi', 'Newton', '1xxx 72 Ave, Surrey', 1.2, { status: 'mailed', touches: 1, last_mailed: d(-95) }),
    L('L-d02', 'restaurants', 'Sample Sweets and Bakery', 'Punjabi', 'Whalley', '1xxx King George Blvd, Surrey', 2.8, { status: 'mailed', touches: 1, last_mailed: d(-95) }),
    L('L-d03', 'restaurants', 'Sample Grill House', 'North Indian', 'Guildford', '1xxx 104 Ave, Surrey', 3.4, { status: 'responded', touches: 1, last_mailed: d(-80), response: 'call_back' }),
    L('L-d04', 'restaurants', 'Sample Dosa Corner', 'South Indian', 'Newton', '1xxx 128 St, Surrey', 1.9, { status: 'mailed', touches: 1, last_mailed: d(-8) }),
    L('L-d05', 'restaurants', 'Sample Noodle Bar', 'Chinese', 'Fleetwood', '1xxx 152 St, Surrey', 4.1, { status: 'mailed', touches: 1, last_mailed: d(-8) }),
    L('L-d06', 'restaurants', 'Sample Pho House', 'Vietnamese', 'Whalley', '1xxx City Pkwy, Surrey', 3.0),
    L('L-d07', 'restaurants', 'Sample Curry Leaf', 'South Indian', 'Cloverdale', '1xxx 176 St, Surrey', 4.6),
    L('L-d08', 'restaurants', 'Sample Tandoor Kitchen', 'Punjabi', 'Newton', '1xxx 72 Ave, Surrey', 0.9, { status: 'client', touches: 2, last_mailed: d(-60) }),
    L('L-d09', 'restaurants', 'Sample Pizza Corner', 'Italian', 'South Surrey', '1xxx 152 St, Surrey', 4.9),
    L('L-d10', 'restaurants', 'Sample Chaat Cafe', 'Punjabi', 'Newton', '1xxx 124 St, Surrey', 1.5, { status: 'mailed', touches: 2, last_mailed: d(-20) }),
    L('L-d11', 'business', 'Sample Auto Repair', 'Auto', 'Newton', '1xxx 128 St, Surrey', 2.2, { status: 'mailed', touches: 1, last_mailed: d(-91) }),
    L('L-d12', 'townhouse', 'Sample Court Townhomes', 'Townhouse', 'Fleetwood', '1xxx 84 Ave, Surrey', 3.8, { units: 42, status: 'mailed', touches: 1, last_mailed: d(-43) }),
    L('L-d13', 'condo', 'Sample Tower Condos', 'Condo', 'Whalley', '1xxx 104 Ave, Surrey', 3.1, { units: 120, status: 'mailed', touches: 1, last_mailed: d(-10) })
  ];
  const mk = (id, lead, name, campaign, date, touch, piece, cost) => ({
    id, lead_id: lead, lead_name: name, campaign, date, touch_no: touch, piece, method: 'Canada Post', cost, file_id: '', file_name: '', notes: '', created: date
  });
  const mailings = [
    mk('M-d01', 'L-d01', 'Sample Biryani House', 'restaurants', d(-95), 1, 'Restaurant flyer v1', 1.14),
    mk('M-d02', 'L-d02', 'Sample Sweets and Bakery', 'restaurants', d(-95), 1, 'Restaurant flyer v1', 1.14),
    mk('M-d03', 'L-d03', 'Sample Grill House', 'restaurants', d(-80), 1, 'Restaurant flyer v1', 1.14),
    mk('M-d04', 'L-d04', 'Sample Dosa Corner', 'restaurants', d(-8), 1, 'Restaurant flyer v2', 1.14),
    mk('M-d05', 'L-d05', 'Sample Noodle Bar', 'restaurants', d(-8), 1, 'Restaurant flyer v2', 1.14),
    mk('M-d06', 'L-d08', 'Sample Tandoor Kitchen', 'restaurants', d(-120), 1, 'Restaurant flyer v1', 1.14),
    mk('M-d07', 'L-d08', 'Sample Tandoor Kitchen', 'restaurants', d(-60), 2, 'Market update letter', 1.14),
    mk('M-d08', 'L-d10', 'Sample Chaat Cafe', 'restaurants', d(-110), 1, 'Restaurant flyer v1', 1.14),
    mk('M-d09', 'L-d10', 'Sample Chaat Cafe', 'restaurants', d(-20), 2, 'Market update letter', 1.14),
    mk('M-d10', 'L-d11', 'Sample Auto Repair', 'business', d(-91), 1, 'Business flyer v1', 1.14),
    mk('M-d11', 'L-d12', 'Sample Court Townhomes', 'townhouse', d(-43), 1, 'Townhouse flyer v1', 0.6),
    mk('M-d12', 'L-d13', 'Sample Tower Condos', 'condo', d(-10), 1, 'Condo letter v1', 1.14)
  ];
  const activity = [
    { id: 'A-d01', lead_id: 'L-d03', lead_name: 'Sample Grill House', date: d(-70), type: 'response', status: 'call_back', text: 'Owner called, wants a call next month.', mailing_id: 'M-d03', created: d(-70) },
    { id: 'A-d02', lead_id: 'L-d08', lead_name: 'Sample Tandoor Kitchen', date: d(-50), type: 'response', status: 'client', text: 'Signed a listing agreement.', mailing_id: 'M-d07', created: d(-50) },
    { id: 'A-d03', lead_id: 'L-d01', lead_name: 'Sample Biryani House', date: d(-90), type: 'note', status: '', text: 'Dropped by the shop, owner was out.', mailing_id: '', created: d(-90) }
  ];
  const expenses = [
    { id: 'E-d01', date: d(-3), category: 'Stamps', qty: 50, amount: 57, campaign: '', note: 'Book of stamps' }
  ];
  const content = [{ id: 'C-d01', date: d(-2), kind: 'Residential post', platform: 'Facebook + Instagram', title: '2-bedroom homes in Surrey', status: 'posted', note: '' }];
  return { Leads: leads, Mailings: mailings, Activity: activity, Pending: [
    { id: 'P-d01', campaign: 'restaurants', name: 'Sample New Lead One', category: 'Thai', area: 'Newton', address: '1xxx 128 St, Surrey', phone: '', owner: '', units: null, distance_km: 2.4, source: 'Claude shortlist', note: 'Found in chat', found: today, state: 'pending' },
    { id: 'P-d02', campaign: 'restaurants', name: 'Sample New Lead Two', category: 'Mexican', area: 'Whalley', address: '1xxx 105 Ave, Surrey', phone: '', owner: '', units: null, distance_km: 3.3, source: 'Claude shortlist', note: 'Found in chat', found: today, state: 'pending' }
  ], Log: [], Expenses: expenses, Content: content, Posts: [
    { id: 'S-d01', date: today, kind: 'residential', topic_id: 'R07', topic: 'Condo or townhouse', status: 'draft', group_line: 'Condo or townhouse in Surrey? Here are three things to compare.', sources: '',
      versions: JSON.stringify([
        { label: 'Friendly', headline: 'Condo or townhouse?', points: ['Space and outdoor area', 'Fees and upkeep', 'Parking and pets'], design: 'comparison', caption: 'Condo or townhouse? Start with how you live day to day.' },
        { label: 'Expert tip', headline: 'Compare before you choose', points: ['Read the strata bylaws', 'Check the monthly fee', 'Count the parking stalls'], design: 'checklist', caption: 'Tip: compare bylaws, fees and parking before choosing a home type.' }
      ]), created: today }
  ] };
}

export class LocalBackend {
  constructor(storage = globalThis.localStorage) {
    this.kind = 'demo';
    this.storage = storage;
    this.files = new Map();
    this.db = null;
    this.url = '';
  }
  persist() {
    try { this.storage.setItem(LS, JSON.stringify(this.db)); } catch {}
  }
  async connect() {
    let raw = null;
    try { raw = JSON.parse(this.storage.getItem(LS) || 'null'); } catch {}
    this.db = raw || demoSeed();
    for (const t of Object.keys(TABS)) this.db[t] ||= [];
    this.persist();
  }
  async load() {
    const out = JSON.parse(JSON.stringify(this.db));
    out._fillIds = [];
    return out;
  }
  reset() {
    try { this.storage.removeItem(LS); } catch {}
  }
  async append(tab, objs) {
    for (const o of objs) this.db[tab].push(JSON.parse(JSON.stringify(o)));
    this.persist();
    return objs;
  }
  async updateMany(tab, items) {
    const k = KEY[tab];
    for (const { key, patch } of items) {
      const row = this.db[tab].find((r) => String(r[k]) === String(key));
      if (!row) throw new Error(`Row ${key} not found in ${tab}`);
      Object.assign(row, JSON.parse(JSON.stringify(patch)));
    }
    this.persist();
  }
  update(tab, key, patch) { return this.updateMany(tab, [{ key, patch }]); }
  async upsert(tab, obj) {
    const k = KEY[tab];
    const row = this.db[tab].find((r) => String(r[k]) === String(obj[k]));
    const clean = JSON.parse(JSON.stringify(obj));
    delete clean._row;
    if (row) Object.assign(row, clean);
    else this.db[tab].push(clean);
    this.persist();
    return obj;
  }
  async createFolder() { return 'demo-folder-' + Math.random().toString(36).slice(2, 8); }
  async folderOk(id) { return !!id; }
  async renameFile() {}
  async uploadFile(blob, name) {
    const id = 'demo-file-' + Math.random().toString(36).slice(2, 8);
    this.files.set(id, blob);
    return { id, name, folderId: 'demo' };
  }
  async fetchFileBlob(id) {
    const b = this.files.get(id);
    if (!b) throw new Error('Demo files are only kept until you reload the page.');
    return b;
  }
}
