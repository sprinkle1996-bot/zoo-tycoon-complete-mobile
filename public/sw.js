const CACHE_NAME = 'ztcc-mobile-v24';
// The music is large and rarely changes, so it outlives updates. Rename this when a piece is re-recorded.
const MUSIC_CACHE = 'ztcc-music-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/home-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== MUSIC_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The game asking whether there is a newer release
  if (url.searchParams.has('now')) return;

  // Each piece is fetched the first time it plays, then kept
  if (url.pathname.endsWith('.mp3')) {
    event.respondWith(
      caches.open(MUSIC_CACHE).then((cache) =>
        cache.match(req).then(
          (saved) =>
            saved ||
            fetch(req).then((response) => {
              if (response.status === 200) cache.put(req, response.clone());
              return response;
            }),
        ),
      ),
    );
    return;
  }

  // Page itself: newest build first, saved copy when offline. Otherwise updates show up one visit late.
  if (req.mode === 'navigate') {
    event.respondWith(
      // Ask the server itself: the browser may hold on to a page for ten minutes
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // Stale-while-revalidate for fast offline-ready mobile startup
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
