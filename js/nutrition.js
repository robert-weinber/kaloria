// Tápérték-számítás. Tiszta függvények, DOM nélkül (node-ban is tesztelhető).

export const NUTR = [
  { key: 'kcal', label: 'Energia', unit: 'kcal' },
  { key: 'protein', label: 'Fehérje', unit: 'g' },
  { key: 'carbs', label: 'Szénhidrát', unit: 'g' },
  { key: 'fat', label: 'Zsír', unit: 'g' },
  { key: 'fiber', label: 'Rost', unit: 'g' },
  { key: 'sugar', label: 'ebből cukor', unit: 'g' },
  { key: 'salt', label: 'Só', unit: 'g' },
];
export const KEYS = NUTR.map(n => n.key);
export const MACROS = [
  { key: 'protein', label: 'Fehérje', color: 'var(--c-protein)' },
  { key: 'carbs', label: 'Szénhidrát', color: 'var(--c-carbs)' },
  { key: 'fat', label: 'Zsír', color: 'var(--c-fat)' },
];

export function zero() {
  const o = {};
  for (const k of KEYS) o[k] = 0;
  return o;
}
/** 100 g-ra vonatkozó értékekből adott grammra. */
export function scale(per100, grams) {
  const o = {};
  const g = Number(grams) || 0;
  for (const k of KEYS) o[k] = ((per100 && Number(per100[k])) || 0) * g / 100;
  return o;
}
export function add(a, b) {
  const o = {};
  for (const k of KEYS) o[k] = ((a && a[k]) || 0) + ((b && b[k]) || 0);
  return o;
}
export function sum(list) {
  return list.reduce((acc, x) => add(acc, x), zero());
}
export function roundN(o, d = 1) {
  const f = 10 ** d;
  const r = {};
  for (const k of KEYS) r[k] = Math.round(((o && o[k]) || 0) * f) / f;
  return r;
}
/** Összérték → 100 g-ra vetítve. */
export function per100Of(totals, grams) {
  if (!grams || grams <= 0) return zero();
  return scale(totals, 10000 / grams);
}

/**
 * Összetevők összesítése. getFood(id) az aktuális ételt adja; ha már nincs meg,
 * az összetevőben eltárolt 100 g-os pillanatkép (ing.n) számít.
 */
export function ingredientTotals(ings, getFood = () => null) {
  let rawGrams = 0;
  const parts = [];
  for (const ing of ings || []) {
    const f = ing.foodId ? getFood(ing.foodId) : null;
    const per100 = f ? f.per100 : ing.n;
    const g = Number(ing.grams) || 0;
    parts.push(scale(per100, g));
    rawGrams += g;
  }
  return { totals: sum(parts), rawGrams };
}

/** Főzés/recept számolt adatai: összes, 100 g-os, adagsúly. */
export function computeDish(dish, getFood) {
  const { totals, rawGrams } = ingredientTotals(dish.ingredients, getFood);
  const cooked = Number(dish.cookedGrams) > 0 ? Number(dish.cookedGrams) : rawGrams;
  const servings = Number(dish.servings) > 0 ? Number(dish.servings) : 0;
  return {
    totals: roundN(totals, 1),
    rawGrams,
    cookedGrams: cooked,
    per100: roundN(per100Of(totals, cooked), 2),
    servingGrams: servings ? Math.round(cooked / servings) : 0,
  };
}

// ---- Napi cél kalkulátor (Mifflin–St Jeor) ----
export const ACTIVITY = [
  { value: 1.2, label: 'Ülő életmód, kevés mozgás' },
  { value: 1.375, label: 'Enyhén aktív (heti 1–3 edzés)' },
  { value: 1.55, label: 'Közepesen aktív (heti 3–5 edzés)' },
  { value: 1.725, label: 'Nagyon aktív (heti 6–7 edzés)' },
  { value: 1.9, label: 'Extrém aktív (fizikai munka + edzés)' },
];
export const ADJUST = [
  { value: -500, label: 'Fogyás (~0,5 kg/hét)' },
  { value: -250, label: 'Lassú fogyás (~0,25 kg/hét)' },
  { value: 0, label: 'Súlytartás' },
  { value: 250, label: 'Lassú hízás / izomépítés' },
];
export function bmr({ sex, age, height, weight }) {
  return 10 * weight + 6.25 * height - 5 * age + (sex === 'f' ? -161 : 5);
}
export function suggestGoals(p) {
  const tdee = bmr(p) * p.activity;
  const kcal = Math.max(1200, Math.round((tdee + p.adjust) / 10) * 10);
  const protein = Math.round(p.weight * 1.8);
  const fat = Math.round(kcal * 0.28 / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat, tdee: Math.round(tdee), bmr: Math.round(bmr(p)) };
}

/** Alapértelmezett étkezés a napszak alapján (0–4). */
export function mealForTime(d = new Date()) {
  const m = d.getHours() * 60 + d.getMinutes();
  if (m < 9 * 60 + 30) return 0;
  if (m < 11 * 60 + 30) return 1;
  if (m < 14 * 60 + 30) return 2;
  if (m < 17 * 60 + 30) return 3;
  return 4;
}
