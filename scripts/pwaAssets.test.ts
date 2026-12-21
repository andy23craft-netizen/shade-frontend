// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { generatePwaAssets, resolvePwaIdentity, tenantHead } from './pwaAssets'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const png = require('pngjs').PNG as { sync: { read: (bytes: Buffer) => { width: number; height: number } } }

describe('PWA assets', () => {
    it('resolves canonical aliases and unknown hosts', () => {
        expect(resolvePwaIdentity('SHADE.LIBRARY.SPIR.ES').id).toBe('andy')
        expect(resolvePwaIdentity('dalmo.localhost:5173').id).toBe('dalmo')
        expect(resolvePwaIdentity('unknown.example').id).toBe('unknown')
    })
    it('generates deterministic tenant manifests and correctly sized icons', () => {
        const first = generatePwaAssets(process.cwd())
        const second = generatePwaAssets(process.cwd())
        for (const [path, bytes] of first) expect(bytes.equals(second.get(path)!)).toBe(true)
        for (const id of ['andy', 'dalmo', 'jamie']) {
            const manifest = JSON.parse(first.get('/pwa/' + id + '/manifest.webmanifest')!.toString())
            expect(manifest).toMatchObject({ id: '/pwa/' + id, scope: '/', start_url: '/' })
            for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512],
                ['maskable-512.png', 512], ['apple-touch-icon.png', 180]] as const) {
                expect(png.sync.read(first.get('/pwa/' + id + '/' + name)!)).toMatchObject({ width: size, height: size })
            }
            expect(tenantHead('<!-- PWA_HEAD -->', resolvePwaIdentity(id))).toContain('/pwa/' + id + '/')
        }
    })
})
