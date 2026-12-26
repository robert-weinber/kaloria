// Egyszerű SVG grafikonok külső könyvtár nélkül: napi oszlopdiagram céllal, testsúly vonaldiagram.
// Koppintásra/ráhúzásra az érték a grafikon alatt jelenik meg.
import { h } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, text) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) el.setAttribute(k, attrs[k]);
  if (text != null) el.textContent = text;
  return el;
}
function niceStep(range, target = 4) {
  const raw = range / target;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}
const W = 360;

/** data: [{ label, value, tip, over }] — egy adatsor, opcionális célvonallal. */
export function barChart({ data, goal = 0, height = 170, goalLabel = 'cél', emptyTip = '' }) {
  const H = height, L = 38, R = 6, T = 10, B = 22;
  const pw = W - L - R, ph = H - T - B;
  const max = Math.max(goal * 1.15, ...data.map(d => d.value), 1);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const y = v => T + ph - (v / top) * ph;
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img' });
  for (let v = 0; v <= top + 0.001; v += step) {
    svg.append(s('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }));
    svg.append(s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, new Intl.NumberFormat('hu-HU').format(v)));
  }
  const n = data.length;
  const slot = pw / n;
  const gap = Math.min(4, Math.max(2, slot * 0.2));
  const bw = Math.max(1, slot - gap);
  const tip = h('div', { class: 'chart-tip' }, emptyTip);
  const labelEvery = n <= 8 ? 1 : n <= 16 ? 2 : Math.ceil(n / 6);
  const hl = s('rect', { x: 0, y: T, width: slot, height: ph, fill: 'currentColor', opacity: 0, rx: 4 });
  svg.append(hl);
  data.forEach((d, i) => {
    const x = L + i * slot + gap / 2;
    if (d.value > 0) {
      const yy = y(d.value), hh = T + ph - yy, r = Math.min(4, bw / 2, hh);
      svg.append(s('path', {
        class: 'bar' + (d.over ? ' over' : ''),
        d: `M${x},${T + ph}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + bw - r}Q${x + bw},${yy} ${x + bw},${yy + r}V${T + ph}Z`,
      }));
    }
    if (i % labelEvery === 0 || n <= 8) svg.append(s('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' }, d.label));
  });
  if (goal > 0) {
    svg.append(s('line', { class: 'goal', x1: L, x2: W - R, y1: y(goal), y2: y(goal) }));
    svg.append(s('text', { x: W - R, y: y(goal) - 4, 'text-anchor': 'end' }, goalLabel));
  }
  // Nagy, oszlopnál szélesebb érintési felületek.
  data.forEach((d, i) => {
    const hit = s('rect', { class: 'hit', x: L + i * slot, y: T, width: slot, height: ph + B });
    const show = () => {
      tip.innerHTML = '';
      tip.append(d.tip);
      hl.setAttribute('x', L + i * slot);
      hl.setAttribute('opacity', 0.06);
    };
    hit.addEventListener('pointerenter', show);
    hit.addEventListener('pointerdown', show);
    svg.append(hit);
  });
  svg.setAttribute('aria-label', data.map(d => d.label + ': ' + Math.round(d.value)).join(', '));
  return h('div', {}, svg, tip);
}

/** points: [{ t (ms), v, tip }] időrendben — testsúly vonal, ráhúzásra szálkereszt. */
export function lineChart({ points, height = 170, unit = 'kg', emptyTip = '' }) {
  const H = height, L = 38, R = 8, T = 12, B = 22;
  const pw = W - L - R, ph = H - T - B;
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img' });
  const tip = h('div', { class: 'chart-tip' }, emptyTip);
  if (!points.length) return h('div', {}, svg, tip);
  const vs = points.map(p => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
  const step = niceStep(hi - lo, 4);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const x = t => L + (t1 === t0 ? pw / 2 : ((t - t0) / (t1 - t0)) * pw);
  const y = v => T + ph - ((v - lo) / (hi - lo)) * ph;
  const nf = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 1 });
  for (let v = lo; v <= hi + 1e-9; v += step) {
    svg.append(s('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }));
    svg.append(s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, nf.format(v)));
  }
  const df = new Intl.DateTimeFormat('hu-HU', { month: 'short', day: 'numeric' });
  const ticks = points.length === 1 ? [t0] : [t0, (t0 + t1) / 2, t1];
  ticks.forEach((t, i) => svg.append(s('text', { x: x(t), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle' }, df.format(new Date(t)))));
  svg.append(s('path', { class: 'line', d: points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('') }));
  if (points.length <= 60) for (const p of points) svg.append(s('circle', { class: 'dot', cx: x(p.t), cy: y(p.v), r: 4 }));
  const cross = s('line', { class: 'grid', x1: 0, x2: 0, y1: T, y2: T + ph, opacity: 0, 'stroke-width': 1.5 });
  const mark = s('circle', { class: 'dot', r: 6, opacity: 0, cx: 0, cy: 0 });
  svg.append(cross, mark);
  const hit = s('rect', { class: 'hit', x: L, y: 0, width: pw, height: H });
  const pick = e => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = points[0];
    for (const p of points) if (Math.abs(x(p.t) - px) < Math.abs(x(best.t) - px)) best = p;
    cross.setAttribute('x1', x(best.t)); cross.setAttribute('x2', x(best.t)); cross.setAttribute('opacity', 1);
    mark.setAttribute('cx', x(best.t)); mark.setAttribute('cy', y(best.v)); mark.setAttribute('opacity', 1);
    tip.innerHTML = '';
    tip.append(best.tip);
  };
  hit.addEventListener('pointermove', pick);
  hit.addEventListener('pointerdown', pick);
  svg.append(hit);
  svg.setAttribute('aria-label', `Testsúly ${points.length} mérés, ${nf.format(points[0].v)}–${nf.format(points[points.length - 1].v)} ${unit}`);
  return h('div', {}, svg, tip);
}
