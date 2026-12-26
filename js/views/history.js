// Előzmények: napi kalória grafikon, átlagok, napok listája.
import * as db from '../db.js';
import { h, fmt, addDays, today, parseDate, dayLabel, yearDate } from '../util.js';
import { go, render } from '../app.js';
import { getSettings } from '../model.js';
import { sum } from '../nutrition.js';
import { barChart } from '../charts.js';
import { topbar, itemRow, macroText } from './common.js';

let range = 14;

function dayTotals() {
  const by = new Map();
  for (const e of db.list('entries')) {
    if (!by.has(e.date)) by.set(e.date, []);
    by.get(e.date).push(e.n);
  }
  const out = new Map();
  for (const [d, ns] of by) out.set(d, sum(ns));
  return out;
}

export function renderHistory() {
  const s = getSettings();
  const goal = s.goals.kcal;
  const totals = dayTotals();
  const t = today();
  const days = [];
  for (let i = range - 1; i >= 0; i--) days.push(addDays(t, -i));
  const logged = days.filter(d => totals.has(d) && totals.get(d).kcal > 0);
  const avg = logged.length ? sum(logged.map(d => totals.get(d))) : null;
  const div = x => (avg ? x / logged.length : 0);
  const df = new Intl.DateTimeFormat('hu-HU', range <= 7 ? { weekday: 'short' } : { day: 'numeric' });

  const chart = barChart({
    goal,
    data: days.map(d => {
      const v = totals.get(d)?.kcal || 0;
      return {
        label: df.format(parseDate(d)),
        value: v,
        over: v > goal * 1.05,
        tip: h('span', {}, `${dayLabel(d)}: `, h('b', {}, v ? `${fmt(v)} kcal` : 'nincs adat'), v ? ` (cél ${fmt(goal)})` : ''),
      };
    }),
    emptyTip: 'Koppints egy oszlopra a részletekért.',
  });

  const seg = h('div', { class: 'seg', role: 'group' }, [7, 14, 30, 90].map(n =>
    h('button', { 'aria-pressed': String(range === n), onclick: () => { range = n; render(true); } }, `${n} nap`)));

  const inGoal = logged.filter(d => Math.abs(totals.get(d).kcal - goal) <= goal * 0.1).length;
  const stats = h('div', { class: 'stats' },
    h('div', {}, h('b', { class: 'num' }, avg ? fmt(div(avg.kcal)) : '–'), h('span', {}, 'átlag kcal/nap')),
    h('div', {}, h('b', { class: 'num' }, `${logged.length}/${range}`), h('span', {}, 'naplózott nap')),
    h('div', {}, h('b', { class: 'num' }, logged.length ? inGoal : '–'), h('span', {}, 'nap a cél ±10%-án')));

  const dayRows = [...days].reverse().filter(d => totals.has(d)).map(d => {
    const n = totals.get(d);
    const diff = n.kcal - goal;
    return itemRow({
      name: `${dayLabel(d)} · ${yearDate(d)}`,
      sub: macroText(n),
      right: [h('b', {}, `${fmt(n.kcal)} kcal`), h('br'), h('small', { class: diff > goal * 0.05 ? 'danger-text' : 'muted' }, `${diff > 0 ? '+' : ''}${fmt(diff)}`)],
      onclick: () => go('today', { date: d }),
    });
  });

  return h('div', {},
    topbar('Előzmények'),
    seg,
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Napi kalória'), h('span', { class: 'small muted' }, `szaggatott vonal: cél (${fmt(goal)} kcal)`)), chart),
    h('section', { class: 'card' }, stats,
      avg ? h('p', { class: 'hint center', style: 'margin-top:10px' }, `Átlag makrók: ${macroText({ protein: div(avg.protein), carbs: div(avg.carbs), fat: div(avg.fat) })} g`) : null),
    h('section', { class: 'card', style: 'padding:0 6px' },
      h('div', { class: 'list list-in-card' }, dayRows.length ? dayRows : h('p', { class: 'empty' }, 'Ebben az időszakban még nincs naplózott nap.'))));
}
