// Alulról felcsúszó lapok (sheet), megerősítés, értesítés (toast).
// Az Android „vissza” gomb a legfelső lapot zárja be.
import { h, setKids } from './util.js';
import { icon } from './icons.js';

const stack = [];
let pendingBack = false;

export function openSheet({ title = '', body = [], footer = [], full = false, onClose } = {}) {
  const titleEl = h('h2', {}, title);
  const bodyEl = h('div', { class: 'sheet-body' }, body);
  const footEl = h('div', { class: 'sheet-foot' }, footer);
  if (!footer || (Array.isArray(footer) && !footer.length)) footEl.hidden = true;
  const panel = h('div', { class: 'sheet' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'sheet-head' },
      h('div', { class: 'grabber' }),
      titleEl,
      h('button', { class: 'icon-btn', 'aria-label': 'Bezárás', onclick: () => s.close() }, icon('x'))),
    bodyEl, footEl);
  const wrap = h('div', { class: 'sheet-wrap' }, h('div', { class: 'backdrop', onclick: () => s.close() }), panel);
  document.getElementById('sheets').append(wrap);
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));

  const s = {
    el: panel, body: bodyEl, foot: footEl,
    get isOpen() { return stack.includes(s); },
    setTitle(t) { titleEl.textContent = t; },
    setBody(...n) { setKids(bodyEl, ...n); },
    setFooter(...n) { const k = n.flat().filter(Boolean); footEl.replaceChildren(...k); footEl.hidden = !k.length; },
    close() { closeSheet(s); },
    destroy() {
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), 250);
      try { onClose?.(); } catch (e) { console.error(e); }
    },
  };
  if (!stack.length && !pendingBack) history.pushState({ sheet: true }, '');
  stack.push(s);
  document.body.classList.add('sheet-open');
  return s;
}

export function closeSheet(s) {
  const i = stack.indexOf(s);
  if (i < 0) return;
  const removed = stack.splice(i);
  removed.reverse().forEach(x => x.destroy());
  if (!stack.length) {
    document.body.classList.remove('sheet-open');
    if (!pendingBack) { pendingBack = true; history.back(); }
  }
}

window.addEventListener('popstate', () => {
  if (pendingBack) {
    pendingBack = false;
    if (stack.length) history.pushState({ sheet: true }, '');
    return;
  }
  const top = stack.pop();
  if (!top) return;
  top.destroy();
  if (stack.length) history.pushState({ sheet: true }, '');
  else document.body.classList.remove('sheet-open');
});
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close();
});

export function confirmSheet({ title = 'Biztos?', message = '', ok = 'OK', cancel = 'Mégse', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    const s = openSheet({
      title,
      body: message ? [h('p', {}, message)] : [],
      footer: [h('div', { class: 'btns' },
        h('button', { class: 'btn', onclick: () => { finish(false); s.close(); } }, cancel),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { finish(true); s.close(); } }, ok))],
      onClose: () => finish(false),
    });
  });
}

let toastTimer;
export function toast(msg, { action, ms = 2600 } = {}) {
  const el = document.getElementById('toast');
  setKids(el, h('span', {}, msg),
    action ? h('button', { onclick: () => { el.classList.remove('show'); action.fn(); } }, action.label) : null);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? ms + 2000 : ms);
}

/** Választógomb-sor (chipek). */
export function chips(options, value, onChange) {
  const wrap = h('div', { class: 'chips', role: 'group' });
  const draw = v => {
    wrap.replaceChildren(...options.map(o => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(o.value === v),
      onclick: () => { draw(o.value); onChange(o.value); },
    }, o.label)));
  };
  draw(value);
  return wrap;
}

/** Címkézett mező. */
export function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('p', { class: 'hint' }, hint) : null);
}
export function numInput(value, attrs = {}) {
  return h('input', { class: 'input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: value ?? '', ...attrs });
}

/** Egysoros szövegbekérés lapon. Mégse → null. */
export function promptSheet({ title, label, value = '', ok = 'Mentés' }) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    const input = h('input', { class: 'input', value, enterkeyhint: 'done', onkeydown: e => { if (e.key === 'Enter') submit(); } });
    const submit = () => { const v = input.value.trim(); if (!v) return; finish(v); s.close(); };
    const s = openSheet({
      title, body: [field(label, input)],
      footer: [h('button', { class: 'btn primary block', onclick: submit }, ok)],
      onClose: () => finish(null),
    });
    setTimeout(() => input.focus(), 250);
  });
}
