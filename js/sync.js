// Szinkronmotor: helyi adatok ⇄ távoli tároló (Google Drive vagy privát GitHub-repó).
// Tételenkénti összefésülés (merge.js), ütközésnél újraolvasás. A beállítás csak ezen az eszközön van.
import * as db from './db.js';
import { mergeData, serialize, STORES } from './merge.js';
import { githubAdapter, testGithub } from './github.js';
import { driveAdapter, AuthNeeded, getToken, clearToken, startGoogleLogin } from './gdrive.js';

const LS_KEY = 'kaloria.sync';
const state = { status: 'off', error: '' };
const listeners = new Set();
let running = null, again = false, timer = null;

/** { provider: 'gdrive', email?, lastSync? } vagy { provider: 'github', repo, token, lastSync? } */
export function getConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(LS_KEY));
    if (c && !c.provider) c.provider = 'github';
    return c || null;
  } catch { return null; }
}
export function setConfig(cfg) {
  if (cfg) localStorage.setItem(LS_KEY, JSON.stringify(cfg));
  else { localStorage.removeItem(LS_KEY); clearToken(); }
  setState({ status: cfg ? 'idle' : 'off', error: '' });
}
/** Csak a tárolt beállítást módosítja (pl. lastSync), állapotváltás nélkül. */
export function updateConfig(patch) {
  const c = getConfig();
  if (c) localStorage.setItem(LS_KEY, JSON.stringify({ ...c, ...patch }));
}
export const getState = () => ({ ...state, lastSync: (getConfig() || {}).lastSync || 0, provider: (getConfig() || {}).provider || null });
export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setState(p) { Object.assign(state, p); const s = getState(); listeners.forEach(f => f(s)); }

export const testConfig = testGithub;

/** Google-bejelentkezés indítása (átirányítás). Csak felhasználói koppintásra hívd. */
export function googleLogin(returnState) {
  const cfg = getConfig();
  startGoogleLogin({ email: cfg?.email, returnState });
}

function adapterFor(cfg) {
  return cfg.provider === 'gdrive' ? driveAdapter() : githubAdapter(cfg);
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
  if (cfg.provider === 'gdrive' && !getToken()) { setState({ status: 'auth', error: '' }); return; }
  setState({ status: 'syncing', error: '' });
  try {
    const ad = adapterFor(cfg);
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await ad.read();
      const stores = remote.text && remote.text.trim() ? (JSON.parse(remote.text).stores || {}) : {};
      const { merged, toLocal, remoteChanged } = mergeData(db.exportAll(), stores);
      for (const [s, recs] of Object.entries(toLocal)) if (STORES.includes(s)) await db.putRaw(s, recs);
      if (!remoteChanged && remote.ver && !remote.dirty) break;
      if (await ad.write(serialize(merged), remote.ver, `Szinkron (${deviceName()})`)) break;
      if (attempt === 3) throw new Error('Ütközés: túl sok egyidejű módosítás, próbáld újra.');
    }
    updateConfig({ lastSync: Date.now() });
    setState({ status: 'ok', error: '' });
  } catch (e) {
    if (e instanceof AuthNeeded) { setState({ status: 'auth', error: '' }); return; }
    console.error(e);
    const offline = e instanceof TypeError || !navigator.onLine;
    setState({ status: offline ? 'offline' : 'error', error: offline ? 'Nincs kapcsolat a tárolóval.' : e.message });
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
