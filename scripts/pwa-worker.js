/* global self, caches, fetch, URL, Response */
const config = /*__PWA_CONFIG__*/ null
const hostname = self.location.hostname.toLowerCase().replace(/\.$/u, '')
const tenant = config.branding.find(item => item.aliases.includes(hostname) ||
    item.hosts.includes(hostname.split('.')[0]))?.id ?? 'unknown'
const prefix = 'shade-pwa:' + tenant + ':'
const cacheName = prefix + config.version
const branding = config.brandingAssets.filter(path => path.startsWith('/pwa/' + tenant + '/'))
const allowed = new Set([...config.publicAssets, ...branding])
const offline = '/pwa/' + tenant + '/offline.html'

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const existed = (await caches.keys()).includes(cacheName)
        const cache = await caches.open(cacheName)
        if (existed && (await Promise.all([...allowed].map(path => cache.match(path)))).every(Boolean)) return
        try {
            for (const path of allowed) {
                const response = await fetch(path, { cache: 'reload', credentials: 'omit', redirect: 'error' })
                const type = response.headers.get('content-type') ?? ''
                if (!response.ok || response.redirected || (path.startsWith('/assets/') && type.includes('text/html')) ||
                    (path.endsWith('.png') && !type.includes('image/png')) ||
                    (path.endsWith('.webmanifest') && !type.includes('json')) ||
                    (path.endsWith('.html') && !type.includes('text/html'))) throw new Error('Invalid public asset: ' + path)
                await cache.put(path, response)
            }
        } catch (error) {
            if (!existed) await caches.delete(cacheName)
            throw error
        }
    })())
})

self.addEventListener('message', event => {
    if (event.data?.type === 'SHADE_ACTIVATE') event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = (await caches.keys()).filter(name => name.startsWith(prefix))
        const previous = names.filter(name => name !== cacheName)
        await Promise.all(previous.slice(0, Math.max(0, previous.length - 2)).map(name => caches.delete(name)))
        await self.clients.claim()
    })())
})

function privateNavigation(path, url) {
    return path.startsWith('/epub-reader') || path.startsWith('/pdf-library') ||
        path.includes('/read-epub') || url.searchParams.has('invitation') ||
        path.startsWith('/api/') || path.startsWith('/epubs/') || path.startsWith('/assets/') ||
        path.startsWith('/pwa/') || /\.[a-z0-9]+$/i.test(path) || path === '/sw.js'
}

self.addEventListener('fetch', event => {
    const request = event.request
    const url = new URL(request.url)
    if (request.method !== 'GET' || url.origin !== self.location.origin ||
        request.headers.has('authorization')) return
    if (request.mode === 'navigate') {
        if (privateNavigation(url.pathname, url)) return
        event.respondWith(fetch(request).catch(async () =>
            (await caches.open(cacheName)).match(offline).then(response => response ?? Response.error())))
        return
    }
    if (url.search) return
    if (allowed.has(url.pathname)) {
        event.respondWith(caches.open(cacheName).then(async cache =>
            (await cache.match(url.pathname)) ?? fetch(request)))
        return
    }
    if (/^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i.test(url.pathname)) {
        event.respondWith((async () => {
            for (const name of (await caches.keys()).filter(name => name.startsWith(prefix))) {
                const response = await (await caches.open(name)).match(url.pathname)
                if (response) return response
            }
            return fetch(request)
        })())
    }
})
