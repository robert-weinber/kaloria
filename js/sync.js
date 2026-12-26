// Szinkron egy privát GitHub-repó data.json fájljával (szerver nélkül, a GitHub API-n át).
// A beállítás (repó, token) csak ezen az eszközön tárolódik, nem szinkronizálódik.
import * as db from './db.js';
import { mergeData, STORES } from './merge.js';

const LS_KEY = 'kaloria.sync';
const PATH = 'data.json';
const API = 'https://api.github.com';

const state = { status: 'off', error: '', lastSync: 0 };
const listeners = new Set();
let running = null, again = false, timer = null;

export function getConfig() {
  try { return JSON.parse(localStorage.getItem(LS_KEY)) || null; } catch { return null; }
}
export function setConfig(cfg) {
  if (cfg) localStorage.setItem(LS_KEY, JSON.stringify(cfg));
  else localStorage.removeItem(LS_KEY);
  setState({ status: cfg ? 'idle' : 'off', error: '' });
}
export const getState = () => ({ ...state, lastSync: (getConfig() || {}).lastSync || 0 });
export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setState(p) { Object.assign(state, p); listeners.forEach(f => f(getState())); }

// ---- base64 UTF-8 ----
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function gh(cfg, path, opts = {}) {
  return fetch(API + path, {
    cache: 'no-store',
    ...opts,
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', ...(opts.headers || {}) },
  });
}
async function ghError(r) {
  let msg = '';
  try { msg = (await r.json()).message || ''; } catch { /* nincs törzs */ }
  if (r.status === 401) return new Error('A token érvénytelen vagy lejárt.');
  if (r.status === 403) return new Error('A tokennek nincs írási joga a repóhoz (Contents: Read and write kell).' + (msg ? ` (${msg})` : ''));
  if (r.status === 404) return new Error('A repó nem található, vagy a token nem fér hozzá.');
  return new Error(`GitHub hiba ${r.status}${msg ? ': ' + msg : ''}`);
}

/** Kapcsolat ellenőrzése a beállításkor. */
export async function testConfig(cfg) {
  const r = await gh(cfg, `/repos/${cfg.repo}`);
  if (!r.ok) throw await ghError(r);
  const j = await r.json();
  if (!j.private) return { warning: 'Figyelem: ez a repó nyilvános! Az adataidat mindenki láthatja. Állítsd privátra.' };
  return {};
}

async function readRemote(cfg) {
  const r = await gh(cfg, `/repos/${cfg.repo}/contents/${PATH}`);
  if (r.status === 404) {
    // Lehet, hogy csak a fájl hiányzik: ellenőrizzük, hogy a repó elérhető-e.
    const rr = await gh(cfg, `/repos/${cfg.repo}`);
    if (!rr.ok) throw await ghError(rr);
    return { sha: null, stores: {} };
  }
  if (!r.ok) throw await ghError(r);
  const j = await r.json();
  let text;
  if (j.content && j.encoding === 'base64') text = b64decode(j.content);
  else {
    // 1 MB fölött a tartalom nem jön a JSON-ban: nyersen kérjük le.
    const raw = await gh(cfg, `/repos/${cfg.repo}/contents/${PATH}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
    if (!raw.ok) throw await ghError(raw);
    text = await raw.text();
  }
  const obj = text.trim() ? JSON.parse(text) : {};
  return { sha: j.sha, stores: obj.stores || {} };
}

/** Soronként egy tétel: olvasható, és a GitHub-előzményekben jól követhető. */
function serialize(stores) {
  const parts = STORES.map(s => {
    const recs = (stores[s] || []).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
    return `"${s}":[\n${recs.map(r => JSON.stringify(r)).join(',\n')}\n]`;
  });
  return `{"app":"kaloria","version":1,"stores":{\n${parts.join(',\n')}\n}}\n`;
}

async function writeRemote(cfg, stores, sha) {
  const body = { message: `Szinkron (${deviceName()})`, content: b64encode(serialize(stores)) };
  if (sha) body.sha = sha;
  const r = await gh(cfg, `/repos/${cfg.repo}/contents/${PATH}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  });
  if (r.status === 409 || r.status === 422) return false; // közben másik eszköz írt: újrapróbáljuk
  if (!r.ok) throw await ghError(r);
  return true;
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android telefon' : 'Android tablet';
  if (/iPhone|iPad/i.test(ua)) return 'iOS';
  return 'számítógép';
}

async function doSync() {
  const cfg = getConfig();
  if (!cfg) return;
  if (!navigator.onLine) { setState({ status: 'offline', error: '' }); return; }
  setState({ status: 'syncing', error: '' });
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await readRemote(cfg);
      const { merged, toLocal, remoteChanged } = mergeData(db.exportAll(), remote.stores);
      for (const [s, recs] of Object.entries(toLocal)) if (STORES.includes(s)) await db.putRaw(s, recs);
      if (!remoteChanged && remote.sha) break;
      if (await writeRemote(cfg, merged, remote.sha)) break;
      if (attempt === 3) throw new Error('Ütközés: túl sok egyidejű módosítás, próbáld újra.');
    }
    setConfig({ ...cfg, lastSync: Date.now() });
    setState({ status: 'ok', error: '' });
  } catch (e) {
    console.error(e);
    const offline = e instanceof TypeError || !navigator.onLine;
    setState({ status: offline ? 'offline' : 'error', error: offline ? 'Nincs kapcsolat a GitHubbal.' : e.message });
  }
}

/** Szinkron most. Ha épp fut, utána még egyszer lefut. */
export function syncNow() {
  clearTimeout(timer);
  if (running) { again = true; return running; }
  running = doSync().finally(() => {
    running = null;
    if (again) { again = false; syncNow(); }
  });
  return running;
}
export function scheduleSync(ms = 4000) {
  if (!getConfig()) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

export function initSync() {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(500); });
  window.addEventListener('online', () => scheduleSync(500));
  if (!getConfig()) { setState({ status: 'off' }); return; }
  setState({ status: 'idle' });
  syncNow();
}
