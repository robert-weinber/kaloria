// Futtatás: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scale, sum, per100Of, ingredientTotals, computeDish, suggestGoals, bmr, mealForTime, roundN } from '../js/nutrition.js';
import { mergeData, serialize } from '../js/merge.js';
import { toFood } from '../js/off.js';
import { seedFoods } from '../js/seed.js';

const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('grammra skálázás', () => {
  const n = scale({ kcal: 120, protein: 22.5, carbs: 0, fat: 2.6 }, 150);
  close(n.kcal, 180); close(n.protein, 33.75); close(n.fat, 3.9); assert.equal(n.fiber, 0);
});

test('összegzés és 100 g-ra vetítés', () => {
  const t = sum([scale({ kcal: 100 }, 200), scale({ kcal: 50 }, 100)]);
  close(t.kcal, 250);
  close(per100Of(t, 300).kcal, 83.333);
  assert.equal(per100Of(t, 0).kcal, 0);
});

test('főzés: kész súllyal és adaggal számol', () => {
  const foods = { a: { per100: { kcal: 360, protein: 7, carbs: 78, fat: 1 } }, b: { per100: { kcal: 884, fat: 100 } } };
  const dish = { ingredients: [{ foodId: 'a', grams: 200 }, { foodId: 'b', grams: 20 }], cookedGrams: 600, servings: 3 };
  const d = computeDish(dish, id => foods[id]);
  close(d.totals.kcal, 720 + 176.8, 0.1);
  assert.equal(d.rawGrams, 220);
  assert.equal(d.cookedGrams, 600);
  close(d.per100.kcal, (720 + 176.8) / 6, 0.01);
  assert.equal(d.servingGrams, 200);
});

test('főzés: kész súly nélkül a nyers összsúly számít', () => {
  const d = computeDish({ ingredients: [{ foodId: 'x', grams: 100, n: { kcal: 50 } }] }, () => null);
  assert.equal(d.cookedGrams, 100);
  close(d.per100.kcal, 50);
  assert.equal(d.servingGrams, 0);
});

test('törölt étel: az összetevő pillanatképe számít', () => {
  const { totals } = ingredientTotals([{ foodId: 'gone', grams: 50, n: { kcal: 200 } }], () => null);
  close(totals.kcal, 100);
});

test('célkalkulátor (Mifflin–St Jeor)', () => {
  assert.equal(bmr({ sex: 'm', age: 30, height: 180, weight: 80 }), 1780);
  assert.equal(bmr({ sex: 'f', age: 30, height: 165, weight: 60 }), 1320.25);
  const g = suggestGoals({ sex: 'm', age: 30, height: 180, weight: 80, activity: 1.55, adjust: -500 });
  assert.equal(g.kcal, 2260);
  assert.equal(g.protein, 144);
  close(g.protein * 4 + g.carbs * 4 + g.fat * 9, g.kcal, 10);
});

test('étkezés napszak szerint', () => {
  const at = (hh, mm) => mealForTime(new Date(2026, 0, 1, hh, mm));
  assert.equal(at(7, 0), 0); assert.equal(at(10, 0), 1); assert.equal(at(12, 30), 2); assert.equal(at(16, 0), 3); assert.equal(at(20, 0), 4);
});

test('kerekítés', () => {
  assert.equal(roundN({ kcal: 1.234 }, 1).kcal, 1.2);
});

test('összefésülés: a frissebb nyer, mindkét irányban', () => {
  const local = { foods: [{ id: '1', name: 'A-local', updatedAt: 5 }, { id: '2', name: 'B', updatedAt: 3 }] };
  const remote = { foods: [{ id: '1', name: 'A-remote', updatedAt: 9 }, { id: '3', name: 'C', updatedAt: 1 }] };
  const r = mergeData(local, remote);
  const byId = Object.fromEntries(r.merged.foods.map(x => [x.id, x]));
  assert.equal(byId['1'].name, 'A-remote');
  assert.equal(byId['2'].name, 'B');
  assert.equal(byId['3'].name, 'C');
  assert.deepEqual(r.toLocal.foods.map(x => x.id).sort(), ['1', '3']);
  assert.equal(r.remoteChanged, true);   // a '2' hiányzik a távoliból
  assert.equal(r.localChanged, true);
});

test('összefésülés: a törlés (sírkő) nem támad fel', () => {
  const local = { entries: [{ id: 'e', deleted: true, updatedAt: 10 }] };
  const remote = { entries: [{ id: 'e', name: 'reggeli', updatedAt: 4 }] };
  const r = mergeData(local, remote);
  assert.equal(r.merged.entries[0].deleted, true);
  assert.equal(r.toLocal.entries, undefined);
  assert.equal(r.remoteChanged, true);
});

test('összefésülés: azonos állapotnál nincs teendő', () => {
  const a = { weights: [{ id: '2026-01-01', kg: 80, updatedAt: 7 }] };
  const r = mergeData(a, structuredClone(a));
  assert.equal(r.remoteChanged, false);
  assert.equal(r.localChanged, false);
});

test('Open Food Facts termék átalakítása', () => {
  const f = toFood({ product_name: 'Joghurt', product_name_hu: 'Natúr joghurt', brands: 'Danone, X', serving_quantity: '150', serving_size: '1 pohár (150 g)',
    nutriments: { 'energy-kj_100g': 280, proteins_100g: 3.5, carbohydrates_100g: '4,5', fat_100g: 3.2, salt_100g: 0.1 } }, '5999');
  assert.equal(f.name, 'Natúr joghurt');
  assert.equal(f.brand, 'Danone');
  assert.equal(f.per100.kcal, 67);
  assert.equal(f.per100.carbs, 4.5);
  assert.deepEqual(f.servings, [{ name: '1 pohár (150 g)', grams: 150 }]);
  assert.equal(f.incomplete, false);
  assert.equal(toFood({ product_name: 'X', nutriments: {} }).incomplete, true);
  assert.equal(toFood({ nutriments: {} }), null);
  assert.equal(toFood({ product_name: 'Tejföl', brands: ['xx:Nádudvari'], nutriments: { 'energy-kcal_100g': 206 } }).brand, 'Nádudvari');
});

test('alapanyagok: egyedi azonosító, érvényes értékek', () => {
  const f = seedFoods();
  assert.ok(f.length >= 100);
  assert.equal(new Set(f.map(x => x.id)).size, f.length);
  for (const x of f) {
    for (const v of Object.values(x.per100)) assert.ok(Number.isFinite(v) && v >= 0, x.name);
    assert.ok(x.per100.protein + x.per100.carbs + x.per100.fat + x.per100.fiber <= 101, x.name);
    for (const s of x.servings) assert.ok(s.name && s.grams > 0, x.name);
  }
});

test('szerializálás: érvényes JSON, soronként egy tétel, visszaolvasható', () => {
  const stores = { foods: [{ id: 'b', name: 'Túró' }, { id: 'a', name: 'Ásványvíz' }], entries: [] };
  const text = serialize(stores);
  const back = JSON.parse(text);
  assert.equal(back.app, 'kaloria');
  assert.deepEqual(back.stores.foods.map(f => f.id), ['a', 'b']);
  assert.deepEqual(back.stores.weights, []);
  assert.ok(text.split('\n').some(l => l.startsWith('{"id":"a"')));
});
