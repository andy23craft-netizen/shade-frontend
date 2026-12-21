import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/apiErrors'
import {
    blockedIds, dispatchSubmission, evidenceKey, isConfirmedRejection, readSubmissions, responseOutcomes,
    type Submission, type SubmissionPayload,
} from './submissions'

const shelfId = '550e8400-e29b-41d4-a716-446655440000'
const key = evidenceKey('andy.localhost')
function storage() {
    const values = new Map<string, string>()
    return { getItem: (name: string) => values.get(name) ?? null,
        setItem: (name: string, value: string) => { values.set(name, value) } }
}
const payload: SubmissionPayload = {
    kind: 'books', request: { shelf_id: shelfId, items: [
        { client_item_id: 'a', action: 'create', book: { title: 'A' } },
        { client_item_id: 'b', action: 'create', book: { title: 'B' } },
        { client_item_id: 'c', action: 'create', book: { title: 'C' } },
    ] },
}
const response = {
    shelf_id: shelfId, submitted_count: 3, succeeded_count: 1, failed_count: 2,
    created_count: 1, wishlist_acquired_count: 0,
    items: [
        { client_item_id: 'a', status: 'created', book_id: 'book-a' },
        { client_item_id: 'b', status: 'validation_failed', detail: 'Invalid title' },
        { client_item_id: 'c', status: 'unexpected' },
    ],
}
const base: Submission = {
    id: 'submission', tenant: 'andy', shelfId, scope: 'session', createdAt: 'now', payload,
    outcomes: ['a', 'b', 'c'].map(id => ({ id, state: 'unknown' })),
}

describe('durable submissions', () => {
    it('writes evidence before dispatch and preserves correlated siblings', async () => {
        const store = storage()
        const send = vi.fn(async () => {
            expect(readSubmissions(store, key)[0].outcomes.every(item => item.state === 'unknown')).toBe(true)
            return response
        })
        const { submission } = await dispatchSubmission(store, 'andy.localhost', 'session', shelfId, payload, send)
        expect(submission.outcomes).toEqual([
            { id: 'a', state: 'success', catalogId: 'book-a' },
            { id: 'b', state: 'failure', detail: 'Invalid title' },
            { id: 'c', state: 'unknown' },
        ])
        expect(readSubmissions(store, key)).toEqual([submission])
        expect([...blockedIds([submission], 'session', 'books')]).toEqual(['a', 'c'])
        await expect(dispatchSubmission(store, 'andy.localhost', 'session', shelfId, payload, send)).rejects.toThrow()
        expect(send).toHaveBeenCalledTimes(1)
    })

    it('blocks dispatch when storage fails or evidence is corrupt', async () => {
        const send = vi.fn()
        await expect(dispatchSubmission({ getItem: () => null, setItem: () => { throw new Error('quota') } },
            'andy.localhost', 'session', shelfId, payload, send)).rejects.toThrow('quota')
        await expect(dispatchSubmission({ getItem: () => '{', setItem: vi.fn() },
            'andy.localhost', 'session', shelfId, payload, send)).rejects.toThrow()
        expect(send).not.toHaveBeenCalled()
    })

    it('retains unknown after transport or response persistence failure', async () => {
        const store = storage()
        await expect(dispatchSubmission(store, 'andy.localhost', 'session', shelfId, payload,
            async () => { throw new ApiError({ kind: 'timeout', message: 'timeout' }) })).rejects.toThrow()
        expect(readSubmissions(store, key)[0].outcomes.every(item => item.state === 'unknown')).toBe(true)

        const second = storage()
        let writes = 0
        await expect(dispatchSubmission({ ...second, setItem: (name, value) => {
            if (++writes > 1) throw new Error('quota')
            second.setItem(name, value)
        } }, 'andy.localhost', 'session', shelfId, payload, async () => response)).rejects.toThrow('quota')
        expect(readSubmissions(second, key)[0].outcomes[0].state).toBe('unknown')
    })

    it('retains earlier batches when a later batch fails', async () => {
        const store = storage()
        await dispatchSubmission(store, 'andy.localhost', 'first', shelfId, payload, async () => response)
        await expect(dispatchSubmission(store, 'andy.localhost', 'second', shelfId, payload,
            async () => { throw new Error('disconnected') })).rejects.toThrow()
        const records = readSubmissions(store, key)
        expect(records[0].outcomes[0].catalogId).toBe('book-a')
        expect(records[1].outcomes.every(item => item.state === 'unknown')).toBe(true)
    })

    it('accepts unique correlated results only and rejects wrong destinations', () => {
        expect(responseOutcomes(base, { ...response, shelf_id: 'other' }).every(item => item.state === 'unknown')).toBe(true)
        const outcomes = responseOutcomes(base, { ...response, items: [response.items[0], response.items[0], response.items[1]] })
        expect(outcomes.map(item => item.state)).toEqual(['unknown', 'failure', 'unknown'])
        expect(responseOutcomes(base, { ...response, items: null }).every(item => item.state === 'unknown')).toBe(true)
    })

    it('confirms only reported move IDs and includes already-at-destination counts', () => {
        const move: Submission = { ...base, payload: { kind: 'move', request: { shelf_id: shelfId, book_ids: ['a', 'b'] } },
            outcomes: [{ id: 'a', state: 'unknown' }, { id: 'b', state: 'unknown' }] }
        expect(responseOutcomes(move, { shelf_id: shelfId, shelf_name: 'a1', moved_count: 1, book_ids: ['a'] }))
            .toEqual([{ id: 'a', state: 'success', catalogId: 'a' }, { id: 'b', state: 'unknown' }])
        expect(responseOutcomes(move, { shelf_id: shelfId, shelf_name: 'a1', moved_count: 2, book_ids: ['a'] })[0].state)
            .toBe('unknown')
    })

    it('classifies documented rejections conservatively', async () => {
        const rejected = new ApiError({ kind: 'http', status: 412, message: 'guard',
            detail: 'The book must be removed from the wishlist before it can be placed on a shelf' })
        expect(isConfirmedRejection(rejected)).toBe(true)
        expect(isConfirmedRejection(new ApiError({ kind: 'server', status: 500, message: 'error' }))).toBe(false)
        expect(isConfirmedRejection(new ApiError({ kind: 'http', status: 404, message: 'proxy' }))).toBe(false)
        expect(isConfirmedRejection(new ApiError({ kind: 'http', status: 404, message: 'proxy', detail: 'Not found' }))).toBe(false)
        const store = storage()
        await expect(dispatchSubmission(store, 'andy.localhost', 'session', shelfId, payload,
            async () => { throw rejected })).rejects.toThrow()
        expect(readSubmissions(store, key)[0].outcomes.every(item => item.state === 'failure')).toBe(true)
    })

    it('requires a new explicit child for unknown items and preserves the original', async () => {
        const store = storage()
        await expect(dispatchSubmission(store, 'andy.localhost', 'session', shelfId, payload,
            async () => { throw new Error('lost') })).rejects.toThrow()
        const parent = readSubmissions(store, key)[0]
        const childPayload: SubmissionPayload = { kind: 'books', request: { shelf_id: shelfId,
            items: [{ client_item_id: 'a', action: 'create', book: { title: 'A' } }] } }
        const childResponse = { ...response, submitted_count: 1, succeeded_count: 1, failed_count: 0,
            items: [response.items[0]] }
        await dispatchSubmission(store, 'andy.localhost', 'session', shelfId, childPayload, async () => childResponse, parent.id)
        const records = readSubmissions(store, key)
        expect(records[0].outcomes[0].state).toBe('unknown')
        expect(records[1].parentId).toBe(parent.id)
        await expect(dispatchSubmission(store, 'andy.localhost', 'session', shelfId, childPayload,
            async () => childResponse, parent.id)).rejects.toThrow()
    })

    it.each(['albums', 'move'] as const)('preserves %s evidence through a deliberate new destination', async kind => {
        const store = storage()
        const original: SubmissionPayload = kind === 'albums'
            ? { kind, request: { shelf_id: shelfId, items: [{ client_item_id: 'a', action: 'create', allow_duplicate: false, album: { title: 'A' } }] } }
            : { kind, request: { shelf_id: shelfId, book_ids: ['a'] } }
        await expect(dispatchSubmission(store, 'andy.localhost', 'session', shelfId, original,
            async () => { throw new Error('lost') })).rejects.toThrow()
        const parent = readSubmissions(store, key)[0]
        const destination = '550e8400-e29b-41d4-a716-446655440001'
        const changed = { ...original, request: { ...original.request, shelf_id: destination } } as SubmissionPayload
        const send = vi.fn(async () => kind === 'albums'
            ? { shelf_id: destination, submitted_count: 1, succeeded_count: 1, failed_count: 0,
                created_count: 1, wishlist_acquired_count: 0, items: [{ client_item_id: 'a', status: 'created', album_id: 'album-a' }] }
            : { shelf_id: destination, shelf_name: 'b2', moved_count: 1, book_ids: ['a'] })
        await expect(dispatchSubmission(store, 'andy.localhost', 'session', destination, changed, send, parent.id)).rejects.toThrow()
        const result = await dispatchSubmission(store, 'andy.localhost', 'session', destination, changed, send, parent.id, true)
        expect(result.submission.outcomes[0].state).toBe('success')
        expect(readSubmissions(store, key)[0]).toEqual(parent)
        expect(send).toHaveBeenCalledTimes(1)
    })
})
