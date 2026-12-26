// Általános segédfüggvények (DOM, számok, dátumok).

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  appendKids(el, kids);
  return el;
}
function appendKids(el, kids) {
  for (const c of kids) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) appendKids(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}

const nf = [0, 1, 2].map(d => new Intl.NumberFormat('hu-HU', { maximumFractionDigits: d }));
/** Szám formázása magyarul (tizedesvessző, szóköz ezres elválasztó). */
export function fmt(n, d = 0) {
  const v = Number(n) || 0;
  const r = nf[d].format(v);
  return r === '-0' ? '0' : r;
}
/** Beírt szöveg számmá (vesszőt és pontot is elfogad). Érvénytelen → null. */
export function num(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  if (s == null) return null;
  const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : null;
}
/** Szám beviteli mezőbe (tizedesvesszővel). */
export function inVal(n) {
  if (n == null || n === '' || !Number.isFinite(Number(n))) return '';
  return String(Math.round(Number(n) * 100) / 100).replace('.', ',');
}

const pad = n => String(n).padStart(2, '0');
export function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const today = () => isoDate();
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}
const dfLong = new Intl.DateTimeFormat('hu-HU', { month: 'long', day: 'numeric', weekday: 'long' });
const dfShort = new Intl.DateTimeFormat('hu-HU', { month: 'short', day: 'numeric', weekday: 'short' });
const dfYear = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' });
export function dayLabel(s) {
  const t = today();
  if (s === t) return 'Ma';
  if (s === addDays(t, -1)) return 'Tegnap';
  if (s === addDays(t, 1)) return 'Holnap';
  return cap(dfShort.format(parseDate(s)));
}
export const longDate = s => cap(dfLong.format(parseDate(s)));
export const shortDate = s => dfShort.format(parseDate(s));
export const yearDate = s => dfYear.format(parseDate(s));
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/** Ékezet- és kisbetű-független kereséshez. */
export function norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function download(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Gyerekelemek cseréje (a null/false kimarad, a tömbök kilapulnak). */
export function setKids(el, ...kids) {
  el.textContent = '';
  appendKids(el, kids);
  return el;
}
