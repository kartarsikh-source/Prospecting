// Website leads: turns rows from the "Website Leads" Google Sheet (written by the website's contact form)
// into CRM leads. Pure functions only (no DOM, no network) so they can be tested in node.
import { toISO } from './util.js';

// The sheet ID can be pasted as a plain ID or as the whole sheet link.
export function sheetIdFrom(v) {
  const s = String(v || '').trim();
  const m = s.match(/\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : s;
}

// "11/30/2026 20:26:10" (month/day/year, as the form's script writes it) or an ISO date  ->  "2026-11-30T20:26:10"
export function parseReceived(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const pad = (n) => String(n).padStart(2, '0');
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/);
  if (m) {
    let h = m[4] ? +m[4] : 0;
    if (m[7] && /p/i.test(m[7]) && h < 12) h += 12;
    if (m[7] && /a/i.test(m[7]) && h === 12) h = 0;
    return `${m[3]}-${pad(m[1])}-${pad(m[2])}T${pad(h)}:${m[5] || '00'}:${m[6] || '00'}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}`;
  const d = toISO(s);
  return d ? d + 'T00:00:00' : '';
}

// Buying, Selling and "Just a question" go to Residential. Commercial goes to Commercial.
export function campaignFor(interest, page) {
  const i = String(interest || '').toLowerCase();
  if (i.includes('commercial')) return 'web-commercial';
  if (!i && /commercial/i.test(String(page || ''))) return 'web-commercial';
  return 'web-residential';
}

// A stable key per submission so the same row is never imported twice.
export function webKey(received, email, phone, name) {
  const who = String(email || '').trim().toLowerCase() || String(phone || '').replace(/\D/g, '') || String(name || '').trim().toLowerCase();
  return `${received}|${who}`;
}

// rows = the sheet values: first row is the header, matched by NAME (so column order does not matter).
export function parseWebRows(rows) {
  if (!rows || rows.length < 2) return [];
  const names = rows[0].map((h) => String(h).trim().toLowerCase().replace(/\s+/g, '_'));
  const at = (r, n) => { const i = names.indexOf(n); return i < 0 ? '' : String(r[i] ?? '').trim(); };
  const out = [];
  for (const r of rows.slice(1)) {
    if (!r || !r.some((c) => String(c ?? '').trim() !== '')) continue;
    const name = at(r, 'name'), phone = at(r, 'phone'), email = at(r, 'email');
    if (!name && !phone && !email) continue;
    const received = parseReceived(at(r, 'date'));
    const interest = at(r, 'interest');
    const src = at(r, 'lead_source');
    out.push({
      campaign: campaignFor(interest, at(r, 'page')),
      name: name || email || phone,
      category: interest || 'Website enquiry',
      area: '',
      address: at(r, 'property_address'),
      phone, email, message: at(r, 'message'), interest,
      owner: '', units: null, distance_km: null,
      status: 'new', touches: 0, last_mailed: '', next_followup: '', response: '', notes: '',
      source: 'Website · ' + (src || 'direct'),
      received, web_key: webKey(received, email, phone, name),
      created: received ? received.slice(0, 10) : '', archived: false
    });
  }
  // oldest first, so they land in the sheet in the order they arrived
  return out.sort((a, b) => String(a.received).localeCompare(String(b.received)));
}

// How long a lead has been waiting, as text, plus whether it is past the 24 hour reply promise.
export function waiting(received, now = Date.now()) {
  const m = String(received || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
  if (!m) return { label: '', hours: 0, late: false };
  const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  const hours = Math.max(0, (now - t) / 3600000);
  const label = hours < 1 ? 'just now' : hours < 24 ? `${Math.floor(hours)} h ago` : `${Math.floor(hours / 24)} d ago`;
  return { label, hours, late: hours >= 24 };
}
