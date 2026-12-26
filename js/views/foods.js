// Ételek, receptek és főzések listája + étel szerkesztő.
import * as db from '../db.js';
import { h, fmt, num, inVal, shortDate } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, confirmSheet, field, numInput } from '../ui.js';
import { render } from '../app.js';
import { matcher, cookLoggedGrams, dishInfo } from '../model.js';
import { NUTR } from '../nutrition.js';
import { topbar, fab, itemRow } from './common.js';
import { openRecipeEditor, openCookEditor } from './recipes.js';

let seg = 'foods';
let query = '';
const SOURCE = { seed: 'alapanyag', off: 'Open Food Facts', manual: 'saját' };

export function renderFoods() {
  const listEl = h('div', { class: 'list list-in-card' });
  const countEl = h('p', { class: 'hint', style: 'margin:0 4px 8px' });
  const input = h('input', {
    class: 'input', type: 'search', value: query, 'aria-label': 'Keresés',
    placeholder: seg === 'foods' ? 'Keresés az ételek között' : seg === 'recipes' ? 'Keresés a receptek között' : 'Keresés a főzések között',
    oninput: e => { query = e.target.value; drawList(); },
  });
  const segEl = h('div', { class: 'seg', role: 'group' },
    [['foods', 'Ételek'], ['recipes', 'Receptek'], ['cooks', 'Főzések']].map(([k, l]) =>
      h('button', { 'aria-pressed': String(seg === k), onclick: () => { seg = k; render(true); } }, l)));

  function drawList() {
    const m = matcher(query);
    let rows = [];
    if (seg === 'foods') {
      const all = db.list('foods').filter(f => m(f.name + ' ' + (f.brand || '')) || (query && f.barcode === query.trim()))
        .sort((a, b) => a.name.localeCompare(b.name, 'hu'));
      countEl.textContent = `${all.length} étel`;
      rows = all.map(f => itemRow({
        name: f.name,
        sub: [f.brand, SOURCE[f.source] || f.source, f.barcode].filter(Boolean).join(' · '),
        right: [fmt(f.per100.kcal), h('br'), h('small', { class: 'muted' }, 'kcal/100 g')],
        onclick: () => openFoodEditor({ food: f }),
      }));
    } else if (seg === 'recipes') {
      const all = db.list('recipes').filter(r => m(r.name)).sort((a, b) => a.name.localeCompare(b.name, 'hu'));
      countEl.textContent = `${all.length} recept`;
      rows = all.map(r => {
        const info = dishInfo(r);
        return itemRow({
          name: r.name,
          sub: `${r.ingredients.length} összetevő` + (info.servingGrams ? ` · ${r.servings} adag` : ''),
          right: info.servingGrams
            ? [fmt(info.per100.kcal * info.servingGrams / 100), h('br'), h('small', { class: 'muted' }, 'kcal/adag')]
            : [fmt(info.per100.kcal), h('br'), h('small', { class: 'muted' }, 'kcal/100 g')],
          onclick: () => openRecipeEditor({ recipe: r }),
        });
      });
    } else {
      const all = db.list('cooks').filter(c => m(c.name))
        .sort((a, b) => (a.closed ? 1 : 0) - (b.closed ? 1 : 0) || (b.date || '').localeCompare(a.date || ''));
      countEl.textContent = `${all.filter(c => !c.closed).length} nyitott főzés`;
      rows = all.map(c => {
        const left = Math.max(0, (c.totalGrams || 0) - cookLoggedGrams(c.id));
        return itemRow({
          name: c.name, badge: c.closed ? null : 'nyitott',
          sub: `${shortDate(c.date)} · ${fmt(c.totalGrams)} g` + (c.closed ? ' · lezárva' : ` · maradt kb. ${fmt(left)} g`),
          right: [fmt(c.per100.kcal), h('br'), h('small', { class: 'muted' }, 'kcal/100 g')],
          onclick: () => openCookEditor({ cook: c }),
        });
      });
    }
    const empty = {
      foods: 'Nincs találat.',
      recipes: 'Még nincs recept. A + gombbal vehetsz fel egyet: összetevők grammra, és később minden főzésnél módosíthatod.',
      cooks: 'Még nincs főzés. Egy receptből vagy a + gombbal indíthatsz egyet.',
    };
    listEl.replaceChildren(...(rows.length ? rows : [h('p', { class: 'empty' }, query ? 'Nincs találat.' : empty[seg])]));
  }
  drawList();

  const add = { foods: () => openFoodEditor({ food: { name: query } }), recipes: () => openRecipeEditor({}), cooks: () => openCookEditor({}) };
  return h('div', {},
    topbar('Ételek'),
    segEl,
    h('div', { style: 'margin-bottom:10px' }, input),
    countEl,
    h('section', { class: 'card', style: 'padding:0 6px' }, listEl),
    fab('Új hozzáadása', add[seg]));
}

/** Étel felvétele / szerkesztése (tápérték 100 g-ra + adagok). */
export function openFoodEditor({ food = {}, onSaved } = {}) {
  const f = { name: '', brand: '', barcode: '', per100: {}, servings: [], ...food };
  const servings = (f.servings || []).map(s => ({ ...s }));
  const nameIn = h('input', { class: 'input', value: f.name || '', autocomplete: 'off' });
  const brandIn = h('input', { class: 'input', value: f.brand || '', autocomplete: 'off' });
  const codeIn = h('input', { class: 'input num', value: f.barcode || '', inputmode: 'numeric', autocomplete: 'off' });
  const nIn = {};
  for (const n of NUTR) nIn[n.key] = numInput(inVal(f.per100?.[n.key]), { placeholder: '0', onfocus: e => e.target.select() });

  const svWrap = h('div');
  function drawServings() {
    svWrap.replaceChildren(
      ...servings.map((s, i) => h('div', { class: 'row', style: 'margin-bottom:8px' },
        h('input', { class: 'input grow', value: s.name, placeholder: 'pl. 1 szelet', 'aria-label': 'Adag neve', oninput: e => { s.name = e.target.value; } }),
        numInput(inVal(s.grams), { style: 'width:90px', placeholder: 'g', 'aria-label': 'Adag grammban', oninput: e => { s.grams = num(e.target.value); } }),
        h('span', { class: 'muted' }, 'g'),
        h('button', { class: 'icon-btn danger', 'aria-label': 'Adag törlése', onclick: () => { servings.splice(i, 1); drawServings(); } }, icon('trash')))),
      h('button', { class: 'btn sm', onclick: () => { servings.push({ name: '', grams: null }); drawServings(); svWrap.querySelector('.row:last-of-type input')?.focus(); } }, icon('plus', 'sm'), 'Adag hozzáadása'));
  }
  drawServings();

  async function save() {
    const name = nameIn.value.trim();
    const kcal = num(nIn.kcal.value);
    if (!name) { toast('Add meg az étel nevét.'); nameIn.focus(); return; }
    if (kcal == null) { toast('Add meg az energiát (kcal / 100 g).'); nIn.kcal.focus(); return; }
    const per100 = {};
    for (const n of NUTR) per100[n.key] = Math.max(0, num(nIn[n.key].value) ?? 0);
    const rec = {
      ...f, name, brand: brandIn.value.trim(), barcode: codeIn.value.replace(/\s/g, ''),
      per100,
      servings: servings.filter(s => s.name?.trim() && s.grams > 0).map(s => ({ name: s.name.trim(), grams: s.grams })),
      source: f.source || 'manual',
    };
    delete rec.incomplete;
    if (rec.barcode) {
      const dup = db.list('foods').find(x => x.barcode === rec.barcode && x.id !== rec.id);
      if (dup && !(await confirmSheet({ title: 'Ez a vonalkód már létezik', message: `„${dup.name}” ugyanezzel a vonalkóddal szerepel. Mentsem így is?`, ok: 'Mentés' }))) return;
    }
    const saved = await db.put('foods', rec);
    sheet.close();
    toast('Étel mentve');
    onSaved?.(saved);
  }
  async function del() {
    if (!(await confirmSheet({ title: 'Étel törlése', message: `Törlöd: „${f.name}”? A korábbi naplóbejegyzések és receptek megmaradnak.`, ok: 'Törlés', danger: true }))) return;
    const old = db.get('foods', f.id);
    await db.remove('foods', f.id);
    sheet.close();
    toast('Étel törölve', { action: { label: 'Visszavonás', fn: () => db.put('foods', old) } });
  }

  const sheet = openSheet({
    title: f.id ? 'Étel szerkesztése' : 'Új étel',
    full: true,
    body: [
      h('div', { class: 'stack' },
        field('Név *', nameIn),
        h('div', { class: 'grid2' }, field('Márka', brandIn), field('Vonalkód', codeIn))),
      h('div', { class: 'section-title' }, 'Tápérték 100 g-ban (vagy 100 ml-ben)'),
      h('div', { class: 'grid2' }, NUTR.map(n => field(`${n.label} (${n.unit})${n.key === 'kcal' ? ' *' : ''}`, nIn[n.key]))),
      h('p', { class: 'hint' }, 'Ha a címkén csak kJ szerepel: kcal = kJ ÷ 4,184. Szénhidrátnál a címke szerinti értéket írd (a rost nélkül).'),
      h('div', { class: 'section-title' }, 'Adagok (opcionális)'),
      svWrap,
      f.source === 'off' ? h('p', { class: 'hint', style: 'margin-top:16px' }, 'Forrás: Open Food Facts (ODbL licenc). Az adatok hibásak lehetnek, ellenőrizd a címkén.') : null,
    ],
    footer: f.id
      ? [h('div', { class: 'btns' }, h('button', { class: 'btn danger', onclick: del }, icon('trash'), 'Törlés'), h('button', { class: 'btn primary', onclick: save }, 'Mentés'))]
      : [h('button', { class: 'btn primary block', onclick: save }, icon('check'), 'Mentés')],
  });
  if (!f.name) setTimeout(() => nameIn.focus(), 250);
  return sheet;
}
