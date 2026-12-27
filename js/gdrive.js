// Szinkron-adapter: Google Drive rejtett alkalmazásmappája (appDataFolder).
// Bejelentkezés átirányításos OAuth-tal (külső könyvtár nélkül, telepített PWA-ban is működik).
// A hozzáférési token kb. 1 óráig érvényes; utána egy koppintással újra kell kérni.
import { CONFIG } from './config.js';
import { mergeData, serialize } from './merge.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const TOKEN_KEY = 'kaloria.gdrive.token';
const STATE_KEY = 'kaloria.gdrive.state';
const RETURN_KEY = 'kaloria.gdrive.return';
const FILE = 'kaloria-data.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export class AuthNeeded extends Error {
  constructor() { super('Google-bejelentkezés szükséges.'); this.name = 'AuthNeeded'; }
}

/** Az app címe (ezt kell a Google Cloudban átirányítási URI-ként megadni). */
export const redirectUri = () => new URL('./', location.href).href;

export function getToken() {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY));
    return t && t.exp > Date.now() + 60_000 ? t.token : null;
  } catch { return null; }
}
export function clearToken() { localStorage.removeItem(TOKEN_KEY); }

/** Átirányít a Google bejelentkezésre. returnState: amit visszatéréskor helyre kell állítani. */
export function startGoogleLogin({ email, returnState } = {}) {
  if (!CONFIG.googleClientId) throw new Error('Hiányzik a Google kliensazonosító (js/config.js).');
  const state = (globalThis.crypto?.randomUUID?.() || String(Math.random()).slice(2));
  sessionStorage.setItem(STATE_KEY, state);
  if (returnState) sessionStorage.setItem(RETURN_KEY, JSON.stringify(returnState));
  const p = new URLSearchParams({
    client_id: CONFIG.googleClientId,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPE,
    include_granted_scopes: 'true',
    state,
  });
  if (email) p.set('login_hint', email);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p);
}

/** Visszatérés a Google-ből: null, ha nem az; különben { ok } vagy { error }, és returnState. */
export function handleOAuthReturn() {
  const hash = location.hash;
  if (!/[#&](access_token|error)=/.test(hash)) return null;
  const p = new URLSearchParams(hash.slice(1));
  const expected = sessionStorage.getItem(STATE_KEY);
  let returnState = null;
  try { returnState = JSON.parse(sessionStorage.getItem(RETURN_KEY)); } catch { /* nincs */ }
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  history.replaceState(null, '', location.pathname + location.search);
  if (!expected || p.get('state') !== expected) return { error: 'Érvénytelen bejelentkezési válasz. Próbáld újra.', returnState };
  if (p.get('error')) {
    return { error: p.get('error') === 'access_denied' ? 'A Google-hozzáférést elutasítottad.' : `Google-hiba: ${p.get('error')}`, returnState };
  }
  if (!(p.get('scope') || '').includes('drive.appdata')) {
    return { error: 'A Drive-hozzáférés nem lett engedélyezve. Próbáld újra, és pipáld be a Google Drive-os jogosultságot.', returnState };
  }
  localStorage.setItem(TOKEN_KEY, JSON.stringify({
    token: p.get('access_token'),
    exp: Date.now() + Number(p.get('expires_in') || 3600) * 1000,
  }));
  return { ok: true, returnState };
}

async function api(url, opts = {}) {
  const token = getToken();
  if (!token) throw new AuthNeeded();
  const r = await fetch(url, { cache: 'no-store', ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  if (r.status === 401) { clearToken(); throw new AuthNeeded(); }
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).error?.message || ''; } catch { /* nincs törzs */ }
    if (r.status === 403 && /has not been used|is disabled/i.test(msg)) throw new Error('A Google Drive API nincs engedélyezve a Google Cloud projektben.');
    throw new Error(`Google Drive hiba ${r.status}${msg ? ': ' + msg : ''}`);
  }
  return r;
}

/** A bejelentkezett felhasználó (a következő bejelentkezésnél fiók-előválasztáshoz). */
export async function driveUser() {
  const r = await api(`${API}/about?fields=user(emailAddress,displayName)`);
  return (await r.json()).user || {};
}

async function listFiles() {
  const q = encodeURIComponent(`name='${FILE}' and trashed=false`);
  const r = await api(`${API}/files?spaces=appDataFolder&q=${q}&orderBy=createdTime&fields=files(id,version,createdTime)`);
  return (await r.json()).files || [];
}
const download = async id => (await api(`${API}/files/${id}?alt=media`)).text();

export function driveAdapter() {
  let extra = []; // ha két eszköz egyszerre hozta létre a fájlt: a felesleges példányok
  return {
    async read() {
      const files = await listFiles();
      if (!files.length) return { text: null, ver: null };
      const [main, ...rest] = files;
      extra = rest.map(f => f.id);
      let text = await download(main.id);
      if (rest.length) {
        let stores = (JSON.parse(text || '{}').stores) || {};
        for (const f of rest) {
          try { stores = mergeData(stores, JSON.parse(await download(f.id)).stores || {}).merged; } catch { /* sérült példány */ }
        }
        text = serialize(stores);
      }
      return { text, ver: { id: main.id, version: main.version }, dirty: rest.length > 0 };
    },
    async write(text, ver) {
      if (ver) {
        // Ha közben más eszköz írt, a verziószám nőtt: újraolvasás és összefésülés.
        const cur = (await (await api(`${API}/files/${ver.id}?fields=version`)).json()).version;
        if (String(cur) !== String(ver.version)) return false;
        await api(`${UPLOAD}/files/${ver.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text });
      } else {
        const b = 'kaloria' + Math.random().toString(36).slice(2);
        const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
          JSON.stringify({ name: FILE, parents: ['appDataFolder'] }) +
          `\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${text}\r\n--${b}--`;
        await api(`${UPLOAD}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body });
      }
      for (const id of extra) { try { await api(`${API}/files/${id}`, { method: 'DELETE' }); } catch { /* később újra */ } }
      extra = [];
      return true;
    },
  };
}
