// Social posting: talks to the "prospecting-poster" Worker and keeps the Posts tab up to date.
// The Worker holds the Facebook keys. This app only holds an "app key" (saved in this browser, never in GitHub).
import { store, updatePost, addContent, setTaskDone } from './store.js';
import { taskForDate, logRow } from './rules.js';
import { num } from './util.js';

export const WORKER_URL = 'https://prospecting-poster.kartarsikh.workers.dev';
export const CONTACT_LINE = 'Kartar Dhaul Personal Real Estate Corporation | Zolo Realty Inc. | 778-955-0703 | kartardhaul.ca';
const KEY_NAME = 'crm_poster_key';
const OFFSET = -7 * 3600e3; // B.C. stays on UTC-7 all year

export const appKey = () => { try { return localStorage.getItem(KEY_NAME) || ''; } catch { return ''; } };
export const setAppKey = (k) => { try { k ? localStorage.setItem(KEY_NAME, k) : localStorage.removeItem(KEY_NAME); } catch {} };

export async function worker(path, opt = {}) {
  let res;
  try {
    res = await fetch(WORKER_URL + path, { ...opt, headers: { Authorization: 'Bearer ' + (opt.key || appKey()), ...(opt.headers || {}) } });
  } catch {
    throw new Error('Could not reach the posting service. Check your connection.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(res.status === 401 ? 'The app key was not accepted. Create a new one on the connect page.' : body.error || `Posting service error ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return body;
}

// ---------- time ----------
const sixPm = (date) => Date.parse(date + 'T18:00:00Z') - OFFSET;
export function publishTime(date, now = Date.now()) {
  if (sixPm(date) > now) return sixPm(date);
  const today = new Date(now + OFFSET).toISOString().slice(0, 10);
  return sixPm(today) > now ? sixPm(today) : sixPm(today) + 86400e3;
}
export function whenText(t) {
  const ms = typeof t === 'number' ? t : Date.parse(t);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + OFFSET);
  const h = d.getUTCHours(), m = String(d.getUTCMinutes()).padStart(2, '0');
  const day = d.toLocaleDateString('en-CA', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  return `${day} at ${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

// ---------- drafts ----------
export function versionsOf(post) {
  let list = [];
  try { list = JSON.parse(post.versions || '[]'); } catch {}
  if (!Array.isArray(list)) list = [];
  return list.filter((v) => v && typeof v === 'object').map((v, i) => ({
    label: String(v.label || 'Version ' + (i + 1)), headline: String(v.headline || ''), design: String(v.design || 'checklist'),
    points: (Array.isArray(v.points) ? v.points : String(v.points || '').split('|')).map(String), caption: String(v.caption || '')
  }));
}
export const withContact = (caption) => (String(caption).includes('778-955-0703') ? String(caption) : `${String(caption).trim()}\n\n${CONTACT_LINE}`.trim());

export const livePosts = () => (store.t.Posts || []).filter((p) => p.status !== 'cancelled');
export const newComments = (p) => Math.max(0, num(p.comments) - num(p.comments_seen));
export const badgeCount = () => livePosts().reduce((n, p) => n + (!p.status || p.status === 'draft' || p.status === 'problem' ? 1 : 0) + (newComments(p) ? 1 : 0), 0);

// ---------- results from the Worker ----------
export function fromRemote(r) {
  return {
    status: r.status === 'scheduled' ? 'approved' : r.status,
    publish_at: r.publishAt || '', posted_at: r.postedAt || '',
    fb_state: r.fb?.state || '', ig_state: r.ig?.state || '', fb_link: r.fb?.link || '', ig_link: r.ig?.link || '',
    error: [r.fb?.error && 'Facebook: ' + r.fb.error, r.ig?.error && 'Instagram: ' + r.ig.error].filter(Boolean).join(' | ')
  };
}
export async function applyRemote(id, changes) {
  const row = (store.t.Posts || []).find((p) => p.id === id);
  if (!row) return false;
  const diff = Object.fromEntries(Object.entries(changes).filter(([k, v]) => String(row[k] ?? '') !== String(v ?? '')));
  if (!Object.keys(diff).length) return false;
  await updatePost(id, diff);
  return true;
}

// Once a post is out: tick that day in the Daily Log and keep a copy under Content posts.
export async function logPosted(id) {
  const p = (store.t.Posts || []).find((x) => x.id === id);
  if (!p || p.status !== 'posted' || p.logged || p.kind === 'test') return false;
  await updatePost(id, { logged: true });
  const kind = p.kind === 'commercial' ? 'Commercial post' : 'Residential post';
  await addContent({ date: p.date, kind, platform: 'Facebook + Instagram', title: `${kind}: ${p.topic || p.headline}`, status: 'posted', note: [p.caption, p.fb_link, p.ig_link].filter(Boolean).join('\n') });
  const t = taskForDate(store.t.Plan, store.settings.cycle_anchor || p.date, p.date);
  if (t && t.idx === (p.kind === 'commercial' ? 5 : 4) && !logRow(store.t.Log, p.date)?.done) await setTaskDone(p.date, t.row.title, true);
  return true;
}

let busy = false, last = 0;
export async function syncPosts(force = false) {
  if (!appKey() || store.backend?.kind === 'demo' || busy || (!force && Date.now() - last < 60000)) return false;
  busy = true;
  let changed = false;
  try {
    const remote = new Map((await worker('/api/posts')).posts.map((r) => [r.id, r]));
    for (const p of livePosts()) {
      let r = remote.get(p.id);
      if (!r && ['approved', 'publishing', 'problem'].includes(p.status)) {
        try { r = (await worker('/api/posts/' + p.id)).post; } catch (e) {
          if (e.status !== 404) throw e;
          changed = (await applyRemote(p.id, { status: 'draft', publish_at: '', error: 'The posting service no longer had this post. Approve it again.' })) || changed;
        }
      }
      if (r) changed = (await applyRemote(p.id, fromRemote(r))) || changed;
    }
    const recent = livePosts().filter((p) => p.status === 'posted' && Date.now() - Date.parse(p.posted_at || p.publish_at) < 30 * 86400e3).slice(-8);
    for (const p of recent) {
      try {
        const s = await worker(`/api/posts/${p.id}/stats`);
        const ok = [s.fb, s.ig].filter((x) => x && !x.error);
        if (ok.length) changed = (await applyRemote(p.id, { likes: ok.reduce((n, x) => n + num(x.likes), 0), comments: ok.reduce((n, x) => n + num(x.comments), 0) })) || changed;
      } catch (e) { console.warn(e); }
    }
    for (const p of livePosts()) changed = (await logPosted(p.id)) || changed;
    last = Date.now();
  } finally {
    busy = false;
  }
  return changed;
}
