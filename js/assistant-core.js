// Assistant bar, the data side (no screen code, so it can be tested).
// buildContext: a compact read-only snapshot sent with each question.
// check/describe/apply: turn the assistant's PROPOSED actions into real changes, but only after Kartar confirms.
import { store, leadById, addNote, logResponse, addLeads, addPost } from './store.js';
import { isWebCampaign } from './schema.js';
import { taskForDate } from './rules.js';
import { todayISO, addDays, num } from './util.js';

const RESPONSES = ['interested', 'call_back', 'client', 'not_interested'];
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const clip = (s, n) => String(s || '').slice(0, n);
const livePosts = () => (store.t.Posts || []).filter((p) => p.status !== 'cancelled');
export const mailingCampaigns = () => (store.t.Campaigns || []).filter((c) => !isWebCampaign(c.key));

// First future day that is a residential (task 4) or commercial (task 5) post day with no draft yet.
export function nextPostDay(kind, today = store.today || todayISO()) {
  const want = kind === 'commercial' ? 5 : 4;
  const anchor = store.settings.cycle_anchor || today;
  for (let i = 0; i < 24; i++) {
    const d = addDays(today, i);
    const t = taskForDate(store.t.Plan || [], anchor, d);
    if (t && t.idx === want && !livePosts().some((p) => p.date === d && p.kind === kind)) return d;
  }
  return '';
}

export function buildContext() {
  const today = store.today || todayISO();
  return {
    today,
    campaigns: (store.t.Campaigns || []).map((c) => ({ key: c.key, name: c.name, group: c.group, mailing: !isWebCampaign(c.key) })),
    nextPostDay: { residential: nextPostDay('residential', today), commercial: nextPostDay('commercial', today) },
    leads: store.enriched.filter((l) => !l.archived).map((l) => ({
      id: l.id, c: l.campaign, n: l.name, cat: l.category, area: l.area, addr: clip(l.address, 60), stage: l.stage,
      touches: l.touches, last: l.last, next: l.next, resp: l.response, notes: clip(l.notes, 80)
    })),
    activity: (store.t.Activity || []).slice(-40).map((a) => ({ lead_id: a.lead_id, date: a.date, type: a.type, status: a.status, text: clip(a.text, 100) })),
    posts: livePosts().slice(-20).map((p) => ({ id: p.id, date: p.date, kind: p.kind, topic: p.topic, status: p.status }))
  };
}

// ---------- checking and describing one proposed action ----------
export function check(a) {
  if (!a || typeof a !== 'object') return 'Unreadable action.';
  if (a.type === 'add_note' || a.type === 'log_response') {
    if (!leadById(a.lead_id)) return 'Lead not found in the CRM.';
    if (!clip(a.text, 1).trim() && a.type === 'add_note') return 'The note is empty.';
    if (a.date && !isDate(a.date)) return 'Bad date.';
    if (a.type === 'log_response' && !RESPONSES.includes(a.status)) return 'Unknown response status.';
    return '';
  }
  if (a.type === 'add_leads') {
    if (!mailingCampaigns().some((c) => c.key === a.campaign)) return 'Unknown campaign.';
    if (!Array.isArray(a.leads) || !a.leads.length) return 'No leads listed.';
    if (a.leads.length > 20 || a.leads.some((l) => !l || !String(l.name || '').trim())) return 'A lead has no name, or there are too many.';
    return '';
  }
  if (a.type === 'create_post_draft') {
    if (!['residential', 'commercial'].includes(a.kind)) return 'Post kind must be residential or commercial.';
    if (!isDate(a.date)) return 'The post needs a date.';
    if (livePosts().some((p) => p.date === a.date && p.kind === a.kind)) return `There is already a ${a.kind} post for ${a.date}.`;
    const v = a.versions;
    if (!Array.isArray(v) || v.length < 2 || v.length > 3) return 'A draft needs 2 or 3 versions.';
    if (v.some((x) => !x || !x.headline || !x.caption || !Array.isArray(x.points) || x.points.length < 2)) return 'A version is incomplete.';
    return '';
  }
  return 'Unknown action.';
}

export function describe(a) {
  const lead = leadById(a.lead_id);
  if (a.type === 'add_note') return { title: `Note on ${lead ? lead.name : '?'}`, detail: clip(a.text, 300) };
  if (a.type === 'log_response') return { title: `Reply from ${lead ? lead.name : '?'}: ${String(a.status || '').replace('_', ' ')}`, detail: clip(a.text, 300) };
  if (a.type === 'add_leads') {
    const camp = (store.t.Campaigns || []).find((c) => c.key === a.campaign);
    return {
      title: `Add ${(a.leads || []).length} lead(s) to ${camp ? camp.name : a.campaign}`,
      detail: (a.leads || []).map((l) => [l.name, l.area, l.address].filter(Boolean).join(' · ')).join('\n')
    };
  }
  if (a.type === 'create_post_draft') {
    return {
      title: `Draft ${a.kind} post for ${a.date}: ${clip(a.topic, 80)}`,
      detail: (a.versions || []).map((v) => `${v.label}: ${v.headline}\n  ${(v.points || []).join(' | ')}\n  ${clip(v.caption, 400)}`).join('\n\n') + (a.group_line ? `\n\nGroup line: ${a.group_line}` : '')
    };
  }
  return { title: 'Unknown action', detail: '' };
}

// ---------- applying (only called after Confirm) ----------
export async function apply(actions) {
  const out = [];
  for (const a of actions) {
    const bad = check(a);
    if (bad) { out.push({ ok: false, text: bad }); continue; }
    try {
      const date = a.date || store.today || todayISO();
      if (a.type === 'add_note') {
        await addNote(a.lead_id, date, clip(a.text, 1000));
        out.push({ ok: true, text: `Note added to ${leadById(a.lead_id).name}.` });
      } else if (a.type === 'log_response') {
        await logResponse(a.lead_id, { date, status: a.status, text: clip(a.text, 1000) });
        out.push({ ok: true, text: `Reply logged for ${leadById(a.lead_id).name}.` });
      } else if (a.type === 'add_leads') {
        const list = a.leads.map((l) => ({
          campaign: a.campaign, name: clip(l.name, 120).trim(), category: clip(l.category, 60), area: clip(l.area, 60), address: clip(l.address, 160),
          phone: clip(l.phone, 40), units: l.units == null || l.units === '' ? null : num(l.units), notes: clip(l.notes, 300), source: 'Assistant ' + (store.today || todayISO())
        }));
        const r = await addLeads(list);
        out.push({ ok: true, text: `${r.added} lead(s) added${r.skipped ? `, ${r.skipped} already in the CRM` : ''}.` });
      } else if (a.type === 'create_post_draft') {
        const versions = a.versions.map((v) => ({
          label: clip(v.label, 30), headline: clip(v.headline, 80), design: ['checklist', 'comparison', 'headline'].includes(v.design) ? v.design : 'checklist',
          points: v.points.map((p) => clip(p, 80)).slice(0, 4), caption: clip(v.caption, 2000)
        }));
        await addPost({ date: a.date, kind: a.kind, topic_id: '', topic: clip(a.topic, 120), versions: JSON.stringify(versions), group_line: clip(a.group_line, 300), sources: clip(a.sources, 500), photo_id: '' });
        out.push({ ok: true, text: `Draft saved for ${a.date}. Approve it on the Social posts page.` });
      }
    } catch (e) {
      out.push({ ok: false, text: e.message || 'Could not save.' });
    }
  }
  return out;
}
