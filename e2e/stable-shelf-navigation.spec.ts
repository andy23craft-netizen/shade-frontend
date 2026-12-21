import { expect, test } from '@playwright/test'
import { installMockApi, lifecycleShelf, makeBook, signInAsAdmin } from './support/mockApi'

const shelfId = '550e8400-e29b-41d4-a716-446655440000'
const path = `/books/shelf-id/${shelfId}`

test('stable shelf links retain identity through rename, name reuse and history', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    const api = await installMockApi(page, {
        shelves: [{ ...lifecycleShelf, shelf_id: shelfId }],
        books: [makeBook({ title: 'Original book', shelf_name: 'a1' })],
    })
    await signInAsAdmin(page)
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Shelf A1' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Original book' })).toBeVisible()

    api.state.shelves[0].common_name = 'b2'
    api.state.shelves.push({ ...lifecycleShelf, shelf_id: '550e8400-e29b-41d4-a716-446655440001' })
    api.state.books[0].shelf_name = 'b2'
    api.state.books.push(makeBook({ book_id: 'other-book', title: 'Replacement book', shelf_name: 'a1' }))
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Shelf B2' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Original book' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Replacement book' })).toHaveCount(0)
    const albums = page.getByRole('navigation', { name: 'Shelf contents' }).getByRole('link', { name: 'Albums' })
    await albums.focus()
    await expect(albums).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/media=albums/)
    await expect(page.getByText('No albums found')).toBeVisible()
    expect(api.state.requests.some(request =>
        request.pathname === '/albums' && new URLSearchParams(request.search).get('shelf_id') === shelfId,
    )).toBeTruthy()
    await page.goBack()
    await expect(page.getByRole('heading', { name: 'Shelf B2' })).toBeVisible()
    expect(api.state.requests.some(request =>
        request.pathname === '/books' && new URLSearchParams(request.search).get('shelf_id') === shelfId,
    )).toBeTruthy()
    expect(api.state.requests.filter(request => request.method !== 'GET').map(request => request.pathname))
        .toEqual(['/auth/sign-in'])
})

test('tenant and credential errors keep the shelf URL and offer safe recovery', async ({ page }) => {
    const api = await installMockApi(page)
    let status = 400
    await page.route(`**/shelves/${shelfId}`, route => route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Unavailable' }),
    }))
    for (const code of [400, 403, 404]) {
        status = code
        await page.goto(path)
        await expect(page.getByRole('heading', { name: 'Shelf unavailable' })).toBeVisible()
        await expect(page).toHaveURL(new RegExp(`${shelfId}$`))
        await expect(page.getByRole('link', { name: 'Browse books' })).toBeVisible()
        if (code === 403) await expect(page.getByRole('button', { name: 'Log in' }).first()).toBeVisible()
    }
    expect(api.state.requests.some(request =>
        request.pathname === '/books' && new URLSearchParams(request.search).get('shelf_id') === shelfId,
    )).toBeFalsy()
})

test('sign-in preserves the intended shelf link', async ({ page }) => {
    await installMockApi(page, { shelves: [{ ...lifecycleShelf, shelf_id: shelfId }] })
    await page.route(`**/shelves/${shelfId}`, async route => {
        const authorized = Boolean(route.request().headers().authorization)
        await route.fulfill({
            status: authorized ? 200 : 403,
            contentType: 'application/json',
            body: JSON.stringify(authorized
                ? { shelf_id: shelfId, common_name: 'a1', is_system: false, is_physical_location: false }
                : { detail: 'Access denied' }),
        })
    })
    await page.goto(`${path}?command=move&bulk_rebalance=1`)
    await expect(page.getByRole('heading', { name: 'Shelf unavailable' })).toBeVisible()
    await page.getByRole('button', { name: 'Log in' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Administrator sign in' })
    await dialog.getByLabel('Administrator password').fill('e2e-admin-password')
    await dialog.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('heading', { name: 'Shelf A1' })).toBeVisible()
    await expect(page).toHaveURL(url => url.pathname === path && url.searchParams.get('command') === 'move')
})

test('invalid and missing shelf IDs recover without name fallback', async ({ page }) => {
    const api = await installMockApi(page)
    await page.goto('/books/shelf-id/a1')
    await expect(page.getByRole('heading', { name: 'Shelf unavailable' })).toBeVisible()
    expect(api.state.requests.some(request => request.pathname === '/shelves/a1')).toBeFalsy()
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Shelf unavailable' })).toBeVisible()
    await page.getByRole('link', { name: 'Browse books' }).click()
    await expect(page).toHaveURL(/\/books$/)
})
