/* Scoped Service Worker for Aeri Store Owner Portal (/owner-portal) */
const CACHE_NAME = 'aeri-owner-shell-v4';
const SHELL_URLS = [
  '/owner-portal',
  '/admin.html',
  '/owner-manifest.webmanifest?v=4',
  '/owner-icon-192.png?v=3',
  '/owner-icon-512.png?v=3',
  '/owner-icon-maskable-512.png?v=3',
  '/owner-apple-touch-icon.png?v=3',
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
            .filter((key) => key.startsWith('aeri-owner-shell-') && key !== CACHE_NAME)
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

  // Never cache dynamic APIs, sitemap, or robots.txt
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sitemap.xml' ||
    url.pathname === '/robots.txt'
  ) {
    return;
  }

  // Owner Portal navigation requests: Network-first, fall back to cached shell offline
  if (request.mode === 'navigate' && url.pathname.startsWith('/owner-portal')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put('/owner-portal', copy))
              .catch(() => undefined);
            return response;
          }
          // If a trailing-slash or old cached start_url returns 404, serve /owner-portal directly
          if (response && response.status === 404) {
            return fetch('/owner-portal').catch(() => caches.match('/admin.html'));
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match('/owner-portal')) ||
            (await caches.match('/admin.html'));
          return (
            cached ||
            new Response(
              '<!doctype html><html><body style="font-family:sans-serif;padding:24px;text-align:center;"><h2>Aeri Owner is offline</h2><p>Reconnect to the internet once to refresh the app shell.</p></body></html>',
              { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            )
          );
        })
    );
    return;
  }

  // Static Owner App icons & manifest: stale-while-revalidate
  if (
    url.pathname === '/owner-manifest.webmanifest' ||
    url.pathname.startsWith('/owner-icon-') ||
    url.pathname === '/owner-apple-touch-icon.png' ||
    url.pathname.startsWith('/assets/')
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
