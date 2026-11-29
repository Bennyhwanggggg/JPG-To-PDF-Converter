/* OpenPDF Offline + Instant-Sync Service Worker (Build Injects Hashed Precache Manifest) */
const CACHE_NAME = 'openpdf-v3.3-dev';
const BASE_PATH = '/';
const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/og-openpdf.svg',
  '/llms.txt',
];

const IMMUTABLE_ASSET_EXT_RE = /\.(?:png|svg|ico|webp|jpg|jpeg|gif|woff2?|ttf|wasm)$/i;
const NAV_TIMEOUT_MS = 3000;

function isViteDevRequest(url) {
  return (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/@id/') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('import') ||
    url.searchParams.has('direct')
  );
}

function normalizeRoutePath(pathname, basePath) {
  let clean = pathname || basePath;
  if (clean.endsWith('/index.html')) {
    clean = clean.slice(0, -'index.html'.length);
  }
  if (!clean.startsWith('/')) {
    clean = '/' + clean;
  }
  if (clean !== basePath && !clean.endsWith('/') && !/\.[a-z0-9]+$/i.test(clean)) {
    clean += '/';
  }
  return clean;
}

function fetchFreshNavigationWithTimeout(urlString, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(urlString, {
    cache: 'no-cache',
    credentials: 'same-origin',
    signal: controller.signal,
  }).finally(() => clearTimeout(timer));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE_URLS);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;
  if (isViteDevRequest(url)) return;

  const assetsPrefix = `${BASE_PATH}assets/`;
  const isImmutableAsset =
    url.pathname.startsWith(assetsPrefix) || IMMUTABLE_ASSET_EXT_RE.test(url.pathname);

  // 1. HTML Navigations: Network-First with `{ cache: 'no-cache' }` + Offline Precached Route / App-Shell Fallback
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const canonicalRoute = normalizeRoutePath(url.pathname, BASE_PATH);
        try {
          const netResp = await fetchFreshNavigationWithTimeout(request.url, NAV_TIMEOUT_MS);
          if (netResp && netResp.status === 200 && netResp.type === 'basic') {
            await cache.put(canonicalRoute, netResp.clone());
            return netResp;
          }
        } catch {
          // Offline or timed out — serve precached route or app shell below
        }

        const cachedRoute =
          (await cache.match(canonicalRoute)) ||
          (await cache.match(url.pathname)) ||
          (await cache.match(request, { ignoreSearch: true })) ||
          (await cache.match(`${canonicalRoute}index.html`)) ||
          (await cache.match(BASE_PATH)) ||
          (await cache.match(`${BASE_PATH}index.html`)) ||
          (await cache.match(`${BASE_PATH}404.html`));

        if (cachedRoute) {
          return cachedRoute;
        }
        return Response.error();
      })(),
    );
    return;
  }

  // 2. Immutable Hashed Bundles (`assets/**`, `pdf.worker*.mjs`) & Brand Icons: Cache-First
  if (isImmutableAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached =
          (await cache.match(url.pathname)) ||
          (await cache.match(request, { ignoreSearch: true }));
        if (cached) {
          return cached;
        }
        const netResp = await fetch(request);
        if (netResp && netResp.status === 200 && netResp.type === 'basic') {
          await cache.put(url.pathname, netResp.clone());
        }
        return netResp;
      })(),
    );
    return;
  }

  // 3. Static Metadata (`manifest.webmanifest`, `llms.txt`, `sitemap.xml`, `.md`): Stale-While-Revalidate
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached =
        (await cache.match(url.pathname)) ||
        (await cache.match(request, { ignoreSearch: true }));

      const revalidatePromise = fetch(request.url, {
        cache: 'no-cache',
        credentials: 'same-origin',
      })
        .then(async (netResp) => {
          if (netResp && netResp.status === 200 && netResp.type === 'basic') {
            await cache.put(url.pathname, netResp.clone());
          }
          return netResp;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(revalidatePromise);
        return cached;
      }

      const fresh = await revalidatePromise;
      return fresh || Response.error();
    })(),
  );
});
