// Offline support: keeps the app and its data on the device after the first visit.
// Bump VERSION whenever app files change so phones pick up the new version.
const VERSION = 'hanzi-write-v67';
const APP = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'favicon.png', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'js/lexicon.js', 'js/generator.js', 'js/patterns.js', 'js/stores.js', 'js/explainer.js', 'js/ui.js', 'js/words.js', 'js/reading.js', 'js/grammar.js', 'js/today.js', 'js/app.js'];
const DATA = ['data/hanzi_index.json', 'data/words.json', 'data/topics.json', 'data/grammar.json', 'data/grammar_drills.json', 'data/components.json', 'data/hanzi_strokes.json'];

self.addEventListener('install', event => {
  // Fetch fresh copies (not the browser's HTTP cache) so a new version always gets new data.
  event.waitUntil(caches.open(VERSION)
    .then(cache => cache.addAll(APP.concat(DATA).map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'hanzi-fonts').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Fonts: use the saved copy, refresh it in the background.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(caches.open('hanzi-fonts').then(async cache => {
      const hit = await cache.match(req);
      const fresh = fetch(req).then(res => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || fresh;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // Data rarely changes: saved copy first. App code: network first so updates arrive, saved copy when offline.
  const dataFile = url.pathname.includes('/data/') || url.pathname.endsWith('.png');
  event.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (dataFile && hit && req.cache !== 'reload') return hit;   // a reload asks for a fresh copy
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      return hit || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
    }
  }));
});
