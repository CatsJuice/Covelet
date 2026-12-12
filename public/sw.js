// The HTML contains the entire game. Limit offline storage to this install's
// entry point, manifest and icons. Always prefer the live site when online.
const root = self.registration.scope
const files = ['', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].map(
  (file) => root + file,
)
const cacheName = 'covelet:' + root

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files)))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  const path = url.origin + url.pathname
  const key = path === root + 'index.html' ? root : path
  if (!files.includes(key) || (key === root && request.mode !== 'navigate')) return

  const response = fetch(request)
  event.waitUntil(
    response
      .then((page) => {
        if (!page.ok || page.redirected) return
        const copy = page.clone()
        return caches.open(cacheName).then((cache) => cache.put(key, copy))
      })
      .catch(() => {}), // An offline request or full cache must not block play.
  )
  event.respondWith(response.catch(() => caches.match(key, { cacheName })))
})
