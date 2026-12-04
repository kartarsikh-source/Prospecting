// Talks to Google Sheets + Drive directly from the browser using the signed-in user's own token.
// Your data lives in ONE spreadsheet in YOUR Google Drive ("Prospecting CRM Data"). Nothing is stored on GitHub.
import { TABS, KEY, TYPES } from './schema.js';
import { toISO } from './util.js';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
export const SHEET_NAME = 'Prospecting CRM Data';
export const FOLDER_NAME = 'Prospecting CRM Files';

export function colL(i) {
  let s = '';
  i++;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

function coerce(type, v) {
  if (type === 'num') {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (type === 'date') return toISO(v);
  if (type === 'bool') return v === true || /^(true|yes|1)$/i.test(String(v ?? ''));
  return v === null || v === undefined ? '' : String(v);
}
const ser = (v) => (v === null || v === undefined ? '' : typeof v === 'boolean' || typeof v === 'number' ? v : String(v));

export class SheetsBackend {
  constructor(auth, storage = globalThis.localStorage) {
    this.auth = auth;
    this.storage = storage;
    this.id = (storage && storage.getItem('crm_sheet_id')) || '';
    this.hdr = {}; // tab -> { names: [...], idx: {name: colIndex} }
    this.kind = 'google';
    this._chain = Promise.resolve();
  }

  get url() {
    return this.id ? `https://docs.google.com/spreadsheets/d/${this.id}/edit` : '';
  }

  // one write at a time so rows never interleave
  enqueue(fn) {
    const run = this._chain.then(fn, fn);
    this._chain = run.catch(() => {});
    return run;
  }

  async api(url, opt = {}, retry = true) {
    const tok = await this.auth.token();
    const headers = { Authorization: 'Bearer ' + tok, ...(opt.headers || {}) };
    let body = opt.body;
    if (opt.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opt.json);
    }
    const res = await fetch(url, { method: opt.method || 'GET', headers, body });
    if (res.status === 401 && retry) {
      this.auth.invalidate();
      return this.api(url, opt, false);
    }
    if (!res.ok) {
      let msg = '';
      try {
        const j = await res.json();
        msg = (j.error && (j.error.message || j.error.status)) || JSON.stringify(j);
      } catch {
        msg = res.statusText;
      }
      const e = new Error(`Google said: ${msg} (${res.status})`);
      e.status = res.status;
      throw e;
    }
    return opt.blob ? res.blob() : res.json();
  }

  // ----- finding / creating the spreadsheet -----
  async connect() {
    if (this.id) {
      try {
        await this.api(`${SHEETS}/${this.id}?fields=spreadsheetId`);
        return this.ensureTabs();
      } catch (e) {
        if (e.status !== 404 && e.status !== 403) throw e;
        this.id = '';
      }
    }
    const q = encodeURIComponent(`name='${SHEET_NAME}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`);
    const found = await this.api(`${DRIVE}/files?q=${q}&fields=files(id,name)&orderBy=createdTime`);
    if (found.files && found.files.length) this.id = found.files[0].id;
    else {
      const sheets = Object.keys(TABS).map((t) => ({ properties: { title: t, gridProperties: { frozenRowCount: 1 } } }));
      const made = await this.api(SHEETS, { method: 'POST', json: { properties: { title: SHEET_NAME }, sheets } });
      this.id = made.spreadsheetId;
    }
    if (this.storage) this.storage.setItem('crm_sheet_id', this.id);
    return this.ensureTabs();
  }

  // make sure every tab exists and has (at least) the headers the app needs
  async ensureTabs() {
    const meta = await this.api(`${SHEETS}/${this.id}?fields=sheets.properties(sheetId,title,gridProperties.columnCount)`);
    const have = new Set((meta.sheets || []).map((s) => s.properties.title));
    const missing = Object.keys(TABS).filter((t) => !have.has(t));
    if (missing.length) {
      await this.api(`${SHEETS}/${this.id}:batchUpdate`, {
        method: 'POST',
        json: { requests: missing.map((t) => ({ addSheet: { properties: { title: t, gridProperties: { frozenRowCount: 1 } } } })) }
      });
    }
    const ranges = Object.keys(TABS).map((t) => `ranges=${encodeURIComponent(t + '!1:1')}`).join('&');
    const r = await this.api(`${SHEETS}/${this.id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`);
    const writes = [];
    const widen = []; // a tab has a fixed number of columns; add more before writing new headers past the end
    Object.keys(TABS).forEach((t, i) => {
      const row = ((r.valueRanges[i] || {}).values || [[]])[0] || [];
      const names = row.map((x) => String(x).trim());
      const add = TABS[t].filter((c) => !names.includes(c));
      if (add.length) {
        writes.push({ range: `${t}!${colL(names.length)}1`, values: [add] });
        names.push(...add);
        const p = (meta.sheets || []).find((s) => s.properties.title === t)?.properties;
        const cols = p?.gridProperties?.columnCount;
        if (cols && names.length > cols) widen.push({ appendDimension: { sheetId: p.sheetId, dimension: 'COLUMNS', length: names.length - cols } });
      }
      this.setHeaders(t, names);
    });
    if (widen.length) await this.api(`${SHEETS}/${this.id}:batchUpdate`, { method: 'POST', json: { requests: widen } });
    if (writes.length) await this.api(`${SHEETS}/${this.id}/values:batchUpdate`, { method: 'POST', json: { valueInputOption: 'RAW', data: writes } });
  }

  setHeaders(tab, names) {
    const idx = {};
    names.forEach((n, i) => {
      if (n && !(n in idx)) idx[n] = i;
    });
    this.hdr[tab] = { names, idx };
  }

  // ----- reading -----
  async load() {
    const ranges = Object.keys(TABS).map((t) => `ranges=${encodeURIComponent(t)}`).join('&');
    const r = await this.api(`${SHEETS}/${this.id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`);
    const out = {};
    const fillIds = [];
    Object.keys(TABS).forEach((t, i) => {
      const vals = (r.valueRanges[i] || {}).values || [];
      const names = (vals[0] || []).map((x) => String(x).trim());
      this.setHeaders(t, names);
      const types = TYPES[t] || {};
      const key = KEY[t];
      const rows = [];
      for (let n = 1; n < vals.length; n++) {
        const cells = vals[n] || [];
        if (!cells.some((c) => c !== '' && c !== null && c !== undefined)) continue;
        const o = { _row: n + 1 };
        TABS[t].forEach((c) => {
          const ix = this.hdr[t].idx[c];
          o[c] = coerce(types[c], ix === undefined ? '' : cells[ix]);
        });
        rows.push(o);
      }
      out[t] = rows;
      // rows added by hand (or by Claude) without an id get one
      if (key === 'id') {
        for (const o of rows) if (!o.id) fillIds.push({ tab: t, o });
      }
    });
    out._fillIds = fillIds;
    return out;
  }

  // ----- the separate "Website Leads" sheet (read only) -----
  // Reads the first tab of that sheet and returns the raw rows (header row first). Needs the spreadsheets.readonly permission.
  async loadWebLeads(sheetId) {
    const id = encodeURIComponent(sheetId);
    const meta = await this.api(`${SHEETS}/${id}?fields=sheets.properties.title`);
    const title = ((meta.sheets || [])[0] || { properties: { title: 'Sheet1' } }).properties.title;
    const range = `'${String(title).replace(/'/g, "''")}'!A1:Z5000`;
    const r = await this.api(`${SHEETS}/${id}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`);
    return r.values || [];
  }

  // ----- writing -----
  append(tab, objs) {
    return this.enqueue(async () => {
      const names = this.hdr[tab].names;
      const values = objs.map((o) => names.map((n) => ser(o[n])));
      const res = await this.api(
        `${SHEETS}/${this.id}/values/${encodeURIComponent(tab)}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        { method: 'POST', json: { values } }
      );
      const m = String((res.updates && res.updates.updatedRange) || '').match(/!?[A-Z]+(\d+)/);
      if (m) objs.forEach((o, i) => (o._row = Number(m[1]) + i));
      return objs;
    });
  }

  async rowsByKey(tab) {
    const k = KEY[tab];
    const ix = this.hdr[tab].idx[k];
    if (ix === undefined) throw new Error(`The ${tab} tab has no "${k}" column`);
    const L = colL(ix);
    const r = await this.api(`${SHEETS}/${this.id}/values/${encodeURIComponent(tab)}!${L}2:${L}?valueRenderOption=UNFORMATTED_VALUE`);
    const map = new Map();
    (r.values || []).forEach((v, i) => {
      const x = v && v[0];
      if (x !== undefined && x !== '' && !map.has(String(x))) map.set(String(x), i + 2);
    });
    return map;
  }

  // write cells in a row we already know the number of (used to give hand-added rows an id)
  setCells(tab, row, patch) {
    return this.enqueue(async () => {
      const idx = this.hdr[tab].idx;
      const data = Object.entries(patch)
        .filter(([n]) => n in idx)
        .map(([n, v]) => ({ range: `${tab}!${colL(idx[n])}${row}`, values: [[ser(v)]] }));
      if (data.length) await this.api(`${SHEETS}/${this.id}/values:batchUpdate`, { method: 'POST', json: { valueInputOption: 'RAW', data } });
    });
  }

  updateMany(tab, items) {
    // items: [{ key, patch }]
    return this.enqueue(async () => {
      if (!items.length) return;
      const rows = await this.rowsByKey(tab);
      const idx = this.hdr[tab].idx;
      const data = [];
      for (const { key, patch } of items) {
        const row = rows.get(String(key));
        if (!row) throw new Error(`Row ${key} not found in ${tab} (was it deleted in the sheet?)`);
        for (const [n, v] of Object.entries(patch)) {
          if (n in idx) data.push({ range: `${tab}!${colL(idx[n])}${row}`, values: [[ser(v)]] });
        }
      }
      if (data.length) await this.api(`${SHEETS}/${this.id}/values:batchUpdate`, { method: 'POST', json: { valueInputOption: 'RAW', data } });
    });
  }
  update(tab, key, patch) {
    return this.updateMany(tab, [{ key, patch }]);
  }

  // update the row with this key, or add it
  upsert(tab, obj) {
    return this.enqueue(async () => {
      const k = KEY[tab];
      const rows = await this.rowsByKey(tab);
      const row = rows.get(String(obj[k]));
      const idx = this.hdr[tab].idx;
      if (row) {
        const data = Object.entries(obj)
          .filter(([n]) => n in idx && !n.startsWith('_'))
          .map(([n, v]) => ({ range: `${tab}!${colL(idx[n])}${row}`, values: [[ser(v)]] }));
        await this.api(`${SHEETS}/${this.id}/values:batchUpdate`, { method: 'POST', json: { valueInputOption: 'RAW', data } });
        obj._row = row;
      } else {
        const names = this.hdr[tab].names;
        const res = await this.api(
          `${SHEETS}/${this.id}/values/${encodeURIComponent(tab)}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
          { method: 'POST', json: { values: [names.map((n) => ser(obj[n]))] } }
        );
        const m = String((res.updates && res.updates.updatedRange) || '').match(/!?[A-Z]+(\d+)/);
        if (m) obj._row = Number(m[1]);
      }
      return obj;
    });
  }

  // ----- files (flyer copies) in Google Drive -----
  async ensureFolder(savedId) {
    if (savedId) {
      try {
        const f = await this.api(`${DRIVE}/files/${savedId}?fields=id,trashed`);
        if (!f.trashed) return savedId;
      } catch (e) {
        if (e.status !== 404 && e.status !== 403) throw e;
      }
    }
    const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const found = await this.api(`${DRIVE}/files?q=${q}&fields=files(id)`);
    if (found.files && found.files.length) return found.files[0].id;
    const made = await this.api(`${DRIVE}/files?fields=id`, { method: 'POST', json: { name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' } });
    return made.id;
  }

  async createFolder(name, parentId) {
    const made = await this.api(`${DRIVE}/files?fields=id`, { method: 'POST', json: { name, mimeType: 'application/vnd.google-apps.folder', ...(parentId ? { parents: [parentId] } : {}) } });
    return made.id;
  }
  async folderOk(id) {
    if (!id) return false;
    try { return !(await this.api(`${DRIVE}/files/${id}?fields=id,trashed`)).trashed; } catch (e) {
      if (e.status !== 404 && e.status !== 403) throw e;
      return false;
    }
  }
  renameFile(id, name) {
    return this.api(`${DRIVE}/files/${id}?fields=id`, { method: 'PATCH', json: { name } });
  }

  async uploadFile(blob, name, folderId) {
    const folder = await this.ensureFolder(folderId);
    const boundary = 'crm' + Math.random().toString(36).slice(2);
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder] })}\r\n`,
      `--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`,
      blob,
      `\r\n--${boundary}--`
    ]);
    const f = await this.api(`${UPLOAD}?uploadType=multipart&fields=id,name`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body
    });
    return { id: f.id, name: f.name, folderId: folder };
  }

  fetchFileBlob(id) {
    return this.api(`${DRIVE}/files/${id}?alt=media`, { blob: true });
  }
}
