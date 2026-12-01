// Cache the application shell and versioned public shop photos.
const PHOTO_CACHE = 'printease-shop-photos-v1';
const MAX_PHOTOS = 32;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('printease-') && key !== CACHE && key !== PHOTO_CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

function isShopPhoto(request, url) {
  const publicOrigin = url.origin === self.location.origin ||
    (url.origin === FILE_SERVICE_ORIGIN && FIREBASE_HOSTING_ORIGINS.includes(self.location.origin));
  return publicOrigin && request.destination === 'image' &&
    /^\/api\/shop-media\/(?:nano|[a-f0-9-]{36})$/.test(url.pathname) &&
    /^\?v=[A-Za-z0-9_-]{1,128}$/.test(url.search);
}

async function shopPhoto(request) {
  const cache = await caches.open(PHOTO_CACHE).catch(() => null);
  const saved = await cache?.match(request);
  if (saved) return saved;
  const response = await fetch(request, { credentials: 'omit' });
  if (!response.ok || !['image/png', 'image/jpeg'].includes(response.headers.get('Content-Type'))) return response;
  if (cache) {
    try {
      await cache.put(request, response.clone());
      const entries = await cache.keys();
      await Promise.all(entries.slice(0, Math.max(0, entries.length - MAX_PHOTOS)).map(key => cache.delete(key)));
    } catch {
      // The photo still works online when browser storage is full.
    }
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isShopPhoto(request, url)) {
    event.respondWith(shopPhoto(request));
    return;
  }
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (url.origin !== self.location.origin || !ASSETS.includes(path)) return;
  event.respondWith(fetch(request, { cache: 'no-cache' }).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(path, copy)));
    }
    return response;
  }).catch(() => caches.match(path)));
});
