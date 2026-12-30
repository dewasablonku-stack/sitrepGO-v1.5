const CACHE_NAME = 'sitrepgo-v2026.12.30.16';
const IMG_CACHE = 'sitrepgo-img-v1';
const MAX_IMG_ENTRIES = 100;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

function isCacheableImage(url) {
  if (url.hostname === 'lh3.googleusercontent.com') return true;
  if (url.hostname === 'drive.google.com' && (url.pathname === '/thumbnail' || url.pathname === '/uc')) return true;
  return false;
}

async function trimImageCache(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_IMG_ENTRIES) {
    const excess = keys.length - MAX_IMG_ENTRIES;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== IMG_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Cache-first untuk foto Google Drive / googleusercontent agar load ulang instan
  if (isCacheableImage(url)) {
    event.respondWith(
      caches.open(IMG_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && (res.status === 200 || res.type === 'opaque')) {
            cache.put(req, res.clone()).then(() => trimImageCache(cache)).catch(() => {});
          }
          return res;
        } catch (e) {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Jangan cache request API Google Apps Script, cuaca, berita, atau lintas domain lain
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((m) => m || caches.match('./index.html')))
  );
});
