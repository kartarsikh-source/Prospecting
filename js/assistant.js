// The "Ask" bar at the top of every page. Type or dictate a request; answers come from the crm-assistant Worker.
// Changes are never made directly: the assistant proposes them and you tap Confirm.
import { store } from './store.js';
import * as auth from './auth.js';
import { app, toast, $ } from './ui.js';
import { esc } from './util.js';
const rich = (t) => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>'); // only **bold** is shown as bold; everything else stays plain text
import { buildContext, check, describe, apply } from './assistant-core.js';

export const ASSISTANT_URL = 'https://crm-assistant.kartarsikh.workers.dev';
const msgs = []; // { role, content, proposal?, state?, sources?, results? }  (kept only until the page is closed)
let busy = false;
let open = false;
let root = null;
let rec = null;
let listening = false;

const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

function build() {
  root = document.createElement('div');
  root.className = 'askbar';
  root.innerHTML = `
    <form class="ask-form" autocomplete="off">
      <input class="ask-input" type="text" placeholder="Ask anything, or tell me what to do…  (e.g. find 10 daycares in Newton)" aria-label="Ask the assistant" enterkeyhint="send">
      ${SR ? '<button type="button" class="btn ask-mic" aria-label="Dictate" title="Dictate">🎤</button>' : ''}
      <button type="submit" class="btn primary ask-send">Ask</button>
    </form>
    <div class="ask-panel" hidden></div>`;
  const form = root.querySelector('.ask-form');
  const input = root.querySelector('.ask-input');
  form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  input.addEventListener('focus', () => { if (msgs.length) setOpen(true); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  const mic = root.querySelector('.ask-mic');
  if (mic) mic.addEventListener('click', toggleMic);
  root.querySelector('.ask-panel').addEventListener('click', onPanelClick);
}

function setOpen(v) {
  open = v;
  draw();
}

function toggleMic() {
  const input = root.querySelector('.ask-input');
  const mic = root.querySelector('.ask-mic');
  if (listening && rec) { rec.stop(); return; }
  rec = new SR();
  rec.lang = 'en-CA';
  rec.interimResults = true;
  rec.continuous = false;
  const base = input.value ? input.value.trim() + ' ' : '';
  rec.onresult = (e) => { input.value = base + [...e.results].map((r) => r[0].transcript).join(''); };
  rec.onend = () => { listening = false; mic.classList.remove('on'); input.focus(); };
  rec.onerror = (e) => { listening = false; mic.classList.remove('on'); if (e.error !== 'no-speech' && e.error !== 'aborted') toast('Dictation problem: ' + e.error, 'err'); };
  try { rec.start(); listening = true; mic.classList.add('on'); } catch (err) { toast('Could not start dictation.', 'err'); }
}

// ---------- talking to the Worker ----------
function history() {
  return msgs.slice(-12).map((m) => ({
    role: m.role,
    content: m.content + (m.proposal ? `\n[Proposed changes: ${m.proposal.summary}. Status: ${m.state === 'done' ? 'confirmed and saved' : m.state === 'cancelled' ? 'cancelled by Kartar' : 'waiting for Confirm'}]` : '')
  }));
}

async function send(text) {
  text = String(text || '').trim();
  if (!text || busy) return;
  const input = root.querySelector('.ask-input');
  input.value = '';
  msgs.push({ role: 'user', content: text });
  busy = true;
  open = true;
  draw();
  try {
    const token = await auth.token();
    const res = await fetch(ASSISTANT_URL + '/ask', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history(), context: buildContext() })
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) { auth.invalidate(); throw new Error('Your Google sign-in expired. Tap Ask again to sign in.'); }
    if (!res.ok) throw new Error(body.error || 'The assistant had a problem (' + res.status + ').');
    const proposal = body.proposal && Array.isArray(body.proposal.actions) && body.proposal.actions.length ? body.proposal : null;
    msgs.push({ role: 'assistant', content: body.reply || (proposal ? '' : 'No answer came back. Try rephrasing.'), proposal, state: proposal ? 'waiting' : '', sources: body.sources || [] });
  } catch (e) {
    msgs.push({ role: 'assistant', content: e.message === 'AUTH_NEEDED' ? 'Please sign in with Google again.' : e.message || 'Something went wrong.', error: true });
  }
  busy = false;
  draw();
}

// ---------- confirm / cancel ----------
async function onPanelClick(e) {
  const b = e.target.closest('[data-ask]');
  if (!b) return;
  const act = b.dataset.ask;
  if (act === 'close') return setOpen(false);
  if (act === 'clear') { msgs.length = 0; return setOpen(false); }
  const m = msgs[Number(b.dataset.i)];
  if (!m || !m.proposal || m.state !== 'waiting') return;
  if (act === 'cancel') { m.state = 'cancelled'; return draw(); }
  if (act === 'confirm') {
    m.state = 'working';
    draw();
    const good = m.proposal.actions.filter((a) => !check(a));
    const results = await apply(good);
    m.results = [...m.proposal.actions.filter((a) => check(a)).map((a) => ({ ok: false, text: 'Skipped: ' + check(a) })), ...results];
    m.state = 'done';
    draw();
    app.render(); // refresh the page behind the bar so the new data shows
  }
}

// ---------- drawing ----------
function bubble(m, i) {
  if (m.role === 'user') return `<div class="ask-msg user">${esc(m.content)}</div>`;
  const src = (m.sources || []).filter((s) => /^https?:\/\//.test(s.url)).length ? `<div class="ask-src">Sources: ${m.sources.filter((s) => /^https?:\/\//.test(s.url)).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>`).join(' · ')}</div>` : '';
  let prop = '';
  if (m.proposal) {
    const items = m.proposal.actions.map((a) => {
      const bad = check(a);
      const d = describe(a);
      return `<details class="ask-act ${bad ? 'bad' : ''}"><summary>${esc(d.title)}${bad ? ` <span class="warn">(can't apply: ${esc(bad)})</span>` : ''}</summary><pre class="pre">${esc(d.detail)}</pre></details>`;
    }).join('');
    const foot = m.state === 'waiting'
      ? `<div class="btn-row"><button class="btn primary small" data-ask="confirm" data-i="${i}">Confirm</button><button class="btn small" data-ask="cancel" data-i="${i}">Cancel</button></div>`
      : m.state === 'working' ? '<p class="muted">Saving…</p>'
      : m.state === 'cancelled' ? '<p class="muted">Cancelled. Nothing was changed.</p>'
      : `<ul class="ask-res">${(m.results || []).map((r) => `<li class="${r.ok ? 'ok' : 'warn'}">${esc(r.text)}</li>`).join('')}</ul>`;
    prop = `<div class="ask-prop"><b>${esc(m.proposal.summary)}</b>${items}${foot}</div>`;
  }
  return `<div class="ask-msg bot ${m.error ? 'err' : ''}"><div class="pre">${rich(m.content)}</div>${prop}${src}</div>`;
}

function draw() {
  if (!root) return;
  const panel = root.querySelector('.ask-panel');
  const show = open && (msgs.length || busy);
  panel.hidden = !show;
  root.querySelector('.ask-send').disabled = busy;
  if (!show) return;
  panel.innerHTML = `<div class="ask-head"><span class="muted">Assistant · nothing changes until you tap Confirm</span><span><button class="btn ghost small" data-ask="clear">Clear</button><button class="btn ghost small" data-ask="close">Close</button></span></div>
    <div class="ask-scroll">${msgs.map(bubble).join('')}${busy ? '<div class="ask-msg bot muted">Thinking… (searching the web can take up to a minute)</div>' : ''}</div>`;
  const sc = panel.querySelector('.ask-scroll');
  if (sc) sc.scrollTop = sc.scrollHeight;
}

// Called after every page draw: put the bar (which keeps its text and chat) back into the page.
export function mount() {
  const slot = $('#askslot');
  if (!slot || !store.backend || store.backend.kind === 'demo') return;
  if (!root) build();
  const focused = document.activeElement === root.querySelector('.ask-input');
  if (root.parentNode !== slot) slot.appendChild(root);
  if (focused) root.querySelector('.ask-input').focus();
  draw();
}
