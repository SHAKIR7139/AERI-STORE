/* Service Worker for Aeri Store Customer Storefront (/) */
const CACHE_NAME = 'aeri-store-shell-v1';
const SHELL_URLS = [
  '/',
  '/store-manifest.webmanifest?v=1',
  '/store-icon-192.png?v=1',
  '/store-icon-512.png?v=1',
  '/store-icon-maskable-512.png?v=1',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          SHELL_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('aeri-store-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept Owner Portal, dynamic APIs, SSR product routes, or SEO files
  if (
    url.pathname.startsWith('/owner-portal') ||
    url.pathname === '/admin.html' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/product/') ||
    url.pathname === '/sitemap.xml' ||
    url.pathname === '/robots.txt'
  ) {
    return;
  }

  // Homepage navigation: network-first, fall back to cached shell when offline
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && !url.searchParams.has('product')) {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put('/', copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Static storefront icons & manifest: stale-while-revalidate
  if (
    url.pathname === '/store-manifest.webmanifest' ||
    url.pathname.startsWith('/store-icon-') ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/favicon.png' ||
    url.pathname === '/favicon-48x48.png'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, copy))
                .catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
