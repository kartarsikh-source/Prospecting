// A tiny in-memory imitation of the Google Sheets + Drive REST endpoints the app uses, for tests.
export function makeFakeGoogle() {
  const sheets = {}; // id -> { title, tabs: { name: [[...]] } }
  const files = []; // drive files
  let n = 0;
  const calls = [];

  const colNum = (s) => s.split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const parseRange = (r) => {
    const [tab, rest] = r.includes('!') ? r.split('!') : [r, ''];
    let m = rest.match(/^([A-Z]+)(\d+)?(?::([A-Z]+)?(\d+)?)?$/);
    if (!rest) return { tab };
    if (/^\d+:\d+$/.test(rest)) { const [a, b] = rest.split(':').map(Number); return { tab, r1: a - 1, r2: b - 1, c1: 0, c2: Infinity }; }
    return { tab, c1: colNum(m[1]), r1: m[2] ? Number(m[2]) - 1 : 0, c2: m[3] ? colNum(m[3]) : m[1] && !m[3] && m[4] === undefined ? colNum(m[1]) : colNum(m[1]), r2: m[4] ? Number(m[4]) - 1 : Infinity };
  };
  const trim = (rows) => {
    const out = rows.map((r) => { const x = r.slice(); while (x.length && (x[x.length - 1] === '' || x[x.length - 1] === undefined)) x.pop(); return x; });
    while (out.length && out[out.length - 1].length === 0) out.pop();
    return out;
  };
  const res = (body, status = 200) => ({ ok: status < 300, status, statusText: 'x', json: async () => body, blob: async () => new Blob(['x']) });
  const err = (status, message) => res({ error: { message } }, status);

  async function fetch(url, opts = {}) {
    const u = new URL(url);
    const method = opts.method || 'GET';
    const path = decodeURIComponent(u.pathname);
    calls.push(method + ' ' + path);
    const body = opts.json !== undefined ? opts.json : typeof opts.body === 'string' ? (() => { try { return JSON.parse(opts.body); } catch { return opts.body; } })() : opts.body;
    // ---- sheets ----
    if (u.host === 'sheets.googleapis.com') {
      const p = path.replace('/v4/spreadsheets', '');
      if (method === 'POST' && p === '') {
        const id = 'sheet' + ++n;
        const tabs = {};
        (body.sheets || []).forEach((s) => (tabs[s.properties.title] = []));
        sheets[id] = { title: body.properties.title, tabs };
        files.push({ id, name: body.properties.title, mimeType: 'application/vnd.google-apps.spreadsheet' });
        return res({ spreadsheetId: id });
      }
      const m = p.match(/^\/([^/:]+)(.*)$/);
      const sh = sheets[m[1]];
      if (!sh) return err(404, 'not found');
      const rest = m[2];
      if (method === 'GET' && rest === '') return res({ spreadsheetId: m[1], sheets: Object.keys(sh.tabs).map((t) => ({ properties: { title: t } })) });
      if (rest === ':batchUpdate') {
        for (const r of body.requests) if (r.addSheet) sh.tabs[r.addSheet.properties.title] = [];
        return res({});
      }
      if (rest === '/values:batchGet') {
        const ranges = u.searchParams.getAll('ranges');
        return res({ valueRanges: ranges.map((r) => {
          const q = parseRange(r);
          let rows = sh.tabs[q.tab] || [];
          if (q.r1 !== undefined) rows = rows.slice(q.r1, q.r2 === Infinity ? undefined : q.r2 + 1);
          return { range: r, values: trim(rows) };
        }) });
      }
      if (rest === '/values:batchUpdate') {
        for (const d of body.data) {
          const q = parseRange(d.range);
          const rows = (sh.tabs[q.tab] ||= []);
          d.values.forEach((vr, i) => {
            const r = q.r1 + i;
            rows[r] ||= [];
            vr.forEach((v, j) => { rows[r][q.c1 + j] = v; });
          });
        }
        return res({});
      }
      let mm;
      if (method === 'GET' && (mm = rest.match(/^\/values\/(.+)$/))) {
        const q = parseRange(mm[1]);
        const rows = trim((sh.tabs[q.tab] || []).slice(q.r1, q.r2 === Infinity ? undefined : q.r2 + 1).map((r) => (r || []).slice(q.c1, q.c2 + 1)));
        return res(rows.length ? { values: rows } : {});
      }
      if (method === 'POST' && (mm = rest.match(/^\/values\/(.+):append$/))) {
        const tab = mm[1].split('!')[0];
        const rows = (sh.tabs[tab] ||= []);
        let last = rows.length;
        while (last > 0 && !(rows[last - 1] || []).some((c) => c !== '' && c !== undefined)) last--;
        body.values.forEach((v, i) => (rows[last + i] = v.slice()));
        return res({ updates: { updatedRange: `${tab}!A${last + 1}:Z${last + body.values.length}` } });
      }
    }
    // ---- drive ----
    if (u.host === 'www.googleapis.com') {
      if (path === '/drive/v3/files' && method === 'GET') {
        const q = u.searchParams.get('q') || '';
        const name = (q.match(/name='([^']+)'/) || [])[1];
        const mime = (q.match(/mimeType='([^']+)'/) || [])[1];
        return res({ files: files.filter((f) => f.name === name && f.mimeType === mime) });
      }
      if (path === '/drive/v3/files' && method === 'POST') {
        const id = 'file' + ++n;
        files.push({ id, ...body });
        return res({ id });
      }
      if (path === '/upload/drive/v3/files' && method === 'POST') {
        const id = 'file' + ++n;
        files.push({ id, name: 'upload', mimeType: 'x' });
        return res({ id, name: 'upload' });
      }
      const m = path.match(/^\/drive\/v3\/files\/(.+)$/);
      if (m) {
        const f = files.find((x) => x.id === m[1]);
        return f ? res({ id: f.id, trashed: false }) : err(404, 'nope');
      }
    }
    return err(500, 'unhandled ' + method + ' ' + url);
  }
  return { fetch, sheets, files, calls };
}
