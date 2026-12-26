// Alkalmazáslogika: beállítások, keresés, napló, főzések, mentés/visszatöltés.
import * as db from './db.js';
import { scale, roundN, sum, computeDish, mealForTime } from './nutrition.js';
import { norm } from './util.js';
import { mergeData } from './merge.js';

export const DEFAULT_MEALS = ['Reggeli', 'Tízórai', 'Ebéd', 'Uzsonna', 'Vacsora'];
export const DEFAULT_SETTINGS = {
  id: 'settings',
  goals: { kcal: 2000, protein: 120, carbs: 230, fat: 67 },
  meals: DEFAULT_MEALS,
  profile: { sex: 'm', age: 35, height: 175, activity: 1.375, adjust: -500 },
};

export function getSettings() {
  const s = db.get('meta', 'settings') || {};
  return {
    ...DEFAULT_SETTINGS, ...s,
    goals: { ...DEFAULT_SETTINGS.goals, ...(s.goals || {}) },
    profile: { ...DEFAULT_SETTINGS.profile, ...(s.profile || {}) },
    meals: DEFAULT_MEALS.map((m, i) => (s.meals && s.meals[i]) || m),
  };
}
export function saveSettings(patch) {
  return db.put('meta', { ...getSettings(), ...patch, id: 'settings' });
}
export const defaultMeal = () => mealForTime();

// ---------- Keresés ----------
export function matcher(q) {
  const t = norm(q).split(/\s+/).filter(Boolean);
  return text => { const n = norm(text); return t.every(x => n.includes(x)); };
}
const byUse = (a, b) => (b.uses || 0) - (a.uses || 0) || (b.lastUsed || 0) - (a.lastUsed || 0) || a.name.localeCompare(b.name, 'hu');

export function searchFoods(q, limit = 60) {
  const all = db.list('foods');
  const qq = (q || '').trim();
  if (!qq) return all.filter(f => f.uses).sort(byUse).slice(0, limit);
  const m = matcher(qq);
  return all.filter(f => f.barcode === qq || m(f.name + ' ' + (f.brand || ''))).sort(byUse).slice(0, limit);
}
export function searchRecipes(q) {
  const m = matcher(q || '');
  return db.list('recipes').filter(r => m(r.name)).sort(byUse);
}
export function openCooks(q = '') {
  const m = matcher(q);
  return db.list('cooks').filter(c => !c.closed && m(c.name)).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updatedAt - a.updatedAt);
}
export function findByBarcode(code) {
  return db.list('foods').find(f => f.barcode && f.barcode === code) || null;
}

// ---------- Napló ----------
export function entriesFor(date) {
  return db.list('entries').filter(e => e.date === date).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
export const totalsOf = entries => sum(entries.map(e => e.n));

/** Mennyiség felirata: „150 g” vagy „2 × szelet (60 g)”. */
export function amountLabel(unit, qty, grams) {
  const f = (n, d) => new Intl.NumberFormat('hu-HU', { maximumFractionDigits: d }).format(n);
  if (!unit || unit.key === 'g') return `${f(grams, 0)} g`;
  return `${f(qty, 2)} × ${unit.label} (${f(grams, 0)} g)`;
}

/** item: étel vagy főzés (per100-zal). kind: 'food' | 'cook'. */
export async function saveEntry({ entry, item, kind, date, meal, unit, qty }) {
  const grams = Math.round(qty * (unit ? unit.grams : 1) * 10) / 10;
  const e = {
    ...(entry || {}),
    date, meal, kind,
    refId: item.id, name: item.name, brand: item.brand || '',
    grams, unitKey: unit ? unit.key : 'g', qty,
    label: amountLabel(unit, qty, grams),
    n: roundN(scale(item.per100, grams), 2),
    createdAt: (entry && entry.createdAt) || Date.now(),
  };
  const saved = await db.put('entries', e);
  const coll = kind === 'cook' ? 'cooks' : 'foods';
  const cur = db.get(coll, item.id);
  if (cur && !entry) await db.put(coll, { ...cur, uses: (cur.uses || 0) + 1, lastUsed: Date.now(), lastAmount: { unitKey: e.unitKey, qty } });
  return saved;
}

// ---------- Főzések ----------
export const getFood = id => db.get('foods', id);
export const dishInfo = d => computeDish(d, getFood);
export function cookLoggedGrams(cookId) {
  return db.list('entries').filter(e => e.kind === 'cook' && e.refId === cookId).reduce((a, e) => a + (e.grams || 0), 0);
}
/** Összetevő pillanatképpel (ha az étel később törlődik, a számolás akkor is megy). */
export const ingFromFood = (f, grams = 100) => ({ foodId: f.id, name: f.name, grams, n: roundN(f.per100, 2) });

// ---------- Mentés / visszatöltés ----------
export function exportJSON() {
  return JSON.stringify({ app: 'kaloria', version: 1, exportedAt: new Date().toISOString(), stores: db.exportAll() });
}
export async function importJSON(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('A fájl nem érvényes JSON.'); }
  if (!obj || obj.app !== 'kaloria' || !obj.stores) throw new Error('Ez nem a Kalória app mentése.');
  const { toLocal } = mergeData(db.exportAll(), obj.stores);
  let n = 0;
  for (const [s, recs] of Object.entries(toLocal)) {
    if (!db.STORES.includes(s)) continue;
    await db.putRaw(s, recs);
    n += recs.length;
  }
  return n;
}
