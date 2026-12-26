// Napi napló: összesítő (maradék kalória, makrók) és az 5 étkezés.
import { h, fmt, dayLabel, longDate, addDays, today } from '../util.js';
import { icon } from '../icons.js';
import { state, render } from '../app.js';
import { getSettings, entriesFor, totalsOf } from '../model.js';
import { MACROS } from '../nutrition.js';
import { openPicker } from './add.js';
import { openEntry } from './amount.js';
import { syncBadge, fab, macroText } from './common.js';

function ring(eaten, goal) {
  const r = 54, C = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.min(1, eaten / goal) : 0;
  const remain = Math.round(goal - eaten);
  const over = remain < 0;
  const el = h('div', { class: 'ring' + (over ? ' over' : ''), role: 'img', 'aria-label': over ? `${fmt(-remain)} kcal túllépés` : `${fmt(remain)} kcal maradt` });
  el.innerHTML = `<svg viewBox="0 0 128 128" aria-hidden="true"><circle class="track" cx="64" cy="64" r="${r}" fill="none" stroke-width="12"/>` +
    `<circle class="bar" cx="64" cy="64" r="${r}" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (over ? 1 : pct))}"/></svg>`;
  el.append(h('div', { class: 'label' }, h('span', { class: 'big num' }, fmt(Math.abs(remain))), h('span', { class: 'lbl' }, over ? 'kcal túllépés' : 'kcal maradt')));
  return el;
}

function macroRow(label, value, goal, color) {
  const pct = goal > 0 ? (value / goal) * 100 : 0;
  return h('div', { class: 'macro' },
    h('div', { class: 'top' }, h('b', {}, label), h('span', { class: 'num' }, `${fmt(value)} / ${fmt(goal)} g`)),
    h('div', { class: 'meter' + (pct > 110 ? ' over' : ''), style: `--c:${color}` }, h('span', { style: `width:${Math.min(100, pct)}%` })));
}

export function renderToday() {
  const s = getSettings();
  const date = state.date;
  const entries = entriesFor(date);
  const tot = totalsOf(entries);
  const setDate = d => { state.date = d; render(true); };

  const dateInput = h('input', {
    type: 'date', value: date, 'aria-hidden': 'true', tabindex: '-1',
    style: 'position:absolute;opacity:0;pointer-events:none;width:1px;height:1px',
    onchange: e => e.target.value && setDate(e.target.value),
  });
  const top = h('header', { class: 'topbar' },
    h('button', { class: 'icon-btn', 'aria-label': 'Előző nap', onclick: () => setDate(addDays(date, -1)) }, icon('left')),
    h('button', { class: 'date-title', 'aria-label': 'Dátum választása', onclick: () => { try { dateInput.showPicker(); } catch { dateInput.focus(); } } },
      dayLabel(date), h('small', {}, longDate(date))),
    dateInput,
    h('button', { class: 'icon-btn', 'aria-label': 'Következő nap', onclick: () => setDate(addDays(date, 1)) }, icon('right')),
    date !== today() ? h('button', { class: 'btn sm', onclick: () => setDate(today()) }, 'Ma') : null,
    syncBadge());

  const summary = h('section', { class: 'card' },
    h('div', { class: 'summary' },
      ring(tot.kcal, s.goals.kcal),
      h('div', { class: 'macros' }, MACROS.map(m => macroRow(m.label, tot[m.key], s.goals[m.key], m.color)))),
    h('div', { class: 'eaten-line num' },
      `Bevitt: ${fmt(tot.kcal)} / ${fmt(s.goals.kcal)} kcal · Rost ${fmt(tot.fiber)} g · Cukor ${fmt(tot.sugar)} g · Só ${fmt(tot.salt, 1)} g`));

  const meals = s.meals.map((name, i) => {
    const es = entries.filter(e => e.meal === i);
    const kcal = es.reduce((a, e) => a + (e.n.kcal || 0), 0);
    return h('section', { class: 'card meal' },
      h('div', { class: 'meal-head' },
        h('h2', {}, name),
        es.length ? h('span', { class: 'kcal num' }, `${fmt(kcal)} kcal`) : null,
        h('button', { class: 'meal-add', 'aria-label': `Hozzáadás: ${name}`, onclick: () => openPicker({ date, meal: i }) }, icon('plus'))),
      es.length ? h('div', { class: 'entries' }, es.map(e =>
        h('button', { class: 'entry', onclick: () => openEntry(e) },
          h('div', { class: 'grow' }, h('div', { class: 'name' }, e.name), h('div', { class: 'sub' }, `${e.label} · ${macroText(e.n)}`)),
          h('div', { class: 'kcal' }, `${fmt(e.n.kcal)} kcal`)))) : null);
  });

  const wrap = h('div', { class: 'today' }, top, summary, meals, fab('Étel hozzáadása', () => openPicker({ date })));
  // Vízszintes húzással napot lehet váltani.
  let sx = 0, sy = 0;
  wrap.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  wrap.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 80 && Math.abs(dy) < 50) setDate(addDays(date, dx < 0 ? 1 : -1));
  }, { passive: true });
  return wrap;
}
