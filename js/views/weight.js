// Testsúlynapló: napi egy mérés (azonosító = dátum), grafikon, változás.
import * as db from '../db.js';
import { h, fmt, num, inVal, today, parseDate, addDays, yearDate, dayLabel } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, field, numInput } from '../ui.js';
import { render } from '../app.js';
import { getSettings } from '../model.js';
import { lineChart } from '../charts.js';
import { topbar, itemRow } from './common.js';

let range = 90;

export const weights = () => db.list('weights').sort((a, b) => a.date.localeCompare(b.date));
export const latestWeight = () => { const w = weights(); return w.length ? w[w.length - 1].kg : null; };

async function saveWeight(date, kg) {
  await db.put('weights', { id: date, date, kg: Math.round(kg * 10) / 10 });
}

function changeOver(ws, days) {
  if (ws.length < 2) return null;
  const last = ws[ws.length - 1];
  const from = addDays(last.date, -days);
  const base = [...ws].reverse().find(w => w.date <= from) || ws[0];
  if (base === last) return null;
  return last.kg - base.kg;
}

function editSheet(w) {
  const kgIn = numInput(inVal(w.kg), { class: 'input big num', 'aria-label': 'Testsúly (kg)', onfocus: e => e.target.select() });
  const sh = openSheet({
    title: `Testsúly · ${yearDate(w.date)}`,
    body: [field('Testsúly (kg)', kgIn)],
    footer: [h('div', { class: 'btns' },
      h('button', { class: 'btn danger', onclick: async () => { await db.remove('weights', w.id); sh.close(); toast('Mérés törölve', { action: { label: 'Visszavonás', fn: () => db.put('weights', w) } }); } }, icon('trash'), 'Törlés'),
      h('button', { class: 'btn primary', onclick: async () => { const kg = num(kgIn.value); if (!kg || kg < 20 || kg > 400) { toast('Érvénytelen súly.'); return; } await saveWeight(w.date, kg); sh.close(); toast('Mentve'); } }, 'Mentés'))],
  });
}

export function renderWeight() {
  const ws = weights();
  const t = today();
  const todayW = db.get('weights', t);
  const s = getSettings();

  const kgIn = numInput(inVal(todayW?.kg ?? (ws.length ? ws[ws.length - 1].kg : '')), {
    class: 'input big num', 'aria-label': 'Testsúly (kg)', placeholder: 'kg', onfocus: e => e.target.select(),
    onkeydown: e => { if (e.key === 'Enter') save(); },
  });
  const dateIn = h('input', { class: 'input', type: 'date', value: t, max: t, 'aria-label': 'Mérés napja' });
  async function save() {
    const kg = num(kgIn.value);
    if (!kg || kg < 20 || kg > 400) { toast('Adj meg egy érvényes súlyt (kg).'); return; }
    kgIn.blur();
    await saveWeight(dateIn.value || t, kg);
    toast('Testsúly mentve');
  }

  const last = ws[ws.length - 1];
  const c7 = changeOver(ws, 7), c30 = changeOver(ws, 30);
  const sign = v => (v == null ? '–' : `${v > 0 ? '+' : ''}${fmt(v, 1)}`);
  const bmi = last && s.profile.height ? last.kg / (s.profile.height / 100) ** 2 : null;

  const from = range ? addDays(t, -range) : '0000';
  const pts = ws.filter(w => w.date >= from).map(w => ({
    t: parseDate(w.date).getTime(), v: w.kg,
    tip: h('span', {}, `${dayLabel(w.date)}: `, h('b', {}, `${fmt(w.kg, 1)} kg`)),
  }));
  const seg = h('div', { class: 'seg', role: 'group', style: 'margin:0 0 10px' }, [[30, '30 nap'], [90, '90 nap'], [365, '1 év'], [0, 'Mind']].map(([n, l]) =>
    h('button', { 'aria-pressed': String(range === n), onclick: () => { range = n; render(true); } }, l)));

  const rows = [...ws].reverse().slice(0, 60).map((w, i, arr) => {
    const prev = arr[i + 1];
    const d = prev ? w.kg - prev.kg : null;
    return itemRow({
      name: `${fmt(w.kg, 1)} kg`, sub: `${dayLabel(w.date)} · ${yearDate(w.date)}`,
      right: d == null ? '' : h('span', { class: 'muted' }, sign(d)),
      onclick: () => editSheet(w),
    });
  });

  return h('div', {},
    topbar('Testsúly'),
    h('section', { class: 'card stack' },
      h('h2', {}, todayW ? 'Mai mérés (módosítható)' : 'Mai mérés'),
      kgIn,
      h('div', { class: 'row' }, h('div', { class: 'grow' }, dateIn), h('button', { class: 'btn primary', onclick: save }, icon('check'), 'Mentés'))),
    h('section', { class: 'card' },
      h('div', { class: 'stats' },
        h('div', {}, h('b', { class: 'num' }, last ? fmt(last.kg, 1) : '–'), h('span', {}, 'utolsó (kg)')),
        h('div', {}, h('b', { class: 'num' }, sign(c7)), h('span', {}, '7 nap (kg)')),
        h('div', {}, h('b', { class: 'num' }, sign(c30)), h('span', {}, '30 nap (kg)'))),
      bmi ? h('p', { class: 'hint center', style: 'margin-top:8px' }, `BMI: ${fmt(bmi, 1)} (magasság: ${s.profile.height} cm)`) : null),
    h('section', { class: 'card' }, seg,
      pts.length ? lineChart({ points: pts, emptyTip: 'Koppints vagy húzd az ujjad a grafikonon.' }) : h('p', { class: 'empty' }, 'Még nincs mérés ebben az időszakban.')),
    rows.length ? h('section', { class: 'card', style: 'padding:0 6px' }, h('div', { class: 'list list-in-card' }, rows)) : null);
}
