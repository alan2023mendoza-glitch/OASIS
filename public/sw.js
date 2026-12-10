/* Oasis de Mi Camello - Service Worker PWA (Offline Total) */
const CACHE_VERSION = 'oasis-v2'
const SHELL_CACHE = `${CACHE_VERSION}-shell`
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/maskable-512.png',
  '/brand/favicon.svg',
  '/brand/logo.svg',
  '/brand/mark.svg',
]

// Dominios que no deben ser interceptados por el SW (dejar a SDKs nativos / Firestore)
const BYPASS_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'accounts.google.com',
  'www.googleapis.com',
  'overpass-api.de',
  'maps.googleapis.com',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      // 1. Precache de assets base
      await Promise.allSettled(
        CORE_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' }))),
      )

      // 2. Descubrir y precachear los bundles JS/CSS generados por Vite en index.html
      try {
        const indexRes = await fetch('/index.html', { cache: 'no-cache' })
        if (indexRes.ok) {
          const html = await indexRes.text()
          const assetUrls = []
          const matches = html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)
          for (const match of matches) {
            assetUrls.push(match[1])
          }
          if (assetUrls.length > 0) {
            await Promise.allSettled(assetUrls.map((url) => cache.add(url)))
          }
        }
      } catch (err) {
        // En offline durante instalación usa lo que esté disponible
      }

      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Ignorar peticiones a APIs de Firebase / Google Auth / Overpass
  if (BYPASS_HOSTS.some((host) => url.hostname.includes(host))) {
    return
  }

  // 1. Navegación SPA: StaleWhileRevalidate con fallback a /index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const preloadResponse = await event.preloadResponse
          if (preloadResponse) return preloadResponse

          // Intentar red primero con timeout corto (1.5s)
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 1500)
          try {
            const networkResponse = await fetch(request, { signal: controller.signal })
            clearTimeout(timer)
            if (networkResponse && networkResponse.ok) {
              const cache = await caches.open(SHELL_CACHE)
              cache.put('/index.html', networkResponse.clone())
              return networkResponse
            }
          } catch {
            // Timeout o error de red: caer en caché
          }

          const cached = (await caches.match(request)) || (await caches.match('/index.html'))
          if (cached) return cached

          const shellCache = await caches.open(SHELL_CACHE)
          const fallback = await shellCache.match('/index.html')
          if (fallback) return fallback

          return new Response(
            '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#0D0F12;color:#F4F4F0;font-family:system-ui;display:grid;place-items:center;min-height:100dvh;text-align:center"><div><h1 style="font-size:1.25rem;margin-bottom:0.5rem">Oasis de Mi Camello</h1><p style="color:#9AA3AF;font-size:0.875rem">Modo sin conexión. Abre con internet para sincronizar.</p></div></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          )
        } catch {
          const fallback = await caches.match('/index.html')
          return fallback || Response.error()
        }
      })(),
    )
    return
  }

  // 2. Fuentes de Google (fonts.googleapis.com / fonts.gstatic.com): StaleWhileRevalidate
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request)
        const fetchPromise = fetch(request)
          .then(async (networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const cache = await caches.open(RUNTIME_CACHE)
              cache.put(request, networkResponse.clone())
            }
            return networkResponse
          })
          .catch(() => cached)

        return cached || fetchPromise
      })(),
    )
    return
  }

  // 3. Assets estáticos versionados de Vite (/assets/) -> CacheFirst (inmutables por hash)
  const isHashedAsset = url.pathname.startsWith('/assets/')
  const isStaticFile = /\.(?:js|css|png|jpg|jpeg|svg|gif|webp|woff|woff2|ttf|eot|ico)$/i.test(
    url.pathname,
  )

  if (isHashedAsset) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request)
        if (cached) return cached

        try {
          const networkResponse = await fetch(request)
          if (networkResponse && networkResponse.status === 200) {
            const cache = await caches.open(SHELL_CACHE)
            cache.put(request, networkResponse.clone())
          }
          return networkResponse
        } catch {
          return cached || Response.error()
        }
      })(),
    )
    return
  }

  // 4. Otros archivos estáticos locales -> StaleWhileRevalidate
  if (url.origin === self.location.origin && isStaticFile) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request)
        const fetchPromise = fetch(request)
          .then(async (networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const cache = await caches.open(SHELL_CACHE)
              cache.put(request, networkResponse.clone())
            }
            return networkResponse
          })
          .catch(() => cached)

        return cached || fetchPromise
      })(),
    )
    return
  }

  // 5. Demás peticiones del mismo origen -> Network first con fallback a caché
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request)
          if (networkResponse && networkResponse.status === 200) {
            const cache = await caches.open(RUNTIME_CACHE)
            cache.put(request, networkResponse.clone())
          }
          return networkResponse
        } catch {
          const cached = await caches.match(request)
          return cached || Response.error()
        }
      })(),
    )
  }
})
