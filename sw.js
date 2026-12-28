/*
 * سفره — service worker for the website / thin Android shell.
 *
 * The site is the product: the backend and the catalogue live on the site and
 * the app simply loads it. This worker keeps the app shell, assets, photos and
 * the catalogue available after the first successful visit, so the site (and
 * the app that loads it) also opens without a network connection.
 */
const VERSION = 'sofreh-site-v1.26.0';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) =>
        Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sofreh-site-') && key !== VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.includes('/assets/') ||
    url.pathname.includes('/food-photos/') ||
    url.pathname.includes('/api/recipe-details/') ||
    url.pathname.endsWith('/api/catalog-index.json') ||
    url.pathname.endsWith('/api/catalog.json') ||
    /\.(?:css|js|png|jpe?g|webp|avif|svg|woff2?|json|webmanifest)$/i.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations: try the network, fall back to the cached app shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          if (response.ok) {
            caches.open(VERSION).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match('./index.html')
            .then((cached) => cached || caches.match('./'))
            .then((cached) => cached || Response.error()),
        ),
    );
    return;
  }

  // Catalogue (index and full) on a static host: network first, cache fallback.
  if (
    url.pathname.endsWith('/api/catalog-index.json') ||
    url.pathname.endsWith('/api/catalog.json')
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  if (!isStaticAsset(url)) return;

  // Static assets: serve from cache and refresh in the background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
