// Service Worker for Lior Porat Show PWA
const CACHE_NAME = 'liorporat-show-v2.0.73';

// Import central songs database
importScripts('./songsData.js?v=2.0.28');

// Core assets to precache for offline show access
const CORE_ASSETS = [
  './',
  'show/',
  'show/index.html',
  'show/manifest.json',
  'show/show.css?v=2.0.56',
  'show/show.js?v=1.0.0',
  'show/tuner.js?v=1.0.7',
  'styles.css?v=2.0.1',
  'song.css?v=2.0.61',
  'songs.css?v=2.0.1',
  'songsData.js?v=2.0.28',
  'songPage.js?v=2.0.65',
  'chordPopup.js?v=1.0.12',
  'script.js?v=2.0.1',
  'Media/show/icon-192.png',
  'Media/show/icon-512.png',
  'Media/show/apple-touch-icon.png'
];

const showSongUrls = (typeof getShowSongs === 'function')
  ? getShowSongs().map(s => `content/${encodeURIComponent(s.file || s.name)}.html?mode=show`)
  : [];

const PRECACHE_ASSETS = [...CORE_ASSETS, ...showSongUrls];

// 1. Install Event: Cache all essential assets and songs
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_ASSETS.map(async (assetUrl) => {
          try {
            const response = await fetch(assetUrl, { cache: 'reload' });
            if (response.ok) {
              await cache.put(assetUrl, response);
            }
          } catch (err) {
            console.warn('[SW] Precache failed for:', assetUrl, err);
          }
        })
      );
    })
  );
});

// 2. Activate Event: Clean up old caches when version updates
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key.startsWith('liorporat-show-') && key !== CACHE_NAME) {
            console.log('[SW] Deleting old cache:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch Event: Network-First strategy with resilient offline Cache fallback
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        // Online: update cache in background with fresh copy
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        // Offline: Look in cache
        const directMatch = await caches.match(request);
        if (directMatch) return directMatch;

        // Strip query string (e.g. ?mode=show or ?v=2.0.1) to find matching base asset
        const urlObj = new URL(request.url);
        const withoutQuery = urlObj.origin + urlObj.pathname;
        const matchWithoutQuery = await caches.match(withoutQuery);
        if (matchWithoutQuery) return matchWithoutQuery;

        // Match Hebrew encoded vs decoded URL paths
        const decodedPath = decodeURIComponent(urlObj.pathname);
        const openCache = await caches.open(CACHE_NAME);
        const keys = await openCache.keys();
        for (const k of keys) {
          if (decodeURIComponent(new URL(k.url).pathname) === decodedPath) {
            return openCache.match(k);
          }
        }

        // Navigation fallback for show
        if (request.mode === 'navigate') {
          return (await caches.match('show/index.html')) || (await caches.match('show/')) || (await caches.match('./'));
        }
      })
  );
});
