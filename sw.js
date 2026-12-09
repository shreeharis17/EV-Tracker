// EV Master Command Suite v104.10 Magnum Opus — Offline-First PWA Service Worker
// Optimized for GitHub Pages subpaths & iOS/Android Standalone Home Screen Apps
const CACHE_NAME = 'ev-master-command-v104-10';
const APP_SHELL = ['./', './index.html', './manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL).catch(() => {});
    })
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'REWARM_SHELL') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.all(
          APP_SHELL.map((url) =>
            cache.match(url).then((hit) => hit || cache.add(url).catch(() => {}))
          )
        )
      ).catch(() => {})
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
    event.respondWith(
      fetch(req, { cache: 'reload' })
        .then((res) => {
          if (!res || !res.ok) {
            return caches.match('./index.html')
              .then((cached) => cached || caches.match(req) || caches.match('./') || res);
          }
          const copyIndex = res.clone();
          const copyRoot = res.clone();
          event.waitUntil(
            caches.open(CACHE_NAME).then((c) => Promise.all([
              c.put('./index.html', copyIndex),
              c.put('./', copyRoot)
            ]))
          );
          return res;
        })
        .catch(() =>
          caches.match('./index.html')
            .then((cached) => cached || caches.match(req) || caches.match('./'))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(req, copy)));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
// v104-10-magnum-opus-perfected-gold
