// Local qualification only. No upstream services or credentials.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { TENANT_BRANDING } from '../src/config/tenantBranding.ts'

let release = 0
let failAssets = false
let disconnected = false
const root = resolve('dist')
const workerSource = await readFile(resolve(root, 'sw.js'), 'utf8')
const workerConfig = JSON.parse(workerSource.match(/^const config = (.+)$/m)[1])
const retiredAsset = workerConfig.publicAssets.find(path => path.startsWith('/assets/enumDisplay-'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
    '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' }
createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/__fixture/network' && req.method === 'POST') {
        disconnected = url.searchParams.has('off')
        res.writeHead(204); res.end(); return
    }
    if (disconnected && url.pathname === '/books') {
        req.socket.destroy(); return
    }
    if (url.pathname === '/__fixture/release' && req.method === 'POST') {
        if (url.searchParams.has('rollback')) release = 0
        else release++
        failAssets = url.searchParams.has('fail')
        res.writeHead(204); res.end(); return
    }
    if (release && url.pathname === retiredAsset) {
        res.writeHead(404); res.end(); return
    }
    if (url.pathname.startsWith('/assets/') && failAssets) {
        res.writeHead(503); res.end(); return
    }
    const host = (req.headers.host ?? '').split(':')[0].toLowerCase()
    const tenant = Object.values(TENANT_BRANDING).find(item => item.aliases.includes(host) ||
        item.hosts.includes(host.split('.')[0]))?.id ?? 'unknown'
    if (url.pathname === '/api/auth/sign-in' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' })
        res.end(JSON.stringify({ access_token: 'synthetic-fixture-token', expires_at: Math.floor(Date.now() / 1000) + 3600 }))
        return
    }
    if (url.pathname === '/api/auth/sign-out' && req.method === 'POST') {
        res.writeHead(204, { 'Cache-Control': 'private, no-store' }); res.end(); return
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/epub-reader/') ||
        url.pathname === '/pdf-library/file') {
        res.writeHead(url.pathname.startsWith('/api/') ? 404 : 401, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' })
        res.end(JSON.stringify({ detail: 'Qualification fixture' }))
        return
    }
    const document = req.headers.accept?.includes('text/html')
    const path = document && !extname(url.pathname) && !url.pathname.startsWith('/pwa/')
        ? '/pwa/' + tenant + '/index.html' : url.pathname
    const file = resolve(root, '.' + path)
    if (!file.startsWith(root + '/')) { res.writeHead(403); res.end(); return }
    try {
        let body = await readFile(file)
        if (path === '/sw.js' && release) {
            const config = { ...workerConfig, version: 'fixture-' + release,
                publicAssets: workerConfig.publicAssets.filter(path => path !== retiredAsset) }
            body = Buffer.from(body.toString().replace(/^const config = .+$/m, 'const config = ' + JSON.stringify(config)))
        }
        res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream',
            'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
        res.end(body)
    } catch {
        res.writeHead(404); res.end()
    }
}).listen(4178, '127.0.0.1')
