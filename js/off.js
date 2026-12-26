// Open Food Facts lekérdezések. Csak akkor hívjuk, ha helyben nincs találat.
const BASE = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_hu,generic_name_hu,brands,nutriments,serving_size,serving_quantity';

function n(v) {
  const x = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : null;
}

function firstBrand(b) {
  const first = Array.isArray(b) ? b[0] : String(b || '').split(',')[0];
  return String(first || '').replace(/^[a-z]{2}:/, '').trim();
}

/** OFF termék → saját étel formátum (null, ha nincs neve). */
export function toFood(p, code) {
  if (!p) return null;
  const nu = p.nutriments || {};
  let kcal = n(nu['energy-kcal_100g']);
  if (kcal == null) {
    const kj = n(nu['energy-kj_100g']) ?? n(nu['energy_100g']);
    if (kj != null) kcal = Math.round(kj / 4.184);
  }
  const name = (p.product_name_hu || p.product_name || p.generic_name_hu || '').trim();
  if (!name) return null;
  const servings = [];
  const sq = n(p.serving_quantity);
  if (sq && sq > 0) servings.push({ name: (p.serving_size || 'adag').trim().slice(0, 40), grams: sq });
  return {
    name,
    brand: firstBrand(p.brands),
    barcode: String(code || p.code || ''),
    per100: {
      kcal: kcal ?? 0,
      protein: n(nu.proteins_100g) ?? 0,
      carbs: n(nu.carbohydrates_100g) ?? 0,
      fat: n(nu.fat_100g) ?? 0,
      fiber: n(nu.fiber_100g) ?? 0,
      sugar: n(nu.sugars_100g) ?? 0,
      salt: n(nu.salt_100g) ?? 0,
    },
    servings,
    source: 'off',
    incomplete: kcal == null,
  };
}

async function getJSON(url, ms = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Open Food Facts hiba (${r.status})`);
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Az Open Food Facts nem válaszolt időben.');
    if (e instanceof TypeError) throw new Error('Nincs internetkapcsolat, vagy az Open Food Facts nem érhető el.');
    throw e;
  } finally {
    clearTimeout(t);
  }
}

/** Termék vonalkód alapján. null, ha nincs az adatbázisban. */
export async function fetchByBarcode(code) {
  const j = await getJSON(`${BASE}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  if (!j || j.status !== 1 || !j.product) return null;
  return toFood(j.product, code);
}

/** Szöveges keresés (az OFF search-a-licious keresője; csak gombnyomásra hívjuk). */
export async function searchOFF(q) {
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=30&langs=hu,en&fields=${FIELDS}`;
  const j = await getJSON(url, 20000);
  return ((j && j.hits) || []).map(p => toFood(p)).filter(f => f && !f.incomplete);
}
