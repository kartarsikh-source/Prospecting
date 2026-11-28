// Google sign-in (Google Identity Services, "token" flow). Runs entirely in your browser.
// The app only asks for the drive.file scope: it can see ONLY the files it created itself
// (the data spreadsheet and the flyer-copies folder), never the rest of your Drive.
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';

let tokenClient = null;
let pending = null;
let tok = '';
let exp = 0;
let clientId = '';

try {
  const saved = JSON.parse(sessionStorage.getItem('crm_tok') || 'null');
  if (saved && saved.exp > Date.now() + 60000) {
    tok = saved.tok;
    exp = saved.exp;
  }
} catch {}

function loadGIS() {
  if (globalThis.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = res;
    s.onerror = () => rej(new Error('Could not load Google sign-in. Check your connection.'));
    document.head.appendChild(s);
  });
}

export const preload = () => loadGIS().catch(() => {});
export function setClientId(id) {
  clientId = id || '';
  tokenClient = null;
}
export const hasToken = () => !!tok && Date.now() < exp - 60000;
export const invalidate = () => {
  tok = '';
  exp = 0;
  try { sessionStorage.removeItem('crm_tok'); } catch {}
};
export function signOut() {
  if (tok && globalThis.google && google.accounts) try { google.accounts.oauth2.revoke(tok, () => {}); } catch {}
  invalidate();
  try { localStorage.removeItem('crm_hint'); } catch {}
}

// Must be called from a click for the first sign-in (browsers block popups otherwise).
export async function signIn(prompt = '') {
  if (!clientId) throw new Error('NO_CLIENT_ID');
  await loadGIS();
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        const p = pending;
        pending = null;
        if (!p) return;
        if (r.error) return p.rej(new Error(r.error_description || r.error));
        tok = r.access_token;
        exp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        try { sessionStorage.setItem('crm_tok', JSON.stringify({ tok, exp })); } catch {}
        p.res(tok);
      },
      error_callback: (e) => {
        const p = pending;
        pending = null;
        if (p) p.rej(new Error(e && e.type === 'popup_closed' ? 'AUTH_NEEDED' : (e && e.message) || 'Sign-in failed'));
      }
    });
  }
  return new Promise((res, rej) => {
    pending = { res, rej };
    const hint = (() => { try { return localStorage.getItem('crm_hint') || undefined; } catch { return undefined; } })();
    tokenClient.requestAccessToken({ prompt, login_hint: hint });
  });
}

// Used by the Google backend before every request.
export async function token() {
  if (hasToken()) return tok;
  try {
    return await signIn('');
  } catch (e) {
    const err = new Error('AUTH_NEEDED');
    err.cause = e;
    throw err;
  }
}
