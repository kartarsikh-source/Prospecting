// Small pure helpers: dates, escaping, CSV, ids. No DOM access here (so it can be tested in node).

const pad = (n) => String(n).padStart(2, '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoOf(new Date());

function mk(y, m, d) {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
}

// Accepts ISO text, M/D/YYYY, "Sat Nov 28, 2026", Date objects and Google Sheets serial numbers.
export function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return isNaN(v) ? null : new Date(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    return null;
  }
  const s = String(v).trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return mk(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return mk(+m[3], +m[1], +m[2]);
  const t = Date.parse(s);
  if (!isNaN(t)) {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  return null;
}

export function toISO(v) {
  const d = parseDate(v);
  return d ? isoOf(d) : '';
}

export function dayNum(iso) {
  const d = parseDate(iso);
  return d ? Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) : NaN;
}

export const daysBetween = (a, b) => dayNum(b) - dayNum(a);

export function addDays(iso, n) {
  const d = parseDate(iso);
  if (!d) return '';
  d.setDate(d.getDate() + n);
  return isoOf(d);
}

export function fmtShort(iso) {
  const d = parseDate(iso);
  return d ? `${MON[d.getMonth()]} ${d.getDate()}` : '';
}
export function fmtMedium(iso) {
  const d = parseDate(iso);
  return d ? `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : '';
}
export function fmtDow(iso) {
  const d = parseDate(iso);
  return d ? DOW[d.getDay()] : '';
}
export function fmtLong(iso) {
  const d = parseDate(iso);
  return d ? `${DOW_LONG[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}` : '';
}
export const monthOf = (iso) => (iso ? iso.slice(0, 7) : '');

// ---------- numbers ----------
export function num(v, d = 0) {
  if (v === null || v === undefined || v === '') return d;
  const n = Number(String(v).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : d;
}
export const money = (n) => '$' + num(n).toFixed(2);
export const pct = (n) => (Number.isFinite(n) ? Math.round(n * 100) + '%' : '–');

// ---------- ids ----------
export function uid(prefix = '') {
  return prefix + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6);
}

// ---------- safe HTML templating ----------
class Safe {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Safe(String(s ?? ''));
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function val(v) {
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(val).join('');
  if (v === false || v === null || v === undefined) return '';
  return esc(v);
}
export function html(strs, ...vals) {
  let out = '';
  for (let i = 0; i < strs.length; i++) out += strs[i] + (i < vals.length ? val(vals[i]) : '');
  return new Safe(out);
}

// ---------- CSV / pasted tables ----------
export function parseDelimited(text, delim) {
  text = String(text ?? '').replace(/^﻿/, '');
  if (!delim) {
    const first = text.split(/\r?\n/)[0] || '';
    delim = first.includes('\t') ? '\t' : ',';
  }
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"' && cur === '') q = true;
    else if (c === delim) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== '' || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

export function toCSV(rows) {
  return rows
    .map((r) =>
      r
        .map((x) => {
          x = String(x ?? '');
          return /[",\n\r]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
        })
        .join(',')
    )
    .join('\n');
}

export const normName = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function groupBy(arr, key) {
  const out = {};
  for (const x of arr) (out[x[key]] ||= []).push(x);
  return out;
}
