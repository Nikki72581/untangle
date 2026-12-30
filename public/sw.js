/* Untangle service worker: makes the game load and play offline.
 * (Same approach as Sandfall's.)
 *
 * How updates work: the page itself is fetched from the network first, so a
 * new deploy shows up on the next launch whenever you're online. Everything
 * else (scripts, styles, icons, fonts) is served from the cache straight away
 * and quietly refreshed in the background.
 *
 * Vite gives every built script and stylesheet a content hash in its file
 * name, so a new page always asks for new files and can never run with an
 * old cached script. On install we read index.html to find those files and
 * cache them up front, so the very first launch after installing works
 * offline too. Bump VERSION only to force a clean cache.
 */
const VERSION = 'v6';
const CACHE = `untangle-${VERSION}`;
const CORE = [
  '/', '/fonts/ManropeVariable.ttf', '/manifest.webmanifest', '/favicon.svg', '/move-home.js?v=1', '/web-limit.js?v=2', '/web-limit.css?v=2', '/badges/app-store.svg', '/badges/google-play.png',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/icon-round-512.png', '/icons/icon.webp', '/icons/favicon.png', '/icons/games/cozy-hill.webp',
  '/art/garden/leaf.webp', '/art/garden/garden-bokeh.webp',
  '/icons/games/sandfall.webp', '/icons/games/pour.webp', '/icons/games/kindred.webp', '/icons/games/spheresweeper.webp',
  // The theme pictures in Settings.
  '/art/previews/classic-light.webp', '/art/previews/classic-dark.webp',
  '/art/previews/garden-light.webp', '/art/previews/garden-dark.webp',
  '/art/previews/candy-light.webp', '/art/previews/candy-dark.webp',
  '/art/previews/cabin-light.webp', '/art/previews/cabin-dark.webp',
  '/art/previews/winter-light.webp', '/art/previews/winter-dark.webp',
  '/art/previews/zen-light.webp', '/art/previews/zen-dark.webp',
  '/art/previews/neon-light.webp', '/art/previews/neon-dark.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    // Cache the hashed scripts and styles the current page uses.
    const html = await (await cache.match('/', { ignoreVary: true })).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await cache.addAll(assets);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('untangle-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !isFont) return;
  if (sameOrigin && url.pathname === '/app-region.json') return; // where the player is now (web-limit.js): never an old answer

  // The page: network first, fall back to the cached copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        if (fresh.ok) await cache.put('/', fresh.clone()).catch(() => {});
        return fresh;
      } catch {
        return (await caches.match('/', { ignoreVary: true })) || Response.error();
      }
    })());
    return;
  }

  // Everything else: answer from the cache, refresh it in the background.
  const cacheReady = caches.open(CACHE);
  // Keep the worker alive until the background cache write finishes.
  const cached = cacheReady.then((cache) => cache.match(req, { ignoreVary: true }));
  const refresh = fetch(req).then(async (res) => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      await cacheReady.then((cache) => cache.put(req, copy)).catch(() => {});
    }
    return res;
  }).catch(async () => (await cached) || Response.error());
  event.waitUntil(refresh.then(() => {}));
  event.respondWith(cached.then((res) => res || refresh));
});
