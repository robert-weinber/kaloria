// Service worker: offline működés. A fájlokat a gyorsítótárból adja, és a háttérben frissíti
// (stale-while-revalidate), így egy új verzió a következő megnyitáskor jelenik meg.
const CACHE = 'kaloria-v4';
const ASSETS = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/charts.js',
  'js/config.js',
  'js/db.js',
  'js/gdrive.js',
  'js/github.js',
  'js/icons.js',
  'js/merge.js',
  'js/model.js',
  'js/nutrition.js',
  'js/off.js',
  'js/scanner.js',
  'js/seed.js',
  'js/sync.js',
  'js/ui.js',
  'js/util.js',
  'js/views/add.js',
  'js/views/amount.js',
  'js/views/common.js',
  'js/views/foods.js',
  'js/views/history.js',
  'js/views/recipes.js',
  'js/views/settings.js',
  'js/views/today.js',
  'js/views/weight.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // API-hívások mindig a hálózatra mennek
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true }) ||
      (req.mode === 'navigate' ? await cache.match('index.html') : undefined);
    // no-cache: a böngésző HTTP-gyorsítótárát (GitHub Pages: 10 perc) megkerüljük, mindig ellenőrzünk.
    const net = fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => cached);
    if (cached) { e.waitUntil(net); return cached; }
    return net;
  }));
});
