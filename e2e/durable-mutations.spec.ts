import { expect, test, type Route } from '@playwright/test'
import { installMockApi, lifecycleAuthors, lifecycleShelf, makeBook, signInAsAdmin } from './support/mockApi'

const shelfId = '550e8400-e29b-41d4-a716-446655440000'
const otherId = '550e8400-e29b-41d4-a716-446655440001'
const shelves = [
    { ...lifecycleShelf, shelf_id: shelfId },
    { ...lifecycleShelf, shelf_id: otherId, common_name: 'b2' },
]
const json = (route: Route, body: unknown) => route.fulfill({ json: body })

test('partial book import retains successful siblings and never replays them on reload', async ({ page }) => {
    await installMockApi(page, { shelves })
    const sent: Array<{ shelf_id: string; items: Array<{ client_item_id: string }> }> = []
    await page.route('**/books/bulk/import', async route => {
        const request = route.request().postDataJSON() as typeof sent[number]
        sent.push(request)
        await json(route, {
            shelf_id: shelfId, submitted_count: 2, succeeded_count: 1, failed_count: 1,
            created_count: 1, wishlist_acquired_count: 0,
            items: [
                { client_item_id: request.items[0].client_item_id, status: 'created', book_id: 'created-book' },
                { client_item_id: request.items[1].client_item_id, status: 'already_exists' },
            ],
        })
    })
    await signInAsAdmin(page)
    await page.goto(`/books/bulk-add?shelf_id=${shelfId}`)
    for (const title of ['First book', 'Second book']) {
        await page.getByRole('button', { name: 'Add manually' }).click()
        await page.getByLabel('Title', { exact: true }).last().fill(title)
        await page.getByLabel('Authors', { exact: true }).last().fill('Test Author')
    }
    await page.getByRole('button', { name: 'Save Shelf (2)' }).click()
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(async () => page.evaluate(() => {
        const raw = localStorage.getItem('shade:andy:shared:mutation-evidence:v1')
        return raw ? JSON.parse(raw)[0].outcomes.map((item: { state: string }) => item.state) : []
    })).toEqual(['success', 'failure'])
    await page.reload()
    await expect(page.getByRole('button', { name: 'Save Shelf (1)' })).toBeEnabled()
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ shelf_id: shelfId })
    expect(sent[0]).not.toHaveProperty('shelf_name')
})

test('book intake preserves a lost submission and offers an explicit conflicting-draft choice', async ({ page }) => {
    await installMockApi(page, { shelves })
    const sent: unknown[] = []
    await page.route('**/books/bulk/import', async route => {
        const request = route.request().postDataJSON() as { items: Array<{ client_item_id: string }> }
        sent.push(request)
        if (sent.length === 2) {
            await json(route, { shelf_id: otherId, submitted_count: 1, succeeded_count: 1, failed_count: 0,
                created_count: 1, wishlist_acquired_count: 0,
                items: [{ client_item_id: request.items[0].client_item_id, status: 'created', book_id: 'created-book' }] })
            return
        }
        await route.abort('failed')
    })
    await page.route('**/library/settings', route => json(route, {}))
    await signInAsAdmin(page)
    await page.goto(`/books/bulk-add?shelf_id=${shelfId}`)
    await page.getByRole('button', { name: 'Add manually' }).click()
    await page.getByLabel('Title', { exact: true }).fill('Interrupted book')
    await page.getByLabel('Authors', { exact: true }).fill('Test Author')
    await page.getByRole('button', { name: 'Save Shelf (1)' }).click()
    await expect(page.getByRole('link', { name: 'Review interrupted mutation evidence' })).toBeVisible()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ shelf_id: shelfId })
    expect(sent[0]).not.toHaveProperty('shelf_name')
    await page.reload()
    await expect(page.getByText('Outcome unknown', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Save Shelf/ })).toBeDisabled()
    await page.getByRole('button', { name: 'Log out' }).click()
    await page.getByRole('button', { name: 'Log in' }).first().click()
    const login = page.getByRole('dialog', { name: 'Administrator sign in' })
    await login.getByLabel('Administrator password').fill('e2e-admin-password')
    await login.getByRole('button', { name: 'Log in' }).click()
    await page.goto(`/books/bulk-add?shelf_id=${shelfId}`)
    await expect(page.getByText('Outcome unknown', { exact: true })).toBeVisible()
    expect(sent).toHaveLength(1)
    await page.goto(`/books/bulk-add?shelf_id=${otherId}`)
    await expect(page.getByRole('heading', { name: 'Choose an intake draft' })).toBeVisible()
    await page.getByRole('button', { name: 'Start linked shelf draft' }).click()
    await expect(page.getByText('Shelf B2', { exact: false }).first()).toBeVisible()
    await page.getByText('Saved intake drafts').click()
    await page.getByRole('button', { name: /Resume a1/i }).click()
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Interrupted book')
    await page.getByRole('link', { name: 'Review interrupted mutation evidence' }).click()
    await page.getByRole('button', { name: 'Check current state' }).click()
    await expect(page.getByText('No catalog ID was returned. Creation remains unknown.', { exact: false })).toBeVisible()
    expect(sent).toHaveLength(1)
    await page.getByLabel('Destination for new submission').selectOption(otherId)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Review and submit again' }).click()
    await expect(page.getByText('New submission recorded.', { exact: false })).toBeVisible()
    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatchObject({ shelf_id: otherId })
    await expect(page.getByText('unknown', { exact: false }).first()).toBeVisible()
})

for (const failure of ['disconnect', 'server error', 'malformed JSON'] as const) {
    test(`album intake retains unknown evidence after ${failure} without replay`, async ({ page }) => {
        await installMockApi(page, { shelves })
        await page.route('**/genres', route => json(route, []))
        await page.route('**/albums/bulk/lookup', async route => {
            const request = route.request().postDataJSON() as { items: Array<{ client_item_id: string }> }
            await json(route, { items: request.items.map(item => ({
                client_item_id: item.client_item_id, status: 'found', catalog_state: 'new',
                draft: { title: 'Interrupted album', artists: [{ first_name: 'Vladimir', surname: 'Nabokov' }], media_format: 'vinyl' },
            })) })
        })
        const sent: unknown[] = []
        await page.route('**/albums/bulk/import', async route => {
            sent.push(route.request().postDataJSON())
            if (failure === 'disconnect') await route.abort('failed')
            else if (failure === 'server error') await route.fulfill({ status: 500, json: { detail: 'Server error' } })
            else await route.fulfill({ status: 200, contentType: 'application/json', body: '{"items":' })
        })
        await signInAsAdmin(page)
        await page.goto(`/albums/bulk-add?shelf_id=${shelfId}`)
        await page.getByLabel('Capture type').selectOption('manual')
        await page.getByLabel('Title', { exact: true }).fill('Interrupted album')
        await page.getByLabel('Artists', { exact: true }).fill('Vladimir Nabokov')
        await page.getByRole('button', { name: 'Add to queue' }).click()
        await expect(page.getByRole('button', { name: 'Save Crate (1)' })).toBeEnabled()
        await page.getByRole('button', { name: 'Save Crate (1)' }).click()
        await expect(page.getByRole('link', { name: 'Review interrupted mutation evidence' })).toBeVisible()
        expect(sent).toHaveLength(1)
        expect(sent[0]).toMatchObject({ shelf_id: shelfId })
        expect(sent[0]).not.toHaveProperty('shelf_name')
        await page.reload()
        await expect(page.getByText('Outcome unknown', { exact: true })).toBeVisible()
        await expect(page.getByRole('button', { name: 'Save Crate (0)' })).toBeDisabled()
        expect(sent).toHaveLength(1)
    })
}

test('an interrupted bulk move cannot be resubmitted through the picker', async ({ page }) => {
    await installMockApi(page, { shelves, books: [makeBook({ title: 'Move candidate', shelf_name: 'a1' })],
        authors: lifecycleAuthors })
    const sent: unknown[] = []
    await page.route('**/books/bulk/move-to-shelf', async route => {
        sent.push(route.request().postDataJSON())
        await route.abort('failed')
    })
    await signInAsAdmin(page)
    await page.goto(`/books/shelf-id/${shelfId}`)
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await page.getByRole('button', { name: 'Select all loaded books' }).click()
    await page.getByText('More collection actions').click()
    await page.getByLabel('Destination shelf').selectOption(otherId)
    await page.getByRole('button', { name: 'Move to Shelf' }).click()
    await page.getByRole('dialog', { name: 'Confirm shelf move' }).getByRole('button', { name: 'Move books' }).click()
    await expect(page.getByRole('link', { name: 'Review interrupted mutation evidence' })).toBeVisible()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ shelf_id: otherId })
    await page.getByRole('dialog', { name: 'Confirm shelf move' }).getByRole('button', { name: 'Cancel' }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await page.getByRole('button', { name: 'Select all loaded books' }).click()
    await page.getByText('More collection actions').click()
    await expect(page.getByRole('button', { name: 'Move to Shelf' })).toBeDisabled()
    expect(sent).toHaveLength(1)
})
