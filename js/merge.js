// Két adatállomány összefésülése tételenként: a később módosított tétel nyer.
// A törlés „sírkő” (deleted: true) tétel, így nem támad fel a másik eszközről.
// Tiszta függvény: a szinkron és a fájlos visszatöltés is ezt használja.

export const STORES = ['foods', 'recipes', 'cooks', 'entries', 'weights', 'meta'];

function newer(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
}

/**
 * @param local  { store: [records] }
 * @param remote { store: [records] }
 * @returns { merged, toLocal: { store: [records] }, remoteChanged: boolean, localChanged: boolean }
 */
export function mergeData(local = {}, remote = {}) {
  const merged = {}, toLocal = {};
  let remoteChanged = false, localChanged = false;
  const names = new Set([...STORES, ...Object.keys(local), ...Object.keys(remote)]);
  for (const s of names) {
    const L = new Map((local[s] || []).map(r => [r.id, r]));
    const R = new Map((remote[s] || []).map(r => [r.id, r]));
    const out = [];
    const ids = new Set([...L.keys(), ...R.keys()]);
    for (const id of ids) {
      const l = L.get(id), r = R.get(id);
      const w = newer(l, r);
      out.push(w);
      if (!l || (w !== l && w.updatedAt !== l.updatedAt)) {
        (toLocal[s] ||= []).push(w);
        localChanged = true;
      }
      if (!r || (w !== r && w.updatedAt !== r.updatedAt)) remoteChanged = true;
    }
    merged[s] = out;
  }
  return { merged, toLocal, remoteChanged, localChanged };
}

/** Tárolható szöveg: soronként egy tétel (olvasható, a verzióelőzményekben jól követhető). */
export function serialize(stores) {
  const parts = STORES.map(s => {
    const recs = (stores[s] || []).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
    return `"${s}":[\n${recs.map(r => JSON.stringify(r)).join(',\n')}\n]`;
  });
  return `{"app":"kaloria","version":1,"stores":{\n${parts.join(',\n')}\n}}\n`;
}
