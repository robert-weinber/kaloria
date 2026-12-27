// Közös nézetelemek.
import { h } from '../util.js';
import { icon } from '../icons.js';
import { toast } from '../ui.js';
import * as sync from '../sync.js';
import { state } from '../app.js';

export function topbar(title, ...right) {
  return h('header', { class: 'topbar' }, h('h1', {}, title), ...right, syncBadge());
}

export function syncBadge() {
  const st = sync.getState();
  if (st.status === 'off') return null;
  const b = h('button', {
    class: 'icon-btn sync-badge', 'data-status': st.status, 'aria-label': 'Szinkronizálás most', title: st.error || '',
    onclick: async () => {
      if (sync.getState().status === 'auth') { googleLogin(); return; }
      await sync.syncNow();
      const s2 = sync.getState();
      if (s2.status === 'auth') { toast('A Google-bejelentkezés lejárt.', { action: { label: 'Bejelentkezés', fn: googleLogin } }); return; }
      toast(s2.status === 'ok' ? 'Szinkronizálva' : (s2.error || 'Nincs kapcsolat'));
    },
  }, icon('sync'), h('span', { class: 'dot' }));
  const off = sync.onState(s => {
    if (!b.isConnected) { off(); return; }
    b.dataset.status = s.status;
    b.title = s.error || '';
  });
  return b;
}

/** Google-bejelentkezés; visszatérés után ugyanott folytatódik az app. */
export function googleLogin() {
  try { sync.googleLogin({ view: state.view, date: state.date }); } catch (e) { toast(e.message); }
}

export function fab(label, onclick) {
  return h('button', { class: 'fab', 'aria-label': label, onclick }, icon('plus'));
}

export function itemRow({ name, sub, right, badge, onclick }) {
  return h('button', { class: 'item', type: 'button', onclick },
    h('div', { class: 'grow' },
      h('div', { class: 'name' }, name, badge ? [' ', h('span', { class: 'badge accent' }, badge)] : null),
      sub ? h('div', { class: 'sub' }, sub) : null),
    right != null ? h('div', { class: 'right' }, right) : null);
}

export const listTitle = t => h('div', { class: 'list-title' }, t);

/** „F 12 · Sz 30 · Zs 5” rövid makró-felirat. */
export function macroText(n, d = 0) {
  const f = v => new Intl.NumberFormat('hu-HU', { maximumFractionDigits: d }).format(v || 0);
  return `F ${f(n.protein)} · Sz ${f(n.carbs)} · Zs ${f(n.fat)}`;
}
