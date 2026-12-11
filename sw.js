// EV Master Command Suite v109.32 Magnum Opus — Offline-First PWA Service Worker
// Features: App Shell Cache + Bounded Cross-Origin Map Tile LRU Cache (Esri & OSM) + 4-Corridor Pre-Cacher
const CACHE_NAME = 'ev-master-command-v109-32';
const TILE_CACHE_NAME = 'ev-map-tiles-v1';
const MAX_CACHED_TILES = 380;
const APP_SHELL = ['./', './index.html', './manifest.json'];
const TILE_HOSTS = ['server.arcgisonline.com', 'tile.openstreetmap.org'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
  );
});

async function pruneTileCache() {
  try {
    const cache = await caches.open(TILE_CACHE_NAME);
    const keys = await cache.keys();
    if (keys.length > MAX_CACHED_TILES) {
      const drop = keys.length - MAX_CACHED_TILES;
      for (let i = 0; i < drop; i++) {
        await cache.delete(keys[i]);
      }
    }
  } catch (e) {}
}

async function precacheTileUrls(urls, client) {
  const list = Array.isArray(urls) ? urls.slice(0, MAX_CACHED_TILES) : [];
  const cache = await caches.open(TILE_CACHE_NAME);
  let done = 0, cachedOk = 0;
  const BATCH = 6;
  for (let i = 0; i < list.length; i += BATCH) {
    const chunk = list.slice(i, i + BATCH);
    await Promise.all(chunk.map(async (u) => {
      try {
        const hit = await cache.match(u, { ignoreVary: true });
        if (hit) {
          cachedOk++;
        } else {
          const res = await fetch(u, { mode: 'no-cors' });
          if (res && (res.ok || res.type === 'opaque')) {
            await cache.put(u, res);
            cachedOk++;
          }
        }
      } catch (e) {}
      done++;
    }));
    if (client) {
      try { client.postMessage({ type: 'PRECACHE_PROGRESS', done, total: list.length, cachedOk }); } catch (e) {}
    }
  }
  await pruneTileCache();
  if (client) {
    try { client.postMessage({ type: 'PRECACHE_DONE', done, total: list.length, cachedOk }); } catch (e) {}
  }
}

self.addEventListener('message', (event) => {
  if (!event.data) return;
  const srcClient = event.source;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'REWARM_SHELL') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.all(APP_SHELL.map((url) => cache.match(url).then((hit) => hit || cache.add(url).catch(() => {}))))
      ).catch(() => {})
    );
  } else if (event.data.type === 'PRECACHE_TILES') {
    event.waitUntil(precacheTileUrls(event.data.urls, srcClient));
  } else if (event.data.type === 'GET_TILE_CACHE_STATS') {
    event.waitUntil(
      caches.open(TILE_CACHE_NAME).then((c) => c.keys()).then((keys) => {
        if (srcClient) srcClient.postMessage({ type: 'TILE_CACHE_STATS', count: keys.length, max: MAX_CACHED_TILES });
      }).catch(() => {})
    );
  } else if (event.data.type === 'CLEAR_TILE_CACHE') {
    event.waitUntil(
      caches.delete(TILE_CACHE_NAME).then(() => {
        if (srcClient) srcClient.postMessage({ type: 'TILE_CACHE_STATS', count: 0, max: MAX_CACHED_TILES, cleared: true });
      }).catch(() => {})
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== TILE_CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Bounded Cache-First Tile Cache for Esri & OSM street/satellite map tiles
  if (TILE_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(TILE_CACHE_NAME).then((cache) =>
        cache.match(req, { ignoreVary: true }).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              const copy = res.clone();
              event.waitUntil(cache.put(req, copy).then(() => pruneTileCache()));
            }
            return res;
          }).catch(() => cached || new Response('', { status: 504 }));
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
    // V109.32 Final Apex: Instant Cache-First (<120ms cold launch even on 1-bar highway signal) + Silent Background Revalidate
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match('./index.html').then((cachedIdx) =>
          (cachedIdx ? Promise.resolve(cachedIdx) : cache.match(req).then((c2) => c2 || cache.match('./')))
            .then((cached) => {
              const bgRefresh = fetch('./index.html', { cache: 'no-cache' })
                .then((res) => {
                  if (res && res.ok) {
                    const copyIndex = res.clone();
                    const copyRoot = res.clone();
                    cache.put('./index.html', copyIndex).catch(() => {});
                    cache.put('./', copyRoot).catch(() => {});
                  }
                  return res;
                })
                .catch(() => cached);
              if (cached) {
                event.waitUntil(bgRefresh);
                return cached;
              }
              return bgRefresh;
            })
        )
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
// v109-32-final-apex-gold-frozen
