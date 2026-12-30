const CACHE_NAME = 'sitrepgo-v2026.12.30.17';
const IMG_CACHE = 'sitrepgo-img-v1';
const CDN_CACHE = 'sitrepgo-cdn-v1';
const MAX_IMG_ENTRIES = 100;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];
const CDN_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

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
          .filter((k) => k !== CACHE_NAME && k !== IMG_CACHE && k !== CDN_CACHE)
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

  // 1. Cache-first untuk foto Google Drive / googleusercontent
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

  // 2. Stale-while-revalidate untuk library statis CDN (Tailwind, Leaflet, jsPDF, DOCX, SweetAlert2, Fonts)
  if (CDN_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(CDN_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req).then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        }).catch(() => cached || Response.error());
        return cached || networkPromise;
      })
    );
    return;
  }

  // Jangan cache request API Google Apps Script, cuaca, berita, atau lintas domain lain
  if (url.origin !== self.location.origin) return;

  // 3. Network-first untuk aset same-origin (index.html, manifest, icons)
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
