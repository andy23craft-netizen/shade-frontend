import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const shelf = 'e5ca74fb-c549-4328-b8f5-3a9eff107f29'
const foreign = 'e5ca74fb-c549-4328-b8f5-3a9eff107f30'
const system = '2ba14746-ab93-5c6b-953a-2191c0898918'
const phase = process.env.P1_PHASE
const binding = JSON.parse(readFileSync(process.env.KINBOTE_CONFIG_FILE!, 'utf8')) as {
    bindings: Array<{ credential_file: string }>
}
const privateToken = readFileSync(binding.bindings[0].credential_file, 'utf8')

async function api(page: Page, path: string, method = 'GET', body?: unknown, authenticated = true) {
    const result = await page.evaluate(async ({ path, method, body, authenticated }) => {
        const stored = localStorage.getItem('shade:administrator-credential:v2')
        const token = stored ? (JSON.parse(stored) as { accessToken: string }).accessToken : null
        const headers: Record<string, string> = {}
        if (authenticated && token) headers.Authorization = `Bearer ${token}`
        if (body !== undefined) headers['Content-Type'] = 'application/json'
        const response = await fetch('/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
        return { status: response.status, text: await response.text(), headers: [...response.headers.keys()] }
    }, { path, method, body, authenticated })
    expect(result.text.includes(privateToken)).toBe(false)
    expect(result.text.includes('/v1/shelves/')).toBe(false)
    expect(result.text.includes(`127.0.0.1:${process.env.KINBOTE_PORT}`)).toBe(false)
    expect(result.headers.some(name => name.startsWith('x-kinbote'))).toBe(false)
    return { status: result.status, body: result.text ? JSON.parse(result.text) : null }
}

async function login(page: Page) {
    await page.getByRole('button', { name: 'Log in' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Administrator sign in' })
    await dialog.getByLabel('Administrator password').fill(process.env.P1_TEST_PASSWORD!)
    await dialog.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
}

async function count() {
    const response = await fetch(`http://127.0.0.1:${process.env.KINBOTE_PORT}/__integration__/count`)
    return (await response.json() as { calls: number }).calls
}

function book(id: string, title: string) {
    return { client_item_id: id, action: 'create', book: { title, authors: [{ first_name: 'Test', surname: 'Writer' }] } }
}

async function evidenceStates(page: Page) {
    return page.evaluate(() => {
        const raw = localStorage.getItem('shade:andy:shared:mutation-evidence:v1')
        return (JSON.parse(raw ?? '[]') as Array<{ payload: { kind: string }; outcomes: Array<{ state: string }> }>)
            .map(record => ({ kind: record.payload.kind, states: record.outcomes.map(item => item.state) }))
    })
}

test('connected browser follows stable identity and uses the scoped private seam', async ({ page }) => {
    test.skip(phase !== 'connected')
    const violations: string[] = []
    const pending: Promise<void>[] = []
    const sensitive = (text: string) => text.includes(privateToken) ||
        text.includes('/v1/shelves/') || text.includes(`127.0.0.1:${process.env.KINBOTE_PORT}`)
    page.on('response', response => {
        if (!new URL(response.url()).pathname.startsWith('/api/')) return
        if (Object.keys(response.headers()).some(name => name.startsWith('x-kinbote'))) violations.push('private header')
        if (response.headers()['content-type']?.includes('application/json')) {
            pending.push(response.text().then(text => {
                if (sensitive(text)) violations.push('private response content')
            }).catch(() => {}))
        }
    })
    page.on('console', message => {
        if (sensitive(message.text())) violations.push('private browser diagnostic')
    })
    await page.goto(`/books/shelf-id/${shelf}`)
    await expect(page.getByRole('heading', { name: 'Shelf Study' })).toBeVisible()
    expect(await count()).toBe(0)
    expect((await api(page, `/library/__integration__/probe/${shelf}`, 'POST', undefined, false)).status).toBe(403)
    await login(page)
    expect((await api(page, `/library/__integration__/probe/${shelf}`, 'POST')).body)
        .toEqual({ available: true, map_state: 'unmapped', category: null })
    expect(await count()).toBe(1)
    for (const id of [system, '564c3b4b-b6f4-56d0-bf58-c219cb74573a']) {
        const result = await api(page, `/library/__integration__/probe/${id}`, 'POST')
        expect(result.body).toMatchObject({ available: false, category: 'ineligible' })
    }
    expect((await api(page, `/library/__integration__/probe/${foreign}`, 'POST')).status).toBe(404)
    expect((await api(page, '/library/__integration__/probe/not-a-uuid', 'POST')).status).toBe(400)
    expect(await count()).toBe(1)
    await page.goto(`http://jamie.localhost:${process.env.P1_WEB_PORT}/books/shelf-id/${foreign}`)
    await expect(page.getByRole('heading', { name: 'Shelf Study' })).toBeVisible()
    await login(page)
    expect((await api(page, `/library/__integration__/probe/${foreign}`, 'POST')).status).toBe(403)
    await page.goto(`http://andy.localhost:${process.env.P1_WEB_PORT}/books/shelf-id/${shelf}`)
    expect((await api(page, `/shelves/${shelf}`, 'PATCH', { common_name: 'office' })).status).toBe(200)
    const replacement = await api(page, '/shelves', 'POST', { common_name: 'study' })
    expect(replacement.status).toBe(201)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Shelf Office' })).toBeVisible()
    await page.getByRole('link', { name: 'Intake books here' }).click()
    await expect(page).toHaveURL(new RegExp(`shelf_id=${shelf}`))
    await page.getByRole('button', { name: 'Add manually' }).click()
    await page.getByLabel('Title', { exact: true }).fill('Chain UI book')
    await page.getByLabel('Authors', { exact: true }).fill('Test Writer')
    await page.getByRole('button', { name: 'Save Shelf (1)' }).click()
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
    await expect.poll(() => evidenceStates(page)).toEqual([{ kind: 'books', states: ['success'] }])

    const partial = await api(page, '/books/bulk/import', 'POST', {
        shelf_id: shelf, items: [book('good', 'Chain partial book'), {
            client_item_id: 'bad', action: 'create', book: { title: 'Invalid book', authors: [] },
        }],
    })
    expect(partial.status).toBe(200)
    expect(partial.body.items.map((item: { status: string }) => item.status)).toEqual(['created', 'validation_failed'])
    const id = partial.body.items[0].book_id as string
    const destination = replacement.body.shelf_id as string
    const failedMove = await api(page, '/books/bulk/move-to-shelf', 'POST', {
        shelf_id: destination, book_ids: [id, '00000000-0000-4000-8000-000000000099'],
    })
    expect(failedMove.status).toBe(404)
    expect((await api(page, `/books/${id}`)).body.shelf_name).toBe('office')
    await page.goto(`/books/shelf-id/${shelf}`)
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await page.getByRole('button', { name: 'Select all loaded books' }).click()
    await page.getByText('More collection actions').click()
    await page.getByLabel('Destination shelf').selectOption(destination)
    await page.getByRole('button', { name: 'Move to Shelf' }).click()
    await page.getByRole('dialog', { name: 'Confirm shelf move' }).getByRole('button', { name: 'Move books' }).click()
    await expect.poll(async () => (await api(page, `/books/${id}`)).body.shelf_name).toBe('study')
    await expect.poll(() => evidenceStates(page)).toEqual([
        { kind: 'books', states: ['success'] }, { kind: 'move', states: ['success', 'success'] },
    ])

    let writes = 0
    await page.route('**/api/books/bulk/import', async route => {
        writes++
        // Chromium resolves *.localhost itself. Forward via loopback for the Node test runner.
        const response = await fetch(`http://127.0.0.1:${process.env.P1_WEB_PORT}/api/books/bulk/import`, {
            method: 'POST',
            headers: {
                host: `andy.localhost:${process.env.P1_WEB_PORT}`,
                authorization: route.request().headers().authorization,
                'content-type': 'application/json',
            },
            body: route.request().postData(),
        })
        expect(response.status).toBe(200)
        await route.abort('failed')
    })
    await page.goto(`/books/bulk-add?shelf_id=${shelf}`)
    await page.getByRole('button', { name: 'Add manually' }).click()
    await page.getByLabel('Title', { exact: true }).fill('Committed but interrupted')
    await page.getByLabel('Authors', { exact: true }).fill('Test Writer')
    await page.getByRole('button', { name: 'Save Shelf (1)' }).click()
    await expect(page.getByRole('link', { name: 'Review interrupted mutation evidence' })).toBeVisible()
    await page.reload()
    await expect(page.getByText('Outcome unknown', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Review interrupted mutation evidence' }).click()
    const recovery = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Book intake' }) }).first()
    await recovery.getByRole('button', { name: 'Check current state' }).click()
    await expect(page.getByText('No catalog ID was returned. Creation remains unknown.', { exact: false })).toBeVisible()
    expect(writes).toBe(1)
    expect((await api(page, '/books?title=Committed%20but%20interrupted')).body.total).toBe(1)
    const review = recovery.getByRole('button', { name: 'Review and submit again' })
    const dismissDialog = page.waitForEvent('dialog')
    const dismissClick = review.click()
    await (await dismissDialog).dismiss()
    await dismissClick
    await expect(review).toBeEnabled()
    expect(writes).toBe(1)
    await page.unroute('**/api/books/bulk/import')
    const acceptDialog = page.waitForEvent('dialog')
    const acceptClick = review.click()
    await (await acceptDialog).accept()
    await acceptClick
    await expect(page.getByText('New submission recorded.', { exact: false })).toBeVisible()
    expect((await api(page, '/books?title=Committed%20but%20interrupted')).body.total).toBe(2)

    const crate = await api(page, '/shelves', 'POST', { common_name: 'crate' })
    const person = await api(page, '/people', 'POST', { first_name: 'Test', surname: 'Artist' })
    expect(crate.status).toBe(201)
    expect(person.status).toBe(201)
    await page.goto(`/books/shelf-id/${crate.body.shelf_id}`)
    await page.getByRole('link', { name: 'Intake albums here' }).click()
    await expect(page).toHaveURL(new RegExp(`shelf_id=${crate.body.shelf_id}`))
    await expect(page.getByRole('heading', { name: 'Capture releases' })).toBeVisible()
    await expect(page.getByText('Crate: Crate', { exact: true })).toBeVisible()
    const album = await api(page, '/albums/bulk/import', 'POST', {
        shelf_id: crate.body.shelf_id,
        items: [{ client_item_id: 'album', action: 'create', album: {
            title: 'Chain album', person_ids: [person.body.person_id],
        } }],
    })
    expect(album.body.items[0].status).toBe('created')
    expect(album.body.shelf_id).toBe(crate.body.shelf_id)
    expect(await count()).toBe(1)
    await Promise.all(pending)
    expect(violations).toEqual([])
})

test('outage preserves catalog workflows and reconnection restores the private read', async ({ page }) => {
    test.skip(phase !== 'outage' && phase !== 'reconnected')
    await page.goto(`/books/shelf-id/${shelf}`)
    await expect(page.getByRole('heading', { name: 'Shelf Office' })).toBeVisible()
    await login(page)
    const result = await api(page, `/library/__integration__/probe/${shelf}`, 'POST')
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject(phase === 'outage'
        ? { available: false }
        : { available: true, map_state: 'unmapped' })
    const imported = await api(page, '/books/bulk/import', 'POST', {
        shelf_id: shelf, items: [book(phase!, `Catalog during ${phase}`)],
    })
    expect(imported.body.items[0].status).toBe('created')
    await page.reload()
    await expect(page.getByRole('link', { name: `Catalog during ${phase}` })).toBeVisible()
})
