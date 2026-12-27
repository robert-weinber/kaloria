// Belépési pont: adatbázis, kezdőadatok, navigáció, szinkron, service worker.
import * as db from './db.js';
import { h, today } from './util.js';
import { icon } from './icons.js';
import { seedFoods } from './seed.js';
import * as sync from './sync.js';
import { handleOAuthReturn, driveUser } from './gdrive.js';
import { toast } from './ui.js';
import { renderToday } from './views/today.js';
import { renderHistory } from './views/history.js';
import { renderFoods } from './views/foods.js';
import { renderWeight } from './views/weight.js';
import { renderSettings } from './views/settings.js';

export const state = { view: 'today', date: today() };

const VIEWS = {
  today: { label: 'Napló', icon: 'today', render: renderToday },
  history: { label: 'Előzmények', icon: 'history', render: renderHistory },
  foods: { label: 'Ételek', icon: 'foods', render: renderFoods },
  weight: { label: 'Súly', icon: 'weight', render: renderWeight },
  settings: { label: 'Beállítások', icon: 'settings', render: renderSettings },
};

export function go(view, patch = {}) {
  Object.assign(state, { view }, patch);
  render(true);
  window.scrollTo(0, 0);
}

let dirty = false;
/** Újrarajzolás. Ha a nézetben épp gépel valaki, megvárja, amíg kilép a mezőből. */
export function render(force = false) {
  const root = document.getElementById('view');
  const a = document.activeElement;
  if (!force && a && root.contains(a) && a.matches('input, textarea, select')) { dirty = true; return; }
  dirty = false;
  const y = window.scrollY;
  root.replaceChildren(VIEWS[state.view].render());
  if (!force) window.scrollTo(0, y);
  drawNav();
}
document.addEventListener('focusout', () => {
  if (!dirty) return;
  setTimeout(() => {
    const a = document.activeElement;
    if (dirty && !(a && document.getElementById('view').contains(a) && a.matches('input, textarea, select'))) render();
  }, 60);
});

function drawNav() {
  const nav = document.getElementById('nav');
  if (!nav.childElementCount) {
    for (const [key, v] of Object.entries(VIEWS)) {
      nav.append(h('button', { 'data-view': key, onclick: () => go(key, key === 'today' && state.view === 'today' ? { date: today() } : {}) },
        icon(v.icon), h('span', {}, v.label)));
    }
  }
  for (const b of nav.children) {
    if (b.dataset.view === state.view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

async function seedIfNeeded() {
  if (localStorage.getItem('kaloria.seeded')) return;
  const existing = db.exportAll().foods.map(f => f.id);
  const have = new Set(existing);
  await db.putRaw('foods', seedFoods().filter(f => !have.has(f.id)));
  localStorage.setItem('kaloria.seeded', '1');
}

// Ha az app éjfélen át nyitva marad, a „mai nap” lépjen tovább.
let lastToday = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const t = today();
  if (t !== lastToday) {
    if (state.date === lastToday) state.date = t;
    lastToday = t;
    render();
  }
});

async function start() {
  const oauth = handleOAuthReturn();
  if (oauth?.returnState) Object.assign(state, oauth.returnState);
  try {
    await db.init();
  } catch (e) {
    document.getElementById('view').replaceChildren(h('div', { class: 'card' },
      h('h2', {}, 'Az adatbázis nem nyitható meg'),
      h('p', {}, 'Privát/inkognitó módban a böngésző tilthatja a helyi tárolást. Nyisd meg normál módban.'),
      h('p', { class: 'small muted' }, String(e))));
    return;
  }
  await seedIfNeeded();
  navigator.storage?.persist?.().catch(() => {});
  db.onChange(kind => {
    render();
    if (kind === 'local') sync.scheduleSync();
  });
  sync.initSync();
  render(true);
  if (oauth?.ok) {
    toast('Google Drive csatlakoztatva');
    driveUser().then(u => { if (u.emailAddress) { sync.updateConfig({ email: u.emailAddress }); render(); } }).catch(() => {});
  } else if (oauth?.error) {
    toast(oauth.error, { ms: 6000 });
  }

  // Service worker (offline működés). Fejlesztéskor (localhost) csak ?sw=1 esetén.
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && (!local || new URLSearchParams(location.search).has('sw'))) {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW:', e));
    // Ha egy új verzió átveszi az irányítást (és volt előző), felajánljuk az újratöltést.
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        toast('Új verzió érhető el', { action: { label: 'Frissítés', fn: () => location.reload() }, ms: 15000 });
      }, { once: true });
    }
  }
}
start();
