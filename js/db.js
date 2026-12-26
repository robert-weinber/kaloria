// Helyi adatbázis: IndexedDB + memóriabeli másolat a gyors, szinkron olvasáshoz.
// Minden tétel: { id, updatedAt, deleted?, ... }. A törlés sírkő tétel (szinkron miatt).
import { uid } from './util.js';
import { STORES } from './merge.js';
export { STORES };

const DB_NAME = 'kaloria';
const DB_VERSION = 1;
let idb = null;
const data = {};               // store -> Map(id -> record), sírkövekkel együtt
const listeners = new Set();
let pendingKind = null;

const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function init() {
  idb = await new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  for (const s of STORES) {
    const all = await req(idb.transaction(s).objectStore(s).getAll());
    data[s] = new Map(all.map(o => [o.id, o]));
  }
}

/** Változásfigyelő. kind: 'local' (itt módosult) vagy 'remote' (szinkronból/importból jött). */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind) {
  // Egy körön belüli több módosítás egyetlen értesítés.
  if (pendingKind === 'local') return;
  const first = pendingKind === null;
  pendingKind = kind === 'local' ? 'local' : (pendingKind || kind);
  if (first) queueMicrotask(() => { const k = pendingKind; pendingKind = null; listeners.forEach(f => f(k)); });
}

function write(store, objs) {
  return new Promise((res, rej) => {
    const tx = idb.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const o of objs) os.put(o);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export function list(store) {
  const out = [];
  for (const o of data[store].values()) if (!o.deleted) out.push(o);
  return out;
}
export function get(store, id) {
  const o = data[store].get(id);
  return o && !o.deleted ? o : null;
}

function stamp(store, id) {
  const prev = data[store].get(id);
  return Math.max(Date.now(), ((prev && prev.updatedAt) || 0) + 1);
}

/** Létrehozás/módosítás. Visszaadja a mentett tételt. */
export async function put(store, obj) {
  const id = obj.id || uid();
  const rec = { ...obj, id, updatedAt: stamp(store, id) };
  delete rec.deleted;
  data[store].set(id, rec);
  emit('local');
  await write(store, [rec]);
  return rec;
}

export async function remove(store, id) {
  if (!data[store].has(id)) return;
  const rec = { id, deleted: true, updatedAt: stamp(store, id) };
  data[store].set(id, rec);
  emit('local');
  await write(store, [rec]);
}

/** Tételek beírása változatlan időbélyeggel (szinkron, import, kezdőadatok). */
export async function putRaw(store, recs, kind = 'remote') {
  if (!recs.length) return;
  for (const r of recs) data[store].set(r.id, r);
  emit(kind);
  await write(store, recs);
}

/** Teljes állomány (sírkövekkel) a szinkronhoz és mentéshez. */
export function exportAll() {
  const out = {};
  for (const s of STORES) out[s] = [...data[s].values()];
  return out;
}
