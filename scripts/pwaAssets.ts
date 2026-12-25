import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import type { Plugin } from 'vite'
import { TENANT_BRANDING, NEUTRAL_LIBRARY_IDENTITY, type LibraryIdentity } from '../src/config/tenantBranding'

const require = createRequire(import.meta.url)
interface PngImage { width: number; height: number; data: Buffer }
const PNG = require('pngjs').PNG as {
    new (options: { width: number; height: number }): PngImage
    sync: { read: (bytes: Buffer) => PngImage; write: (image: PngImage) => Buffer }
}

export const pwaIdentities = [...Object.values(TENANT_BRANDING), NEUTRAL_LIBRARY_IDENTITY]
export function resolvePwaIdentity(host: string): LibraryIdentity {
    const normalized = host.toLowerCase().replace(/:\d+$/u, '').replace(/\.$/u, '')
    return pwaIdentities.find(identity => identity.aliases.includes(normalized) ||
        identity.hosts.includes(normalized.split('.')[0] ?? '')) ?? NEUTRAL_LIBRARY_IDENTITY
}

export function makeIcon(source: PngImage, size: number, background: string, maskable: boolean): Buffer {
    const output = new PNG({ width: size, height: size })
    const rgb = background.match(/[\da-f]{2}/gi)?.map(value => parseInt(value, 16))
    if (!rgb || rgb.length !== 3) throw new Error('Expected a six-digit brand color.')
    // A centered 56% square fits inside the maskable safe circle.
    const side = maskable ? Math.floor(size * 0.56) : size
    const offset = Math.floor((size - side) / 2)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4
        output.data.set([...rgb, 255], i)
        if (x < offset || y < offset || x >= offset + side || y >= offset + side) continue
        const sx = Math.min(source.width - 1, (x - offset + 0.5) * source.width / side - 0.5)
        const sy = Math.min(source.height - 1, (y - offset + 0.5) * source.height / side - 0.5)
        const x0 = Math.max(0, Math.floor(sx)), y0 = Math.max(0, Math.floor(sy))
        const fx = Math.max(0, sx - x0), fy = Math.max(0, sy - y0)
        for (let channel = 0; channel < 3; channel++) {
            let value = 0
            for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
                const j = (Math.min(source.height - 1, y0 + dy) * source.width + Math.min(source.width - 1, x0 + dx)) * 4
                const alpha = source.data[j + 3] / 255
                const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy)
                value += weight * (source.data[j + channel] * alpha + rgb[channel] * (1 - alpha))
            }
            output.data[i + channel] = Math.round(value)
        }
    }
    return PNG.sync.write(output)
}

export function generatePwaAssets(root: string, identities: readonly LibraryIdentity[] = pwaIdentities): Map<string, Buffer> {
    const files = new Map<string, Buffer>()
    for (const identity of identities) {
        const base = '/pwa/' + identity.id
        const source = PNG.sync.read(readFileSync(resolve(root, 'public', identity.favicon.slice(1))))
        for (const [name, size, maskable] of [
            ['icon-192.png', 192, false], ['icon-512.png', 512, false],
            ['maskable-512.png', 512, true], ['apple-touch-icon.png', 180, false],
        ] as const) files.set(base + '/' + name, makeIcon(source, size, identity.backgroundColor, maskable))
        files.set(base + '/manifest.webmanifest', Buffer.from(JSON.stringify({
            id: '/pwa/' + identity.id, name: identity.libraryName, short_name: identity.shortName,
            start_url: '/', scope: '/', display: 'standalone',
            theme_color: identity.themeColor, background_color: identity.backgroundColor,
            icons: [
                { src: base + '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                { src: base + '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                { src: base + '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
        }, null, 2)))
        const name = identity.libraryName.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        files.set(base + '/offline.html', Buffer.from('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
            name + ' offline</title></head><body style="background:' + identity.backgroundColor + ';color:white;font:1.2rem system-ui;padding:2rem"><main><h1>' +
            name + '</h1><p>Connect to the internet to browse your library.</p><a style="color:white" href="/">Return to the library</a> <a style="color:white" href="">Retry</a></main></body></html>'))
    }
    return files
}

export function tenantHead(html: string, identity: LibraryIdentity): string {
    const base = '/pwa/' + identity.id
    return html.replace('href="/favicon.png"', 'href="' + identity.favicon + '"').replace('<!-- PWA_HEAD -->', `<link rel="manifest" href="${base}/manifest.webmanifest" />
    <link rel="apple-touch-icon" sizes="180x180" href="${base}/apple-touch-icon.png" />
    <meta name="theme-color" content="${identity.themeColor}" />
    <meta name="apple-mobile-web-app-capable" content="yes" />`)
}

export function shadePwaPlugin(): Plugin {
    const root = process.cwd()
    let files: Map<string, Buffer> | undefined
    const assets = () => files ??= generatePwaAssets(root)
    return {
        name: 'shade-pwa',
        transformIndexHtml: {
            order: 'post',
            handler(html) { return tenantHead(html, NEUTRAL_LIBRARY_IDENTITY) },
        },
        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                const path = req.url?.split('?')[0] ?? ''
                if (path.startsWith('/pwa/')) {
                    const body = assets().get(path)
                    if (!body) { res.statusCode = 404; res.end(); return }
                    res.setHeader('Content-Type', path.endsWith('.webmanifest') ? 'application/manifest+json' : path.endsWith('.png') ? 'image/png' : 'text/html')
                    res.end(body)
                    return
                }
                if (req.headers.accept?.includes('text/html') &&
                    !path.startsWith('/api/') && !path.startsWith('/epub-reader/') &&
                    !path.startsWith('/assets/') && !extname(path) && path !== '/pdf-library/file') {
                    const identity = resolvePwaIdentity(req.headers.host ?? '')
                    void server.transformIndexHtml(req.url ?? '/', readFileSync(resolve(root, 'index.html'), 'utf8'))
                        .then(html => {
                            res.setHeader('Content-Type', 'text/html')
                            res.end(html.replaceAll('/pwa/unknown/', '/pwa/' + identity.id + '/')
                                .replace('content="#0f2a26"', 'content="' + identity.themeColor + '"')
                    .replace('href="/favicon.png"', 'href="' + identity.favicon + '"'))
                        }).catch(next)
                    return
                }
                next()
            })
        },
        generateBundle(_, bundle) {
            for (const [path, body] of assets()) this.emitFile({ type: 'asset', fileName: path.slice(1), source: body })
            const hostMap = ['default unknown;']
            for (const identity of pwaIdentities) {
                for (const alias of identity.aliases) hostMap.push(alias + ' ' + identity.id + ';')
                for (const host of identity.hosts) hostMap.push('~^' + host + '(?:[.]|$) ' + identity.id + ';')
            }
            this.emitFile({ type: 'asset', fileName: 'pwa/hosts.nginx.conf', source: hostMap.join('\n') + '\n' })
            const template = readFileSync(resolve(root, 'scripts/pwa-worker.js'), 'utf8')
            const publicAssets = Object.keys(bundle).filter(path => path.startsWith('assets/') && /\.(js|css|woff2)$/u.test(path)).map(path => '/' + path)
            const branding = pwaIdentities.map(({ id, hosts, aliases }) => ({ id, hosts, aliases }))
            const hash = createHash('sha256').update(template).update(JSON.stringify(branding))
            for (const [path, body] of assets()) hash.update(path).update(body)
            for (const path of publicAssets.sort()) hash.update(path)
            const config = { version: hash.digest('hex').slice(0, 20), branding, publicAssets,
                brandingAssets: [...assets().keys()] }
            this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace('/*__PWA_CONFIG__*/ null', JSON.stringify(config)) })
        },
        writeBundle(options) {
            const dir = resolve(root, options.dir ?? 'dist')
            const html = readFileSync(resolve(dir, 'index.html'), 'utf8')
            for (const identity of pwaIdentities) {
                const destination = resolve(dir, 'pwa', identity.id)
                mkdirSync(destination, { recursive: true })
                writeFileSync(resolve(destination, 'index.html'), html.replaceAll('/pwa/unknown/', '/pwa/' + identity.id + '/')
                    .replace('content="#0f2a26"', 'content="' + identity.themeColor + '"')
                    .replace('href="/favicon.png"', 'href="' + identity.favicon + '"'))
            }
        },
    }
}
