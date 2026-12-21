import { expect, test } from '@playwright/test'

test('tenant documents declare matching public manifests and touch icons', async ({ request }) => {
    for (const [host, id, name] of [
        ['shade.library.spir.es', 'andy', "Andy's Library"],
        ['dalmo.library.spir.es', 'dalmo', "Dalmo's Library"],
        ['jamie.library.spir.es', 'jamie', "Jamie's Library"],
    ]) {
        const headers = { host, accept: 'text/html' }
        const html = await (await request.get('/', { headers })).text()
        expect(html).toContain('/pwa/' + id + '/manifest.webmanifest')
        expect(html).toContain('/pwa/' + id + '/apple-touch-icon.png')
        const manifest = await (await request.get('/pwa/' + id + '/manifest.webmanifest')).json()
        expect(manifest).toMatchObject({ id: '/pwa/' + id, name, start_url: '/', scope: '/' })
        for (const icon of manifest.icons) {
            const response = await request.get(icon.src)
            expect(response.headers()['content-type']).toContain('image/png')
            expect(response.ok()).toBeTruthy()
        }
    }
    expect((await request.get('/assets/missing.js')).status()).toBe(404)
    expect((await request.get('/epub-reader/content')).status()).toBe(401)
    expect((await request.get('/pdf-library/file')).status()).toBe(401)
})

test('ordinary navigation and private reader handoff remain available', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/pwa/andy/manifest.webmanifest')
    await expect(page.getByText('Install Shade')).toBeVisible()
    await page.goto('/epub-reader?invitation=synthetic')
    await expect(page.getByText('This reader link is unavailable or has expired.')).toBeVisible()
    expect(new URL(page.url()).search).toBe('')
})

test('worker caches only public assets and recovers offline', async ({ page, context, request, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit worker automation requires separate platform qualification.')
    await page.goto('/')
    await page.evaluate(async () => {
        await navigator.serviceWorker.ready
        if (!navigator.serviceWorker.controller) {
            await new Promise<void>(resolve => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }))
        }
    })
    await page.evaluate(async () => {
        await Promise.all(['/api/books', '/epub-reader/content', '/pdf-library/file'].map(url => fetch(url)))
    })
    const keys = await page.evaluate(async () => {
        const result: string[] = []
        for (const name of await caches.keys()) {
            const cache = await caches.open(name)
            for (const request of await cache.keys()) result.push(new URL(request.url).pathname)
        }
        return result
    })
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.every(path => path.startsWith('/assets/') || path.startsWith('/pwa/andy/'))).toBeTruthy()
    expect(keys.some(path => /api|epub-reader|pdf-library|config\\.js/.test(path))).toBeFalsy()
    await request.post('/__fixture/network?off')
    await context.setOffline(true)
    await page.goto('/books')
    await expect(page.getByText('Connect to the internet to browse your library.')).toBeVisible()
    await context.setOffline(false)
    await request.post('/__fixture/network')
    await page.getByText('Retry').click()
    await expect(page.getByText('Install Shade')).toBeVisible()
})

test('updates defer safely and do not reload other tabs', async ({ page, context, request, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit update qualification requires a separate platform host.')
    await page.goto('/')
    await page.evaluate(async () => {
        await navigator.serviceWorker.ready
        if (!navigator.serviceWorker.controller) await new Promise<void>(resolve =>
            navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }))
    })
    const other = await context.newPage()
    await other.goto('/')
    const oldAsset = await other.evaluate(async () => {
        document.body.dataset.sessionMarker = 'preserved'
        for (const name of await caches.keys()) {
            const keys = await (await caches.open(name)).keys()
            const asset = keys.find(key => new URL(key.url).pathname.startsWith('/assets/enumDisplay-'))
            if (asset) return asset.url
        }
        throw new Error('Expected an old public asset in the cache')
    })
    await request.post('/__fixture/release?fail')
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update() })
    await expect.poll(async () => page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration()
        return Boolean(registration?.installing)
    })).toBeFalsy()
    await request.post('/__fixture/release')
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update() })
    await expect(page.getByText('A Shade update is available.')).toBeVisible()
    await page.evaluate(() => document.dispatchEvent(new Event('input', { bubbles: true })))
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    await expect(page.getByText('Finish your current work and return Home before updating.')).toBeVisible()
    await page.getByRole('button', { name: 'Defer' }).click()
    await expect(page.getByRole('button', { name: 'Show update options' })).toBeVisible()
    await page.goto('/')
    await Promise.all([
        page.waitForNavigation(),
        page.getByRole('button', { name: 'Update', exact: true }).click(),
    ])
    await expect(page.getByText('Install Shade')).toBeVisible()
    await expect.poll(() => other.evaluate(() => document.body.dataset.sessionMarker)).toBe('preserved')
    await expect(other.getByText('A Shade update is available.')).toBeVisible()
    expect((await request.get(oldAsset)).status()).toBe(404)
    expect(await other.evaluate(async url => (await fetch(url)).status, oldAsset)).toBe(200)
    await request.post('/__fixture/release?rollback')
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update() })
    await expect(page.getByText('A Shade update is available.')).toBeVisible()
    await Promise.all([
        page.waitForNavigation(),
        page.getByRole('button', { name: 'Update', exact: true }).click(),
    ])
    await expect(page.getByText('Install Shade')).toBeVisible()
    await expect.poll(() => other.evaluate(() => document.body.dataset.sessionMarker)).toBe('preserved')
    await other.close()
})

test('tenant origins and administrator transitions stay separate', async ({ page, context }) => {
    await page.goto('http://dalmo.localhost:4178/')
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/pwa/dalmo/manifest.webmanifest')
    await page.getByRole('button', { name: /^Log in/ }).click()
    await page.getByLabel('Administrator password').fill('synthetic-password')
    await page.getByRole('dialog').getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('button', { name: /^Log out/ })).toBeVisible()
    const other = await context.newPage()
    await other.goto('http://jamie.localhost:4178/')
    await expect(other.locator('link[rel="manifest"]')).toHaveAttribute('href', '/pwa/jamie/manifest.webmanifest')
    await expect(other.getByRole('button', { name: /^Log in/ })).toBeVisible()
    await page.getByRole('button', { name: /^Log out/ }).click()
    await expect(page.getByRole('button', { name: /^Log in/ })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('shade:administrator-credential:v2'))).toBeNull()
    await other.close()
})
