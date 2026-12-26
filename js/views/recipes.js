// Receptek (tervrajzok) és főzések.
// A recept változatlan marad; főzéskor másolat készül, amit szabadon módosíthatsz
// (hozzávaló csere, mennyiség, kész súly), és csak kérésre írod vissza a receptbe.
import * as db from '../db.js';
import { h, fmt, num, inVal, today, setKids } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, confirmSheet, promptSheet, field, numInput } from '../ui.js';
import { getFood, dishInfo, ingFromFood, cookLoggedGrams } from '../model.js';
import { openPicker } from './add.js';
import { openAmount } from './amount.js';
import { macroText } from './common.js';

const cleanIngs = ings => ings.map(({ foodId, name, grams, n }) => ({ foodId, name, grams: Number(grams) || 0, n }));
const sameIngs = (a, b) => a.length === b.length && a.every((x, i) => x.foodId === b[i].foodId && Number(x.grams) === Number(b[i].grams));

/** Szerkeszthető összetevőlista. onChange minden módosításkor fut. */
function ingredientList(ings, onChange) {
  const el = h('div');
  function draw(focusLast = false) {
    setKids(el,
      ...ings.map((ing, i) => {
        const f = getFood(ing.foodId);
        const per100 = f ? f.per100 : ing.n;
        const sub = h('span', { class: 'sub' });
        const updSub = () => { sub.textContent = `${fmt((per100?.kcal || 0) * (ing.grams || 0) / 100)} kcal · koppints a cseréhez${f ? '' : ' · (törölt étel)'}`; };
        updSub();
        return h('div', { class: 'ing' },
          h('button', { class: 'namebtn', type: 'button', 'aria-label': `${ing.name} cseréje`, onclick: () => swap(i) },
            h('span', { class: 'name' }, ing.name), sub),
          numInput(inVal(ing.grams), {
            'aria-label': `${ing.name} mennyisége grammban`,
            onfocus: e => e.target.select(),
            oninput: e => { ing.grams = num(e.target.value) ?? 0; updSub(); onChange(); },
          }),
          h('span', { class: 'unit' }, 'g'),
          h('button', { class: 'icon-btn danger', 'aria-label': `${ing.name} eltávolítása`, onclick: () => { ings.splice(i, 1); draw(); onChange(); } }, icon('trash')));
      }),
      ings.length ? null : h('p', { class: 'empty', style: 'padding:12px' }, 'Még nincs összetevő.'),
      h('button', { class: 'btn block', style: 'margin-top:10px', onclick: add }, icon('plus'), 'Összetevő hozzáadása'));
    if (focusLast) setTimeout(() => { const ins = el.querySelectorAll('.ing input'); ins[ins.length - 1]?.focus(); }, 300);
  }
  const add = () => openPicker({ mode: 'ingredient', onPick: f => { ings.push(ingFromFood(f, 100)); draw(true); onChange(); } });
  const swap = i => openPicker({
    mode: 'ingredient', title: `Csere: ${ings[i].name}`,
    onPick: f => { ings[i] = ingFromFood(f, ings[i].grams); draw(); onChange(); toast(`Lecserélve: ${f.name}`); },
  });
  draw();
  return el;
}

function totalsBlock(dish) {
  const el = h('dl', { class: 'totals' });
  const draw = () => {
    const info = dishInfo(dish);
    const sg = info.servingGrams;
    setKids(el,
      h('dt', {}, 'Nyers összsúly'), h('dd', {}, `${fmt(info.rawGrams)} g`),
      h('dt', {}, 'Kész súly (számoláshoz)'), h('dd', {}, `${fmt(info.cookedGrams)} g`),
      h('dt', {}, 'Összesen'), h('dd', {}, `${fmt(info.totals.kcal)} kcal`),
      h('dt', {}, '100 g-ban'), h('dd', {}, `${fmt(info.per100.kcal)} kcal`),
      h('dt', {}, ''), h('dd', { class: 'muted', style: 'font-weight:400' }, macroText(info.per100, 1)),
      sg ? [h('dt', {}, `1 adag (${fmt(sg)} g)`), h('dd', {}, `${fmt(info.per100.kcal * sg / 100)} kcal`)] : null);
  };
  draw();
  return { el, draw };
}

// ---------------- Recept ----------------
export function openRecipeEditor({ recipe } = {}) {
  const r = recipe ? structuredClone(recipe) : { name: '', ingredients: [], cookedGrams: null, servings: null, note: '' };
  const nameIn = h('input', { class: 'input', value: r.name, placeholder: 'pl. Csirkepaprikás', autocomplete: 'off', oninput: e => { r.name = e.target.value; } });
  const cookedIn = numInput(inVal(r.cookedGrams), { placeholder: 'nyers súly', oninput: e => { r.cookedGrams = num(e.target.value); totals.draw(); } });
  const servIn = numInput(inVal(r.servings), { placeholder: '–', oninput: e => { r.servings = num(e.target.value); totals.draw(); } });
  const noteIn = h('textarea', { class: 'input', rows: 3, placeholder: 'Elkészítés, megjegyzés (opcionális)', oninput: e => { r.note = e.target.value; } }, r.note || '');
  const totals = totalsBlock(r);

  async function save(close = true) {
    const name = r.name.trim();
    if (!name) { toast('Add meg a recept nevét.'); nameIn.focus(); return null; }
    if (!r.ingredients.length) { toast('Adj hozzá legalább egy összetevőt.'); return null; }
    const saved = await db.put('recipes', {
      ...r, name, ingredients: cleanIngs(r.ingredients),
      cookedGrams: r.cookedGrams > 0 ? r.cookedGrams : null, servings: r.servings > 0 ? r.servings : null,
    });
    if (close) { sheet.close(); toast('Recept mentve'); }
    return saved;
  }
  async function del() {
    if (!(await confirmSheet({ title: 'Recept törlése', message: `Törlöd: „${r.name}”? A korábbi főzések megmaradnak.`, ok: 'Törlés', danger: true }))) return;
    await db.remove('recipes', r.id);
    sheet.close();
    toast('Recept törölve', { action: { label: 'Visszavonás', fn: () => db.put('recipes', recipe) } });
  }
  async function startCook() {
    const saved = await save(false);
    if (!saved) return;
    sheet.close();
    openCookEditor({ recipe: saved });
  }

  const sheet = openSheet({
    title: r.id ? 'Recept' : 'Új recept',
    full: true,
    body: [
      field('Név *', nameIn),
      h('div', { class: 'section-title' }, 'Összetevők (nyers súly)'),
      ingredientList(r.ingredients, () => totals.draw()),
      h('div', { class: 'section-title' }, 'Kész étel'),
      h('div', { class: 'grid2' }, field('Szokásos kész súly (g)', cookedIn), field('Adagok száma', servIn)),
      h('p', { class: 'hint' }, 'Főzés közben víz párolog el vagy szívódik fel, ezért a kész súly eltér a nyerstől. Főzéskor minden alkalommal megadhatod a valódit.'),
      h('div', { class: 'section-title' }, 'Tápérték'),
      totals.el,
      h('div', { class: 'section-title' }, 'Megjegyzés'),
      noteIn,
    ],
    footer: [
      h('button', { class: 'btn primary block', onclick: startCook }, icon('pot'), 'Főzés indítása ebből'),
      h('div', { class: 'btns' },
        r.id ? h('button', { class: 'btn danger', onclick: del }, icon('trash'), 'Törlés') : null,
        h('button', { class: 'btn', onclick: () => save() }, icon('check'), 'Mentés')),
    ],
  });
  if (!r.name) setTimeout(() => nameIn.focus(), 250);
  return sheet;
}

// ---------------- Főzés ----------------
/**
 * recipe: új főzés receptből · cook: meglévő főzés szerkesztése · egyik sem: főzés recept nélkül.
 * date/meal/onLogged: ha naplózásból nyílt meg, mentés után rögtön naplózhatsz belőle.
 */
export function openCookEditor({ recipe, cook, date, meal, onLogged } = {}) {
  const isNew = !cook;
  const fromLog = isNew && date != null;
  const c = cook ? structuredClone(cook) : {
    recipeId: recipe?.id || null,
    name: recipe?.name || '',
    date: date || today(),
    // Az aktuális étel-adatokkal frissített másolat a receptből.
    ingredients: (recipe?.ingredients || []).map(i => { const f = getFood(i.foodId); return f ? ingFromFood(f, i.grams) : { ...i }; }),
    cookedGrams: null,
    servings: recipe?.servings || null,
    closed: false,
  };
  const baseRecipe = () => (c.recipeId ? db.get('recipes', c.recipeId) : null);

  const nameIn = h('input', { class: 'input', value: c.name, autocomplete: 'off', placeholder: 'pl. Lecsó', oninput: e => { c.name = e.target.value; } });
  const dateIn = h('input', { class: 'input', type: 'date', value: c.date, onchange: e => { c.date = e.target.value || today(); } });
  const cookedIn = numInput(inVal(c.cookedGrams), {
    placeholder: recipe?.cookedGrams ? `pl. ${fmt(recipe.cookedGrams)}` : 'nyers súly',
    oninput: e => { c.cookedGrams = num(e.target.value); changed(); },
  });
  const servIn = numInput(inVal(c.servings), { placeholder: '–', oninput: e => { c.servings = num(e.target.value); changed(); } });
  const totals = totalsBlock(c);
  const diffNote = h('div');
  function changed() {
    totals.draw();
    const r = baseRecipe();
    setKids(diffNote, r && !sameIngs(cleanIngs(c.ingredients), r.ingredients)
      ? h('p', { class: 'note', style: 'margin-top:10px' }, `Eltér a „${r.name}” recepttől. A recept csak akkor változik, ha a „Mentés a receptbe” gombot választod.`)
      : null);
  }

  async function save() {
    const name = c.name.trim();
    if (!name) { toast('Add meg az étel nevét.'); nameIn.focus(); return null; }
    if (!c.ingredients.length) { toast('Adj hozzá legalább egy összetevőt.'); return null; }
    const info = dishInfo(c);
    return db.put('cooks', {
      ...c, name, ingredients: cleanIngs(c.ingredients),
      cookedGrams: c.cookedGrams > 0 ? c.cookedGrams : null,
      servings: c.servings > 0 ? c.servings : null,
      totalGrams: info.cookedGrams, per100: info.per100, totals: info.totals, servingGrams: info.servingGrams,
    });
  }
  async function saveAndLog() {
    const saved = await save();
    if (!saved) return;
    sheet.close();
    openAmount({ item: saved, kind: 'cook', date, meal, onSaved: onLogged });
  }
  async function saveOnly() {
    const saved = await save();
    if (!saved) return;
    sheet.close();
    toast(isNew ? 'Főzés mentve – a Hozzáadásnál a „Megfőzött ételek” között találod' : 'Főzés mentve');
  }
  async function toRecipe() {
    const r = baseRecipe();
    if (!r) return;
    if (!(await confirmSheet({ title: 'Recept frissítése', message: `A „${r.name}” recept összetevői erre a változatra cserélődnek.`, ok: 'Frissítés' }))) return;
    await db.put('recipes', { ...r, ingredients: cleanIngs(c.ingredients), cookedGrams: c.cookedGrams || r.cookedGrams, servings: c.servings || r.servings });
    toast('Recept frissítve');
    changed();
  }
  async function asNewRecipe() {
    if (!c.ingredients.length) { toast('Nincs összetevő.'); return; }
    const name = await promptSheet({ title: 'Mentés új receptként', label: 'Recept neve', value: c.name ? `${c.name} (változat)` : '' });
    if (!name) return;
    const r = await db.put('recipes', { name, ingredients: cleanIngs(c.ingredients), cookedGrams: c.cookedGrams, servings: c.servings, note: '' });
    c.recipeId = r.id;
    toast(`Új recept: ${name}`);
    changed();
  }
  async function toggleClosed() {
    const saved = await save();
    if (!saved) return;
    await db.put('cooks', { ...saved, closed: !saved.closed });
    sheet.close();
    toast(saved.closed ? 'Főzés újranyitva' : 'Főzés lezárva – nem jelenik meg a hozzáadásnál');
  }
  async function del() {
    const n = db.list('entries').filter(e => e.kind === 'cook' && e.refId === c.id).length;
    if (!(await confirmSheet({ title: 'Főzés törlése', message: `Törlöd: „${c.name}”?${n ? ` A ${n} naplóbejegyzés megmarad.` : ''}`, ok: 'Törlés', danger: true }))) return;
    await db.remove('cooks', c.id);
    sheet.close();
    toast('Főzés törölve', { action: { label: 'Visszavonás', fn: () => db.put('cooks', cook) } });
  }

  let loggedNote = null;
  if (!isNew) {
    const logged = cookLoggedGrams(c.id);
    loggedNote = h('p', { class: 'note' }, `Eddig naplózva: ${fmt(logged)} g · maradt kb. ${fmt(Math.max(0, (c.totalGrams || 0) - logged))} g`);
  }

  const sheet = openSheet({
    title: isNew ? (recipe ? 'Főzés receptből' : 'Új főzés') : 'Főzés',
    full: true,
    body: [
      loggedNote,
      h('div', { class: 'stack' }, field('Név *', nameIn), field('Főzés napja', dateIn)),
      h('div', { class: 'section-title' }, 'Összetevők erre a főzésre'),
      h('p', { class: 'hint', style: 'margin-top:-4px' }, 'Koppints egy hozzávaló nevére a cseréhez, írd át a grammot, vagy adj hozzá újat.'),
      ingredientList(c.ingredients, changed),
      diffNote,
      h('div', { class: 'section-title' }, 'Kész étel'),
      h('div', { class: 'grid2' }, field('Kész súly (g)', cookedIn), field('Adagok száma', servIn)),
      h('p', { class: 'hint' }, 'Mérd le a kész ételt edény nélkül. Ha üresen hagyod, a nyers összsúllyal számol.'),
      h('div', { class: 'section-title' }, 'Tápérték'),
      totals.el,
      h('div', { class: 'section-title' }, 'Recept'),
      h('div', { class: 'btns' },
        c.recipeId ? h('button', { class: 'btn sm', onclick: toRecipe }, 'Mentés a receptbe') : null,
        h('button', { class: 'btn sm', onclick: asNewRecipe }, 'Mentés új receptként')),
    ],
    footer: [
      fromLog
        ? h('button', { class: 'btn primary block', onclick: saveAndLog }, icon('check'), 'Mentés és naplózás')
        : null,
      h('div', { class: 'btns' },
        !isNew ? h('button', { class: 'btn danger', onclick: del, 'aria-label': 'Törlés' }, icon('trash')) : null,
        !isNew ? h('button', { class: 'btn', onclick: toggleClosed }, c.closed ? 'Újranyitás' : 'Lezárás') : null,
        h('button', { class: fromLog ? 'btn' : 'btn primary', onclick: saveOnly }, fromLog ? 'Csak mentés' : 'Mentés')),
    ],
  });
  changed();
  if (!c.name) setTimeout(() => nameIn.focus(), 250);
  return sheet;
}
