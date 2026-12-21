import type { createApiClient } from '../../api/apiClient'
import { createBooksApi } from '../../api/booksApi'
import { createAlbumsApi } from '../../api/albumsApi'
import { createWishlistsApi } from '../../api/wishlistsApi'
import { createShelvesApi } from '../../api/shelvesApi'
import { requireLibraryClientNamespace } from '../../config/libraryNamespace'
import type { Submission, SubmissionPayload } from './submissions'

type Client = ReturnType<typeof createApiClient>

function knownId(submission: Submission, itemId: string): string | undefined {
    const { payload } = submission
    if (payload.kind === 'move') return itemId
    if (payload.kind === 'books') {
        return payload.request.items.find(item => item.client_item_id === itemId)?.existing_book_id ?? undefined
    }
    return payload.request.items.find(item => item.client_item_id === itemId)?.existing_album_id ?? undefined
}

async function allPages<T>(load: (skip: number) => Promise<{ items: T[]; total: number }>): Promise<T[]> {
    const result: T[] = []
    for (;;) {
        const page = await load(result.length)
        if (!Array.isArray(page.items) || !Number.isInteger(page.total) || page.total < 0 ||
            (page.items.length === 0 && result.length < page.total)) throw new Error('Incomplete wishlist data.')
        result.push(...page.items)
        if (result.length >= page.total) return result
    }
}

async function wishlistMembership(client: Client) {
    const api = createWishlistsApi(client)
    const lists = await allPages(skip => api.list({ skip, take: 100 }))
    const books = new Set<string>()
    const albums = new Set<string>()
    for (const list of lists) {
        const items = await allPages(skip => api.listItems(list.wishlist_id, { skip, take: 100 }))
        for (const item of items) {
            if (item.book_id) books.add(item.book_id)
            if (item.album_id) albums.add(item.album_id)
        }
    }
    return { books, albums }
}

export async function inspectSubmission(client: Client, submission: Submission, requireGuards = false) {
    if (requireLibraryClientNamespace(window.location.hostname).libraryId !== submission.tenant) {
        throw new Error('This submission belongs to another library.')
    }
    // This endpoint requires administrator authorization, unlike shelf and catalog reads.
    await client.getJson('/library/settings')
    const shelf = await createShelvesApi(client).get(submission.shelfId)
    if (shelf.shelf_id !== submission.shelfId || shelf.common_name === 'removed') {
        throw new Error('The original destination is unavailable.')
    }
    const unknown = submission.outcomes.filter(item => item.state === 'unknown')
    const needsMembership = unknown.some(item => knownId(submission, item.id))
    const membership = needsMembership ? await wishlistMembership(client) : null
    const states: Record<string, string> = {}
    for (const item of unknown) {
        const id = knownId(submission, item.id)
        if (!id) {
            states[item.id] = 'No catalog ID was returned. Creation remains unknown.'
            continue
        }
        const book = submission.payload.kind !== 'albums'
        try {
            const detail = book ? await createBooksApi(client).get(id) : await createAlbumsApi(client).get(id)
            const actualId = 'book_id' in detail ? detail.book_id : detail.album_id
            if (actualId !== id) throw new Error('Catalog identity mismatch.')
            const onWishlist = (book ? membership?.books : membership?.albums)?.has(id) ?? false
            const stashed = 'placement_state' in detail && detail.placement_state === 'stashed'
            const placed = detail.shelf?.shelf_id || detail.shelf_name
            states[item.id] = `Current shelf: ${detail.shelf_name ?? 'none'}; wishlist: ${onWishlist ? 'yes' : 'no'}${stashed ? '; stashed' : ''}.`
            if (requireGuards) {
                const moving = submission.payload.kind === 'move'
                if (stashed || (moving && onWishlist) || (!moving && (placed || !onWishlist))) {
                    throw new Error('Current placement or wishlist membership prevents a new submission.')
                }
            }
        } catch (error) {
            if (requireGuards) throw error
            states[item.id] = 'Current catalog state is unavailable. The original outcome remains unknown.'
        }
    }
    return states
}

export function unknownPayload(submission: Submission, allowed: ReadonlySet<string>): SubmissionPayload {
    const payload = submission.payload
    if (payload.kind === 'move') {
        return { kind: 'move', request: { ...payload.request, book_ids: payload.request.book_ids.filter(id => allowed.has(id)) } }
    }
    if (payload.kind === 'books') {
        return { kind: 'books', request: { ...payload.request, items: payload.request.items.filter(item => allowed.has(item.client_item_id)) } }
    }
    return { kind: 'albums', request: { ...payload.request, items: payload.request.items.filter(item => allowed.has(item.client_item_id)) } }
}
