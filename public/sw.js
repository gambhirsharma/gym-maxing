const CACHE = 'gymmaxing-shell-v3'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/model/body.glb', '/logo.svg', '/brand/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  )
})

function isFreshFirst(req, url) {
  return req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html') || url.pathname.startsWith('/assets/')
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/auth') || url.pathname.startsWith('/rest')) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const hit = await cache.match(req)
    const put = async (res) => {
      if (res.ok) await cache.put(req, res.clone())
      return res
    }
    try {
      if (isFreshFirst(req, url)) {
        return await put(await fetch(req))
      }
      if (hit) return hit
      return await put(await fetch(req))
    } catch {
      if (hit) return hit
      // A missing script or stylesheet must not be answered with the HTML shell.
      if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
        return cache.match('/') || Response.error()
      }
      return Response.error()
    }
  })())
})
