// Bump this version when changing the offline page or one of its dependencies.
const CACHE_PREFIX = 'vidamix-offline-';
const CACHE_NAME = `${CACHE_PREFIX}v19`;
const OFFLINE_URL = '/offline.html';
const OFFLINE_ASSETS = [
  OFFLINE_URL,
  '/brand.css',
  '/pwa.css',
  '/theme.css',
  '/js/theme.js',
  '/app-shell.css',
  '/js/app-shell.js',
  '/js/auth-session.js',
  '/js/pwa.js',
  '/favicon.png',
  '/branding/studiovida-horizontal.png',
  '/branding/studiovida-horizontal-dark.png',
  '/branding/studiovida-vertical.png',
  '/branding/studiovida-vertical-dark.png',
  '/fonts/poppins-latin-400-normal.woff2',
  '/fonts/poppins-latin-600-normal.woff2',
  '/fonts/poppins-latin-700-normal.woff2',
];
const PAGE_PATHS = new Set([
  '/artes/a4', '/a4.html',
  '/artes/precificador', '/precificador.html',
  '/artes-criadas', '/artes-criadas.html',
  '/', '/login', '/login.html', '/catalogo', '/campanha', '/campanha.html', '/campanha/ofertas', '/campanha-ofertas.html', '/backgrounds', '/backgrounds.html', '/artes/stories', '/artes/feed', '/artes/indoor-h',
  '/index.html', '/catalogo.html', '/stories.html', '/feed.html', '/indoor-h.html',
  OFFLINE_URL,
]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(OFFLINE_ASSETS.map((url) => new Request(url, {
      credentials: 'same-origin',
      cache: 'reload',
    })));
    // Replace legacy workers that could serve cached protected images after logout.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME) || name.startsWith('vidamix-images-'))
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/';
  // Protected images, pages and API data always reach the authenticated server.
  if (/^(?:\/assets\/imagens\/|\/(?:story|feed|indoor|precificador)-backgrounds\/)/.test(pathname)) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }
  if (request.mode === 'navigate' && PAGE_PATHS.has(pathname)) {
    event.respondWith((async () => {
      try {
        // Never cache application pages, API responses, or authentication errors.
        return await fetch(request);
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(OFFLINE_URL)) || Response.error();
      }
    })());
    return;
  }

  if (OFFLINE_ASSETS.includes(url.pathname) && !url.search) {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(url.pathname)) || Response.error();
      }
    })());
  }
});
