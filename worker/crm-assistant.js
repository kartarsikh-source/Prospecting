// CRM assistant Worker. Sits between the CRM's "Ask" bar and the Anthropic API.
// The API key is NOT in this file: it lives in the Worker's secret ANTHROPIC_API_KEY.
// Only Kartar's own Google account may use it (checked on every request).
// It never changes any data. It only returns an answer and, when asked to change something, a PROPOSAL
// that the CRM shows to Kartar and applies only after he taps Confirm.

const APP_ORIGIN = 'https://kartarsikh-source.github.io';
const ALLOWED_EMAIL = 'dhaulkartar@gmail.com';
const CLIENT_ID = '240438070215-bj6q8afv2n1sfuu7v43155e8952iugl1.apps.googleusercontent.com';
const MODEL = 'claude-sonnet-5-5';
const MAX_BODY = 400 * 1024;
const MAX_TOKENS = 4096;

const SYSTEM = `You are the assistant built into Kartar Dhaul's prospecting CRM. Kartar is a REALTOR (Zolo Realty, personal real estate corporation) in Surrey, BC. You answer questions about his CRM data, find leads, draft marketing content and propose changes. The CRM data is in the context block (leads, activity, posts, campaigns). Today's date is given there.

STYLE: short, concrete, numbered when listing steps. No filler, no flattery. If you are unsure or the data does not show something, say so. Never present a guess as a fact.

HARD RULES
- You cannot change anything yourself. To change data you MUST call propose_changes. Nothing happens until Kartar taps Confirm. Never say a change "has been made"; say "I've proposed it" instead.
- Never delete anything. There is no delete action.
- Surrey-specific content only. Never use MLS data in marketing. Follow RECBC and Zolo advertising rules. Never criticise named politicians or councillors.
- Independent businesses only (no chains) for restaurants.
- Maximum 3 mailings per business; "due" status is already worked out in the data (stage = due).
- Posts and marketing text: use only sourced figures (name the official source), say nothing about Kartar's family, home address or driving job, and never imply he has a specific listing or business for sale.
- Do not invent businesses, addresses, phone numbers or statistics. If a detail was not found, leave it blank.

FINDING LEADS: use web_search. Only propose businesses or complexes you actually found, located in Surrey, that are not already in the CRM (compare names against the leads list). Put what you are unsure about in notes (for example "address from Google listing, check"). Use add_leads with one of the mailing campaign keys listed in the context (never a web-* key). At most 20 leads per proposal.

POST DRAFTS (create_post_draft): 2 or 3 versions in different tones (Professional, Friendly, Expert tip). Each version: label, headline (under 45 characters), points (3 short points, each under 45 characters), design (checklist, comparison or headline) and caption (complete caption; do NOT add the phone number or website, the app adds them). kind is residential or commercial. If Kartar gives no date, use the next free date given in context (nextPostDay) and say which date you used. Drafts are never posted instantly: they appear on the Social posts page for his approval.

LOGGING: log_response needs a lead_id from the context and a status of interested, call_back, client or not_interested. add_note needs a lead_id. If the lead is ambiguous (two businesses with similar names), ask which one instead of guessing.

When you propose changes, write a one-line summary in propose_changes.summary and do not repeat the full details in your text.`;

const TOOLS = [
  { type: 'web_search_20250305', name: 'web_search', max_uses: 5, user_location: { type: 'approximate', city: 'Surrey', region: 'British Columbia', country: 'CA' } },
  {
    name: 'propose_changes',
    description: 'Propose changes to the CRM. Kartar sees them and must tap Confirm before anything is saved.',
    input_schema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'One plain sentence describing everything proposed.' },
        actions: {
          type: 'array',
          maxItems: 25,
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['add_note', 'log_response', 'add_leads', 'create_post_draft'] },
              lead_id: { type: 'string', description: 'add_note, log_response: id from the context leads list.' },
              date: { type: 'string', description: 'YYYY-MM-DD. add_note/log_response: date of the note or reply (default today). create_post_draft: the day it should publish.' },
              text: { type: 'string', description: 'add_note, log_response: the note or what the person said.' },
              status: { type: 'string', enum: ['interested', 'call_back', 'client', 'not_interested'], description: 'log_response only.' },
              campaign: { type: 'string', description: 'add_leads: a mailing campaign key from the context.' },
              leads: {
                type: 'array', maxItems: 20, description: 'add_leads only.',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' }, category: { type: 'string', description: 'Cuisine or business type; Townhouse/Condo for complexes.' },
                    area: { type: 'string', description: 'Surrey neighbourhood.' }, address: { type: 'string' }, phone: { type: 'string' },
                    units: { type: 'number' }, notes: { type: 'string' }
                  },
                  required: ['name']
                }
              },
              kind: { type: 'string', enum: ['residential', 'commercial'], description: 'create_post_draft only.' },
              topic: { type: 'string', description: 'create_post_draft: short topic name.' },
              versions: {
                type: 'array', minItems: 2, maxItems: 3, description: 'create_post_draft only.',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' }, headline: { type: 'string' }, points: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 4 },
                    design: { type: 'string', enum: ['checklist', 'comparison', 'headline'] }, caption: { type: 'string' }
                  },
                  required: ['label', 'headline', 'points', 'design', 'caption']
                }
              },
              group_line: { type: 'string', description: 'create_post_draft: one short sentence for Facebook groups.' },
              sources: { type: 'string', description: 'create_post_draft: official sources for any figure used, else blank.' }
            },
            required: ['type']
          }
        }
      },
      required: ['summary', 'actions']
    }
  }
];

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    if (origin && origin !== APP_ORIGIN) return json({ error: 'This web address is not allowed.' }, 403);
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') return json({ ok: true, service: 'crm-assistant' });
    if (url.pathname !== '/ask' || request.method !== 'POST') return json({ error: 'Not found.' }, 404);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'The Worker has no ANTHROPIC_API_KEY secret.' }, 500);

    const who = await checkGoogle(request);
    if (!who.ok) return json({ error: who.error }, who.status);

    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: 'The request is too big. Try a narrower question.' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: 'Bad request.' }, 400); }
    const messages = cleanMessages(body.messages);
    if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'Nothing to answer.' }, 400);
    const context = JSON.stringify(body.context || {}).slice(0, 300 * 1024);

    try {
      return json(await ask(env, messages, context));
    } catch (e) {
      return json({ error: String(e.message || e).slice(0, 400) }, e.status || 502);
    }
  }
};

// ---------- Google sign-in check ----------
async function checkGoogle(request) {
  const m = /^Bearer (\S{20,2048})$/.exec(request.headers.get('Authorization') || '');
  if (!m) return { ok: false, status: 401, error: 'Sign in again.' };
  const token = m[1];
  const [info, about] = await Promise.all([
    fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token)).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + token } }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  ]);
  if (!info || !about) return { ok: false, status: 401, error: 'Sign in again.' };
  if (info.aud !== CLIENT_ID && info.azp !== CLIENT_ID) return { ok: false, status: 403, error: 'Not allowed.' };
  if (String(about.user?.emailAddress || '').toLowerCase() !== ALLOWED_EMAIL) return { ok: false, status: 403, error: 'Not allowed.' };
  return { ok: true };
}

function cleanMessages(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const m of list.slice(-14)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) continue;
    if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += '\n' + m.content.slice(0, 6000);
    else out.push({ role: m.role, content: m.content.slice(0, 6000) });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

// ---------- Anthropic ----------
async function ask(env, messages, context) {
  const convo = messages.map((m) => ({ role: m.role, content: m.content }));
  let text = '';
  let proposal = null;
  const sources = new Map();
  let usage = { input: 0, output: 0 };

  for (let turn = 0; turn < 4; turn++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, max_tokens: MAX_TOKENS, tools: TOOLS,
        system: [{ type: 'text', text: SYSTEM }, { type: 'text', text: 'CRM CONTEXT (JSON, read-only snapshot):\n' + context }],
        messages: convo
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error?.message || 'Anthropic error ' + res.status;
      const err = new Error(res.status === 401 ? 'The API key was rejected. Check the ANTHROPIC_API_KEY secret.' : res.status === 400 && /credit|balance/i.test(msg) ? 'The Anthropic account is out of credit.' : msg);
      err.status = res.status === 429 ? 429 : 502;
      throw err;
    }
    usage.input += data.usage?.input_tokens || 0;
    usage.output += data.usage?.output_tokens || 0;
    for (const b of data.content || []) {
      if (b.type === 'text') {
        text += b.text;
        for (const c of b.citations || []) if (c.url && !sources.has(c.url)) sources.set(c.url, c.title || c.url);
      } else if (b.type === 'tool_use' && b.name === 'propose_changes') proposal = b.input;
    }
    if (data.stop_reason === 'pause_turn' && !proposal) {
      convo.push({ role: 'assistant', content: data.content });
      continue;
    }
    break;
  }
  return { reply: text.trim(), proposal, sources: [...sources].slice(0, 8).map(([url, title]) => ({ url, title })), usage };
}

function cors() {
  return {
    'Access-Control-Allow-Origin': APP_ORIGIN,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}
function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors() } });
}
