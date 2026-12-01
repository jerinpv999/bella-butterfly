// Offline support for Bella. Change VERSION whenever the cached file list changes.
const VERSION = 'v3';
// Other sites on the same github.io origin share cache storage, so use our own prefix.
const PREFIX = 'bella-';
const CACHE = PREFIX + VERSION;

const THREE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Andika:wght@400;700&family=Baloo+2:wght@500;700&family=Baloo+Chettan+2:wght@500;700&family=Fredoka:wght@400;500;600;700&display=swap';

// The game cannot start without these.
const REQUIRED = [
  './',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon-64.png',
  THREE + 'build/three.module.js',
  THREE + 'examples/jsm/loaders/GLTFLoader.js',
  THREE + 'examples/jsm/utils/BufferGeometryUtils.js',
  THREE + 'examples/jsm/controls/OrbitControls.js',
  THREE + 'examples/jsm/environments/RoomEnvironment.js',
];

// Nice to have: a failure here must not stop the install.
async function cacheFont(cache) {
  const res = await fetch(FONT_CSS);
  if (!res.ok) return;
  const css = await res.clone().text();
  await cache.put(FONT_CSS, res);
  // Several weights share one file, and addAll rejects repeated addresses.
  await cache.addAll([...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]))]);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(REQUIRED.map(url => new Request(url, { cache: 'no-cache' })));
    await cacheFont(cache).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Our own files: newest from the network, saved copy when offline.
async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(key, res.clone()).catch(() => {});
    else if (res.status >= 500) return (await cache.match(key)) || res;
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw err;
  }
}

// Library and font files never change at a given address: saved copy first.
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);

  if (url.origin === scope.origin) {
    if (!url.pathname.startsWith(scope.pathname)) return;
    const isPage = request.mode === 'navigate' &&
      (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html');
    // './' is the saved copy of the page, whatever query string it was opened with.
    event.respondWith(networkFirst(request, isPage ? './' : request));
  } else if (url.href.startsWith(THREE) || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request));
  }
});
