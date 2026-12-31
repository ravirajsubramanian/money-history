// Money History service worker — makes the app open and work offline once
// it has been loaded at least once.
//
// All app data lives in localStorage, so the only thing that must survive
// offline is the app shell itself (index.html + hashed build assets).
// Strategy:
//  - navigation requests: network-first, falling back to the cached shell
//    when offline (the app is a hash-router SPA, so "/" always serves it);
//  - same-origin static assets: stale-while-revalidate, cached on first use.
// CACHE names the shell cache; bump it (e.g. "money-history-v2") after a
// change to the SHELL list — activate then deletes every cache with a
// different name, retiring the old one.

const CACHE = 'money-history-v1'

// The app shell, pre-cached at install so the very first offline open works.
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    // Network-first: a fresh deploy is picked up immediately; offline the
    // cached shell keeps the app usable. Only a successful response is
    // cached, so a host error page can never replace the shell; the
    // waitUntil keeps the cache write alive past the response.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            event.waitUntil(
              caches
                .open(CACHE)
                .then((cache) => cache.put('./index.html', copy)),
            )
          }
          return response
        })
        .catch(() =>
          caches.match('./index.html').then((cached) => {
            // Offline with no cached shell: an explicit error, not undefined.
            return cached || Response.error()
          }),
        ),
    )
    return
  }

  // Stale-while-revalidate for everything else served from this origin.
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetched = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            event.waitUntil(
              caches.open(CACHE).then((cache) => cache.put(request, copy)),
            )
          }
          return response
        })
        .catch(() => cached ?? Response.error())
      return cached || fetched
    }),
  )
})