const cacheName = 'fynx-cv-editor-shell-v1'
const appUrl = new URL(self.registration.scope)
const assetsPath = new URL('assets/', appUrl).pathname
const fontsPath = new URL('fonts/', appUrl).pathname

function isStaticAsset(url) {
  return url.origin === appUrl.origin && (url.pathname.startsWith(assetsPath) || url.pathname.startsWith(fontsPath))
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    const shell = await fetch(appUrl, { cache: 'reload' })
    if (!shell.ok) throw new Error('Editor shell unavailable')
    const html = await shell.clone().text()
    const assets = new Set()
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const url = new URL(match[1], appUrl)
      if (isStaticAsset(url)) assets.add(url.href)
    }
    await cache.addAll([...assets])
    await cache.put(appUrl, shell)
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== appUrl.origin) return

  if (request.mode === 'navigate' && url.pathname === appUrl.pathname) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      try {
        const response = await fetch(request)
        // Keep only the public app shell, never a URL containing a share ID.
        if (response.ok && !url.search) await cache.put(appUrl, response.clone())
        return response
      } catch {
        return (await cache.match(appUrl)) || Response.error()
      }
    })())
  } else if (isStaticAsset(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok && !response.headers.get('Content-Type')?.includes('text/html')) {
        await cache.put(request, response.clone())
      }
      return response
    })())
  }
})
