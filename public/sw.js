/*
 * Cozy City's service worker: makes return visits open instantly and keeps a
 * neighbourhood you've visited working offline.
 *
 * - The page: network first (so new versions arrive), the cached copy when offline.
 * - Built files (/assets/, hashed names): cache first; they never change.
 * - Map tiles, style, fonts and sprites from OpenFreeMap, and the web font:
 *   served from the cache straight away and refreshed in the background,
 *   keeping only the most recent few hundred.
 * - Weather is never cached (it should be live, and the app copes without it).
 */
const VERSION = 'v1';
const SHELL = `cozy-shell-${VERSION}`;
const ASSETS = `cozy-assets-${VERSION}`;
const MAP = `cozy-map-${VERSION}`;
const KEEP = new Set([SHELL, ASSETS, MAP]);
const LIMITS = { [ASSETS]: 40, [MAP]: 600 };

const scope = new URL(self.registration.scope);
const isMap = (url) => url.hostname === 'tiles.openfreemap.org' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
const isAsset = (url) => url.origin === scope.origin && url.pathname.startsWith(`${scope.pathname}assets/`);
const isOwn = (url) => url.origin === scope.origin && url.pathname.startsWith(scope.pathname);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // The page and the built files it names, so even the first visit can come back offline.
      const cache = await caches.open(SHELL);
      const res = await fetch(scope.href, { cache: 'reload' });
      if (res.ok) {
        await cache.put(scope.href, res.clone());
        const html = await res.text();
        const files = [...html.matchAll(/(?:src|href)="([^"]+\/assets\/[^"]+)"/g)].map((m) => new URL(m[1], scope).href);
        const assets = await caches.open(ASSETS);
        await Promise.all(files.map((f) => assets.add(f).catch(() => undefined)));
        for (const f of ['manifest.webmanifest', 'icon.svg', 'icon-192.png']) await cache.add(new URL(f, scope).href).catch(() => undefined);
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('cozy-') && !KEEP.has(name)) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

/** Keep a cache to its most recent `limit` entries (oldest first out). */
async function trim(name) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  const extra = keys.length - LIMITS[name];
  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}

const trimming = new Map();
const trimSoon = (name) => {
  if (trimming.has(name)) return;
  trimming.set(
    name,
    setTimeout(() => {
      trimming.delete(name);
      trim(name).catch(() => undefined);
    }, 5000),
  );
};

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  const network = fetch(request).then(async (res) => {
    if (res.ok) await cache.put(scope.href, res.clone());
    return res;
  });
  // On a slow connection, don't keep people waiting: the cached page after a few seconds.
  const slow = new Promise((resolve) => setTimeout(resolve, 4000)).then(() => cache.match(scope.href));
  try {
    return (await Promise.race([network, slow])) ?? (await network);
  } catch {
    return (await cache.match(scope.href, { ignoreVary: true })) ?? Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone());
    trimSoon(ASSETS);
  }
  return res;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(MAP);
  const hit = await cache.match(event.request, { ignoreVary: true });
  const refresh = fetch(event.request)
    .then(async (res) => {
      if (res.ok) {
        await cache.put(event.request, res.clone());
        trimSoon(MAP);
      }
      return res;
    })
    .catch(() => null);
  if (hit) {
    event.waitUntil(refresh);
    return hit;
  }
  return (await refresh) ?? Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && isOwn(url)) event.respondWith(networkFirst(request));
  else if (isAsset(url)) event.respondWith(cacheFirst(request));
  else if (isMap(url)) event.respondWith(staleWhileRevalidate(event));
  else if (isOwn(url) && /\.(png|svg|webmanifest)$/.test(url.pathname)) event.respondWith(cacheFirst(request));
  // Everything else (weather) goes straight to the network.
});

// The page tells us what it already loaded before we were in charge, so a first visit is kept too.
self.addEventListener('message', (event) => {
  const urls = event.data?.warm;
  if (!Array.isArray(urls)) return;
  event.waitUntil(
    (async () => {
      const map = await caches.open(MAP);
      const assets = await caches.open(ASSETS);
      for (const u of urls.slice(0, 400)) {
        try {
          const url = new URL(u);
          const cache = isMap(url) ? map : isAsset(url) ? assets : null;
          if (!cache || (await cache.match(u))) continue;
          const res = await fetch(u);
          if (res.ok) await cache.put(u, res);
        } catch {
          /* skip it */
        }
      }
      await trim(MAP);
    })(),
  );
});
