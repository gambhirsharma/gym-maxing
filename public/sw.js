const CACHE = 'gymmaxing-shell-v5'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/model/body.glb', '/logo.svg', '/brand/icon-192.png', '/brand/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    // Cache each file on its own so a missing extra asset cannot block the shell.
    await Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined)))
    try {
      const res = await fetch('/sw-assets.json', { cache: 'no-store' })
      if (res.ok) {
        const urls = await res.json()
        if (Array.isArray(urls)) {
          await Promise.all(urls.map((url) => cache.add(url).catch(() => undefined)))
        }
      }
    } catch {
      /* first install can happen before the asset list exists */
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  )
})

function isNavigate(req, url) {
  return req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')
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
      if (isNavigate(req, url)) {
        return await put(await fetch(req))
      }
      // Hashed build files and the 3D model are stable once cached.
      if (hit && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/model/'))) return hit
      if (hit && !url.pathname.startsWith('/assets/')) {
        void fetch(req).then((res) => { if (res.ok) void cache.put(req, res.clone()) }).catch(() => undefined)
        return hit
      }
      return await put(await fetch(req))
    } catch {
      if (hit) return hit
      if (isNavigate(req, url)) return cache.match('/') || cache.match('/index.html') || Response.error()
      return Response.error()
    }
  })())
})
