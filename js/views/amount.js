// Mennyiség megadása (gramm vagy adag) és naplóbejegyzés mentése/szerkesztése.
import * as db from '../db.js';
import { h, fmt, num, inVal } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, chips, numInput } from '../ui.js';
import { getSettings, saveEntry, cookLoggedGrams } from '../model.js';
import { scale, roundN, per100Of } from '../nutrition.js';

function unitsFor(item, kind) {
  const units = [{ key: 'g', label: 'g', grams: 1 }];
  if (kind === 'food') {
    for (const sv of item.servings || []) if (sv.grams > 0) units.push({ key: 's:' + sv.name, label: sv.name, grams: sv.grams });
  } else if (kind === 'cook' && item.servingGrams > 0) {
    units.push({ key: 'adag', label: 'adag', grams: item.servingGrams });
  }
  return units;
}

export function openAmount({ item, kind = 'food', date, meal, entry, onSaved }) {
  const settings = getSettings();
  const units = unitsFor(item, kind);
  const find = k => units.find(u => u.key === k);
  let unit, qty;
  if (entry) {
    unit = find(entry.unitKey) || units[0];
    qty = unit.key === 'g' ? entry.grams : entry.qty;
  } else if (item.lastAmount && find(item.lastAmount.unitKey)) {
    unit = find(item.lastAmount.unitKey);
    qty = item.lastAmount.qty;
  } else if (units.length > 1) {
    unit = units[1]; qty = 1;
  } else {
    unit = units[0]; qty = 100;
  }
  let selMeal = entry ? entry.meal : meal;

  const preview = h('div', { class: 'preview' });
  const gramsInfo = h('p', { class: 'hint center' });
  const qtyInput = numInput(inVal(qty), {
    class: 'input big num', 'aria-label': 'Mennyiség',
    oninput: update, onfocus: e => e.target.select(),
    onkeydown: e => { if (e.key === 'Enter') save(); },
  });
  const cell = (c, v, l) => h('div', { class: c }, h('b', { class: 'num' }, v), h('span', {}, l));
  function update() {
    const g = (num(qtyInput.value) ?? 0) * unit.grams;
    const n = scale(item.per100, g);
    preview.replaceChildren(
      cell('k', fmt(n.kcal), 'kcal'), cell('p', fmt(n.protein, 1), 'fehérje (g)'),
      cell('c', fmt(n.carbs, 1), 'szénhidr. (g)'), cell('f', fmt(n.fat, 1), 'zsír (g)'));
    gramsInfo.textContent = unit.key === 'g' ? `100 g: ${fmt(item.per100.kcal)} kcal` : `= ${fmt(g)} g`;
  }
  function step(dir) {
    const q = num(qtyInput.value) ?? 0;
    const st = unit.key === 'g' ? (q >= 100 ? 10 : 5) : 0.5;
    qtyInput.value = inVal(Math.max(0, Math.round((q + dir * st) / st) * st));
    update();
  }

  const unitChips = units.length > 1 ? chips(
    units.map(u => ({ value: u.key, label: u.key === 'g' ? 'gramm' : `${u.label} (${fmt(u.grams)} g)` })),
    unit.key,
    k => {
      const g = (num(qtyInput.value) ?? 0) * unit.grams;
      unit = find(k);
      qtyInput.value = inVal(unit.key === 'g' ? Math.round(g) : (Math.round((g / unit.grams) * 4) / 4 || 1));
      update();
    }) : null;

  let cookInfo = null;
  if (kind === 'cook' && item.totalGrams) {
    const logged = cookLoggedGrams(item.id) - (entry ? entry.grams : 0);
    cookInfo = h('p', { class: 'note' }, `Kész étel: ${fmt(item.totalGrams)} g · eddig naplózva: ${fmt(logged)} g · maradt kb. ${fmt(Math.max(0, item.totalGrams - logged))} g`);
  }

  async function save() {
    const q = num(qtyInput.value);
    if (!q || q <= 0) { toast('Adj meg egy mennyiséget.'); return; }
    const saved = await saveEntry({ entry, item, kind, date: entry ? entry.date : date, meal: selMeal, unit, qty: q });
    sheet.close();
    if (onSaved) onSaved(saved); else toast(entry ? 'Mentve' : `Hozzáadva: ${saved.name}`);
  }
  async function del() {
    await db.remove('entries', entry.id);
    sheet.close();
    toast('Bejegyzés törölve', { action: { label: 'Visszavonás', fn: () => db.put('entries', entry) } });
  }

  const sheet = openSheet({
    title: item.name,
    body: [
      item.brand ? h('p', { class: 'muted', style: 'margin:0 0 8px' }, item.brand) : null,
      cookInfo,
      unitChips,
      h('div', { class: 'stepper', style: 'margin-top:12px' },
        h('button', { type: 'button', 'aria-label': 'Kevesebb', onclick: () => step(-1) }, icon('minus')),
        qtyInput,
        h('button', { type: 'button', 'aria-label': 'Több', onclick: () => step(1) }, icon('plus'))),
      gramsInfo,
      preview,
      h('div', { class: 'section-title' }, 'Étkezés'),
      chips(settings.meals.map((m, i) => ({ value: i, label: m })), selMeal, v => { selMeal = v; }),
    ],
    footer: entry
      ? [h('div', { class: 'btns' }, h('button', { class: 'btn danger', onclick: del }, icon('trash'), 'Törlés'), h('button', { class: 'btn primary', onclick: save }, 'Mentés'))]
      : [h('button', { class: 'btn primary block', onclick: save }, icon('check'), 'Hozzáadás')],
  });
  update();
  return sheet;
}

/** Meglévő bejegyzés szerkesztése. Ha az étel azóta törlődött, a bejegyzés pillanatképéből számol. */
export function openEntry(e) {
  const coll = e.kind === 'cook' ? 'cooks' : 'foods';
  const item = db.get(coll, e.refId) || {
    id: e.refId, name: e.name, brand: e.brand, servings: [],
    per100: roundN(per100Of(e.n, e.grams), 2),
  };
  openAmount({ item, kind: e.kind, entry: e, date: e.date, meal: e.meal });
}
