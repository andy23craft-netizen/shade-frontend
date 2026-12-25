// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { generatePwaAssets, pwaIdentities, resolvePwaIdentity, tenantHead } from './pwaAssets'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const png = require('pngjs').PNG as { sync: { read: (bytes: Buffer) => { width: number; height: number } } }

describe('PWA assets', () => {
    it('resolves canonical aliases and unknown hosts', () => {
        expect(resolvePwaIdentity('SHADE.LIBRARY.SPIR.ES').id).toBe('andy')
        expect(resolvePwaIdentity('dalmo.localhost:5173').id).toBe('dalmo')
        expect(resolvePwaIdentity('unknown.example').id).toBe('unknown')
        expect(pwaIdentities.map(identity => identity.id)).toEqual(['andy', 'dalmo', 'jamie', 'unknown'])
    })

    it.each([
        ['andy', "Andy's Library", 'Shade'],
        ['dalmo', "Dalmo's Library", 'Dalmo'],
        ['jamie', "Jamie's Library", 'Jamie'],
        ['unknown', 'Library', 'Library'],
    ])('generates deterministic manifests and correctly sized icons for %s', (id, name, shortName) => {
        const identity = resolvePwaIdentity(id)
        expect(identity.id).toBe(id)
        const first = generatePwaAssets(process.cwd(), [identity])
        const second = generatePwaAssets(process.cwd(), [identity])
        expect([...second.keys()]).toEqual([...first.keys()])
        for (const [path, bytes] of first) expect(bytes.equals(second.get(path)!)).toBe(true)
        const base = '/pwa/' + id
        const manifest = JSON.parse(first.get(base + '/manifest.webmanifest')!.toString())
        expect(manifest).toMatchObject({
            id: base, name, short_name: shortName, scope: '/', start_url: '/',
            icons: [
                { src: base + '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                { src: base + '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                { src: base + '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
        })
        for (const [filename, size] of [['icon-192.png', 192], ['icon-512.png', 512],
            ['maskable-512.png', 512], ['apple-touch-icon.png', 180]] as const) {
            expect(png.sync.read(first.get(base + '/' + filename)!)).toMatchObject({ width: size, height: size })
        }
        expect(tenantHead('<!-- PWA_HEAD -->', identity)).toContain(base + '/')
    })
})
