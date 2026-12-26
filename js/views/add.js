// Hozzáadás / ételválasztó: helyi keresés → (ha kell) Open Food Facts, vonalkód, új étel.
import * as db from '../db.js';
import { h, fmt, debounce, shortDate } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, chips, confirmSheet } from '../ui.js';
import { getSettings, searchFoods, searchRecipes, openCooks, findByBarcode, defaultMeal, cookLoggedGrams } from '../model.js';
import { fetchByBarcode, searchOFF } from '../off.js';
import { canScan, startScanner } from '../scanner.js';
import { openAmount } from './amount.js';
import { openFoodEditor } from './foods.js';
import { openCookEditor } from './recipes.js';
import { itemRow, listTitle } from './common.js';

const isBarcode = q => /^\d{8,14}$/.test(q);
const kcalCell = kcal => [fmt(kcal), h('br'), h('small', { class: 'muted' }, 'kcal/100 g')];

/**
 * mode 'log': naplózás (étkezés választóval) · mode 'ingredient': összetevő választása (onPick(food)).
 */
export function openPicker({ mode = 'log', date, meal, title, onPick } = {}) {
  const log = mode === 'log';
  const settings = getSettings();
  let selMeal = meal ?? defaultMeal();
  let off = { q: '', results: null, loading: false, error: '' };

  const list = h('div', { class: 'list' });
  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Keresés: név vagy vonalkód', enterkeyhint: 'search', autocomplete: 'off',
    'aria-label': 'Keresés',
    oninput: debounce(draw, 120),
    onkeydown: e => {
      if (e.key !== 'Enter') return;
      const q = input.value.trim();
      if (isBarcode(q)) byBarcode(q); else input.blur();
    },
  });

  const sheet = openSheet({
    title: log ? 'Hozzáadás' : (title || 'Összetevő választása'),
    full: true,
    body: [log ? chips(settings.meals.map((m, i) => ({ value: i, label: m })), selMeal, v => { selMeal = v; }) : null, list],
    footer: [
      h('div', { class: 'searchbar' }, input),
      h('div', { class: 'action-row' },
        h('button', { class: 'btn', onclick: () => openScanSheet(byBarcode) }, icon('barcode'), 'Vonalkód'),
        h('button', { class: 'btn', onclick: newFood }, icon('plus'), 'Új étel'),
        log
          ? h('button', { class: 'btn', onclick: () => openCookEditor({ date, meal: selMeal, onLogged: afterLog }) }, icon('pot'), 'Új főzés')
          : h('button', { class: 'btn', onclick: () => sheet.close() }, icon('x'), 'Mégse')),
    ],
  });

  function afterLog(entry) {
    sheet.close();
    toast(`Hozzáadva: ${entry.name}`, { action: { label: 'Még egy', fn: () => openPicker({ mode, date, meal: entry.meal }) } });
  }

  function pickFood(f) {
    if (log) openAmount({ item: f, kind: 'food', date, meal: selMeal, onSaved: afterLog });
    else { sheet.close(); onPick?.(f); }
  }
  function pickCook(c) {
    openAmount({ item: c, kind: 'cook', date, meal: selMeal, onSaved: afterLog });
  }
  async function pickOff(f) {
    const existing = f.barcode && findByBarcode(f.barcode);
    pickFood(existing || await db.put('foods', f));
  }

  function newFood() {
    const q = input.value.trim();
    openFoodEditor({ food: isBarcode(q) ? { barcode: q } : { name: q }, onSaved: pickFood });
  }

  async function byBarcode(code) {
    const local = findByBarcode(code);
    if (local) { pickFood(local); return; }
    toast('Keresés az Open Food Facts-ben…');
    let f = null, err = null;
    try { f = await fetchByBarcode(code); } catch (e) { err = e; }
    if (!sheet.isOpen) return;
    if (f && !f.incomplete) {
      const saved = await db.put('foods', f);
      toast(`Megtalálva: ${saved.name}`);
      pickFood(saved);
    } else if (f) {
      toast('A terméknél hiányzik az energiaérték, egészítsd ki a címke alapján.');
      openFoodEditor({ food: f, onSaved: pickFood });
    } else {
      const ok = await confirmSheet({
        title: err ? 'Nem sikerült a keresés' : 'Nem található',
        message: err ? `${err.message} Felveszed kézzel?` : `A(z) ${code} vonalkódú termék nincs meg az Open Food Facts-ben. Felveszed kézzel? A címkéről a 100 g-ra vonatkozó értékeket írd át.`,
        ok: 'Felvétel kézzel',
      });
      if (ok) openFoodEditor({ food: { barcode: code }, onSaved: pickFood });
    }
  }

  async function doOff(q) {
    off = { q, results: null, loading: true, error: '' };
    draw();
    try {
      const res = await searchOFF(q);
      off = { q, results: res, loading: false, error: '' };
    } catch (e) {
      off = { q, results: null, loading: false, error: e.message };
    }
    if (sheet.isOpen) draw();
  }

  function draw() {
    const q = input.value.trim();
    const nodes = [];
    if (log) {
      const cooks = openCooks(q);
      if (cooks.length) {
        nodes.push(listTitle('Megfőzött ételek'));
        for (const c of cooks) {
          const left = Math.max(0, (c.totalGrams || 0) - cookLoggedGrams(c.id));
          nodes.push(itemRow({ name: c.name, badge: 'főzés', sub: `${shortDate(c.date)} · maradt kb. ${fmt(left)} g`, right: kcalCell(c.per100.kcal), onclick: () => pickCook(c) }));
        }
      }
      const recs = searchRecipes(q).slice(0, q ? 20 : 6);
      if (recs.length) {
        nodes.push(listTitle('Receptek – főzés indítása'));
        for (const r of recs) {
          nodes.push(itemRow({ name: r.name, sub: `${r.ingredients.length} összetevő · szerkeszthető főzés előtt`, right: icon('pot'), onclick: () => openCookEditor({ recipe: r, date, meal: selMeal, onLogged: afterLog }) }));
        }
      }
    }
    const foods = searchFoods(q, q ? 60 : 30);
    nodes.push(listTitle(q ? 'Ételek (helyi)' : 'Gyakran használt'));
    if (foods.length) {
      for (const f of foods) {
        nodes.push(itemRow({ name: f.name, sub: [f.brand, f.servings?.[0] ? `${f.servings[0].name} = ${fmt(f.servings[0].grams)} g` : ''].filter(Boolean).join(' · ') || null, right: kcalCell(f.per100.kcal), onclick: () => pickFood(f) }));
      }
    } else {
      nodes.push(h('p', { class: 'empty' }, q ? 'Nincs helyi találat.' : 'Itt jelennek meg a gyakran használt ételeid. Írd be egy étel nevét (pl. „csirke”, „tej”), vagy olvass be egy vonalkódot.'));
    }
    if (isBarcode(q)) {
      if (!findByBarcode(q)) nodes.push(h('button', { class: 'btn block', onclick: () => byBarcode(q) }, icon('barcode'), `Vonalkód keresése: ${q}`));
    } else if (q.length >= 3) {
      if (off.results && off.q === q) {
        nodes.push(listTitle('Open Food Facts'));
        if (off.results.length) {
          for (const f of off.results) nodes.push(itemRow({ name: f.name, badge: 'OFF', sub: [f.brand, f.barcode].filter(Boolean).join(' · ') || null, right: kcalCell(f.per100.kcal), onclick: () => pickOff(f) }));
        } else nodes.push(h('p', { class: 'empty' }, 'Nincs találat az Open Food Facts-ben. Vedd fel kézzel az „Új étel” gombbal.'));
      } else {
        nodes.push(h('button', { class: 'btn block', style: 'margin-top:12px', disabled: off.loading, onclick: () => doOff(q) },
          icon('globe'), off.loading ? 'Keresés az Open Food Facts-ben…' : 'Keresés az Open Food Facts-ben'));
        if (off.error && off.q === q) nodes.push(h('p', { class: 'note warn', style: 'margin-top:8px' }, off.error));
      }
    }
    list.replaceChildren(...nodes);
  }
  draw();
  return sheet;
}

/** Vonalkód-olvasó lap kézi beírási lehetőséggel. */
export function openScanSheet(onCode) {
  const supported = canScan();
  const video = h('video', { playsinline: true, muted: true, autoplay: true });
  const status = h('div', { class: 'status' }, 'Kamera indítása…');
  const torchBtn = h('button', { class: 'icon-btn torch', hidden: true, 'aria-label': 'Zseblámpa' }, icon('torch'));
  const manual = h('input', { class: 'input num', inputmode: 'numeric', placeholder: 'Vonalkód kézzel', enterkeyhint: 'search', 'aria-label': 'Vonalkód kézzel', onkeydown: e => { if (e.key === 'Enter') submit(); } });
  let ctl = null, done = false;
  const finish = code => {
    if (done) return;
    done = true;
    ctl?.stop();
    sheet.close();
    onCode(code);
  };
  const submit = () => {
    const v = manual.value.replace(/\D/g, '');
    if (v.length >= 6) finish(v); else toast('Írj be egy érvényes vonalkódot.');
  };
  const sheet = openSheet({
    title: 'Vonalkód beolvasása',
    body: supported
      ? [h('div', { class: 'scanner' }, video, h('div', { class: 'frame' }), h('div', { class: 'laser' }), torchBtn, status),
         h('p', { class: 'hint center' }, 'Tartsd a vonalkódot a keretben, kb. 15–20 cm-re.')]
      : [h('p', { class: 'note warn' }, 'Ez a böngésző nem tud vonalkódot olvasni (Androidon a Chrome-mal működik). Írd be a vonalkód alatti számokat.')],
    footer: [h('div', { class: 'searchbar' }, manual, h('button', { class: 'btn primary', onclick: submit }, 'Keresés'))],
    onClose: () => { done = true; ctl?.stop(); },
  });
  if (!supported) { setTimeout(() => manual.focus(), 250); return; }
  startScanner(video, finish).then(c => {
    ctl = c;
    if (done) { c.stop(); return; }
    status.textContent = '';
    if (c.torch) {
      let on = false;
      torchBtn.hidden = false;
      torchBtn.onclick = () => { on = !on; c.torch(on).catch(() => {}); };
    }
  }).catch(e => {
    status.textContent = e.name === 'NotAllowedError'
      ? 'Nincs engedély a kamerához. Engedélyezd a böngésző webhely-beállításaiban.'
      : `A kamera nem indítható (${e.message || e.name}).`;
  });
}
