// Money History service worker — makes the app open and work offline once
// it has been loaded at least once.
//
// All app data lives in localStorage, so the only thing that must survive
// offline is the app shell itself (index.html + the hashed JS/CSS bundles
// it references). Strategy:
//  - install: pre-cache the shell plus the bundles the served index.html
//    references, so the very first offline open can start the app;
//  - navigation requests: serve from the network, then refresh the cached
//    shell — the referenced bundles are cached BEFORE the HTML is replaced,
//    so the cached shell always matches a cached bundle set;
//  - same-origin static assets: stale-while-revalidate, cached on first use.
// CACHE names the shell cache; bump it (e.g. "money-history-v2") after a
// change to the SHELL list — activate then deletes every older cache in
// this app's namespace, and nothing else.

const CACHE = 'money-history-v1'
// Only caches in this namespace are ever deleted; other apps sharing the
// origin keep theirs.
const CACHE_PREFIX = 'money-history-'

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

// The bundle URLs (scripts and stylesheets) an index.html references.
const bundleUrls = (html) => {
  const urls = []
  const pattern = /(?:src|href)="([^"]+\.(?:js|css)[^"]*)"/g
  let match
  while ((match = pattern.exec(html)) !== null) {
    urls.push(match[1])
  }
  return urls
}

// True when a navigation URL is the app document itself (the app is a
// hash-router SPA, so its document is always the directory or an .html
// file) — never an asset URL like /icons/icon-192.png opened directly.
const isAppDocument = (url) =>
  url.pathname.endsWith('/') || url.pathname.endsWith('.html')

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(SHELL)
      // Also pre-cache the built bundles the served HTML references, so an
      // offline first open has a working script and stylesheet.
      try {
        const response = await fetch('./index.html')
        if (response.ok) {
          const urls = bundleUrls(await response.text())
          await Promise.all(
            urls.map((url) =>
              cache.add(new URL(url, self.location.href).href),
            ),
          )
        }
      } catch {
        // The shell alone is still cached; bundles get cached on use.
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(CACHE_PREFIX) && key !== CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

// Refresh the cached shell from a navigation response: cache every bundle
// the new HTML references first, and replace the shell only when all of
// them are cached — the cached shell always matches a cached bundle set.
const refreshShell = async (response, url) => {
  try {
    if (!response.ok) return
    const contentType = response.headers.get('content-type') || ''
    if (!contentType.includes('text/html')) return
    if (!isAppDocument(url)) return
    const html = await response.clone().text()
    const cache = await caches.open(CACHE)
    const results = await Promise.allSettled(
      bundleUrls(html).map(async (asset) => {
        const assetUrl = new URL(asset, url).href
        if (!(await cache.match(assetUrl))) {
          await cache.add(assetUrl)
        }
      }),
    )
    if (results.every((result) => result.status === 'fulfilled')) {
      await cache.put(
        './index.html',
        new Response(html, {
          headers: { 'Content-Type': 'text/html' },
        }),
      )
    }
  } catch {
    // A failed refresh leaves the previous shell in place.
  }
}

// Background stale-while-revalidate refresh of one asset; only acts when a
// cached copy exists (a miss is served — and cached — by the main path).
const revalidate = async (request) => {
  try {
    const cache = await caches.open(CACHE)
    if (!(await cache.match(request))) return
    const response = await fetch(request)
    if (response.ok) {
      await cache.put(request, response.clone())
    }
  } catch {
    // Offline or a failed revalidation: the cached copy stays.
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    // Serve the fresh document; offline, the cached shell keeps the app
    // usable (an explicit error when even that is missing). The shell
    // refresh is registered with waitUntil while the event is still
    // active, so the cache write is never dropped.
    const responsePromise = fetch(request)
    event.waitUntil(
      responsePromise.then((response) => refreshShell(response, url)),
    )
    event.respondWith(
      responsePromise.catch(() =>
        caches.match('./index.html').then((cached) => {
          // Offline with no cached shell: an explicit error, not undefined.
          return cached || Response.error()
        }),
      ),
    )
    return
  }

  // Stale-while-revalidate for everything else served from this origin.
  event.waitUntil(revalidate(request))
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            event.waitUntil(
              caches.open(CACHE).then((cache) => cache.put(request, copy)),
            )
          }
          return response
        })
        .catch(() => Response.error())
    }),
  )
})